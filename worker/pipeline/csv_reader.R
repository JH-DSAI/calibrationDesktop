# worker/pipeline/csv_reader.R
# CSV reading + cause1->cause normalization + aggregated validation.
# Exported functions: read_input_csv, validate_csv_input
#
# Implements:
#   WORK-02: cause1 -> cause rename
#   WORK-09: ndjson progress events for data-prep phase
#   WORK-12: aggregated CSV validation (NEVER fail-fast)
#   JOB-07 / DESIGN.md §6: log.ndjson MUST NOT contain row-level CSV content
#
# Dependencies:
#   readr   (read_csv with col_character for defensive string parsing)
#   jsonlite (via ndjson.R)
#   worker/pipeline/cli.R   (frozen_error)
#   worker/pipeline/ndjson.R (ndjson_emit)

# Resolve the worker/pipeline directory for cwd-independent sourcing.
# Works whether:
#   (a) called directly via Rscript worker/pipeline/csv_reader.R, or
#   (b) sourced from tests/test_csv_reader.R (which is run from repo root), or
#   (c) sourced from worker/run_job.R (which resolves its own directory first).
# Strategy: find this file's own location by examining --file= or the source()
#   call stack; fall back to looking relative to known repo landmarks.
.csv_reader_dir <- local({
  # Strategy: derive the worker/pipeline directory from known landmarks.
  # Works for three invocation styles:
  #   (a) Rscript worker/pipeline/csv_reader.R  → --file= points here
  #   (b) source("worker/pipeline/csv_reader.R") from repo root → getwd() works
  #   (c) sourced from tests/ → --file= points to test; getwd() is repo root

  # First: check if getwd() contains worker/pipeline/ (most reliable when sourced)
  wd        <- getwd()
  candidate <- file.path(wd, "worker", "pipeline")
  if (dir.exists(candidate)) return(normalizePath(candidate, mustWork = FALSE))

  # Second: --file= from command line (direct invocation via Rscript)
  args <- commandArgs(trailingOnly = FALSE)
  m    <- regmatches(args, regexpr("(?<=--file=).*", args, perl = TRUE))
  if (length(m) > 0L) {
    f        <- normalizePath(m[1L], mustWork = FALSE)
    basename <- basename(f)
    if (basename == "csv_reader.R") {
      # Running this file directly
      return(dirname(f))
    }
    # Running from some other script (e.g., run_job.R or a test) —
    # look for worker/pipeline relative to that script's directory
    maybe <- normalizePath(file.path(dirname(f), "..", "worker", "pipeline"),
                           mustWork = FALSE)
    if (dir.exists(maybe)) return(maybe)
    # or relative to the repo root (one level up from wherever --file is)
    maybe2 <- normalizePath(file.path(dirname(f), "worker", "pipeline"),
                            mustWork = FALSE)
    if (dir.exists(maybe2)) return(maybe2)
  }
  # Last resort: use the current working directory (assumes test runs from repo root)
  wd
})

# Source dependencies (cwd-independent)
source(file.path(.csv_reader_dir, "cli.R"))
source(file.path(.csv_reader_dir, "ndjson.R"))

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

# %not_in% operator
`%not_in%` <- function(x, table) !x %in% table

# ---------------------------------------------------------------------------
# read_input_csv
# ---------------------------------------------------------------------------

