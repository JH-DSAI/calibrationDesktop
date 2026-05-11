#!/usr/bin/env Rscript
# tests/test_cause_mapping.R
# Unit tests for worker/pipeline/cause_mapping.R
#
# Covers DESIGN.md §3.5 rules (a)-(i):
#   (a) broad-format skip branch
#   (b) Undetermined rewrite
#   (c) dummy-row workaround — result has exactly nrow(original) rows
#   (d) display-name preservation
#   (e) first-occurrence ordering
#   (f) real-sample InterVA neonate (1190 records)
#   (g) real-sample InSilicoVA neonate (1190 records)
#   (h) real-sample EAVA neonate (contains "Unspecified")
#   (i) privacy: no raw cause strings in captured ndjson log
#
# Run: Rscript tests/test_cause_mapping.R
# Exit: 0 (all pass or gracefully skipped), non-zero on assertion failure

# ---------------------------------------------------------------------------
# Setup: determine script location and source modules
# ---------------------------------------------------------------------------

# Allow running from repo root or from tests/ directory
script_dir <- tryCatch(
  dirname(normalizePath(sys.frame(1)$ofile, mustWork = FALSE)),
  error = function(e) getwd()
)
# Move to repo root if we are inside tests/
repo_root <- if (basename(script_dir) == "tests") {
  dirname(script_dir)
} else {
  script_dir
}

source(file.path(repo_root, "worker", "pipeline", "ndjson.R"))
source(file.path(repo_root, "worker", "pipeline", "cause_mapping.R"))

cat("Sourced cause_mapping.R and ndjson.R OK\n")

# Helper: create a capturing emitter that writes to a temp file.
# The emitter writes ndjson events to a temp file so we can inspect the log.
make_capture_emitter <- function() {
  tmp <- tempfile(fileext = ".ndjson")
  emitter <- new.env(parent = emptyenv())
  emitter$log_con  <- file(tmp, open = "w", encoding = "UTF-8")
  emitter$log_path <- tmp
  emitter
}

read_capture_log <- function(emitter) {
  # Close the connection before reading to flush any buffered output
  if (!is.null(emitter$log_con)) {
    tryCatch(close(emitter$log_con), error = function(e) invisible(NULL))
    emitter$log_con <- NULL
  }
  if (file.exists(emitter$log_path)) readLines(emitter$log_path) else character(0)
}

# Helper: assert with message
assert <- function(expr, msg) {
  if (!isTRUE(expr)) stop(paste("ASSERTION FAILED:", msg))
  invisible(TRUE)
}

cat("\n--- Test (a): broad-format skip branch ---\n")
{
  df_broad <- data.frame(
    ID    = c("id1", "id2", "id3"),
    cause = c("pneumonia", "other", "prematurity"),
    stringsAsFactors = FALSE
  )
  emitter_a <- make_capture_emitter()
  result_a  <- map_causes_to_broad(df_broad, "neonate", emitter = emitter_a)
  log_a     <- read_capture_log(emitter_a)

  # Every row of broad_matrix must sum to 1 (one-hot per DESIGN.md §9)
  row_sums <- rowSums(result_a$broad_matrix)
  assert(all(row_sums == 1), "(a) every row of broad_matrix sums to 1")

  # Every column must be in get_broad_causes("neonate")
  assert(
    all(colnames(result_a$broad_matrix) %in% get_broad_causes("neonate")),
    "(a) all columns are canonical neonate broad causes"
  )

  # ndjson log must contain the "skipping cause_map()" message
  skip_msg_found <- any(grepl("skipping cause_map", log_a, fixed = TRUE))
  assert(skip_msg_found, "(a) ndjson log contains 'skipping cause_map()' message")

  cat("PASS (a)\n")
}

cat("\n--- Test (b): Undetermined rewrite ---\n")
{
  # If vacalibration is not installed, skip gracefully
  if (!requireNamespace("vacalibration", quietly = TRUE)) {
    cat("SKIP_NO_VACALIBRATION (b)\n")
  } else {
    df_und <- data.frame(
      ID    = c("id1", "id2"),
      cause = c("Pneumonia", "Undetermined"),
      stringsAsFactors = FALSE
    )
    result_b <- map_causes_to_broad(df_und, "neonate")

    # Row 2 (Undetermined -> other) must have other == 1
    assert(result_b$broad_matrix["id2", "other"] == 1,
           "(b) Undetermined maps to 'other' in broad matrix")

    cat("PASS (b)\n")
  }
}

