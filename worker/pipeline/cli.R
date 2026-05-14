# worker/pipeline/cli.R
# CLI argument parsing, exit-code helper, and frozen error map.
# All user-facing error messages are taken verbatim from DESIGN.md §5.
# Every other plan in this phase MUST call frozen_error() rather than
# inline a literal error string.

# ---------------------------------------------------------------------------
# frozen_error() — look up a frozen DESIGN.md §5 error message by key.
#   key  : character(1) — one of the keys listed below
#   ...  : named extra args (currently only `n` for empty_id_row)
# Returns: character(1) — exact wording from DESIGN.md §5
# ---------------------------------------------------------------------------
frozen_error <- function(key, ...) {
  args <- list(...)

  lookup <- list(
    missing_id_column      = "CSV must contain an ID column.",
    missing_cause_column   = "Calibration input must contain a cause or cause1 column.",
    unsupported_cause      = "Some causes could not be mapped to a supported broad category.",
    unsupported_algorithm  = "Please select InterVA, InSilicoVA, or EAVA.",
    stan_load_failure      = "The bundled calibration model failed to load. Please reinstall or run diagnostics.",
    r_crash                = "The R worker stopped before producing results. Export diagnostics for details.",
    nburn_ge_nmcmc         = "Burn-in must be smaller than total MCMC iterations.",
    nthin_lt_1             = "Thinning interval must be at least 1.",
    ensemble_needs_two_algos         = "Ensemble calibration requires at least two algorithms.",
    ensemble_needs_one_file_per_algo = "Ensemble mode requires one file per algorithm.",
    empty_id_row           = "Row {n} has an empty ID.",
    # WORK-11: missing misclassification matrix — exact triple is embedded by
    # matrix_unavailable_error() in missing_matrix.R.  Use that function when
    # the triple values are available; this key surfaces the frozen template for
    # documentation purposes and for callers that need a generic fallback.
    missing_matrix         = "No misclassification matrix is available for the requested (algorithm, age_group, country) combination. The worker will not silently substitute. Please pick a supported combination."
  )

  if (!key %in% names(lookup)) {
    stop(paste0("frozen_error: unknown key '", key, "'"))
  }

  msg <- lookup[[key]]

  # Substitute {n} placeholder for empty_id_row
  if (key == "empty_id_row") {
    n <- if (!is.null(args[["n"]])) args[["n"]] else "{n}"
    msg <- gsub("{n}", as.character(n), msg, fixed = TRUE)
  }

  msg
}

# ---------------------------------------------------------------------------
# exit_with() — write optional message to stderr then quit with given code.
#   code    : integer — must be 0 (success) or 1 (failure) per D-10
#   message : character(1) or NULL — written to stderr if non-NULL
# ---------------------------------------------------------------------------
exit_with <- function(code, message = NULL) {
  if (!code %in% c(0L, 1L)) {
    stop(paste0("exit_with: invalid exit code '", code, "' (must be 0 or 1)"))
  }
  if (!is.null(message)) {
    writeLines(as.character(message), con = stderr())
  }
  quit(save = "no", status = code, runLast = FALSE)
}

# ---------------------------------------------------------------------------
# parse_cli_args() — parse --job <path> and --out <dir> from argv.
#   args : character vector — typically commandArgs(trailingOnly=TRUE)
# Returns: list(job_path=<chr>, out_dir=<chr>) on success
# Signals: stop() with a descriptive message on any error
#
# Rules (D-09):
#   - ONLY --job and --out are accepted; unknown flags → error
#   - Positional args (not preceded by a flag) → error
#   - Both --job and --out are required; missing either → error
#   - Each flag must be followed by a value
# ---------------------------------------------------------------------------
parse_cli_args <- function(args) {
  job_path <- NULL
  out_dir  <- NULL

  i <- 1L
  while (i <= length(args)) {
    token <- args[[i]]

    if (token == "--job") {
      if (i + 1L > length(args)) {
        stop("--job requires a path argument.")
      }
      job_path <- args[[i + 1L]]
      i <- i + 2L

    } else if (token == "--out") {
      if (i + 1L > length(args)) {
        stop("--out requires a directory argument.")
      }
      out_dir <- args[[i + 1L]]
      i <- i + 2L

    } else if (grepl("^--", token)) {
      stop(paste0("Unknown flag: ", token))

    } else {
      # Positional argument (not preceded by a known flag)
      stop(paste0("Unexpected positional argument: ", token))
    }
  }

  if (is.null(job_path)) {
    stop("Missing required flag: --job <path>")
  }
  if (is.null(out_dir)) {
    stop("Missing required flag: --out <dir>")
  }

  list(job_path = job_path, out_dir = out_dir)
}
