#!/usr/bin/env Rscript
# tests/test_ndjson.R
# Unit tests for ndjson emitter — schema fidelity, ISO-8601 timestamps, privacy.
# Plain Rscript test harness (no testthat dependency).

# ---------------------------------------------------------------------------
# Repo root detection: works whether invoked as `Rscript tests/test_ndjson.R`
# (from repo root) or with an absolute path.
# ---------------------------------------------------------------------------
args_all  <- commandArgs(trailingOnly = FALSE)
file_arg  <- grep("--file=", args_all, value = TRUE)
if (length(file_arg) > 0L) {
  # Derive repo root from the --file= argument (absolute or relative path)
  script_path <- sub("--file=", "", file_arg[1L])
  repo_root   <- normalizePath(file.path(dirname(script_path), ".."),
                               mustWork = FALSE)
} else {
  # Fallback: assume tests/ is a subdirectory of the current working directory
  repo_root <- normalizePath(getwd(), mustWork = FALSE)
}

source(file.path(repo_root, "worker", "pipeline", "ndjson.R"))

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
pass_count <- 0L
fail_count <- 0L

expect <- function(condition, label) {
  if (isTRUE(condition)) {
    cat("[PASS]", label, "\n")
    pass_count <<- pass_count + 1L
  } else {
    cat("[FAIL]", label, "\n")
    fail_count <<- fail_count + 1L
  }
}

# ---------------------------------------------------------------------------
# Test 1: iso8601_now() returns a correctly formatted UTC timestamp
# ---------------------------------------------------------------------------
ts <- iso8601_now()
expect(
  grepl("^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z$", ts),
  "iso8601_now() matches YYYY-MM-DDTHH:MM:SSZ pattern"
)

# ---------------------------------------------------------------------------
# Test 2: ndjson_emit produces exactly one JSON line on stdout
# ---------------------------------------------------------------------------
stdout_file <- tempfile(fileext = ".ndjson")
sink(stdout_file)
null_emitter <- ndjson_open(NULL)
ndjson_emit(null_emitter, type = "progress", phase = "data-prep",
            message = "Reading CSV...")
sink()

lines <- readLines(stdout_file)
expect(length(lines) == 1L, "ndjson_emit produces exactly 1 line on stdout")

# ---------------------------------------------------------------------------
# Test 3: Emitted JSON has EXACTLY 4 keys: type, phase, message, timestamp
# ---------------------------------------------------------------------------
parsed <- jsonlite::fromJSON(lines[1], simplifyVector = FALSE)
expect(
  identical(sort(names(parsed)), sort(c("type", "phase", "message", "timestamp"))),
  "Emitted JSON has exactly the 4 required keys"
)
expect(
  length(names(parsed)) == 4L,
  "Emitted JSON has no extra keys (exactly 4, not more)"
)

# ---------------------------------------------------------------------------
# Test 4: Values round-trip correctly
# ---------------------------------------------------------------------------
expect(parsed$type    == "progress",   "type field round-trips as 'progress'")
expect(parsed$phase   == "data-prep",  "phase field round-trips as 'data-prep'")
expect(parsed$message == "Reading CSV...", "message field round-trips correctly")
expect(grepl("^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z$", parsed$timestamp),
       "timestamp field is ISO-8601 UTC")

# ---------------------------------------------------------------------------
# Test 5: ndjson_emit with invalid type signals an error
# ---------------------------------------------------------------------------
caught_bad_type <- tryCatch({
  null_emitter2 <- ndjson_open(NULL)
  tmp_sink <- tempfile()
  sink(tmp_sink)
  ndjson_emit(null_emitter2, type = "bogus", phase = "data-prep", message = "x")
  sink()
  FALSE
}, error = function(e) {
  if (sink.number() > 0L) sink()
  TRUE
})
expect(caught_bad_type, "ndjson_emit with type='bogus' signals an error")

