#!/usr/bin/env Rscript
# tests/regression/test_regression_csmf.R
#
# Regression test: compare calibrated CSMF from each algorithm's worker result
# against the committed reference baselines in reference_csmf_baselines.json.
#
# Usage (Mac dev box, after running scripts/smoke/run_all_samples.sh):
#   Rscript tests/regression/test_regression_csmf.R
#
# Exits 0 if all (algorithm, cause) pairs are within tolerance.
# Exits 1 if any pair exceeds tolerance, printing a per-cause delta table.
#
# Design refs:
#   - DESIGN.md §9 test strategy
#   - ROADMAP.md Phase 1 success criterion #5
#   - 01-07-PLAN.md Task 2 acceptance criteria

# ---------------------------------------------------------------------------
# Helper: simple test reporter
# ---------------------------------------------------------------------------
PASSED <- 0L
FAILED <- 0L
FAIL_DETAILS <- character(0)

test_ok <- function(label) {
  cat(sprintf("  [PASS] %s\n", label))
  PASSED <<- PASSED + 1L
}

test_fail <- function(label, detail = NULL) {
  cat(sprintf("  [FAIL] %s\n", label))
  if (!is.null(detail)) cat(sprintf("         %s\n", detail))
  FAILED <<- FAILED + 1L
  FAIL_DETAILS <<- c(FAIL_DETAILS, paste0(label, if (!is.null(detail)) paste0(": ", detail) else ""))
}

section <- function(title) {
  cat(sprintf("\n=== %s ===\n", title))
}

# ---------------------------------------------------------------------------
# Locate reference files relative to this script's directory
# ---------------------------------------------------------------------------
argv_full <- commandArgs(trailingOnly = FALSE)
file_flag  <- "--file="
script_idx <- grep(file_flag, argv_full)

if (length(script_idx) > 0L) {
  script_path <- sub(file_flag, "", argv_full[[script_idx[[1L]]]])
  script_dir  <- dirname(normalizePath(script_path, mustWork = FALSE))
} else {
  # Fallback: assume running from project root
  script_dir <- file.path(getwd(), "tests", "regression")
}

project_root <- normalizePath(file.path(script_dir, "..", ".."), mustWork = FALSE)

BASELINE_FILE  <- file.path(script_dir, "reference_csmf_baselines.json")
TMP_DIR        <- file.path(project_root, "tmp")

# ---------------------------------------------------------------------------
# Step 1: Load and validate baseline JSON
# ---------------------------------------------------------------------------
section("1. Load Baseline File")

if (!requireNamespace("jsonlite", quietly = TRUE)) {
  stop("jsonlite is required. Install with: install.packages('jsonlite')")
}

if (!file.exists(BASELINE_FILE)) {
  stop(sprintf("Baseline file not found: %s\nRun scripts/smoke/run_all_samples.sh first, then populate the baseline.", BASELINE_FILE))
}

baseline <- jsonlite::fromJSON(BASELINE_FILE, simplifyVector = FALSE)

# Validate required top-level keys
required_keys <- c("tolerance_absolute", "settings", "source", "baselines")
for (k in required_keys) {
  if (!k %in% names(baseline)) {
    stop(sprintf("Baseline JSON missing required key: '%s'", k))
  }
}

cat(sprintf("  Baseline file: %s\n", BASELINE_FILE))
cat(sprintf("  Source: %s\n", baseline$source))
cat(sprintf("  Tolerance: %.3f absolute\n", baseline$tolerance_absolute))
cat(sprintf("  Settings: nMCMC=%d, nBurn=%d, nThin=%d, age_group=%s, country=%s\n",
    baseline$settings$nMCMC,
    baseline$settings$nBurn,
    baseline$settings$nThin %||% 1L,
    baseline$settings$age_group,
    baseline$settings$country))

# Check for stub (unpopulated baseline)
for (algo in names(baseline$baselines)) {
  if ("_STUB" %in% names(baseline$baselines[[algo]])) {
    stop(sprintf(
      "Baseline for '%s' is a STUB — not yet populated.\n  Run scripts/smoke/run_all_samples.sh first, then update reference_csmf_baselines.json with actual values.",
      algo
    ))
  }
}

test_ok("Baseline JSON loaded and validated")
test_ok(sprintf("Baselines present for algorithms: %s", paste(names(baseline$baselines), collapse = ", ")))

TOLERANCE <- as.numeric(baseline$tolerance_absolute)

# ---------------------------------------------------------------------------
# Step 2: Run per-algorithm regression for each algorithm in the baseline
# ---------------------------------------------------------------------------
ALGOS <- names(baseline$baselines)

ALL_ALGO_DELTAS <- list()

