#!/usr/bin/env Rscript
# tests/test_ensemble_outputs.R
# Unit tests for the ensemble branch of outputs.R (Phase 4, WORK-05 / 04-02-PLAN).
#
# Tests 1-6 cover:
#   Test 1 — single-mode regression: build_result_object preserves Phase 1 shape
#   Test 2 — ensemble: build_result_object populates ensemble fields
#   Test 3 — top-level CSMF: ensemble rows extracted from "ensemble" label slice
#   Test 4 — files map: ensemble result_obj$files has misclass_<algo> keys
#   Test 5 — write_misclass_csv ensemble: writes N per-algo files
#   Test 6 — write_summary_csv ensemble: algorithm column + correct row ordering
#
# ALL tests use hand-built synthetic fixtures — NO live vacalibration() call.
# Run:  Rscript tests/test_ensemble_outputs.R
#       from repo root; exits 0 on all-pass, 1 on any failure.

suppressPackageStartupMessages({
  library(jsonlite)
})

# Source helpers (relative to repo root)
source("worker/pipeline/cli.R")
source("worker/pipeline/ndjson.R")
source("worker/pipeline/outputs.R")

pass_count <- 0L
total      <- 6L

pass <- function(name) {
  pass_count <<- pass_count + 1L
  cat(sprintf("[PASS] %s\n", name))
}

fail <- function(name, msg) {
  cat(sprintf("[FAIL] %s: %s\n", name, msg))
  quit(save = "no", status = 1L)
}

# ---------------------------------------------------------------------------
# Shared synthetic fixtures
# ---------------------------------------------------------------------------

# Broad causes (k=3 for compact tests)
BROAD_CAUSES <- c("pneumonia", "sepsis", "other")

# CHAMPS causes (m=5 rows in misclass matrix)
CHAMPS_CAUSES <- c("sepsis_meningitis_inf", "pneumonia", "other", "prematurity", "congenital")

# VA causes (3 columns in misclass matrix — match broad causes for simplicity)
VA_CAUSES <- BROAD_CAUSES

# ---------------------------------------------------------------------------
# Single-mode synthetic fixture
# ---------------------------------------------------------------------------
make_single_result <- function() {
  # pcalib_postsumm: 3D array [algo, stat, cause]
  # Single mode: 1 algo label = "eava"
  pcs <- array(
    data     = runif(1 * 3 * 3, 0.1, 0.9),
    dim      = c(1L, 3L, 3L),
    dimnames = list(
      c("eava"),
      c("postmean", "lowcredI", "upcredI"),
      BROAD_CAUSES
    )
  )
  # Row-normalize so they roughly sum to 1 (postmean slice)
  pcs[1, "postmean", ] <- c(0.3, 0.5, 0.2)
  pcs[1, "lowcredI", ] <- c(0.2, 0.4, 0.1)
  pcs[1, "upcredI",  ] <- c(0.4, 0.6, 0.3)

  # p_uncalib: 2D matrix [algo, cause]
  pu <- matrix(
    data     = c(0.35, 0.45, 0.20),
    nrow     = 1L,
    ncol     = 3L,
    dimnames = list(c("eava"), BROAD_CAUSES)
  )

  # Mmat_input: 3D array [algo, champs_cause, va_cause] — dim [1,5,3]
  mm <- array(
    data     = runif(1 * 5 * 3, 0.1, 0.9),
    dim      = c(1L, 5L, 3L),
    dimnames = list(c("eava"), CHAMPS_CAUSES, VA_CAUSES)
  )
  # Row-normalize each slice
  for (i in seq_len(dim(mm)[1])) {
    for (r in seq_len(dim(mm)[2])) {
      rs <- sum(mm[i, r, ])
      if (rs > 0) mm[i, r, ] <- mm[i, r, ] / rs
    }
  }

  list(
    pcalib_postsumm = pcs,
    p_uncalib       = pu,
    Mmat_input      = mm
  )
}

make_single_pipeline_result <- function() {
  vr  <- make_single_result()
  job <- list(
    params = list(
      algorithm    = "eava",
      age_group    = "neonate",
      country      = "Mozambique",
      missmat_type = "prior",
      nMCMC        = 2000L,
      nBurn        = 1000L,
      nThin        = 1L
    ),
    input      = list(csv_path = "/fake/input.csv", id_column = "ID", cause_column = "cause"),
    output_dir = "/fake/out"
  )
  cm <- list(
    broad_matrix  = matrix(0, nrow = 10L, ncol = 3L),
    display_names = list(pneumonia = "Pneumonia", sepsis = "Sepsis", other = "Other"),
    cause_order   = BROAD_CAUSES
  )
  list(
    vacalibration_result = vr,
    cause_meta           = cm,
    n_records            = 100L,
    job                  = job
  )
}

