#!/usr/bin/env Rscript
# tests/test_outputs.R
# Synthetic schema tests for the DESIGN.md §3.7 result.json contract
# + CSV file shapes.  All tests use synthetic fixtures — no MCMC run needed.
#
# Run:  Rscript tests/test_outputs.R
# Exit: 0 all tests pass  |  non-zero on first stopifnot failure

# ---------------------------------------------------------------------------
# Source the module under test
# ---------------------------------------------------------------------------
script_dir   <- dirname(normalizePath(commandArgs(trailingOnly = FALSE) |>
                                        (\(v) sub("--file=", "", v[grep("--file=", v)]))() |>
                                        (\(p) if (length(p) == 0) "." else p)(),
                                      mustWork = FALSE))
outputs_path <- file.path(script_dir, "..", "worker", "pipeline", "outputs.R")
source(outputs_path, local = FALSE)

# ---------------------------------------------------------------------------
# Synthetic fixture helpers
# ---------------------------------------------------------------------------

# Build a synthetic pipeline_result whose structure mirrors the Plan 04
# return value without needing a real vacalibration() call.
make_fake_pipeline_result <- function() {
  # --- fake vacalibration_result ---
  causes    <- c("pneumonia", "other", "prematurity")
  n_causes  <- length(causes)

  # pcalib_postsumm: 3D [label, statistic, cause]
  stats    <- c("postmean", "lowcredI", "upcredI")
  postsumm <- array(
    data     = c(
      # postmean row
      0.40, 0.35, 0.25,
      # lowcredI row
      0.30, 0.25, 0.15,
      # upcredI row
      0.50, 0.45, 0.35
    ),
    dim      = c(1L, 3L, n_causes),
    dimnames = list("eava", stats, causes)
  )

  # p_uncalib: 2D [label, cause]
  p_uncalib <- matrix(
    data     = c(0.33, 0.33, 0.34),
    nrow     = 1L,
    ncol     = n_causes,
    dimnames = list("eava", causes)
  )

  # Mmat_input: 3D [algo, CHAMPS, VA] Dirichlet alphas (rows sum != 1).
  # This matches the field name vacalibration v2.2 actually exports.
  # Earlier test draft used "Mmat.asDirich" — that field never existed in
  # the real package and was the same bug that broke build_result_object.
  mmat_input <- array(
    c(2, 3, 4, 5),
    dim      = c(1L, 2L, 2L),
    dimnames = list("eava",
                    c("CHAMPS_A", "CHAMPS_B"),
                    c("VA_X", "VA_Y"))
  )

  vac_result <- list(
    pcalib_postsumm = postsumm,
    p_uncalib       = p_uncalib,
    Mmat_input      = mmat_input,
    Mmat_study      = NULL
  )

  # --- fake cause_meta ---
  broad_mat <- matrix(
    c(1, 0, 0,
      0, 1, 0,
      0, 0, 1),
    nrow     = 3L,
    ncol     = n_causes,
    dimnames = list(c("ID1", "ID2", "ID3"), causes)
  )
  cause_meta <- list(
    broad_matrix  = broad_mat,
    display_names = list(pneumonia = "Pneumonia", other = "Other", prematurity = "Prematurity"),
    cause_order   = c("pneumonia", "other", "prematurity")
  )

  # --- fake job ---
  job <- list(
    params = list(
      algorithm    = "eava",
      age_group    = "neonate",
      country      = "Mozambique",
      missmat_type = "prior",
      nMCMC        = 5000L,
      nBurn        = 2000L,
      nThin        = 1L
    ),
    output_dir = tempdir(),
    input      = list(csv_path = "fake.csv", id_column = "ID", cause_column = "cause")
  )

  list(
    vacalibration_result = vac_result,
    cause_meta           = cause_meta,
    n_records            = 1190L,
    job                  = job
  )
}

# ---------------------------------------------------------------------------
# Test harness helpers
# ---------------------------------------------------------------------------
TESTS_RUN    <- 0L
TESTS_PASSED <- 0L

run_test <- function(name, expr) {
  TESTS_RUN    <<- TESTS_RUN + 1L
  result <- tryCatch({
    force(expr)
    TRUE
  }, error = function(e) {
    message(sprintf("FAIL [%s]: %s", name, conditionMessage(e)))
    FALSE
  })
  if (isTRUE(result)) {
    message(sprintf("PASS [%s]", name))
    TESTS_PASSED <<- TESTS_PASSED + 1L
  }
  invisible(result)
}

# ---------------------------------------------------------------------------
# Build shared fixture
# ---------------------------------------------------------------------------
fake <- make_fake_pipeline_result()

# ---------------------------------------------------------------------------
# Case (a): schema completeness — all 14 DESIGN.md §3.7 keys present
# ---------------------------------------------------------------------------
run_test("schema completeness", {
  result_obj <- build_result_object(fake)
  expected_keys <- c(
    "n_records", "algorithm", "age_group", "country", "ensemble",
    "uncalibrated_csmf", "calibrated_csmf", "calibrated_ci_lower",
    "calibrated_ci_upper", "per_algorithm", "misclassification_matrix",
    "cause_display_names", "cause_order", "files"
  )
  stopifnot(setequal(names(result_obj), expected_keys))
})

