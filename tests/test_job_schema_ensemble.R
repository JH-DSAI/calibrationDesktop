# tests/test_job_schema_ensemble.R
# Unit tests for validate_job() ensemble branch + single-algorithm regression.
# Covers 8 behaviour tests (D-12, D-17, D-19 testing scope).
#
# Usage: Rscript tests/test_job_schema_ensemble.R   (from repo root)
# Exit:  0 on all-pass; 1 on any failure

# ---------------------------------------------------------------------------
# Setup
# ---------------------------------------------------------------------------
suppressPackageStartupMessages(library(jsonlite))

# Source helpers relative to repo root (run from repo root per verify command)
source("worker/pipeline/cli.R")
source("worker/pipeline/job_schema.R")

pass_count <- 0L
fail_count <- 0L

pass_test <- function(name) {
  cat(paste0("[PASS] ", name, "\n"))
  pass_count <<- pass_count + 1L
}

fail_test <- function(name, msg) {
  cat(paste0("[FAIL] ", name, ": ", msg, "\n"), file = stderr())
  fail_count <<- fail_count + 1L
}

# Real local sample CSV paths used for file-exists checks in hand-built jobs
EAVA_PATH       <- normalizePath(file.path(getwd(), "resources/samples/sample_eava_neonate.csv"))
INSILICOVA_PATH <- normalizePath(file.path(getwd(), "resources/samples/sample_insilicova_neonate.csv"))
INTERVA_PATH    <- normalizePath(file.path(getwd(), "resources/samples/sample_interva_neonate.csv"))

# Build a hand-crafted valid ensemble job for a given algorithm set.
# csv_paths: named list (if NULL, auto-fills from the three local paths).
make_ensemble_job <- function(algorithms, csv_paths = NULL, output_dir = "/tmp/test-ensemble-out") {
  if (is.null(csv_paths)) {
    defaults <- list(
      eava       = EAVA_PATH,
      insilicova = INSILICOVA_PATH,
      interva    = INTERVA_PATH
    )
    csv_paths <- defaults[algorithms]
  }
  list(
    input = list(
      csv_path     = csv_paths,
      id_column    = "ID",
      cause_column = "cause"
    ),
    params = list(
      algorithm    = algorithms,
      age_group    = "neonate",
      country      = "Mozambique",
      missmat_type = "prior",
      nMCMC        = 2000L,
      nBurn        = 1000L,
      nThin        = 1L
    ),
    output_dir = output_dir
  )
}

# ---------------------------------------------------------------------------
# Test 1: frozen_error("ensemble_needs_two_algos") returns verbatim DESIGN.md §8.2 wording
# ---------------------------------------------------------------------------
tryCatch({
  msg <- frozen_error("ensemble_needs_two_algos")
  stopifnot(msg == "Ensemble calibration requires at least two algorithms.")
  pass_test("frozen_error(ensemble_needs_two_algos) returns verbatim DESIGN.md §8.2 wording")
}, error = function(e) {
  fail_test("frozen_error(ensemble_needs_two_algos)", conditionMessage(e))
})

# ---------------------------------------------------------------------------
# Test 2: frozen_error("ensemble_needs_one_file_per_algo") returns verbatim DESIGN.md §8.2 wording
# ---------------------------------------------------------------------------
tryCatch({
  msg <- frozen_error("ensemble_needs_one_file_per_algo")
  stopifnot(msg == "Ensemble mode requires one file per algorithm.")
  pass_test("frozen_error(ensemble_needs_one_file_per_algo) returns verbatim DESIGN.md §8.2 wording")
}, error = function(e) {
  fail_test("frozen_error(ensemble_needs_one_file_per_algo)", conditionMessage(e))
})

# ---------------------------------------------------------------------------
# Test 3: validate_job(fromJSON("sample-job-ensemble-2.json")) ok=TRUE, sorted algorithm
# Fixture uses Windows VM paths; patch csv_path to local files for the file-exists check.
# ---------------------------------------------------------------------------
tryCatch({
  fixture_path <- file.path(getwd(),
    "resources/samples/sample-jobs/sample-job-ensemble-2.json")
  job <- fromJSON(fixture_path, simplifyVector = TRUE,
                  simplifyDataFrame = FALSE, simplifyMatrix = FALSE)
  job$input$csv_path <- list(eava = EAVA_PATH, insilicova = INSILICOVA_PATH)
  r <- validate_job(job)
  stopifnot(isTRUE(r$ok))
  stopifnot(identical(r$normalized$params$algorithm, c("eava", "insilicova")))
  stopifnot(identical(names(r$normalized$input$csv_path), c("eava", "insilicova")))
  pass_test("validate_job(sample-job-ensemble-2.json) ok=TRUE; algorithm sorted alphabetically; csv_path names aligned")
}, error = function(e) {
  fail_test("validate_job(sample-job-ensemble-2.json)", conditionMessage(e))
})

