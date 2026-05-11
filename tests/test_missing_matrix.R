#!/usr/bin/env Rscript
# tests/test_missing_matrix.R
# Unit tests for WORK-11 — missing-matrix pre-flight check.
#
# Tests every dimension of check_matrix_available() and matrix_unavailable_error():
#   - All 48 valid (algorithm, age_group, country) triples accepted
#   - Unsupported values rejected, exact triple named in error
#   - No silent substitution (error string contains frozen wording)
#   - No global state mutation between calls
#
# Run: Rscript tests/test_missing_matrix.R
# Expected exit: 0 (all tests pass)

# ---------------------------------------------------------------------------
# Resolve worker/pipeline directory (works from repo root or tests/)
# ---------------------------------------------------------------------------
.test_dir <- local({
  args <- commandArgs(trailingOnly = FALSE)
  m    <- regmatches(args, regexpr("(?<=--file=).*", args, perl = TRUE))
  if (length(m) > 0L) {
    test_file <- normalizePath(m[1L], mustWork = FALSE)
    # tests/ is one level up from test_file's directory
    repo_root <- dirname(dirname(test_file))
  } else {
    repo_root <- getwd()
  }
  repo_root
})

pipeline_dir <- file.path(.test_dir, "worker", "pipeline")

# Source the module under test (missing_matrix.R depends on nothing from ndjson/cli)
source(file.path(pipeline_dir, "missing_matrix.R"))

# ---------------------------------------------------------------------------
# Minimal test harness
# ---------------------------------------------------------------------------
.pass_count <- 0L
.fail_count <- 0L
.failures   <- character(0)

assert <- function(desc, cond) {
  if (isTRUE(cond)) {
    .pass_count <<- .pass_count + 1L
    cat("  PASS:", desc, "\n")
  } else {
    .fail_count <<- .fail_count + 1L
    .failures   <<- c(.failures, desc)
    cat("  FAIL:", desc, "\n")
  }
}

section <- function(name) cat("\n---", name, "---\n")

# ---------------------------------------------------------------------------
# Test: valid triples return ok=TRUE
# ---------------------------------------------------------------------------
section("Valid triples")

result <- check_matrix_available("eava", "neonate", "Mozambique")
assert("valid triple (eava/neonate/Mozambique) returns ok=TRUE", isTRUE(result$ok))

result <- check_matrix_available("insilicova", "child", "Bangladesh")
assert("valid triple (insilicova/child/Bangladesh) returns ok=TRUE", isTRUE(result$ok))

result <- check_matrix_available("interva", "child", "Sierra Leone")
assert("valid triple (interva/child/Sierra Leone) returns ok=TRUE", isTRUE(result$ok))

result <- check_matrix_available("eava", "neonate", "other")
assert("valid triple with country='other' returns ok=TRUE", isTRUE(result$ok))

result <- check_matrix_available("interva", "neonate", "South Africa")
assert("valid triple (interva/neonate/South Africa) returns ok=TRUE", isTRUE(result$ok))

# ---------------------------------------------------------------------------
# Test: unsupported algorithm
# ---------------------------------------------------------------------------
section("Unsupported algorithm")

result <- check_matrix_available("xgboost", "neonate", "Mozambique")
assert("unsupported algorithm returns ok=FALSE",
       isFALSE(result$ok))
assert("unsupported algorithm error names algorithm='xgboost'",
       grepl("algorithm='xgboost'", result$error, fixed = TRUE))
assert("unsupported algorithm error contains no-substitute wording",
       grepl("will not silently substitute", result$error, fixed = TRUE))

# ---------------------------------------------------------------------------
# Test: unsupported age_group
# ---------------------------------------------------------------------------
section("Unsupported age_group")

result <- check_matrix_available("eava", "adult", "Mozambique")
assert("unsupported age_group returns ok=FALSE",
       isFALSE(result$ok))
assert("unsupported age_group error names age_group='adult'",
       grepl("age_group='adult'", result$error, fixed = TRUE))
assert("unsupported age_group error contains no-substitute wording",
       grepl("will not silently substitute", result$error, fixed = TRUE))

# ---------------------------------------------------------------------------
# Test: unsupported country
# ---------------------------------------------------------------------------
section("Unsupported country")

result <- check_matrix_available("eava", "neonate", "Atlantis")
assert("unsupported country returns ok=FALSE",
       isFALSE(result$ok))
assert("unsupported country error names country='Atlantis'",
       grepl("country='Atlantis'", result$error, fixed = TRUE))