# ---------------------------------------------------------------------------
# Case (b): single-algo invariants — ensemble=FALSE, algorithm length 1, per_algorithm NULL
# ---------------------------------------------------------------------------
run_test("single-algo invariants", {
  result_obj <- build_result_object(fake)
  stopifnot(isFALSE(result_obj$ensemble))
  stopifnot(length(result_obj$algorithm) == 1L)
  stopifnot(is.null(result_obj$per_algorithm))
})

# ---------------------------------------------------------------------------
# Case (c): algorithm is JSON array not scalar
# Verify round-trip: write → fromJSON(simplifyVector=FALSE) → character vector
# ---------------------------------------------------------------------------
run_test("algorithm is JSON array not scalar", {
  result_obj <- build_result_object(fake)
  tmp_dir    <- tempfile("test_outputs_")
  dir.create(tmp_dir, recursive = TRUE, showWarnings = FALSE)
  write_result_json(result_obj, tmp_dir, NULL)

  parsed <- jsonlite::fromJSON(
    file.path(tmp_dir, "result.json"),
    simplifyVector = FALSE
  )
  # algorithm must parse back as a list (JSON array), not a plain character scalar
  stopifnot(is.list(parsed$algorithm))
  stopifnot(length(parsed$algorithm) == 1L)
  stopifnot(parsed$algorithm[[1]] == "eava")
})

# ---------------------------------------------------------------------------
# Case (d): n_records is a JSON scalar, not an array
# ---------------------------------------------------------------------------
run_test("n_records is scalar integer", {
  result_obj <- build_result_object(fake)
  tmp_dir    <- tempfile("test_outputs_")
  dir.create(tmp_dir, recursive = TRUE, showWarnings = FALSE)
  write_result_json(result_obj, tmp_dir, NULL)

  parsed <- jsonlite::fromJSON(
    file.path(tmp_dir, "result.json"),
    simplifyVector = FALSE
  )
  # After fromJSON with simplifyVector=FALSE, a scalar becomes length-1 R object
  stopifnot(!is.list(parsed$n_records))   # not a JSON array
  stopifnot(length(parsed$n_records) == 1L)
  stopifnot(as.integer(parsed$n_records) == 1190L)
})

# ---------------------------------------------------------------------------
# Case (e): normalize_mmat row-sums equal 1 (within 1e-9 tolerance)
# ---------------------------------------------------------------------------
run_test("normalize_mmat row sums to 1", {
  # R fills matrices column-major: matrix(c(2,3,4,5), nrow=2) gives
  # row a: [2, 4] (sum 6)  -> normalised [2/6, 4/6]
  # row b: [3, 5] (sum 8)  -> normalised [3/8, 5/8]
  m   <- matrix(c(2, 3, 4, 5), nrow = 2L,
                dimnames = list(c("a", "b"), c("x", "y")))
  out <- normalize_mmat(m)
  rs  <- rowSums(out)
  stopifnot(all(abs(rs - 1.0) < 1e-9))
  # Verify exact values
  stopifnot(abs(out["a", "x"] - 2/6) < 1e-12)
  stopifnot(abs(out["b", "y"] - 5/8) < 1e-12)
})

# ---------------------------------------------------------------------------
# Case (e-edge): normalize_mmat zero-row guard (row of zeros returns 1/N)
# ---------------------------------------------------------------------------
run_test("normalize_mmat zero-row guard", {
  # R column-major fill: matrix(c(0,0,1,2), nrow=2):
  # row "a": [0, 1]  sum 1 -> [0, 1]
  # row "b": [0, 2]  sum 2 -> [0, 1]
  # To get a truly all-zero row we must construct it explicitly:
  m   <- matrix(0, nrow = 2L, ncol = 2L,
                dimnames = list(c("a", "b"), c("x", "y")))
  m["b", "x"] <- 3
  m["b", "y"] <- 6
  out <- normalize_mmat(m)
  # row "a" has sum 0 — guard replaces divisor with 1, so row stays [0, 0]
  stopifnot(out["a", "x"] == 0)
  stopifnot(out["a", "y"] == 0)
  # row "b" normalises to [3/9, 6/9]
  stopifnot(abs(rowSums(out)["b"] - 1.0) < 1e-9)
})

# ---------------------------------------------------------------------------
# Case (f): summary CSV — exact 5 columns in correct order
# ---------------------------------------------------------------------------
run_test("summary CSV columns", {
  result_obj <- build_result_object(fake)
  tmp_dir    <- tempfile("test_outputs_")
  dir.create(tmp_dir, recursive = TRUE, showWarnings = FALSE)
  write_summary_csv(result_obj, tmp_dir, NULL)

  df <- read.csv(file.path(tmp_dir, "calibration_summary.csv"),
                 stringsAsFactors = FALSE)
  expected_cols <- c("cause", "uncalibrated", "calibrated_mean",
                     "calibrated_lower", "calibrated_upper")
  stopifnot(identical(colnames(df), expected_cols))
  # Row count equals cause_order length
  stopifnot(nrow(df) == length(result_obj$cause_order))
})