# ---------------------------------------------------------------------------
# Test 4: validate_job(fromJSON("sample-job-ensemble-3.json")) ok=TRUE, all three
# ---------------------------------------------------------------------------
tryCatch({
  fixture_path <- file.path(getwd(),
    "resources/samples/sample-jobs/sample-job-ensemble-3.json")
  job <- fromJSON(fixture_path, simplifyVector = TRUE,
                  simplifyDataFrame = FALSE, simplifyMatrix = FALSE)
  job$input$csv_path <- list(eava = EAVA_PATH, insilicova = INSILICOVA_PATH, interva = INTERVA_PATH)
  r <- validate_job(job)
  stopifnot(isTRUE(r$ok))
  stopifnot(identical(r$normalized$params$algorithm, c("eava", "insilicova", "interva")))
  stopifnot(identical(names(r$normalized$input$csv_path), c("eava", "insilicova", "interva")))
  pass_test("validate_job(sample-job-ensemble-3.json) ok=TRUE; all three algorithms aligned 1:1")
}, error = function(e) {
  fail_test("validate_job(sample-job-ensemble-3.json)", conditionMessage(e))
})

# ---------------------------------------------------------------------------
# Test 5: ensemble-shaped job (csv_path is list) with only 1 algorithm
# Detection: csv_path being a list signals ensemble intent even when algorithm
# length == 1 — triggers ensemble_needs_two_algos guard (D-12, D-17).
# ---------------------------------------------------------------------------
tryCatch({
  job5 <- list(
    input = list(
      csv_path = list(eava = EAVA_PATH),  # list shape = ensemble intent
      id_column = "ID",
      cause_column = "cause"
    ),
    params = list(
      algorithm    = c("eava"),  # only 1 algorithm — guard fires
      age_group    = "neonate",
      country      = "Mozambique",
      missmat_type = "prior",
      nMCMC        = 2000L,
      nBurn        = 1000L,
      nThin        = 1L
    ),
    output_dir = "/tmp/test-out"
  )
  r <- validate_job(job5)
  stopifnot(isTRUE(!r$ok))
  stopifnot(any(r$errors == "Ensemble calibration requires at least two algorithms."))
  pass_test("ensemble job with 1 algorithm returns ok=FALSE with ensemble_needs_two_algos message")
}, error = function(e) {
  fail_test("ensemble 1-algorithm guard", conditionMessage(e))
})

# ---------------------------------------------------------------------------
# Test 6: ensemble job with 2 algorithms but csv_path missing one file entry
# ---------------------------------------------------------------------------
tryCatch({
  job6 <- make_ensemble_job(
    algorithms = c("eava", "insilicova"),
    csv_paths  = list(eava = EAVA_PATH)  # missing insilicova entry
  )
  r <- validate_job(job6)
  stopifnot(isTRUE(!r$ok))
  stopifnot(any(r$errors == "Ensemble mode requires one file per algorithm."))
  pass_test("ensemble job with missing csv_path entry returns ok=FALSE with ensemble_needs_one_file_per_algo message")
}, error = function(e) {
  fail_test("ensemble missing file entry guard", conditionMessage(e))
})

# ---------------------------------------------------------------------------
# Test 7: ensemble job with duplicate algorithms c("eava","eava")
# ---------------------------------------------------------------------------
tryCatch({
  job7 <- list(
    input = list(
      csv_path = list(eava = EAVA_PATH, insilicova = INSILICOVA_PATH),
      id_column = "ID",
      cause_column = "cause"
    ),
    params = list(
      algorithm    = c("eava", "eava"),  # duplicates
      age_group    = "neonate",
      country      = "Mozambique",
      missmat_type = "prior",
      nMCMC        = 2000L,
      nBurn        = 1000L,
      nThin        = 1L
    ),
    output_dir = "/tmp/test-out"
  )
  r <- validate_job(job7)
  stopifnot(isTRUE(!r$ok))
  stopifnot(any(grepl("must not contain duplicates", r$errors)))
  pass_test("ensemble job with duplicate algorithms returns ok=FALSE with duplicates message")
}, error = function(e) {
  fail_test("ensemble duplicate algorithm guard", conditionMessage(e))
})

# ---------------------------------------------------------------------------
# Test 8: single-algorithm regression — Phase 1 shape preserved byte-for-byte
# ---------------------------------------------------------------------------
tryCatch({
  job8 <- list(
    input = list(
      csv_path     = EAVA_PATH,
      id_column    = "ID",
      cause_column = "cause"
    ),
    params = list(
      algorithm    = "eava",
      age_group    = "neonate",
      country      = "Mozambique",
      missmat_type = "prior",
      nMCMC        = 2000L,
      nBurn        = 1000L,
      nThin        = 1L
    ),
    output_dir = "/tmp/test-out"
  )
  r <- validate_job(job8)
  stopifnot(isTRUE(r$ok))
  stopifnot(is.character(r$normalized$params$algorithm))
  stopifnot(length(r$normalized$params$algorithm) == 1L)
  stopifnot(r$normalized$params$algorithm == "eava")
  stopifnot(is.character(r$normalized$input$csv_path))  # single string, not list
  pass_test("single-algorithm Phase 1 shape preserved: ok=TRUE, algorithm length==1, csv_path is character")
}, error = function(e) {
  fail_test("single-algorithm regression", conditionMessage(e))
})

# ---------------------------------------------------------------------------
# Final summary
# ---------------------------------------------------------------------------
total <- pass_count + fail_count
cat(sprintf("\n%s\n", strrep("-", 50)))
if (fail_count == 0L) {
  cat(sprintf("OK: %d/%d tests passed.\n", pass_count, total))
  quit(save = "no", status = 0L)
} else {
  cat(sprintf("FAILED: %d/%d tests passed, %d failed.\n", pass_count, total, fail_count),
      file = stderr())
  quit(save = "no", status = 1L)
}