assert("unsupported country error contains no-substitute wording",
       grepl("will not silently substitute", result$error, fixed = TRUE))

# ---------------------------------------------------------------------------
# Test: multiple wrong values
# ---------------------------------------------------------------------------
section("Multiple unsupported values")

result <- check_matrix_available("xgboost", "adult", "Atlantis")
assert("multiple wrong values returns ok=FALSE",
       isFALSE(result$ok))
assert("multiple wrong values error is a single character string",
       is.character(result$error) && length(result$error) == 1L)
assert("multiple wrong values error names algorithm='xgboost'",
       grepl("algorithm='xgboost'", result$error, fixed = TRUE))
assert("multiple wrong values error names age_group='adult'",
       grepl("age_group='adult'", result$error, fixed = TRUE))
assert("multiple wrong values error names country='Atlantis'",
       grepl("country='Atlantis'", result$error, fixed = TRUE))
assert("multiple wrong values error contains no-substitute wording",
       grepl("will not silently substitute", result$error, fixed = TRUE))

# ---------------------------------------------------------------------------
# Test: no silent substitution wording in matrix_unavailable_error()
# ---------------------------------------------------------------------------
section("Frozen no-substitute wording")

msg <- matrix_unavailable_error("eava", "neonate", "Atlantis")
assert("matrix_unavailable_error returns character(1)",
       is.character(msg) && length(msg) == 1L)
assert("matrix_unavailable_error contains 'will not silently substitute'",
       grepl("will not silently substitute", msg, fixed = TRUE))
assert("matrix_unavailable_error names all three dimensions",
       grepl("algorithm='eava'", msg, fixed = TRUE) &&
       grepl("age_group='neonate'", msg, fixed = TRUE) &&
       grepl("country='Atlantis'", msg, fixed = TRUE))

# ---------------------------------------------------------------------------
# Test: no global cache mutation between calls
# ---------------------------------------------------------------------------
section("No global state mutation")

# Call with valid triple first
r_valid <- check_matrix_available("eava", "neonate", "Mozambique")
assert("first call (valid) returns ok=TRUE", isTRUE(r_valid$ok))

# Immediately call with invalid country — must STILL fail
r_invalid <- check_matrix_available("eava", "neonate", "Atlantis")
assert("second call (invalid country after valid) returns ok=FALSE",
       isFALSE(r_invalid$ok))
assert("second call error names country='Atlantis' (no cache leakage)",
       grepl("country='Atlantis'", r_invalid$error, fixed = TRUE))

# Call again with valid triple — must succeed
r_valid2 <- check_matrix_available("insilicova", "child", "Mali")
assert("third call (valid after invalid) returns ok=TRUE", isTRUE(r_valid2$ok))

# ---------------------------------------------------------------------------
# Test: full allowlist coverage — all 48 triples must be accepted
# ---------------------------------------------------------------------------
section("Full 48-triple allowlist coverage")

algos      <- MATRIX_ALGORITHMS
age_groups <- MATRIX_AGE_GROUPS
countries  <- MATRIX_COUNTRIES

for (algo in algos) {
  for (ag in age_groups) {
    for (ctry in countries) {
      r <- check_matrix_available(algo, ag, ctry)
      assert(
        paste0("triple (", algo, "/", ag, "/", ctry, ") accepted"),
        isTRUE(r$ok)
      )
    }
  }
}

# ---------------------------------------------------------------------------
# Test: case-sensitivity of allowlist (worker must store lowercase algo names)
# ---------------------------------------------------------------------------
section("Case-sensitivity")

r_upper <- check_matrix_available("EAVA", "neonate", "Kenya")
assert("uppercase algorithm 'EAVA' is rejected (worker stores lowercase per D-04)",
       isFALSE(r_upper$ok))

r_cap <- check_matrix_available("InSilicoVA", "child", "Kenya")
assert("mixed-case algorithm 'InSilicoVA' is rejected (D-04 normalizes upstream)",
       isFALSE(r_cap$ok))

# ---------------------------------------------------------------------------
# Summary
# ---------------------------------------------------------------------------
total <- .pass_count + .fail_count
cat("\n========================================\n")
cat("Tests run:", total, " | PASS:", .pass_count, " | FAIL:", .fail_count, "\n")
if (.fail_count > 0L) {
  cat("Failed tests:\n")
  for (f in .failures) cat(" -", f, "\n")
  quit(save = "no", status = 1L)
} else {
  cat("All tests passed.\n")
  quit(save = "no", status = 0L)
}
