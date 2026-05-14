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

# ---------------------------------------------------------------------------
# run_ensemble_calibration
# ---------------------------------------------------------------------------

#' Execute the ensemble calibration pipeline (Phase 4, D-15).
#'
#' Sibling to run_single_algorithm_calibration — DOES NOT modify the single-
#' algorithm function. Takes a NAMED LIST of pre-read data frames (one per
#' algorithm) and produces a pipeline_result with ensemble=TRUE plus per-
#' algorithm cause_metas, a union cause_order, and union display_names.
#'
#' 7-step contract (mirrors run_single_algorithm_calibration with per-algo
#' differences noted):
#'
#'   Step 1  — WORK-11 pre-flight per algorithm: check_matrix_available() for
#'             each algo; accumulate failures; stop on first miss (any miss
#'             halts the entire job — no silent fallback per WORK-11/CLAUDE.md).
#'   Step 2  — Cause mapping PER algorithm: map_causes_to_broad() looped;
#'             union of display_names + cause_order across algos built.
#'             One extra per-algo completion ndjson event with algorithm= field
#'             so the renderer log shows "cause-mapping (eava)" etc (D-09).
#'   Step 3  — Stan ensure (single call — D-20, same compiled .rds).
#'   Step 4  — PDF device open: calibration_plot.pdf in job$output_dir.
#'   Step 5  — vacalibration() with ensemble=TRUE, named-list va_data (D-10).
#'   Step 5b — plot_vacalib drawn into open PDF device.
#'   Step 6  — dev.off() via on.exit (guaranteed even on error).
#'
#' Differences vs single-algorithm sibling:
#'   - csv_dfs is a named list of data frames (NOT a single data.frame)
#'   - check_matrix_available called N times; any failure emits per-algo event
#'   - map_causes_to_broad called N times; cause_order union is de-duped
#'   - vacalibration() called with ensemble=TRUE + full named va_list
#'   - Return list has cause_metas (plural), cause_order_union,
#'     display_names_union, n_records_per_algo, ensemble=TRUE
#'
#' @param job      Validated nested-shape list from validate_job() with
#'   params$algorithm as a sorted character vector (length 2 or 3) and
#'   input$csv_path as a named list aligned 1:1 to params$algorithm.
#' @param csv_dfs  Named list of data.frames keyed by lowercased algorithm
#'   name, same order as job$params$algorithm. Built by run_job.R.
#' @param emitter  ndjson emitter from ndjson_open() (Plan 02).
#' @return list with fields:
#'   vacalibration_result  — vacalibration() return value (ensemble=TRUE)
#'   cause_metas          — named list of map_causes_to_broad() results per algo
#'   cause_order_union    — de-duped cause_order across all algos (first-occurrence)
#'   display_names_union  — union of display_names across algos
#'   n_records            — total record count across all algo CSVs
#'   n_records_per_algo   — named integer vector: records per algorithm
#'   job                  — the validated job list
#'   ensemble             — TRUE (flag consumed by build_result_object in outputs.R)
run_ensemble_calibration <- function(job, csv_dfs, emitter) {

  algos <- job$params$algorithm  # sorted character vector, length 2-3

  # -------------------------------------------------------------------
  # Step 1: Pre-flight matrix check per algorithm (WORK-11)
  # Loop ALL algorithms before stopping so that the error emitted names
  # the exact failing triple (no silent fallback).
  # -------------------------------------------------------------------
  failed_algos <- list()
  for (algo in algos) {
    chk <- check_matrix_available(
      algorithm  = algo,
      age_group  = job$params$age_group,
      country    = job$params$country
    )
    if (!isTRUE(chk$ok)) {
      failed_algos[[algo]] <- chk$error
    }
  }
  if (length(failed_algos) > 0L) {
    for (algo in names(failed_algos)) {
      ndjson_emit(emitter, "error", "vacalibration",
                  matrix_unavailable_error(algo, job$params$age_group, job$params$country),
                  algorithm = algo)
    }
    # Signal the same structured condition as Phase 1 so run_job.R's tryCatch handler fires
    first_err <- failed_algos[[1L]]
    cond <- structure(
      class = c("missing_matrix", "error", "condition"),
      list(message = first_err, triple = list(
        algorithm  = names(failed_algos),
        age_group  = job$params$age_group,
        country    = job$params$country
      ))
    )
    stop(cond)
  }

  # -------------------------------------------------------------------
  # Step 2: Cause mapping per algorithm
  # csv_dfs is a named list keyed by lowercased algo name.
  # For each algo: call map_causes_to_broad() (which emits a cause-mapping
  # event internally), then emit one ADDITIONAL per-algo completion event
  # with the algorithm= field (D-09, D-11).
  # Build union cause_order (first-occurrence, de-duped — D-05 Phase 1 rule)
  # and union display_names (later entries take precedence for same key).
  # -------------------------------------------------------------------
  cause_metas         <- list()
  cause_order_union   <- character(0L)
  display_names_union <- list()

  for (algo in algos) {
    cm <- map_causes_to_broad(csv_dfs[[algo]], job$params$age_group, emitter)
    cause_metas[[algo]] <- cm

    # Per-algo completion event with algorithm field (D-09 / D-11)
    ndjson_emit(emitter, "progress", "cause-mapping",
                paste0("Cause mapping complete for ", algo),
                algorithm = algo)

    # De-duped first-occurrence union (D-05 rule: first occurrence wins)
    new_causes <- cm$cause_order[!cm$cause_order %in% cause_order_union]
    cause_order_union <- c(cause_order_union, new_causes)

    # Union of display names — deduplicated by named-list merge so duplicate
    # keys (same cause name appearing in multiple algos) are collapsed to one
    # entry. c() would produce duplicate keys; this assignment overwrites the
    # previous value for the same key, keeping the last-occurrence entry.
    display_names_union[names(cm$display_names)] <- cm$display_names
  }

  # -------------------------------------------------------------------
  # Step 3: Stan models ready (single call — D-20)
  # -------------------------------------------------------------------
  ensure_stan_models(emitter)

  # -------------------------------------------------------------------
  # Step 4: Open PDF device for calibration plot (one PDF for ensemble)
  # -------------------------------------------------------------------
  pdf_path <- file.path(job$output_dir, "calibration_plot.pdf")
  pdf(pdf_path, width = 20, height = 12)
  on.exit(dev.off(), add = TRUE)

  # -------------------------------------------------------------------
  # Step 5: vacalibration() — ensemble=TRUE, named-list va_data (D-10)
  # Single Stan call with ALL algorithm broad matrices. ONE MCMC bar.
  # va_list keys are the same lowercased algo names as csv_dfs.
  # -------------------------------------------------------------------
  va_list <- list()
  for (algo in algos) {
    va_list[[algo]] <- cause_metas[[algo]]$broad_matrix
  }

  # vacalibration API compatibility shim (mirrors Phase 1 shim exactly):
  #   v2.2 (calib-win01):  missmat_type = "prior"|"fixed"
  #   v2.0 (some Mac dev): calibmodel.type = "Mmatprior"|"Mmatfixed"
  vacalib_args <- list(
    va_data   = va_list,
    age_group = job$params$age_group,
    country   = job$params$country,
    ensemble  = TRUE,      # Phase 4 ensemble call — D-10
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

  # MCMC is ONE call — single progress bar (D-10). No per-algorithm MCMC events.
  result <- with_mcmc_progress_capture(
    emitter = emitter,
    expr    = do.call(vacalibration::vacalibration, vacalib_args),
    nMCMC   = job$params$nMCMC
  )

  # Step 5b: draw the calibration plot (same as Phase 1 fallback pattern)
  tryCatch(
    vacalibration::plot_vacalib(result, toplot = "both"),
    error = function(e) {
      plot.new()
      title(main = "calibration_plot.pdf (ensemble)",
            sub  = paste("plot_vacalib failed:", conditionMessage(e)))
      ndjson_emit(emitter, "warn", "post-processing",
                  paste0("plot_vacalib (ensemble) failed, placeholder drawn: ",
                         conditionMessage(e)))
    }
  )

  # Steps 6 (dev.off) via on.exit (Step 4).
  # "Calibration complete" event emitted inside with_mcmc_progress_capture.

  # -------------------------------------------------------------------
  # Return value: outputs.R build_result_object(ensemble=TRUE) branch consumes this
  # -------------------------------------------------------------------
  list(
    vacalibration_result = result,
    cause_metas          = cause_metas,
    cause_order_union    = cause_order_union,
    display_names_union  = display_names_union,
    n_records            = sum(vapply(csv_dfs, nrow, integer(1L))),
    n_records_per_algo   = vapply(csv_dfs, nrow, integer(1L)),
    job                  = job,
    ensemble             = TRUE
  )
}
