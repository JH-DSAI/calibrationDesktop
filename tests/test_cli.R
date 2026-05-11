#!/usr/bin/env Rscript
# tests/test_cli.R
# Unit tests for CLI parsing, job-schema validation, and MCMC parameter validation.
#
# Intentionally uses base R only (stopifnot + expect helper) to avoid
# any testthat / testhat dependency — keeps the private library minimal.
#
# Exit 0 on all assertions passing; exit 1 on first failure.

# ---------------------------------------------------------------------------
# Resolve paths relative to this script's directory
# ---------------------------------------------------------------------------
argv_full  <- commandArgs(trailingOnly = FALSE)
file_flag  <- "--file="
script_idx <- grep(file_flag, argv_full)

if (length(script_idx) > 0L) {
  script_path <- sub(file_flag, "", argv_full[[script_idx[[1L]]]])
  script_dir  <- dirname(normalizePath(script_path, mustWork = FALSE))
} else {
  # Tests invoked interactively
  script_dir <- tryCatch(
    dirname(normalizePath(sys.frame(1L)$ofile, mustWork = FALSE)),
    error = function(e) "."
  )
}

worker_dir   <- file.path(script_dir, "..", "worker")
pipeline_dir <- file.path(worker_dir, "pipeline")

source(file.path(pipeline_dir, "cli.R"))
source(file.path(pipeline_dir, "job_schema.R"))

# ---------------------------------------------------------------------------
# Minimal test helpers
# ---------------------------------------------------------------------------
.test_count <- 0L
.fail_count <- 0L

expect <- function(condition, description) {
  .test_count <<- .test_count + 1L
  if (!isTRUE(condition)) {
    .fail_count <<- .fail_count + 1L
    cat(paste0("FAIL [", .test_count, "]: ", description, "\n"))
  } else {
    cat(paste0("PASS [", .test_count, "]: ", description, "\n"))
  }
}

# ---------------------------------------------------------------------------
# Test utilities
# ---------------------------------------------------------------------------

# Build a minimal valid job list (all required fields present)
make_valid_job <- function(overrides = list(), tmp_csv = NULL) {
  if (is.null(tmp_csv)) {
    tmp_csv <- tempfile(fileext = ".csv")
    writeLines(c("ID,cause", "001,pneumonia"), con = tmp_csv)
    on.exit(unlink(tmp_csv), add = TRUE)
  }
  job <- list(
    input = list(
      csv_path     = tmp_csv,
      id_column    = "ID",
      cause_column = "cause"
    ),
    params = list(
      algorithm    = "EAVA",
      age_group    = "neonate",
      country      = "Bangladesh",
      missmat_type = "prior",
      nMCMC        = 5000L,
      nBurn        = 2000L,
      nThin        = 1L
    ),
    output_dir = tempdir()
  )
  # Apply overrides: path notation "input$csv_path" not supported;
  # callers pass nested list modifications directly.
  for (nm in names(overrides)) {
    job[[nm]] <- overrides[[nm]]
  }
  job
}

# ---------------------------------------------------------------------------
# Tests: frozen_error()
# ---------------------------------------------------------------------------

expect(
  frozen_error("nburn_ge_nmcmc") == "Burn-in must be smaller than total MCMC iterations.",
  "frozen_error: nburn_ge_nmcmc returns exact DESIGN.md §5 wording"
)

expect(
  frozen_error("nthin_lt_1") == "Thinning interval must be at least 1.",
  "frozen_error: nthin_lt_1 returns exact DESIGN.md §5 wording"
)

expect(
  frozen_error("unsupported_algorithm") == "Please select InterVA, InSilicoVA, or EAVA.",
  "frozen_error: unsupported_algorithm returns exact DESIGN.md §5 wording"
)

expect(
  frozen_error("empty_id_row", n = 42) == "Row 42 has an empty ID.",
  "frozen_error: empty_id_row substitutes row number correctly"
)

expect(
  frozen_error("missing_id_column") == "CSV must contain an ID column.",
  "frozen_error: missing_id_column returns exact wording"
)

expect(
  frozen_error("r_crash") == "The R worker stopped before producing results. Export diagnostics for details.",
  "frozen_error: r_crash returns exact wording"
)

# ---------------------------------------------------------------------------
# Tests: parse_cli_args()
# ---------------------------------------------------------------------------

