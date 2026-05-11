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
# Pipeline sequence:
#   1. Parse CLI args (--job, --out)
#   2. Read + validate job.json
#   3. Open ndjson emitter at <out>/log.ndjson
#   4. Read + validate input CSV
#   5. Single-algorithm calibration (cause mapping + Stan + MCMC)
#   6. Write output contract files (result.json, summary CSV, misclass CSV)
#   7. Echo normalized job.json to output directory
#   8. Output-contract guard: verify all six DESIGN.md §3.7 files exist
#   9. Emit final "done" terminator event
#  10. Close emitter + exit 0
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
# Source all six pipeline helpers (order matters: dependencies first)
# ---------------------------------------------------------------------------
source(file.path(pipeline_dir, "cli.R"))           # frozen_error, exit_with, parse_cli_args
source(file.path(pipeline_dir, "ndjson.R"))         # ndjson_open, ndjson_emit, ndjson_close
source(file.path(pipeline_dir, "job_schema.R"))     # read_job_json, validate_job, echo_job_to_outdir
source(file.path(pipeline_dir, "csv_reader.R"))     # read_input_csv, validate_csv_input
source(file.path(pipeline_dir, "cause_mapping.R"))  # map_causes_to_broad (+ helpers)
source(file.path(pipeline_dir, "missing_matrix.R")) # check_matrix_available, matrix_unavailable_error
source(file.path(pipeline_dir, "stan_progress.R"))  # ensure_stan_models, with_mcmc_progress_capture
source(file.path(pipeline_dir, "calibration.R"))    # run_single_algorithm_calibration
source(file.path(pipeline_dir, "outputs.R"))        # build_result_object, write_result_json, write_summary_csv, write_misclass_csv

# ---------------------------------------------------------------------------
# Main execution wrapped in tryCatch so uncaught errors produce a clean exit.
# ---------------------------------------------------------------------------

# Parse CLI arguments before opening the emitter (no log path yet)
raw_args <- commandArgs(trailingOnly = TRUE)
args <- tryCatch(
  parse_cli_args(raw_args),
  error = function(e) {
    writeLines(conditionMessage(e), con = stderr())
    exit_with(1L, frozen_error("r_crash"))
  }
)

# Read and validate job.json (before opening emitter — no output dir yet)
job_raw <- tryCatch(
  read_job_json(args$job_path),
  error = function(e) {
    writeLines(conditionMessage(e), con = stderr())
    exit_with(1L, frozen_error("r_crash"))
  }
)

job_result <- validate_job(job_raw)
if (!isTRUE(job_result$ok)) {
  for (err in job_result$errors) {
    writeLines(err, con = stderr())
  }
  exit_with(1L)
}
job <- job_result$normalized

# CLI's --out flag is authoritative for the output directory (D-09). If the
# job.json embeds an output_dir, override it here so that every downstream
# consumer (run_job.R contract guard + calibration.R PDF writer + the output
# writers in outputs.R) reads from the same source of truth. Without this,
# invoking the same job.json against different --out paths writes the PDF to
# the JSON's path and the other files to the CLI's path, splitting the
# six-file contract across two directories.
job$output_dir <- args$out_dir

# Create output directory if needed, then open the ndjson emitter
if (!dir.exists(args$out_dir)) {
  dir.create(args$out_dir, recursive = TRUE, showWarnings = FALSE)
}
log_path <- file.path(args$out_dir, "log.ndjson")
emitter  <- ndjson_open(log_path)

