# worker/pipeline/ndjson.R
# ndjson event emitter — FROZEN schema per DESIGN.md §3.6.1
# Schema: exactly 4 fields: type, phase, message, timestamp (no extras)
# Privacy: message content-filtering is CALLER responsibility (JOB-07 / DESIGN.md §6)

# Allowlists (single source of truth — Phase 2's TypeScript discriminated union must match these)
NDJSON_VALID_TYPES  <- c("progress", "done", "error", "warn")
NDJSON_VALID_PHASES <- c("data-prep", "csv-validation", "cause-mapping", "stan-compile", "stan-load", "vacalibration", "post-processing", "done")

#' Return current UTC time as ISO-8601 string with Z suffix.
#'
#' Matches the DESIGN.md §3.6.1 timestamp format exactly:
#' "2026-05-08T10:00:00Z"
#'
#' NEVER uses local time — always UTC with Z suffix.
iso8601_now <- function() {
  format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC")
}

#' Open a log file for appending and return an emitter object.
#'
#' @param log_path Path to the log.ndjson file, or NULL for stdout-only.
#'   If the parent directory does not exist, it is created recursively.
#' @return An opaque emitter list: list(con=<connection or NULL>, path=<log_path>)
ndjson_open <- function(log_path) {
  if (is.null(log_path)) {
    return(list(con = NULL, path = NULL))
  }
  parent <- dirname(log_path)
  if (!dir.exists(parent)) {
    dir.create(parent, recursive = TRUE, showWarnings = FALSE)
  }
  con <- file(log_path, open = "at", encoding = "UTF-8")
  list(con = con, path = log_path)
}

#' Emit one ndjson event to stdout AND the log file (if open).
#'
#' @param emitter   Object returned by ndjson_open().
#' @param type      One of "progress", "done", "error", "warn".
#' @param phase     One of the NDJSON_VALID_PHASES values.
#' @param message   Human-readable English string (aggregate counts only — JOB-07).
#' @param algorithm Optional character(1) — when non-NULL and nzchar(), adds an
#'   `algorithm` sibling key to the emitted JSON event (D-09, Phase 4 ensemble).
#'   When NULL (the default), the field is ABSENT from the emitted line, preserving
#'   the exact Phase 1 4-key schema for all single-algorithm callers.
#'   Allowed values: "eava", "insilicova", "interva" (Phase 4 allowlist).
#'   Phase 1 callers pass no value — the field is absent (forward-compatible per D-09).
#'
#' Writes one JSON line to stdout via writeLines()+flush() so Phase 2 sees
#' streaming output, not a buffered dump (DESIGN.md §3.6.1 contract).
#' If emitter$con is non-NULL, also writes to the log file.
#' NEVER writes to stderr (stderr is reserved for fatal exit messages per Plan 01).
ndjson_emit <- function(emitter, type, phase, message, algorithm = NULL) {
  # Validate type and phase against fixed allowlists (T-02-02 mitigation)
  if (!type %in% NDJSON_VALID_TYPES) {
    stop(paste0("ndjson_emit: invalid type '", type,
                "'. Must be one of: ", paste(NDJSON_VALID_TYPES, collapse = ", ")))
  }
  if (!phase %in% NDJSON_VALID_PHASES) {
    stop(paste0("ndjson_emit: invalid phase '", phase,
                "'. Must be one of: ", paste(NDJSON_VALID_PHASES, collapse = ", ")))
  }

  # Build the event — 4 keys in canonical order (DESIGN.md §3.6.1); an optional
  # 5th key `algorithm` is added for Phase 4 per-algorithm cause-mapping events
  # (D-09). The field is absent when algorithm is NULL (Phase 1 shape preserved).
  event <- list(
    type      = type,
    phase     = phase,
    message   = message,
    timestamp = iso8601_now()
  )
  if (!is.null(algorithm) && is.character(algorithm) && length(algorithm) == 1L && nzchar(algorithm)) {
    event[["algorithm"]] <- algorithm
  }

  # Serialize — auto_unbox=TRUE so scalars appear as strings, not arrays
  # (Phase 2's TypeScript parser depends on scalar serialization — DESIGN.md §3.6.1)
  line <- jsonlite::toJSON(event, auto_unbox = TRUE)

  # Write to stdout for streaming progress (Phase 2's job manager tees this)
  writeLines(line, con = stdout())
  flush(stdout())

  # Write to log file if one is open
  if (!is.null(emitter$con)) {
    writeLines(line, con = emitter$con)
    flush(emitter$con)
  }

  invisible(NULL)
}

#' Close the log file connection.
#'
#' Safe to call on a NULL-con emitter (stdout-only mode used by tests).
ndjson_close <- function(emitter) {
  if (!is.null(emitter$con)) {
    close(emitter$con)
  }
  invisible(NULL)
}