# ---------------------------------------------------------------------------
# Ensemble synthetic fixture
# ---------------------------------------------------------------------------
ALGOS <- c("eava", "insilicova", "interva")

make_ensemble_result <- function() {
  # pcalib_postsumm: 3D array [label, stat, cause]
  # labels = algos + "ensemble" row
  labels <- c(ALGOS, "ensemble")
  pcs <- array(
    data     = 0,
    dim      = c(4L, 3L, 3L),
    dimnames = list(labels, c("postmean", "lowcredI", "upcredI"), BROAD_CAUSES)
  )
  # Ensemble row
  pcs["ensemble", "postmean", ] <- c(0.33, 0.44, 0.23)
  pcs["ensemble", "lowcredI", ] <- c(0.25, 0.36, 0.15)
  pcs["ensemble", "upcredI",  ] <- c(0.41, 0.52, 0.31)
  # Per-algo rows
  pcs["eava",       "postmean", ] <- c(0.30, 0.50, 0.20)
  pcs["eava",       "lowcredI", ] <- c(0.20, 0.40, 0.10)
  pcs["eava",       "upcredI",  ] <- c(0.40, 0.60, 0.30)
  pcs["insilicova", "postmean", ] <- c(0.35, 0.42, 0.23)
  pcs["insilicova", "lowcredI", ] <- c(0.27, 0.34, 0.15)
  pcs["insilicova", "upcredI",  ] <- c(0.43, 0.50, 0.31)
  pcs["interva",    "postmean", ] <- c(0.34, 0.40, 0.26)
  pcs["interva",    "lowcredI", ] <- c(0.26, 0.32, 0.18)
  pcs["interva",    "upcredI",  ] <- c(0.42, 0.48, 0.34)

  # p_uncalib: 2D matrix [label, cause]
  pu <- matrix(
    data     = 0,
    nrow     = 4L,
    ncol     = 3L,
    dimnames = list(labels, BROAD_CAUSES)
  )
  pu["ensemble",   ] <- c(0.34, 0.43, 0.23)
  pu["eava",       ] <- c(0.35, 0.45, 0.20)
  pu["insilicova", ] <- c(0.33, 0.44, 0.23)
  pu["interva",    ] <- c(0.34, 0.40, 0.26)

  # Mmat_input: 3D array [algo, champs_cause, va_cause] — dim [3,5,3]
  mm <- array(
    data     = runif(3 * 5 * 3, 0.1, 0.9),
    dim      = c(3L, 5L, 3L),
    dimnames = list(ALGOS, CHAMPS_CAUSES, VA_CAUSES)
  )
  for (i in seq_len(dim(mm)[1])) {
    for (r in seq_len(dim(mm)[2])) {
      rs <- sum(mm[i, r, ])
      if (rs > 0) mm[i, r, ] <- mm[i, r, ] / rs
    }
  }

  list(
    pcalib_postsumm = pcs,
    p_uncalib       = pu,
    Mmat_input      = mm
  )
}

make_ensemble_pipeline_result <- function() {
  vr  <- make_ensemble_result()
  job <- list(
    params = list(
      algorithm    = ALGOS,
      age_group    = "neonate",
      country      = "Mozambique",
      missmat_type = "prior",
      nMCMC        = 2000L,
      nBurn        = 1000L,
      nThin        = 1L
    ),
    input      = list(
      csv_path     = list(eava = "/fake/eava.csv", insilicova = "/fake/isv.csv", interva = "/fake/itv.csv"),
      id_column    = "ID",
      cause_column = "cause"
    ),
    output_dir = "/fake/out"
  )
  cause_metas <- list()
  for (algo in ALGOS) {
    cause_metas[[algo]] <- list(
      broad_matrix  = matrix(0, nrow = 10L, ncol = 3L),
      display_names = list(pneumonia = "Pneumonia", sepsis = "Sepsis", other = "Other"),
      cause_order   = BROAD_CAUSES
    )
  }
  list(
    vacalibration_result = vr,
    cause_metas          = cause_metas,
    cause_order_union    = BROAD_CAUSES,
    display_names_union  = list(pneumonia = "Pneumonia", sepsis = "Sepsis", other = "Other"),
    n_records            = 300L,
    n_records_per_algo   = c(eava = 100L, insilicova = 100L, interva = 100L),
    job                  = job,
    ensemble             = TRUE
  )
}

