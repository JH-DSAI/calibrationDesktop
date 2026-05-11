# worker/pipeline/cli.R
# CLI helpers: argument parsing, frozen error catalog, exit-code helper.
# Exported functions: parse_cli_args, frozen_error, exit_with
#
# NOTE: This file is the SOURCE OF TRUTH for frozen DESIGN.md §5 error wording.
# Every plan in Phase 1 that produces user-facing errors MUST call frozen_error()
# rather than hardcoding the strings — prevents M002/M003 wording drift.
#
# Plan 01 owns parse_cli_args() and exit_with().
# Plan 02 sources this file for frozen_error() used in csv_reader.R.

# ---------------------------------------------------------------------------
# Frozen error catalog — DESIGN.md §5 wording (NEVER paraphrase)
# ---------------------------------------------------------------------------

#' Look up a frozen user-facing error message by key.
#'
#' All user-facing error messages are frozen at the M001 contract layer;
#' downstream modules (M002/M003) consume the contract text directly and
#' MUST NOT rewrite it (DESIGN.md §5).
#'
#' @param key Symbolic key (see table below).
#' @param ... Named or positional args for parametric messages.
#'            Currently only `empty_id_row` uses `n` (row number).
#' @return A character string with the exact frozen wording.
frozen_error <- function(key, ...) {
  args <- list(...)

  switch(key,
    missing_id_column    = "CSV must contain an ID column.",
    missing_cause_column = "Calibration input must contain a cause or cause1 column.",
    unsupported_cause    = "Some causes could not be mapped to a supported broad category.",
    unsupported_algorithm = "Please select InterVA, InSilicoVA, or EAVA.",
    stan_load_failure    = "The bundled calibration model failed to load. Please reinstall or run diagnostics.",
    r_crash              = "The R worker stopped before producing results. Export diagnostics for details.",
    nburn_ge_nmcmc       = "Burn-in must be smaller than total MCMC iterations.",
    nthin_lt_1           = "Thinning interval must be at least 1.",
    empty_id_row         = {
      n <- if (!is.null(args$n)) args$n else args[[1L]]
      paste0("Row ", n, " has an empty ID.")
    },
    stop(paste0("frozen_error: unknown key '", key, "'"))
  )
}

# ---------------------------------------------------------------------------
# CLI argument parser — D-09 (only --job and --out flags accepted)
# ---------------------------------------------------------------------------

#' Parse CLI arguments from the worker entry point.
#'
#' Accepts ONLY --job <path> and --out <dir>. Rejects unknown flags, positional
#' args, and missing required flags. Returns list(job_path=..., out_dir=...).
#' Signals an error via stop() on any failure (caller should wrap in tryCatch).
#'
#' @param args Character vector from commandArgs(trailingOnly=TRUE).
parse_cli_args <- function(args) {
  job_path <- NULL
  out_dir  <- NULL
  i        <- 1L

  while (i <= length(args)) {
    flag <- args[i]
    if (flag == "--job") {
      i <- i + 1L
      if (i > length(args)) stop("--job requires a value")
      job_path <- args[i]
    } else if (flag == "--out") {
      i <- i + 1L
      if (i > length(args)) stop("--out requires a value")
      out_dir <- args[i]
    } else if (startsWith(flag, "--")) {
      stop(paste0("Unknown flag: ", flag))
    } else {
      stop(paste0("Positional arguments are not accepted: ", flag))
    }
    i <- i + 1L
  }

  if (is.null(job_path)) stop("Required flag missing: --job <path>")
  if (is.null(out_dir))  stop("Required flag missing: --out <dir>")

  list(job_path = job_path, out_dir = out_dir)
}

# ---------------------------------------------------------------------------
# Exit helper — D-10 (only codes 0 and 1 are valid)
# ---------------------------------------------------------------------------

#' Write a message to stderr (if provided) and exit the R process.
#'
#' @param code   Integer exit code; must be 0 (success) or 1 (failure).
#' @param message Optional character string written to stderr before exiting.
exit_with <- function(code, message = NULL) {
  if (!code %in% c(0L, 1L)) {
    stop(paste0("exit_with: invalid exit code ", code, " (only 0 and 1 are valid)"))
  }
  if (!is.null(message)) {
    writeLines(as.character(message), con = stderr())
  }
  quit(save = "no", status = code, runLast = FALSE)
}
