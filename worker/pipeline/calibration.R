# worker/pipeline/calibration.R
# Single-algorithm calibration orchestrator (WORK-04, WORK-06, WORK-08, WORK-09, WORK-11).
#
# Exports:
#   run_single_algorithm_calibration(job, csv_df, emitter)
#       Orchestrates the 7-step pipeline from validated job to vacalibration()
#       result. Plan 05 consumes the returned list to produce output contract
#       files (result.json, calibration_summary.csv, misclass_matrix.csv).
#
# Dependencies (sourced by run_job.R ahead of this file):
#   worker/pipeline/ndjson.R          — ndjson_emit()
#   worker/pipeline/cli.R             — frozen_error(), exit_with()
#   worker/pipeline/cause_mapping.R   — map_causes_to_broad() (Plan 03)
#   worker/pipeline/missing_matrix.R  — check_matrix_available() (Plan 04 Task 1)
#   worker/pipeline/stan_progress.R   — ensure_stan_models(), with_mcmc_progress_capture()
#
# DESIGN.md references:
#   §3.4.1 — algorithm / age_group / country values
#   §3.6.2 — ndjson phase list; MCMC sampling; post-processing
#   §3.7   — output contract (Plan 05 writes the files)
#   §5     — frozen error wording
#
# Return value shape (Plan 05 contract):
#   list(
#     vacalibration_result = <vacalibration() return value>,
#     cause_meta           = <map_causes_to_broad() result>,
#     n_records            = <nrow(csv_df)>,
#     job                  = <normalized job list>
#   )

# ---------------------------------------------------------------------------
# run_single_algorithm_calibration
# ---------------------------------------------------------------------------