# ---------------------------------------------------------------------------
# Test 1: single-mode regression
# ---------------------------------------------------------------------------
tryCatch({
  pr  <- make_single_pipeline_result()
  ro  <- build_result_object(pr)

  stopifnot(
    identical(ro$ensemble, FALSE),
    is.null(ro$per_algorithm),
    is.character(unclass(ro$algorithm)),   # I()-wrapped; unclass gives the raw vector
    length(unclass(ro$algorithm)) == 1L,
    unclass(ro$algorithm)[1] == "eava",
    !is.null(ro$misclassification_matrix),
    "eava" %in% names(ro$misclassification_matrix),
    # Files map: single mode uses "misclass_matrix.csv" (no suffix)
    !is.null(ro$files[["misclass_eava"]]),
    ro$files[["misclass_eava"]] == "misclass_matrix.csv"
  )
  pass("single-mode regression: build_result_object returns Phase 1 shape")
}, error = function(e) {
  fail("single-mode regression: build_result_object returns Phase 1 shape", conditionMessage(e))
})

# ---------------------------------------------------------------------------
# Test 2: ensemble build_result_object populates all ensemble fields
# ---------------------------------------------------------------------------
tryCatch({
  pr <- make_ensemble_pipeline_result()
  ro <- build_result_object(pr)

  stopifnot(
    identical(ro$ensemble, TRUE),
    is.character(unclass(ro$algorithm)),
    length(unclass(ro$algorithm)) == 3L,
    all(unclass(ro$algorithm) == ALGOS),
    # per_algorithm must have 3 entries
    !is.null(ro$per_algorithm),
    length(ro$per_algorithm) == 3L,
    all(ALGOS %in% names(ro$per_algorithm)),
    # Each per_algorithm entry has the 4 required fields
    all(c("uncalibrated_csmf", "calibrated_csmf", "calibrated_ci_lower", "calibrated_ci_upper")
        %in% names(ro$per_algorithm[["eava"]])),
    # misclassification_matrix has 3 entries
    !is.null(ro$misclassification_matrix),
    length(ro$misclassification_matrix) == 3L,
    all(ALGOS %in% names(ro$misclassification_matrix))
  )
  pass("ensemble: build_result_object populates ensemble shape with per_algorithm and misclassification_matrix")
}, error = function(e) {
  fail("ensemble: build_result_object populates ensemble shape with per_algorithm and misclassification_matrix", conditionMessage(e))
})

# ---------------------------------------------------------------------------
# Test 3: top-level CSMF values come from "ensemble" slice
# ---------------------------------------------------------------------------
tryCatch({
  pr <- make_ensemble_pipeline_result()
  ro <- build_result_object(pr)

  vr <- pr$vacalibration_result

  # Expected values from the "ensemble" row of the fixture
  expected_uncal_pneumonia  <- round(vr$p_uncalib["ensemble", "pneumonia"], 4)
  expected_calib_pneumonia  <- round(vr$pcalib_postsumm["ensemble", "postmean", "pneumonia"], 4)
  expected_lower_pneumonia  <- round(vr$pcalib_postsumm["ensemble", "lowcredI", "pneumonia"], 4)
  expected_upper_pneumonia  <- round(vr$pcalib_postsumm["ensemble", "upcredI",  "pneumonia"], 4)

  stopifnot(
    abs(ro$uncalibrated_csmf[["pneumonia"]]   - expected_uncal_pneumonia)  < 1e-8,
    abs(ro$calibrated_csmf[["pneumonia"]]     - expected_calib_pneumonia)  < 1e-8,
    abs(ro$calibrated_ci_lower[["pneumonia"]] - expected_lower_pneumonia)  < 1e-8,
    abs(ro$calibrated_ci_upper[["pneumonia"]] - expected_upper_pneumonia)  < 1e-8
  )

  # Verify that per_algorithm for "eava" uses the "eava" slice, NOT ensemble
  expected_eava_calib_pneumonia <- round(vr$pcalib_postsumm["eava", "postmean", "pneumonia"], 4)
  stopifnot(
    abs(ro$per_algorithm[["eava"]]$calibrated_csmf[["pneumonia"]] - expected_eava_calib_pneumonia) < 1e-8
  )

  pass("ensemble top-level CSMF: extracted from 'ensemble' label slice, per_algorithm uses per-algo slice")
}, error = function(e) {
  fail("ensemble top-level CSMF: extracted from 'ensemble' label slice, per_algorithm uses per-algo slice", conditionMessage(e))
})

# ---------------------------------------------------------------------------
# Test 4: files map has misclass_<algo> keys for ensemble
# ---------------------------------------------------------------------------
tryCatch({
  pr <- make_ensemble_pipeline_result()
  ro <- build_result_object(pr)

  expected_keys <- c("summary", "plot", "misclass_eava", "misclass_insilicova", "misclass_interva")

  stopifnot(
    all(expected_keys %in% names(ro$files)),
    ro$files[["summary"]] == "calibration_summary.csv",
    ro$files[["plot"]]    == "calibration_plot.pdf",
    ro$files[["misclass_eava"]]       == "misclass_matrix_eava.csv",
    ro$files[["misclass_insilicova"]] == "misclass_matrix_insilicova.csv",
    ro$files[["misclass_interva"]]    == "misclass_matrix_interva.csv"
  )
  pass("ensemble files map: has summary, plot, and misclass_<algo> keys with correct filenames")
}, error = function(e) {
  fail("ensemble files map: has summary, plot, and misclass_<algo> keys with correct filenames", conditionMessage(e))
})