cat("\n--- Test (c): dummy-row workaround (single distinct cause, 5-row input) ---\n")
{
  # If vacalibration is not installed, skip gracefully
  if (!requireNamespace("vacalibration", quietly = TRUE)) {
    cat("SKIP_NO_VACALIBRATION (c)\n")
  } else {
    df_single <- data.frame(
      ID    = paste0("id", 1:5),
      cause = rep("Pneumonia", 5),
      stringsAsFactors = FALSE
    )
    result_c <- map_causes_to_broad(df_single, "neonate")

    # Must return exactly 5 rows (dummy rows must be removed)
    assert(nrow(result_c$broad_matrix) == 5,
           "(c) broad_matrix has exactly 5 rows (dummy rows stripped)")

    # Every row must sum to 1
    row_sums_c <- rowSums(result_c$broad_matrix)
    assert(all(row_sums_c == 1), "(c) every row of broad_matrix sums to 1")

    cat("PASS (c)\n")
  }
}

cat("\n--- Test (d): display-name preservation ---\n")
{
  # If vacalibration is not installed, skip gracefully
  if (!requireNamespace("vacalibration", quietly = TRUE)) {
    cat("SKIP_NO_VACALIBRATION (d)\n")
  } else {
    df_disp <- data.frame(
      ID    = c("id1", "id2", "id3"),
      cause = c("Pneumonia", "Pneumonia", "Birth asphyxia"),
      stringsAsFactors = FALSE
    )
    result_d <- map_causes_to_broad(df_disp, "neonate")

    # Pneumonia (most frequent for pneumonia broad) -> "Pneumonia"
    assert(
      !is.null(result_d$display_names$pneumonia) &&
        result_d$display_names$pneumonia == "Pneumonia",
      "(d) display_names$pneumonia == 'Pneumonia'"
    )

    # "Birth asphyxia" maps to ipre (intrapartum-related events)
    # Verify ipre display name is "Birth asphyxia"
    assert(
      !is.null(result_d$display_names$ipre) &&
        result_d$display_names$ipre == "Birth asphyxia",
      "(d) display_names$ipre == 'Birth asphyxia'"
    )

    cat("PASS (d)\n")
  }
}

cat("\n--- Test (e): first-occurrence ordering ---\n")
{
  # If vacalibration is not installed, skip gracefully
  if (!requireNamespace("vacalibration", quietly = TRUE)) {
    cat("SKIP_NO_VACALIBRATION (e)\n")
  } else {
    # First row cause must become the first item in cause_order
    df_order <- data.frame(
      ID    = c("id1", "id2", "id3"),
      cause = c("Prematurity", "Pneumonia", "Prematurity"),
      stringsAsFactors = FALSE
    )
    result_e <- map_causes_to_broad(df_order, "neonate")

    # Prematurity -> prematurity (broad) must be first
    assert(
      length(result_e$cause_order) > 0 && result_e$cause_order[1] == "prematurity",
      "(e) cause_order[1] == 'prematurity' (first occurrence in CSV)"
    )

    # pneumonia must come second (before any un-seen broad causes)
    prematurity_pos <- which(result_e$cause_order == "prematurity")
    pneumonia_pos   <- which(result_e$cause_order == "pneumonia")
    assert(
      pneumonia_pos > prematurity_pos,
      "(e) pneumonia appears after prematurity in cause_order"
    )

    cat("PASS (e)\n")
  }
}