# Valid args
result <- parse_cli_args(c("--job", "/path/to/job.json", "--out", "/path/to/out"))
expect(
  result$job_path == "/path/to/job.json",
  "parse_cli_args: parses --job correctly"
)
expect(
  result$out_dir == "/path/to/out",
  "parse_cli_args: parses --out correctly"
)

# Missing --job
err <- tryCatch(parse_cli_args(c("--out", "/x")), error = function(e) conditionMessage(e))
expect(
  grepl("--job", err),
  "parse_cli_args: missing --job produces error mentioning --job"
)

# Missing --out
err <- tryCatch(parse_cli_args(c("--job", "/x")), error = function(e) conditionMessage(e))
expect(
  grepl("--out", err),
  "parse_cli_args: missing --out produces error mentioning --out"
)

# Unknown flag
err <- tryCatch(parse_cli_args(c("--job", "/x", "--out", "/y", "--unknown", "z")),
                error = function(e) conditionMessage(e))
expect(
  grepl("Unknown flag", err) && grepl("--unknown", err),
  "parse_cli_args: unknown flag produces error mentioning the flag"
)

# Positional arg
err <- tryCatch(parse_cli_args(c("--job", "/x", "--out", "/y", "extra")),
                error = function(e) conditionMessage(e))
expect(
  grepl("Unexpected positional", err),
  "parse_cli_args: positional arg produces error"
)

# Empty args
err <- tryCatch(parse_cli_args(character(0L)), error = function(e) conditionMessage(e))
expect(
  grepl("--job", err),
  "parse_cli_args: empty args produces error mentioning --job"
)

# ---------------------------------------------------------------------------
# Tests: validate_job() — success case with uppercase algorithm (D-04)
# ---------------------------------------------------------------------------

tmp_csv <- tempfile(fileext = ".csv")
writeLines(c("ID,cause", "001,pneumonia"), con = tmp_csv)

job_upper_algo <- make_valid_job(tmp_csv = tmp_csv)
# Override algorithm to uppercase "EAVA" to test D-04 normalization
job_upper_algo$params$algorithm <- "EAVA"

res <- validate_job(job_upper_algo)
expect(
  isTRUE(res$ok),
  "validate_job: valid job with algorithm='EAVA' returns ok=TRUE"
)
expect(
  !is.null(res$normalized) && res$normalized$params$algorithm == "eava",
  "validate_job: algorithm 'EAVA' normalized to lowercase 'eava' per D-04"
)

unlink(tmp_csv)

# ---------------------------------------------------------------------------
# Tests: validate_job() — missing input$csv_path
# ---------------------------------------------------------------------------

job_no_csv <- make_valid_job()
job_no_csv$input$csv_path <- NULL

res_no_csv <- validate_job(job_no_csv)
expect(
  !isTRUE(res_no_csv$ok),
  "validate_job: missing csv_path returns ok=FALSE"
)
expect(
  any(grepl("csv_path", res_no_csv$errors)),
  "validate_job: error vector contains 'csv_path' when csv_path is missing"
)

# ---------------------------------------------------------------------------
# Tests: validate_job() — unsupported algorithm
# ---------------------------------------------------------------------------

tmp_csv2 <- tempfile(fileext = ".csv")
writeLines(c("ID,cause", "001,pneumonia"), con = tmp_csv2)

job_bad_algo <- make_valid_job(tmp_csv = tmp_csv2)
job_bad_algo$params$algorithm <- "vasa"

res_bad_algo <- validate_job(job_bad_algo)
expect(
  !isTRUE(res_bad_algo$ok),
  "validate_job: algorithm='vasa' returns ok=FALSE"
)
expect(
  "Please select InterVA, InSilicoVA, or EAVA." %in% res_bad_algo$errors,
  "validate_job: unsupported algorithm error is EXACT frozen wording from DESIGN.md §5"
)

unlink(tmp_csv2)

# ---------------------------------------------------------------------------
# Tests: validate_job() — nBurn >= nMCMC (WORK-07)
# ---------------------------------------------------------------------------

tmp_csv3 <- tempfile(fileext = ".csv")
writeLines(c("ID,cause", "001,pneumonia"), con = tmp_csv3)

job_burn <- make_valid_job(tmp_csv = tmp_csv3)
job_burn$params$nBurn <- 5000L
job_burn$params$nMCMC <- 5000L

