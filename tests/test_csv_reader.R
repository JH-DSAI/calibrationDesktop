#!/usr/bin/env Rscript
# tests/test_csv_reader.R
# Unit tests for csv_reader — cause1 rename, error aggregation, frozen wording,
# privacy contract, real sample fixtures.
# Plain Rscript test harness (no testthat dependency).

# ---------------------------------------------------------------------------
# Repo root detection
# ---------------------------------------------------------------------------
args_all <- commandArgs(trailingOnly = FALSE)
file_arg <- grep("--file=", args_all, value = TRUE)
if (length(file_arg) > 0L) {
  script_path <- sub("--file=", "", file_arg[1L])
  repo_root   <- normalizePath(file.path(dirname(script_path), ".."),
                               mustWork = FALSE)
} else {
  repo_root <- normalizePath(getwd(), mustWork = FALSE)
}

source(file.path(repo_root, "worker", "pipeline", "csv_reader.R"))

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

write_temp_csv <- function(content) {
  f <- tempfile(fileext = ".csv")
  writeLines(content, f)
  f
}

# ---------------------------------------------------------------------------
# Test: cause1 rename
# CSV with columns ID, cause1 → read_input_csv returns df with column "cause"
# (and NOT "cause1").  ndjson emit log shows the "Normalized..." message.
# ---------------------------------------------------------------------------
csv_cause1 <- write_temp_csv(c(
  "ID,cause1",
  "001,Pneumonia",
  "002,Sepsis"
))
log_file_c1 <- tempfile(fileext = ".ndjson")
emitter_c1  <- ndjson_open(log_file_c1)
tmp_out     <- tempfile(); sink(tmp_out)
df_c1 <- read_input_csv(csv_cause1, emitter = emitter_c1)
sink()
ndjson_close(emitter_c1)

expect("cause"  %in%  names(df_c1), "cause1 rename: result has 'cause' column")
expect("cause1" %not_in% names(df_c1), "cause1 rename: result does NOT have 'cause1' column")

log_lines_c1 <- readLines(log_file_c1)
normalized_msg_found <- any(grepl("Normalized cause1", log_lines_c1))
expect(normalized_msg_found, "cause1 rename: ndjson log contains 'Normalized cause1' message")

# ---------------------------------------------------------------------------
# Test: already cause — no rename, no normalize message
# ---------------------------------------------------------------------------
csv_cause <- write_temp_csv(c(
  "ID,cause",
  "001,Pneumonia",
  "002,Sepsis"
))
log_file_c <- tempfile(fileext = ".ndjson")
emitter_c  <- ndjson_open(log_file_c)
tmp_out2   <- tempfile(); sink(tmp_out2)
df_c <- read_input_csv(csv_cause, emitter = emitter_c)
sink()
ndjson_close(emitter_c)

expect("cause"  %in%  names(df_c), "already cause: 'cause' column present")
expect("cause1" %not_in% names(df_c), "already cause: 'cause1' not present")

log_lines_c <- readLines(log_file_c)
no_rename_msg <- !any(grepl("Normalized cause1", log_lines_c))
expect(no_rename_msg, "already cause: no 'Normalized' message in log")

# ---------------------------------------------------------------------------
# Test: missing ID column → frozen error "CSV must contain an ID column."
# ---------------------------------------------------------------------------
df_no_id <- data.frame(cause = c("Pneumonia", "Sepsis"), stringsAsFactors = FALSE)
res_no_id <- validate_csv_input(df_no_id)
expect(!res_no_id$ok, "missing ID column: ok=FALSE")
expect(
  "CSV must contain an ID column." %in% res_no_id$errors,
  "missing ID column: exact frozen wording present"
)

# ---------------------------------------------------------------------------
# Test: missing cause column → frozen error "Calibration input must..."
# ---------------------------------------------------------------------------
df_no_cause <- data.frame(ID = c("001", "002"), stringsAsFactors = FALSE)
res_no_cause <- validate_csv_input(df_no_cause)
expect(!res_no_cause$ok, "missing cause column: ok=FALSE")
expect(
  "Calibration input must contain a cause or cause1 column." %in% res_no_cause$errors,
  "missing cause column: exact frozen wording present"
)

# ---------------------------------------------------------------------------
# Test: 3 empty IDs at rows 2, 5, 7 — aggregated, NOT fail-fast
# ---------------------------------------------------------------------------
ids <- c("001", "",    "003", "004", NA,   "006", "",   "008", "009", "010")
df_empty_ids <- data.frame(
  ID    = ids,
  cause = paste0("cause_", seq_along(ids)),
  stringsAsFactors = FALSE
)
res_empty <- validate_csv_input(df_empty_ids)
expect(!res_empty$ok, "3 empty IDs: ok=FALSE")
expect("Row 2 has an empty ID." %in% res_empty$errors, "empty ID row 2: exact frozen wording")
expect("Row 5 has an empty ID." %in% res_empty$errors, "empty ID row 5: exact frozen wording")
expect("Row 7 has an empty ID." %in% res_empty$errors, "empty ID row 7: exact frozen wording")
expect(
  sum(grepl("has an empty ID", res_empty$errors)) == 3L,
  "3 empty IDs: exactly 3 frozen error strings (aggregated)"
)