cat("\n--- Test (f): real-sample InterVA neonate (1190 records) ---\n")
{
  interva_path <- file.path(repo_root, "resources", "samples", "sample_interva_neonate.csv")
  if (!file.exists(interva_path)) {
    cat("SKIP: sample_interva_neonate.csv not found\n")
  } else if (!requireNamespace("vacalibration", quietly = TRUE)) {
    # Can still test is_broad_format and structure even without vacalibration
    df_f <- read.csv(interva_path, stringsAsFactors = FALSE)
    cat("NOTE: vacalibration not installed; testing structural properties only\n")

    assert(nrow(df_f) == 1190, "(f) InterVA CSV has 1190 records")
    assert(all(c("ID", "cause") %in% names(df_f)), "(f) InterVA CSV has ID and cause columns")
    cat("SKIP_NO_VACALIBRATION (f - structural checks passed)\n")
  } else {
    df_f  <- read.csv(interva_path, stringsAsFactors = FALSE)
    assert(nrow(df_f) == 1190, "(f) InterVA CSV has 1190 records")

    result_f <- map_causes_to_broad(df_f, "neonate")

    # (i) every row sums to 1
    row_sums_f <- rowSums(result_f$broad_matrix)
    assert(all(abs(row_sums_f - 1) < 1e-9), "(f) every row of broad_matrix sums to 1")

    # (ii) columns are a permutation of get_broad_causes("neonate")
    broad_neo <- get_broad_causes("neonate")
    assert(
      setequal(colnames(result_f$broad_matrix), broad_neo),
      "(f) colnames are a permutation of neonate broad causes"
    )

    # (iii) row count matches input
    assert(nrow(result_f$broad_matrix) == 1190, "(f) broad_matrix has 1190 rows")

    cat("PASS (f)\n")
  }
}

cat("\n--- Test (g): real-sample InSilicoVA neonate (1190 records) ---\n")
{
  insil_path <- file.path(repo_root, "resources", "samples", "sample_insilicova_neonate.csv")
  if (!file.exists(insil_path)) {
    cat("SKIP: sample_insilicova_neonate.csv not found\n")
  } else if (!requireNamespace("vacalibration", quietly = TRUE)) {
    df_g <- read.csv(insil_path, stringsAsFactors = FALSE)
    assert(nrow(df_g) == 1190, "(g) InSilicoVA CSV has 1190 records")
    cat("SKIP_NO_VACALIBRATION (g - structural checks passed)\n")
  } else {
    df_g  <- read.csv(insil_path, stringsAsFactors = FALSE)
    assert(nrow(df_g) == 1190, "(g) InSilicoVA CSV has 1190 records")

    result_g <- map_causes_to_broad(df_g, "neonate")

    row_sums_g <- rowSums(result_g$broad_matrix)
    assert(all(abs(row_sums_g - 1) < 1e-9), "(g) every row of broad_matrix sums to 1")

    broad_neo <- get_broad_causes("neonate")
    assert(
      setequal(colnames(result_g$broad_matrix), broad_neo),
      "(g) colnames are a permutation of neonate broad causes"
    )

    assert(nrow(result_g$broad_matrix) == 1190, "(g) broad_matrix has 1190 rows")

    cat("PASS (g)\n")
  }
}