#' Read a CSV file, normalize cause1->cause, emit aggregate ndjson events.
#'
#' @param csv_path    Path to the CSV file.
#' @param id_column   Name of the ID column (default "ID").
#' @param cause_column Name of the cause column after normalization (default "cause").
#' @param emitter     ndjson emitter from ndjson_open(), or NULL for stdout-only.
#' @return A data.frame with all columns as character strings.
#'
#' PRIVACY: NEVER emit individual row content (JOB-07 / DESIGN.md §6).
#'   Emit only aggregate counts: n records, n unique causes.
read_input_csv <- function(csv_path,
                           id_column    = "ID",
                           cause_column = "cause",
                           emitter      = NULL) {
  # Step 1: File existence check
  if (!file.exists(csv_path)) {
    ndjson_emit(emitter %||% list(con = NULL, path = NULL),
                type    = "error",
                phase   = "data-prep",
                message = paste0("Input CSV not found: ", csv_path))
    stop(structure(
      list(message = paste0("Input CSV not found: ", csv_path), path = csv_path),
      class = c("csv_not_found", "error", "condition")
    ))
  }

  # Step 2: Read all columns as character strings (defensive — ID may be numeric)
  df <- readr::read_csv(
    csv_path,
    col_types    = readr::cols(.default = readr::col_character()),
    show_col_types = FALSE,
    progress     = FALSE
  )

  # Step 3: cause1 -> cause normalization (WORK-02)
  # Only rename when cause1 IS present AND cause_column is ABSENT
  if ("cause1" %in% names(df) && cause_column %not_in% names(df)) {
    names(df)[names(df) == "cause1"] <- cause_column
    ndjson_emit(emitter %||% list(con = NULL, path = NULL),
                type    = "progress",
                phase   = "data-prep",
                message = "Normalized cause1 to cause column")
  }

  # Step 4: Coerce ID column to character (mirror reference behavior)
  if (id_column %in% names(df)) {
    df[[id_column]] <- as.character(df[[id_column]])
  }

  # Step 5: Emit aggregate-count summary (NEVER individual row content — JOB-07)
  n_records      <- nrow(df)
  n_unique_causes <- if (cause_column %in% names(df)) {
    length(unique(df[[cause_column]]))
  } else {
    0L
  }
  ndjson_emit(emitter %||% list(con = NULL, path = NULL),
              type    = "progress",
              phase   = "data-prep",
              message = paste0("Loaded ", n_records, " records with ",
                               n_unique_causes, " unique causes"))

  df
}

# ---------------------------------------------------------------------------
# validate_csv_input
# ---------------------------------------------------------------------------

#' Validate a data.frame produced by read_input_csv (or constructed manually).
#'
#' AGGREGATES ALL ERRORS before returning (WORK-12 / DESIGN.md §3.3.2).
#' NEVER calls stop() in the validation path — callers receive the full error
#' list in one pass, not a sequence of single-error retries.
#'
#' @param df          data.frame to validate.
#' @param id_column   Name of the expected ID column (default "ID").
#' @param cause_column Name of the expected cause column (default "cause").
#' @param emitter     ndjson emitter or NULL.
#' @return list(ok=TRUE) on success, or list(ok=FALSE, errors=<character vector>)
#'   where each element is a frozen DESIGN.md §5 error string.
validate_csv_input <- function(df,
                               id_column    = "ID",
                               cause_column = "cause",
                               emitter      = NULL) {
  errors <- character(0)

  # Check 1: ID column present
  if (id_column %not_in% names(df)) {
    errors <- c(errors, frozen_error("missing_id_column"))
  }

  # Check 2: cause column present (considers both cause_column and "cause1")
  # This path fires when validate_csv_input is called on a df that was NOT
  # processed by read_input_csv (e.g., standalone unit tests).
  if (cause_column %not_in% names(df) && "cause1" %not_in% names(df)) {
    errors <- c(errors, frozen_error("missing_cause_column"))
  }

  # Check 3: Empty ID rows (per-row, aggregated — DESIGN.md §5 "listed row by row")
  # Only check if the ID column actually exists
  if (id_column %in% names(df)) {
    id_vals <- df[[id_column]]
    for (row_n in seq_along(id_vals)) {
      val <- id_vals[row_n]
      if (is.na(val) || trimws(val) == "") {
        errors <- c(errors, frozen_error("empty_id_row", n = row_n))
      }
    }
  }

  # Emit aggregate validation summary (NOT individual error strings — JOB-07)
  ndjson_emit(emitter %||% list(con = NULL, path = NULL),
              type    = "progress",
              phase   = "csv-validation",
              message = paste0("Validation complete: ", length(errors), " issue(s)"))

  # Return structured result
  list(ok = length(errors) == 0L, errors = errors)
}

# ---------------------------------------------------------------------------
# Internal: NULL coalescing (not exported)
# ---------------------------------------------------------------------------
`%||%` <- function(x, y) if (is.null(x)) y else x
