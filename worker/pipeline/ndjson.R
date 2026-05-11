# worker/pipeline/ndjson.R
# ndjson event emitter: stdout + log.ndjson
#
# Exported API (DESIGN.md §3.6.1):
#   ndjson_open(out_dir)  -> emitter environment
#   ndjson_emit(emitter, type, phase, message)
#   ndjson_close(emitter)
#   iso8601_now()         -> character ISO-8601 UTC timestamp
#
# NOTE: This file is the Plan 02 deliverable.  Plan 03 (cause_mapping.R) sources
# it at test time.  The implementation here is the canonical version; do not
# duplicate it in other files.
#
# Field schema is FROZEN (DESIGN.md §3.6.1):
#   type      : "progress" | "done" | "error" | "warn"
#   phase     : one of the defined phase strings
#   message   : human-readable English string
#   timestamp : ISO-8601 UTC with Z suffix

iso8601_now <- function() {
  format(Sys.time(), format = "%Y-%m-%dT%H:%M:%SZ", tz = "UTC")
}

# Open a log file in out_dir and return an emitter environment.
# If out_dir is NULL or "", the emitter writes only to stdout.
ndjson_open <- function(out_dir = NULL) {
  env <- new.env(parent = emptyenv())
  env$log_con <- NULL
  if (!is.null(out_dir) && nzchar(out_dir)) {
    log_path <- file.path(out_dir, "log.ndjson")
    env$log_con <- file(log_path, open = "a", encoding = "UTF-8")
  }
  env
}

# Emit one ndjson event.
# emitter: environment from ndjson_open(), or NULL (stdout only)
# type, phase, message: character scalars
ndjson_emit <- function(emitter, type, phase, message) {
  ts <- iso8601_now()
  # Build JSON manually to avoid jsonlite dependency at this layer
  line <- paste0(
    '{"type":', jsonlite::toJSON(type, auto_unbox = TRUE),
    ',"phase":', jsonlite::toJSON(phase, auto_unbox = TRUE),
    ',"message":', jsonlite::toJSON(message, auto_unbox = TRUE),
    ',"timestamp":', jsonlite::toJSON(ts, auto_unbox = TRUE),
    '}'
  )
  writeLines(line, con = stdout())
  flush(stdout())
  if (!is.null(emitter) && !is.null(emitter$log_con)) {
    writeLines(line, con = emitter$log_con)
    flush(emitter$log_con)
  }
  invisible(line)
}

# Close the log file handle.
ndjson_close <- function(emitter) {
  if (!is.null(emitter) && !is.null(emitter$log_con)) {
    close(emitter$log_con)
    emitter$log_con <- NULL
  }
  invisible(NULL)
}