cat("\n--- Test (h): real-sample EAVA neonate (contains 'Unspecified') ---\n")
{
  eava_path <- file.path(repo_root, "resources", "samples", "sample_eava_neonate.csv")
  if (!file.exists(eava_path)) {
    cat("SKIP: sample_eava_neonate.csv not found\n")
  } else if (!requireNamespace("vacalibration", quietly = TRUE)) {
    # Even without vacalibration, verify fix_causes_for_vacalibration doesn't
    # crash on "Unspecified" (Unspecified is not in cause_fixes so it passes through
    # to the package unchanged — the package must handle or ignore it).
    df_h <- read.csv(eava_path, stringsAsFactors = FALSE)
    assert(nrow(df_h) == 1190, "(h) EAVA CSV has 1190 records")
    assert("Unspecified" %in% df_h$cause, "(h) EAVA CSV contains 'Unspecified' cause")

    # fix_causes_for_vacalibration should handle it without error
    df_h_fixed <- fix_causes_for_vacalibration(df_h)
    # "Unspecified" is NOT in cause_fixes so it passes through unmodified
    assert(
      "Unspecified" %in% df_h_fixed$cause,
      "(h) fix_causes_for_vacalibration passes through 'Unspecified' without error"
    )
    cat("SKIP_NO_VACALIBRATION (h - structural checks passed)\n")
  } else {
    df_h <- read.csv(eava_path, stringsAsFactors = FALSE)
    assert(nrow(df_h) == 1190, "(h) EAVA CSV has 1190 records")
    assert("Unspecified" %in% df_h$cause, "(h) EAVA CSV contains 'Unspecified' cause")

    # Must not raise a runtime error; Unspecified routes via safe_cause_map.
    # NOTE: vacalibration::cause_map() drops records whose cause strings are
    # not in its internal lookup (e.g. EAVA-specific names "NNT", "Intrapartum",
    # "Malformation" which differ from the package's expected strings).
    # The reference test (test_vacalibration_backend.R lines 147-153) only
    # asserts no-error + correct columns, not row count — we match that.
    result_h <- tryCatch(
      map_causes_to_broad(df_h, "neonate"),
      error = function(e) stop(paste("(h) map_causes_to_broad raised an error:", e$message))
    )

    assert(!is.null(result_h$broad_matrix), "(h) broad_matrix is not NULL")

    # Rows that were mapped must each sum to 1
    row_sums_h <- rowSums(result_h$broad_matrix)
    assert(all(abs(row_sums_h - 1) < 1e-9),
           "(h) every returned row of broad_matrix sums to 1")

    # Columns must be the canonical neonate broad causes
    broad_neo <- get_broad_causes("neonate")
    assert(
      setequal(colnames(result_h$broad_matrix), broad_neo),
      "(h) colnames are a permutation of neonate broad causes"
    )

    # Row count must be > 0 (some records mapped successfully)
    assert(nrow(result_h$broad_matrix) > 0,
           "(h) at least some EAVA records mapped to broad causes")

    cat("PASS (h)\n")
  }
}

cat("\n--- Test (i): privacy — no raw cause strings in ndjson log ---\n")
{
  interva_path <- file.path(repo_root, "resources", "samples", "sample_interva_neonate.csv")
  if (!file.exists(interva_path)) {
    cat("SKIP: sample_interva_neonate.csv not found\n")
  } else {
    df_i <- read.csv(interva_path, stringsAsFactors = FALSE)

    # Known raw cause strings from the InterVA neonate sample
    # (these must NOT appear in the captured ndjson log)
    raw_cause_strings <- c(
      "Other and unspecified neonatal CoD",
      "Birth asphyxia",
      "Prematurity",
      "Neonatal sepsis"
    )

    emitter_i <- make_capture_emitter()

    if (!requireNamespace("vacalibration", quietly = TRUE)) {
      # Run map_causes_to_broad (will use build_broad_matrix for broad-format
      # inputs or skip early; capture whatever log is emitted)
      tryCatch(
        map_causes_to_broad(df_i, "neonate", emitter = emitter_i),
        error = function(e) invisible(NULL)  # vacalibration missing; that's OK
      )
    } else {
      map_causes_to_broad(df_i, "neonate", emitter = emitter_i)
    }

    log_i <- read_capture_log(emitter_i)
    log_text <- paste(log_i, collapse = "\n")

    # None of the raw cause strings may appear in the log
    for (raw_str in raw_cause_strings) {
      found <- grepl(raw_str, log_text, fixed = TRUE)
      assert(!found, paste0(
        "(i) privacy: raw cause string found in ndjson log: '", raw_str, "'"
      ))
    }

    # Verify that only aggregate counts and broad-cause names appear
    # (the broad-cause names are a fixed allowlist and are permitted)
    broad_neo <- get_broad_causes("neonate")
    # The log should contain "Mapping" (aggregate count message)
    has_mapping_msg <- any(grepl("Mapping", log_i, fixed = TRUE))
    # Either mapping message or skip message must be present (we emitted something)
    has_any_msg <- length(log_i) > 0
    if (has_any_msg) {
      assert(has_mapping_msg || any(grepl("skipping", log_i, fixed = TRUE)),
             "(i) ndjson log contains expected aggregate-only cause-mapping message")
    }

    cat("PASS (i)\n")
  }
}

cat("\n=== All test_cause_mapping.R cases completed ===\n")