# ---------------------------------------------------------------------------
# Test: multi-violation — ID empty on rows 2 and 4 → 2 distinct frozen errors
# ---------------------------------------------------------------------------
ids2 <- c("001", "",    "003", "",    "005")
df_multi <- data.frame(
  ID    = ids2,
  cause = paste0("c_", seq_along(ids2)),
  stringsAsFactors = FALSE
)
res_multi <- validate_csv_input(df_multi)
expect(!res_multi$ok, "multi-violation: ok=FALSE")
expect("Row 2 has an empty ID." %in% res_multi$errors, "multi-violation: row 2 error")
expect("Row 4 has an empty ID." %in% res_multi$errors, "multi-violation: row 4 error")
expect(
  sum(grepl("has an empty ID", res_multi$errors)) == 2L,
  "multi-violation: exactly 2 empty-ID errors aggregated (not fail-fast)"
)

# ---------------------------------------------------------------------------
# Test: real sample — sample_eava_neonate.csv → validate returns ok=TRUE
# ---------------------------------------------------------------------------
eava_path <- file.path(repo_root, "resources", "samples", "sample_eava_neonate.csv")
if (file.exists(eava_path)) {
  tmp_eava <- tempfile(); sink(tmp_eava)
  df_eava  <- read_input_csv(eava_path)
  sink()
  res_eava <- validate_csv_input(df_eava)
  expect(res_eava$ok,           "eava sample: validate returns ok=TRUE")
  expect(length(res_eava$errors) == 0L, "eava sample: no validation errors")
} else {
  cat("[SKIP] sample_eava_neonate.csv not found\n")
}

# ---------------------------------------------------------------------------
# Test: real sample — sample_interva_neonate.csv → validate returns ok=TRUE
# ---------------------------------------------------------------------------
interva_path <- file.path(repo_root, "resources", "samples", "sample_interva_neonate.csv")
if (file.exists(interva_path)) {
  tmp_interva <- tempfile(); sink(tmp_interva)
  df_interva  <- read_input_csv(interva_path)
  sink()
  res_interva <- validate_csv_input(df_interva)
  expect(res_interva$ok,           "interva sample: validate returns ok=TRUE")
  expect(length(res_interva$errors) == 0L, "interva sample: no validation errors")
} else {
  cat("[SKIP] sample_interva_neonate.csv not found\n")
}

# ---------------------------------------------------------------------------
# Test: privacy — log.ndjson for eava sample MUST NOT contain row-specific
#       cause names (Pneumonia, Birth asphyxia, Prematurity, Sepsis, Intrapartum)
# ---------------------------------------------------------------------------
if (file.exists(eava_path)) {
  log_priv <- tempfile(fileext = ".ndjson")
  emitter_priv <- ndjson_open(log_priv)
  tmp_priv <- tempfile(); sink(tmp_priv)
  df_priv <- read_input_csv(eava_path, emitter = emitter_priv)
  sink()
  ndjson_close(emitter_priv)

  log_content <- paste(readLines(log_priv), collapse = "\n")
  # These specific cause name strings must NOT appear in the log file
  private_strings <- c("Pneumonia", "Birth asphyxia", "Prematurity",
                       "Sepsis", "Intrapartum", "Unspecified")
  any_private_found <- any(sapply(private_strings, function(s) {
    grepl(s, log_content, fixed = TRUE)
  }))
  expect(!any_private_found,
         "privacy: log.ndjson contains NO row-specific cause names (JOB-07)")
} else {
  cat("[SKIP] privacy test — sample_eava_neonate.csv not found\n")
}

# ---------------------------------------------------------------------------
# Test: valid data.frame passes with ok=TRUE, errors=character(0)
# ---------------------------------------------------------------------------
df_valid <- data.frame(
  ID    = c("001", "002", "003"),
  cause = c("Pneumonia", "Sepsis", "Other"),
  stringsAsFactors = FALSE
)
res_valid <- validate_csv_input(df_valid)
expect(res_valid$ok,                      "valid df: ok=TRUE")
expect(length(res_valid$errors) == 0L,    "valid df: errors is empty character vector")

# ---------------------------------------------------------------------------
# Test: validate_csv_input emits exactly one csv-validation ndjson event
# ---------------------------------------------------------------------------
df_vev <- data.frame(ID = "001", cause = "Pneumonia", stringsAsFactors = FALSE)
log_vev <- tempfile(fileext = ".ndjson")
emitter_vev <- ndjson_open(log_vev)
tmp_vev <- tempfile(); sink(tmp_vev)
validate_csv_input(df_vev, emitter = emitter_vev)
sink()
ndjson_close(emitter_vev)

vev_lines    <- readLines(log_vev)
vev_events   <- Filter(function(l) {
  p <- tryCatch(jsonlite::fromJSON(l, simplifyVector = FALSE), error = function(e) NULL)
  !is.null(p) && identical(p$phase, "csv-validation")
}, vev_lines)
expect(length(vev_events) == 1L,
       "validate_csv_input emits exactly 1 csv-validation ndjson event")

# ---------------------------------------------------------------------------
# Summary
# ---------------------------------------------------------------------------
total <- pass_count + fail_count
cat("\n--- test_csv_reader.R:", pass_count, "passed,", fail_count, "failed ---\n")
if (fail_count > 0L) quit(save = "no", status = 1L)