#' Execute the single-algorithm calibration pipeline.
#'
#' 7-step sequence (each step emits at most one aggregate ndjson progress event):
#'
#'   Step 1 — WORK-11 pre-flight: check_matrix_available() — hard stop on miss
#'   Step 2 — Cause mapping: map_causes_to_broad() (Plan 03 orchestrator)
#'   Step 3 — Stan ensure: ensure_stan_models() — compile or load .rds
#'   Step 4 — PDF device open: calibration_plot.pdf in job$output_dir
#'   Step 5 — vacalibration() call wrapped in with_mcmc_progress_capture()
#'   Step 6 — PDF device close (via on.exit, guaranteed even on error)
#'   Step 7 — post-processing: "Calibration complete" event (emitted inside
#'             with_mcmc_progress_capture after the call)
#'
#' @param job     Validated nested-shape list from validate_job() (Plan 01)
#' @param csv_df  data.frame from read_input_csv() (Plan 02); columns: ID, cause
#' @param emitter ndjson emitter from ndjson_open() (Plan 02)
#' @return list(vacalibration_result, cause_meta, n_records, job)
run_single_algorithm_calibration <- function(job, csv_df, emitter) {

  # -------------------------------------------------------------------
  # Step 1: Pre-flight matrix check (WORK-11)
  # Must run BEFORE any expensive work. Hard stop — no fallback.
  # -------------------------------------------------------------------
  chk <- check_matrix_available(
    algorithm  = job$params$algorithm,
    age_group  = job$params$age_group,
    country    = job$params$country
  )

  if (!isTRUE(chk$ok)) {
    ndjson_emit(emitter, "error", "vacalibration", chk$error)
    # Signal structured condition so caller can map to exit_with(1)
    cond <- structure(
      class = c("missing_matrix", "error", "condition"),
      list(message = chk$error, triple = list(
        algorithm  = job$params$algorithm,
        age_group  = job$params$age_group,
        country    = job$params$country
      ))
    )
    stop(cond)
  }

  # -------------------------------------------------------------------
  # Step 2: Cause mapping (Plan 03 single entry point)
  # -------------------------------------------------------------------
  cm <- map_causes_to_broad(csv_df, job$params$age_group, emitter)

  # -------------------------------------------------------------------
  # Step 3: Stan models ready (compile or load — D-06)
  # Stan load failure is a stan_load_failure condition; caller handles.
  # -------------------------------------------------------------------
  ensure_stan_models(emitter)

  # -------------------------------------------------------------------
  # Step 4: Open PDF device for calibration plot
  # DESIGN.md §3.7 requires calibration_plot.pdf in the output directory.
  # Register dev.off() via on.exit so the PDF is closed even on error.
  # Dimensions mirror the reference dashboard (vacalibration.R lines 148-150).
  # -------------------------------------------------------------------
  pdf_path <- file.path(job$output_dir, "calibration_plot.pdf")
  pdf(pdf_path, width = 20, height = 12)
  on.exit(dev.off(), add = TRUE)

  # -------------------------------------------------------------------
  # Step 5: vacalibration() call wrapped in MCMC progress capture (D-05)
  #
  # WORK-04: single algorithm — Phase 1 only; ensemble is Phase 4.
  # WORK-06: missmat_type passed directly from job$params (no remapping).
  # WORK-08: age_group and country passed from validated job$params.
  #
  # va_list key is the normalized lowercase algorithm name (D-04).
  # ensemble = FALSE is MANDATORY for Phase 1 single-algorithm mode.
  # verbose = TRUE so rstan emits iteration lines for capture by
  #   with_mcmc_progress_capture.
  # -------------------------------------------------------------------
  va_list <- list()
  va_list[[job$params$algorithm]] <- cm$broad_matrix

  # ---------------------------------------------------------------------
  # vacalibration API compatibility shim.
  #
  # - v2.2 (calib-win01, primary target): accepts `missmat_type = "prior"|"fixed"`
  # - v2.0 (some Mac dev installs):       accepts `calibmodel.type = "Mmatprior"|"Mmatfixed"`
  #
  # Detect the installed signature at runtime and build the argument list
  # dynamically. Translation is one-to-one and deterministic — no behavior
  # change between versions. The frozen job-level field stays `missmat_type`.
  # ---------------------------------------------------------------------
  vacalib_args <- list(
    va_data   = va_list,
    age_group = job$params$age_group,
    country   = job$params$country,
    ensemble  = FALSE,
    nMCMC     = job$params$nMCMC,
    nBurn     = job$params$nBurn,
    nThin     = job$params$nThin,
    verbose   = TRUE
  )
  vacalib_formals <- names(formals(vacalibration::vacalibration))
  if ("missmat_type" %in% vacalib_formals) {
    vacalib_args$missmat_type <- job$params$missmat_type
  } else if ("calibmodel.type" %in% vacalib_formals) {
    vacalib_args$calibmodel.type <- if (job$params$missmat_type == "fixed") "Mmatfixed" else "Mmatprior"
  } else {
    stop(paste0(
      "Unsupported vacalibration API: signature exposes neither 'missmat_type' nor 'calibmodel.type'. ",
      "Installed version: ", as.character(packageVersion("vacalibration")), ". ",
      "Expected v2.0 or v2.2."
    ))
  }

  result <- with_mcmc_progress_capture(
    emitter = emitter,
    expr    = do.call(vacalibration::vacalibration, vacalib_args),
    nMCMC   = job$params$nMCMC
  )

  # Step 5b: draw the calibration plot into the PDF device opened above.
  # vacalibration::plot_vacalib internally calls print() on its ggplots
  # (see plot_vacalib_prior implementation), so calling it once is enough —
  # do NOT wrap in print() or the plot would be rendered twice.
  tryCatch(
    vacalibration::plot_vacalib(result, toplot = "both"),
    error = function(e) {
      # Fallback placeholder so the contract guard sees a real PDF.
      plot.new()
      title(main = "calibration_plot.pdf",
            sub  = paste("plot_vacalib failed:", conditionMessage(e)))
      ndjson_emit(emitter, "warn", "post-processing",
                  paste0("plot_vacalib failed, placeholder drawn: ",
                         conditionMessage(e)))
    }
  )

  # Steps 6 (dev.off) and 7 (post-processing event) are handled:
  #   - dev.off via on.exit (Step 4)
  #   - "Calibration complete" event is emitted inside with_mcmc_progress_capture
  #     after the MCMC call completes (Step 7 / DESIGN.md §3.6.2 post-processing phase)

  # -------------------------------------------------------------------
  # Return value: Plan 05 consumes this exact shape
  # -------------------------------------------------------------------
  list(
    vacalibration_result = result,
    cause_meta           = cm,
    n_records            = nrow(csv_df),
    job                  = job
  )
}
