#!/usr/bin/env Rscript
# worker/run_job.R
# CLI entry point for the VA-Calibration worker (D-01, D-09, D-10).
#
# Usage:
#   Rscript worker/run_job.R --job <path/to/job.json> --out <output/dir>
#
# Exit codes (D-10):
#   0  success
#   1  any failure
#
# All helpers are sourced from worker/pipeline/ resolved relative to THIS
# script's own directory (cwd-independent) — so the Phase 3 installer can
# run from any working directory and still locate the helpers correctly.

# ---------------------------------------------------------------------------
# cwd-independent helper sourcing (D-01)
# Resolve the directory containing this script using --file= from argv.
# ---------------------------------------------------------------------------
argv_full <- commandArgs(trailingOnly = FALSE)
file_flag  <- "--file="
script_idx <- grep(file_flag, argv_full)

if (length(script_idx) > 0L) {
  script_path <- sub(file_flag, "", argv_full[[script_idx[[1L]]]])
  script_dir  <- dirname(normalizePath(script_path, mustWork = FALSE))
} else {
  # This worker is always invoked via `Rscript worker/run_job.R`.
  # If --file= is absent (e.g., interactive session), stop rather than
  # silently defaulting to a potentially wrong directory.
  stop("Cannot determine script directory: --file= flag not found in argv. Run via Rscript, not source().")
}

pipeline_dir <- file.path(script_dir, "pipeline")

# ---------------------------------------------------------------------------
# Source pipeline helpers
# ---------------------------------------------------------------------------
source(file.path(pipeline_dir, "cli.R"))  # pipeline/cli.R

# ---------------------------------------------------------------------------
# Main execution wrapped in tryCatch so uncaught errors produce a clean exit.
# ---------------------------------------------------------------------------
tryCatch({

  # Parse CLI arguments (D-09: only --job and --out accepted)
  raw_args <- commandArgs(trailingOnly = TRUE)
  args     <- parse_cli_args(raw_args)

  # Source job_schema.R now that we have args (validates existence of --job)
  source(file.path(pipeline_dir, "job_schema.R"))  # pipeline/job_schema.R

  # Read and validate job.json
  job_raw  <- read_job_json(args$job_path)
  result   <- validate_job(job_raw)

  if (!isTRUE(result$ok)) {
    # Aggregate errors: write each on its own line to stderr
    for (err in result$errors) {
      writeLines(err, con = stderr())
    }
    exit_with(1L)
  }

  job_normalized <- result$normalized

  # Echo the normalized job to <out>/job.json (replayable from disk)
  echo_job_to_outdir(job_normalized, args$out_dir)

  exit_with(0L)

}, error = function(e) {
  # Uncaught error → frozen r_crash message + exit 1
  writeLines(conditionMessage(e), con = stderr())
  exit_with(1L, frozen_error("r_crash"))
})