# ---------------------------------------------------------------------------
# Test 6: ndjson_emit with invalid phase signals an error
# ---------------------------------------------------------------------------
caught_bad_phase <- tryCatch({
  null_emitter3 <- ndjson_open(NULL)
  tmp_sink <- tempfile()
  sink(tmp_sink)
  ndjson_emit(null_emitter3, type = "progress", phase = "hallucinated", message = "x")
  sink()
  FALSE
}, error = function(e) {
  if (sink.number() > 0L) sink()
  TRUE
})
expect(caught_bad_phase, "ndjson_emit with phase='hallucinated' signals an error")

# ---------------------------------------------------------------------------
# Test 7: ndjson_open + multiple emit + ndjson_close produces N lines in file
# ---------------------------------------------------------------------------
log_file <- tempfile(fileext = ".ndjson")
emitter  <- ndjson_open(log_file)

# Redirect stdout to suppress streaming output during file-write test
stdout_sink <- tempfile()
sink(stdout_sink)
ndjson_emit(emitter, "progress", "data-prep",       "msg1")
ndjson_emit(emitter, "progress", "csv-validation",  "msg2")
ndjson_emit(emitter, "done",     "done",             "msg3")
sink()

ndjson_close(emitter)

file_lines <- readLines(log_file)
expect(length(file_lines) == 3L, "Log file has exactly 3 lines after 3 emits")

# Each line must parse as valid JSON with 4 keys
all_valid <- all(sapply(file_lines, function(l) {
  p <- tryCatch(jsonlite::fromJSON(l, simplifyVector = FALSE),
                error = function(e) NULL)
  !is.null(p) && length(names(p)) == 4L
}))
expect(all_valid, "Every line in log file parses as valid 4-key JSON")

# ---------------------------------------------------------------------------
# Test 8: When emitter$con is non-NULL, the SAME JSON line appears on
#         stdout AND in the file (content equality — dual-sink behavior)
# ---------------------------------------------------------------------------
log_file2    <- tempfile(fileext = ".ndjson")
emitter2     <- ndjson_open(log_file2)
stdout_file2 <- tempfile()
sink(stdout_file2)
ndjson_emit(emitter2, "warn", "cause-mapping", "test dual-sink")
sink()
ndjson_close(emitter2)

stdout_line2 <- readLines(stdout_file2)
file_line2   <- readLines(log_file2)
expect(
  length(stdout_line2) == 1L && length(file_line2) == 1L &&
    stdout_line2[1] == file_line2[1],
  "Dual-sink: stdout line and file line are identical"
)

# ---------------------------------------------------------------------------
# Test 9: ndjson_close is safe on a NULL-con emitter (stdout-only mode)
# ---------------------------------------------------------------------------
null_emitter4 <- ndjson_open(NULL)
closed_ok <- tryCatch({
  ndjson_close(null_emitter4)
  TRUE
}, error = function(e) FALSE)
expect(closed_ok, "ndjson_close on NULL-con emitter does not error")

# ---------------------------------------------------------------------------
# Test 10: All 8 valid phase values emit without error
# ---------------------------------------------------------------------------
valid_phases <- c("data-prep", "csv-validation", "cause-mapping",
                  "stan-compile", "stan-load", "vacalibration",
                  "post-processing", "done")
all_phases_ok <- all(sapply(valid_phases, function(ph) {
  tryCatch({
    ne      <- ndjson_open(NULL)
    tmp_out <- tempfile()
    sink(tmp_out)
    ndjson_emit(ne, "progress", ph, "phase test")
    sink()
    TRUE
  }, error = function(e) {
    if (sink.number() > 0L) sink()
    FALSE
  })
}))
expect(all_phases_ok, "All 8 valid phase values emit without error")

# ---------------------------------------------------------------------------
# Summary
# ---------------------------------------------------------------------------
total <- pass_count + fail_count
cat("\n--- test_ndjson.R:", pass_count, "passed,", fail_count, "failed ---\n")
if (fail_count > 0L) quit(save = "no", status = 1L)
