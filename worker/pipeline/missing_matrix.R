# worker/pipeline/missing_matrix.R
# Pre-flight misclassification matrix availability check (WORK-11).
#
# Purpose: Before calling vacalibration::vacalibration(), verify that the
# requested (algorithm, age_group, country) triple is in the confirmed set of
# 48 supported combinations (3 algorithms × 2 age groups × 8 countries).
# If unavailable, stop with the EXACT triple named — NEVER silently substitute.
#
# Exports:
#   check_matrix_available(algorithm, age_group, country) -> list(ok, [error])
#   matrix_unavailable_error(algorithm, age_group, country) -> character(1)
#
# DESIGN.md §5 / WORK-11:
#   "The application MUST NEVER silently substitute a different country, age
#   group, or algorithm. If a matrix is unavailable, the worker should stop and
#   report the parameter combination issue."
#
# Single source of truth: The three allowlists below are the CANONICAL 48-triple
# register for this application.  They MUST mirror DESIGN.md §3.4.1 and §3.4.2
# byte-for-string.  Any change here requires a parallel update in DESIGN.md and
# in the Plan 07 regression test.

# ---------------------------------------------------------------------------
# Allowlists (DESIGN.md §3.4.1 and §3.4.2 — SINGLE SOURCE OF TRUTH for WORK-11)
# ---------------------------------------------------------------------------

MATRIX_ALGORITHMS <- c("eava", "insilicova", "interva")

MATRIX_AGE_GROUPS <- c("neonate", "child")

MATRIX_COUNTRIES <- c(
  "Bangladesh",
  "Ethiopia",
  "Kenya",
  "Mali",
  "Mozambique",
  "Sierra Leone",
  "South Africa",
  "other"
)

# ---------------------------------------------------------------------------
# matrix_unavailable_error
# ---------------------------------------------------------------------------

#' Build the WORK-11 / DESIGN.md §5 "no silent fallback" error string.
#'
#' The EXACT wording is frozen here — do NOT alter the message text.
#' The triple (algorithm, age_group, country) is embedded verbatim so
#' the user can identify the offending combination immediately.
#'
#' @param algorithm character(1) — normalized algorithm name (lowercase)
#' @param age_group character(1) — "neonate" or "child"
#' @param country   character(1) — country string from DESIGN.md §3.4.1
#' @return character(1) — frozen error string with the triple embedded
matrix_unavailable_error <- function(algorithm, age_group, country) {
  paste0(
    "No misclassification matrix is available for algorithm='", algorithm,
    "', age_group='", age_group,
    "', country='", country,
    "'. The worker will not silently substitute. Please pick a supported combination."
  )
}

# ---------------------------------------------------------------------------
# check_matrix_available
# ---------------------------------------------------------------------------

#' Pre-flight check: is the (algorithm, age_group, country) triple supported?
#'
#' Implementation strategy (layered, defensive):
#'
#'   Layer 1 — static allowlist: check the three c(...) vectors defined above.
#'             This runs on the Mac dev box (where vacalibration may not be
#'             installed) and is always the first gate.
#'
#'   Layer 2 — live package probe: if `vacalibration` is installed, load the
#'             `misclass_mat` data object and verify the triple actually exists
#'             in the bundle. This catches any divergence between our allowlist
#'             and the installed package version.  A load failure is treated as
#'             "package unavailable" and falls back to Layer 1 only.
#'
#'   The function NEVER substitutes: if either layer returns FALSE, it returns
#'   list(ok=FALSE, error=<frozen wording>) without modification.
#'
#' @param algorithm character(1) — algorithm name (worker stores lowercase, D-04)
#' @param age_group character(1) — "neonate" or "child"
#' @param country   character(1) — one of the 8 DESIGN.md country strings
#' @return list(ok=TRUE) or list(ok=FALSE, error=<character(1)>)
check_matrix_available <- function(algorithm, age_group, country) {
  # --- Layer 1: static allowlist -----------------------------------------
  algo_ok    <- algorithm %in% MATRIX_ALGORITHMS
  age_ok     <- age_group %in% MATRIX_AGE_GROUPS
  country_ok <- country   %in% MATRIX_COUNTRIES

  if (!algo_ok || !age_ok || !country_ok) {
    return(list(
      ok    = FALSE,
      error = matrix_unavailable_error(algorithm, age_group, country)
    ))
  }

  # --- Layer 2: live package probe (only when vacalibration is installed) ---
  # If the package is not installed, skip this layer — the static allowlist
  # is the sole gate (acceptable on Mac dev box per plan spec).
  if (!requireNamespace("vacalibration", quietly = TRUE)) {
    return(list(ok = TRUE))
  }

  # Try to load the misclass_mat data object.
  # vacalibration stores misclassification matrices in Mmat_champs[[age]][[algo]]
  # (a postsumm slot per country).
  probe_ok <- tryCatch({
    env <- new.env(parent = emptyenv())
    # The installed vacalibration package stores matrices in Mmat_champs.
    # (Earlier bootstrap log referenced CCVA_missmat — that was the variable name
    # used in the R session, not the data() object name.)
    data("Mmat_champs", package = "vacalibration", envir = env)
    mat_bundle <- env$Mmat_champs

    # Navigate the nested list: [[age_group]][[algorithm]][["postsumm"]][[country]]
    age_node  <- mat_bundle[[age_group]]
    if (is.null(age_node)) return(FALSE)
    algo_node <- age_node[[algorithm]]
    if (is.null(algo_node)) return(FALSE)
    postsumm  <- algo_node[["postsumm"]]
    if (is.null(postsumm)) return(FALSE)
    !is.null(postsumm[[country]])
  }, error = function(e) {
    # Package present but data load failed — fall back to allowlist (TRUE from L1)
    TRUE
  })

  if (!probe_ok) {
    return(list(
      ok    = FALSE,
      error = matrix_unavailable_error(algorithm, age_group, country)
    ))
  }

  list(ok = TRUE)
}