# ---------------------------------------------------------------------------
# Case (g): summary CSV row ordering follows cause_order
# ---------------------------------------------------------------------------
run_test("summary CSV row ordering", {
  result_obj <- build_result_object(fake)
  tmp_dir    <- tempfile("test_outputs_")
  dir.create(tmp_dir, recursive = TRUE, showWarnings = FALSE)
  write_summary_csv(result_obj, tmp_dir, NULL)

  df <- read.csv(file.path(tmp_dir, "calibration_summary.csv"),
                 stringsAsFactors = FALSE)
  stopifnot(identical(df$cause, c("pneumonia", "other", "prematurity")))
})

# ---------------------------------------------------------------------------
# Case (h): misclass CSV columns and row-sum invariant
# ---------------------------------------------------------------------------
run_test("misclass CSV columns and row sums", {
  result_obj <- build_result_object(fake)
  tmp_dir    <- tempfile("test_outputs_")
  dir.create(tmp_dir, recursive = TRUE, showWarnings = FALSE)
  write_misclass_csv(result_obj, tmp_dir, NULL)

  df <- read.csv(file.path(tmp_dir, "misclass_matrix.csv"),
                 stringsAsFactors = FALSE)

  # First column must be CHAMPS_Cause
  stopifnot(colnames(df)[1] == "CHAMPS_Cause")

  # Remaining columns must match va_causes (VA_X, VA_Y)
  va_cols <- colnames(df)[-1]
  stopifnot(identical(va_cols, c("VA_X", "VA_Y")))

  # Row count matches CHAMPS cause count
  stopifnot(nrow(df) == 2L)  # CHAMPS_A, CHAMPS_B

  # Each data row sums to 1 (row-normalised)
  for (i in seq_len(nrow(df))) {
    row_sum <- sum(as.numeric(df[i, -1]))
    stopifnot(abs(row_sum - 1.0) < 1e-9)
  }
})

# ---------------------------------------------------------------------------
# Case (i): files map has exact 3 keys with exact filenames
# ---------------------------------------------------------------------------
run_test("files map keys and values", {
  result_obj <- build_result_object(fake)
  f          <- result_obj$files

  stopifnot(setequal(names(f), c("summary", "plot", "misclass_eava")))
  stopifnot(f$summary          == "calibration_summary.csv")
  stopifnot(f$plot             == "calibration_plot.pdf")
  stopifnot(f$misclass_eava    == "misclass_matrix.csv")
})

# ---------------------------------------------------------------------------
# Additional: per_algorithm field is NULL / JSON null
# ---------------------------------------------------------------------------
run_test("per_algorithm is null in JSON", {
  result_obj <- build_result_object(fake)
  tmp_dir    <- tempfile("test_outputs_")
  dir.create(tmp_dir, recursive = TRUE, showWarnings = FALSE)
  write_result_json(result_obj, tmp_dir, NULL)

  json_raw <- readLines(file.path(tmp_dir, "result.json"))
  json_str <- paste(json_raw, collapse = "\n")
  # The per_algorithm key should appear with value null
  stopifnot(grepl('"per_algorithm"\\s*:\\s*null', json_str))
})

# ---------------------------------------------------------------------------
# Additional: ensemble = false (not "false" string or TRUE) in JSON
# ---------------------------------------------------------------------------
run_test("ensemble is JSON false", {
  result_obj <- build_result_object(fake)
  tmp_dir    <- tempfile("test_outputs_")
  dir.create(tmp_dir, recursive = TRUE, showWarnings = FALSE)
  write_result_json(result_obj, tmp_dir, NULL)

  json_raw <- readLines(file.path(tmp_dir, "result.json"))
  json_str <- paste(json_raw, collapse = "\n")
  stopifnot(grepl('"ensemble"\\s*:\\s*false', json_str))
})

# ---------------------------------------------------------------------------
# Additional: 4-decimal rounding in result_obj CSMF fields
# ---------------------------------------------------------------------------
run_test("CSMF values rounded to 4 decimals", {
  result_obj <- build_result_object(fake)
  for (v in unlist(result_obj$calibrated_csmf)) {
    # Check value has at most 4 decimal places
    rounded <- round(v, 4)
    stopifnot(abs(v - rounded) < 1e-10)
  }
})

# ---------------------------------------------------------------------------
# Final summary
# ---------------------------------------------------------------------------
message(sprintf("\n%d/%d tests passed.", TESTS_PASSED, TESTS_RUN))
if (TESTS_PASSED < TESTS_RUN) {
  quit(status = 1L)
} else {
  quit(status = 0L)
}