# ---------------------------------------------------------------------------
# Test 5: write_misclass_csv ensemble writes N per-algo files
# ---------------------------------------------------------------------------
tryCatch({
  out_dir <- tempfile(pattern = "test_ensemble_misclass_")
  dir.create(out_dir)

  pr <- make_ensemble_pipeline_result()
  ro <- build_result_object(pr)

  write_misclass_csv(ro, out_dir, NULL)

  expected_files <- paste0("misclass_matrix_", ALGOS, ".csv")
  for (f in expected_files) {
    fpath <- file.path(out_dir, f)
    stopifnot(file.exists(fpath))
    df <- read.csv(fpath)
    stopifnot("CHAMPS_Cause" %in% colnames(df))
    stopifnot(nrow(df) == length(CHAMPS_CAUSES))
  }

  # Regression: single-mode still writes misclass_matrix.csv (no suffix)
  pr_single <- make_single_pipeline_result()
  ro_single  <- build_result_object(pr_single)
  out_single <- tempfile(pattern = "test_single_misclass_")
  dir.create(out_single)
  write_misclass_csv(ro_single, out_single, NULL)
  stopifnot(file.exists(file.path(out_single, "misclass_matrix.csv")))
  stopifnot(!file.exists(file.path(out_single, "misclass_matrix_eava.csv")))

  pass("write_misclass_csv ensemble: writes 3 per-algo files; single-mode writes misclass_matrix.csv unchanged")
}, error = function(e) {
  fail("write_misclass_csv ensemble: writes 3 per-algo files; single-mode writes misclass_matrix.csv unchanged", conditionMessage(e))
})

# ---------------------------------------------------------------------------
# Test 6: write_summary_csv ensemble adds algorithm column, correct row ordering
# ---------------------------------------------------------------------------
tryCatch({
  out_dir <- tempfile(pattern = "test_ensemble_summary_")
  dir.create(out_dir)

  pr <- make_ensemble_pipeline_result()
  ro <- build_result_object(pr)

  write_summary_csv(ro, out_dir, NULL)

  fpath <- file.path(out_dir, "calibration_summary.csv")
  stopifnot(file.exists(fpath))
  df <- read.csv(fpath, stringsAsFactors = FALSE)

  # 6 columns: algorithm, cause, uncalibrated, calibrated_mean, calibrated_lower, calibrated_upper
  stopifnot(ncol(df) == 6L)
  stopifnot("algorithm" %in% colnames(df))
  stopifnot("cause" %in% colnames(df))

  # Total rows: (N_algos + 1) * k = (3+1) * 3 = 12
  k <- length(BROAD_CAUSES)
  expected_rows <- (length(ALGOS) + 1L) * k
  stopifnot(nrow(df) == expected_rows)

  # First k rows: algorithm == "ensemble"
  stopifnot(all(df$algorithm[seq_len(k)] == "ensemble"))

  # Rows k+1 .. 2k: eava (first alphabetical)
  stopifnot(all(df$algorithm[seq_len(k) + k] == "eava"))

  # Rows 2k+1 .. 3k: insilicova
  stopifnot(all(df$algorithm[seq_len(k) + 2L*k] == "insilicova"))

  # Rows 3k+1 .. 4k: interva
  stopifnot(all(df$algorithm[seq_len(k) + 3L*k] == "interva"))

  # Regression: single-mode summary still has 5 columns, k rows
  pr_single <- make_single_pipeline_result()
  ro_single  <- build_result_object(pr_single)
  out_single <- tempfile(pattern = "test_single_summary_")
  dir.create(out_single)
  write_summary_csv(ro_single, out_single, NULL)
  df_s <- read.csv(file.path(out_single, "calibration_summary.csv"), stringsAsFactors = FALSE)
  stopifnot(ncol(df_s) == 5L)
  stopifnot(nrow(df_s) == k)

  pass("write_summary_csv ensemble: algorithm column added; ensemble-first row order; single-mode 5-column unchanged")
}, error = function(e) {
  fail("write_summary_csv ensemble: algorithm column added; ensemble-first row order; single-mode 5-column unchanged", conditionMessage(e))
})

# ---------------------------------------------------------------------------
# Final summary
# ---------------------------------------------------------------------------
cat(sprintf("\n--------------------------------------------------\nOK: %d/%d tests passed.\n", pass_count, total))