# From here on, all errors route through the emitter for full ndjson audit trail.
tryCatch({

  # -----------------------------------------------------------------
  # Step 4: Read input CSV
  # -----------------------------------------------------------------
  csv_df <- tryCatch(
    read_input_csv(
      csv_path     = job$input$csv_path,
      id_column    = job$input$id_column,
      cause_column = job$input$cause_column,
      emitter      = emitter
    ),
    error = function(e) {
      ndjson_emit(emitter, "error", "data-prep", conditionMessage(e))
      ndjson_close(emitter)
      exit_with(1L, conditionMessage(e))
    }
  )

  # Validate CSV structure (aggregates all errors — WORK-12)
  csv_chk <- validate_csv_input(
    df           = csv_df,
    id_column    = job$input$id_column,
    cause_column = job$input$cause_column,
    emitter      = emitter
  )
  if (!isTRUE(csv_chk$ok)) {
    for (err in csv_chk$errors) {
      ndjson_emit(emitter, "error", "csv-validation", err)
      writeLines(err, con = stderr())
    }
    ndjson_close(emitter)
    exit_with(1L)
  }

  # -----------------------------------------------------------------
  # Step 5: Single-algorithm calibration (WORK-04, WORK-06, WORK-08,
  #         WORK-09, WORK-11, D-05, D-06)
  #
  # Steps 5b-5d (output writers) are inside the SAME tryCatch so that any
  # writer error is treated identically to a calibration error: frozen
  # wording emitted, emitter closed, exit 1.
  # -----------------------------------------------------------------
  calib_result <- tryCatch({
    pipeline_result <- run_single_algorithm_calibration(job, csv_df, emitter)

    # ---------------------------------------------------------------
    # Step 5b: Build result object (DESIGN.md §3.7 schema)
    # ---------------------------------------------------------------
    result_obj <- build_result_object(pipeline_result)

    # ---------------------------------------------------------------
    # Step 5c: Write all three programmatically-created output files.
    #          calibration_plot.pdf was opened/written/closed by
    #          run_single_algorithm_calibration (Plan 04 Step 4/6).
    #          job.json is written in Step 6 below.
    #          log.ndjson is stream-written by the emitter — no explicit write.
    # ---------------------------------------------------------------
    write_result_json(result_obj, args$out_dir, emitter)
    write_summary_csv(result_obj, args$out_dir, emitter)
    write_misclass_csv(result_obj, args$out_dir, emitter)

    result_obj   # return for downstream use (unused currently; reserved for Phase 4)
  },
  error = function(e) {
    # Route condition type to appropriate frozen wording
    if (inherits(e, "stan_load_failure")) {
      ndjson_emit(emitter, "error", "stan-load", frozen_error("stan_load_failure"))
      ndjson_close(emitter)
      exit_with(1L, frozen_error("stan_load_failure"))

    } else if (inherits(e, "missing_matrix")) {
      # Error was already emitted in run_single_algorithm_calibration Step 1
      ndjson_close(emitter)
      exit_with(1L, conditionMessage(e))

    } else {
      ndjson_emit(emitter, "error", "vacalibration", conditionMessage(e))
      ndjson_close(emitter)
      exit_with(1L, frozen_error("r_crash"))
    }
  })

  # -----------------------------------------------------------------
  # Step 6: Echo normalized job.json to output directory
  # -----------------------------------------------------------------
  echo_job_to_outdir(job, args$out_dir)

  # -----------------------------------------------------------------
  # Step 7: Output-contract guard (WORK-10 / T-05-01 mitigation).
  #
  # Verify all six DESIGN.md §3.7 files exist before emitting "done".
  # A missing file means a writer failed silently; fail loudly here
  # so Phase 2's result_reader never encounters a partial output set.
  # -----------------------------------------------------------------
  expected_files <- file.path(args$out_dir, c(
    "job.json",
    "result.json",
    "log.ndjson",
    "calibration_summary.csv",
    "misclass_matrix.csv",
    "calibration_plot.pdf"
  ))
  missing_files <- expected_files[!file.exists(expected_files)]
  if (length(missing_files) > 0L) {
    msg <- paste("Output contract violation: missing files:",
                 paste(basename(missing_files), collapse = ", "))
    ndjson_emit(emitter, "error", "post-processing", msg)
    ndjson_close(emitter)
    exit_with(1L, msg)
  }

  # -----------------------------------------------------------------
  # Step 8: Final "done" terminator event (Phase 2 job manager gate).
  # MUST be emitted AFTER the contract guard passes.
  # -----------------------------------------------------------------
  ndjson_emit(emitter, "done", "done", "Calibration complete")

  # -----------------------------------------------------------------
  # Step 9: Close emitter + exit 0
  # -----------------------------------------------------------------
  ndjson_close(emitter)
  exit_with(0L)

}, error = function(e) {
  # Uncaught error — emit to ndjson + stderr then exit 1
  tryCatch(
    ndjson_emit(emitter, "error", "vacalibration", conditionMessage(e)),
    error = function(inner) NULL
  )
  tryCatch(ndjson_close(emitter), error = function(inner) NULL)
  writeLines(conditionMessage(e), con = stderr())
  exit_with(1L, frozen_error("r_crash"))
})