for (algo in ALGOS) {
  section(sprintf("2. Regression: %s", algo))

  result_file <- file.path(TMP_DIR, paste0(algo, "-out"), "result.json")
  if (!file.exists(result_file)) {
    test_fail(sprintf("%s: result.json exists", algo),
              sprintf("Not found at: %s\n         Run scripts/smoke/run_all_samples.sh first.", result_file))
    next
  }

  # Load worker result
  worker_result <- tryCatch(
    jsonlite::fromJSON(result_file, simplifyVector = FALSE),
    error = function(e) {
      test_fail(sprintf("%s: result.json is valid JSON", algo), e$message)
      NULL
    }
  )
  if (is.null(worker_result)) next

  test_ok(sprintf("%s: result.json loaded", algo))

  # Validate required fields
  if (is.null(worker_result$calibrated_csmf)) {
    test_fail(sprintf("%s: result.json has calibrated_csmf field", algo))
    next
  }
  test_ok(sprintf("%s: calibrated_csmf field present", algo))

  # Extract CSMF vectors
  baseline_csmf <- baseline$baselines[[algo]]
  worker_csmf   <- worker_result$calibrated_csmf

  # Determine causes to compare (intersection of baseline + worker)
  baseline_causes <- setdiff(names(baseline_csmf), c("_STUB", "_note"))
  worker_causes   <- names(worker_csmf)
  common_causes   <- intersect(baseline_causes, worker_causes)

  if (length(common_causes) == 0) {
    test_fail(sprintf("%s: cause names overlap between baseline and worker", algo),
              sprintf("Baseline causes: %s\nWorker causes: %s",
                      paste(baseline_causes, collapse = ", "),
                      paste(worker_causes, collapse = ", ")))
    next
  }

  missing_in_worker   <- setdiff(baseline_causes, worker_causes)
  missing_in_baseline <- setdiff(worker_causes, baseline_causes)

  if (length(missing_in_worker) > 0) {
    test_fail(sprintf("%s: all baseline causes present in worker output", algo),
              sprintf("Missing in worker: %s", paste(missing_in_worker, collapse = ", ")))
  } else {
    test_ok(sprintf("%s: all baseline causes present in worker output", algo))
  }

  if (length(missing_in_baseline) > 0) {
    cat(sprintf("  [INFO] %s: worker has %d extra causes not in baseline (harmless): %s\n",
                algo, length(missing_in_baseline),
                paste(missing_in_baseline, collapse = ", ")))
  }

  # ---------------------------------------------------------------------------
  # Per-cause delta table
  # ---------------------------------------------------------------------------
  cat(sprintf("\n  Delta table for %s (tolerance: %.3f):\n", algo, TOLERANCE))
  cat(sprintf("  %-30s  %8s  %8s  %8s  %6s\n",
              "Cause", "Baseline", "Worker", "Delta", "Status"))
  cat(sprintf("  %s\n", strrep("-", 72)))

  ALGO_PASS <- TRUE
  algo_deltas <- list()

  for (cause in common_causes) {
    bval <- as.numeric(baseline_csmf[[cause]])
    wval <- as.numeric(worker_csmf[[cause]])
    delta <- abs(wval - bval)
    status <- if (delta <= TOLERANCE) "OK" else "FAIL"
    if (status == "FAIL") ALGO_PASS <- FALSE

    cat(sprintf("  %-30s  %8.4f  %8.4f  %8.4f  %6s\n", cause, bval, wval, delta, status))
    algo_deltas[[cause]] <- list(baseline = bval, worker = wval, delta = delta, pass = (status == "OK"))
  }

  ALL_ALGO_DELTAS[[algo]] <- algo_deltas

  if (ALGO_PASS) {
    test_ok(sprintf("%s: ALL %d causes within %.3f tolerance", algo, length(common_causes), TOLERANCE))
  } else {
    failing_causes <- names(algo_deltas)[sapply(algo_deltas, function(x) !x$pass)]
    test_fail(sprintf("%s: %d cause(s) EXCEED tolerance %.3f",
                      algo, length(failing_causes), TOLERANCE),
              paste0("Failing: ", paste(failing_causes, collapse = ", ")))
  }

  # Extra check: worker CSMF sums to ~1 (sanity)
  csmf_sum <- sum(sapply(worker_csmf, as.numeric))
  if (abs(csmf_sum - 1.0) < 0.01) {
    test_ok(sprintf("%s: calibrated CSMF sums to 1 (sum = %.4f)", algo, csmf_sum))
  } else {
    test_fail(sprintf("%s: calibrated CSMF sums to 1", algo),
              sprintf("Got sum = %.4f (expected ~1.0)", csmf_sum))
  }

  # Check worker n_records matches expected 1190
  if (!is.null(worker_result$n_records) && as.integer(worker_result$n_records) == 1190L) {
    test_ok(sprintf("%s: n_records = 1190", algo))
  } else {
    cat(sprintf("  [INFO] %s: n_records = %s (expected 1190 for neonate sample)\n",
                algo, worker_result$n_records))
  }
}

# ---------------------------------------------------------------------------
# Step 3: Summary
# ---------------------------------------------------------------------------
section("3. Final Summary")

cat(sprintf("\n  Tests passed: %d\n", PASSED))
cat(sprintf("  Tests failed: %d\n", FAILED))

if (FAILED == 0L) {
  cat("\n  RESULT: REGRESSION PASSED\n")
  cat("  Phase 1 ROADMAP success criterion #5 SATISFIED\n")
  cat("  (calibrated CSMF matches reference within 0.05 absolute per broad cause)\n\n")
  quit(status = 0L)
} else {
  cat("\n  RESULT: REGRESSION FAILED\n")
  cat("\n  Failing checks:\n")
  for (detail in FAIL_DETAILS) {
    cat(sprintf("    - %s\n", detail))
  }
  cat("\n  Next steps (from DESIGN.md §9 + 01-07-PLAN.md Task 2):\n")
  cat("    a) Accept wider tolerance (document why, update baseline_json tolerance field)\n")
  cat("    b) Investigate worker pipeline divergence (check cause-mapping or matrix handling)\n")
  cat("    c) Re-capture baseline with worker values IF reference pipeline is the drift source\n\n")
  quit(status = 1L)
}

# ---------------------------------------------------------------------------
# Utility: null-coalescing operator (R < 4.4 does not have native %||%)
# ---------------------------------------------------------------------------
`%||%` <- function(x, y) if (is.null(x)) y else x