res_burn <- validate_job(job_burn)
expect(
  !isTRUE(res_burn$ok),
  "validate_job: nBurn=nMCMC=5000 returns ok=FALSE"
)
expect(
  "Burn-in must be smaller than total MCMC iterations." %in% res_burn$errors,
  "validate_job: nBurn>=nMCMC error is EXACT frozen wording from DESIGN.md §5"
)

unlink(tmp_csv3)

# ---------------------------------------------------------------------------
# Tests: validate_job() — nThin < 1 (WORK-07)
# ---------------------------------------------------------------------------

tmp_csv4 <- tempfile(fileext = ".csv")
writeLines(c("ID,cause", "001,pneumonia"), con = tmp_csv4)

job_thin <- make_valid_job(tmp_csv = tmp_csv4)
job_thin$params$nThin <- 0L

res_thin <- validate_job(job_thin)
expect(
  !isTRUE(res_thin$ok),
  "validate_job: nThin=0 returns ok=FALSE"
)
expect(
  "Thinning interval must be at least 1." %in% res_thin$errors,
  "validate_job: nThin<1 error is EXACT frozen wording from DESIGN.md §5"
)

unlink(tmp_csv4)

# ---------------------------------------------------------------------------
# Tests: validate_job() — multi-violation aggregation (algorithm + nBurn + nThin)
# ---------------------------------------------------------------------------

tmp_csv5 <- tempfile(fileext = ".csv")
writeLines(c("ID,cause", "001,pneumonia"), con = tmp_csv5)

job_multi <- make_valid_job(tmp_csv = tmp_csv5)
job_multi$params$algorithm <- "X"     # bad algorithm
job_multi$params$nBurn     <- 5000L   # nBurn == nMCMC
job_multi$params$nMCMC     <- 5000L
job_multi$params$nThin     <- 0L      # bad nThin

res_multi <- validate_job(job_multi)
expect(
  !isTRUE(res_multi$ok),
  "validate_job: multiple violations returns ok=FALSE"
)
expect(
  length(res_multi$errors) >= 3L,
  "validate_job: multi-violation job produces >= 3 error messages (aggregation, not fail-fast)"
)
expect(
  "Please select InterVA, InSilicoVA, or EAVA." %in% res_multi$errors,
  "validate_job: multi-violation includes unsupported_algorithm error"
)
expect(
  "Burn-in must be smaller than total MCMC iterations." %in% res_multi$errors,
  "validate_job: multi-violation includes nburn_ge_nmcmc error"
)
expect(
  "Thinning interval must be at least 1." %in% res_multi$errors,
  "validate_job: multi-violation includes nthin_lt_1 error"
)

unlink(tmp_csv5)

# ---------------------------------------------------------------------------
# Tests: echo_job_to_outdir() — round-trip via read_job_json
# ---------------------------------------------------------------------------

tmp_csv6 <- tempfile(fileext = ".csv")
writeLines(c("ID,cause", "001,pneumonia"), con = tmp_csv6)

job_rt <- make_valid_job(tmp_csv = tmp_csv6)
job_rt$params$algorithm <- "EAVA"

res_rt <- validate_job(job_rt)
expect(isTRUE(res_rt$ok), "validate_job: valid job for round-trip test returns ok=TRUE")

tmp_out_dir <- tempfile()
echo_job_to_outdir(res_rt$normalized, tmp_out_dir)

expect(
  file.exists(file.path(tmp_out_dir, "job.json")),
  "echo_job_to_outdir: job.json file created in output directory"
)

job_rt_read <- read_job_json(file.path(tmp_out_dir, "job.json"))
expect(
  job_rt_read$params$algorithm == "eava",
  "round-trip: algorithm still lowercase 'eava' after write/read"
)
expect(
  job_rt_read$params$nMCMC == 5000L,
  "round-trip: nMCMC preserved as scalar (auto_unbox = TRUE)"
)
expect(
  job_rt_read$input$csv_path == tmp_csv6,
  "round-trip: input$csv_path preserved after write/read"
)

unlink(tmp_out_dir, recursive = TRUE)
unlink(tmp_csv6)

# ---------------------------------------------------------------------------
# Summary
# ---------------------------------------------------------------------------
cat(paste0("\nResults: ", .test_count - .fail_count, "/", .test_count, " passed\n"))

if (.fail_count > 0L) {
  quit(save = "no", status = 1L, runLast = FALSE)
} else {
  cat("All tests passed.\n")
  quit(save = "no", status = 0L, runLast = FALSE)
}
