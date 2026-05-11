# worker/pipeline/stan_progress.R
# Stan compile-vs-load branching (D-06) and MCMC progress capture (D-05).
#
# Exports:
#   ensure_stan_models(emitter)
#       Locates seqcalib.stan and seqcalib_mmat.stan inside the vacalibration
#       package. For each, either loads the companion .rds (stan-load path) or
#       compiles it fresh and saves the .rds (stan-compile path). Emits frozen
#       DESIGN.md §3.6.2 ndjson events to `emitter`.
#       Returns TRUE on success; signals stan_load_failure condition on load error.
#
#   with_mcmc_progress_capture(emitter, expr, nMCMC)
#       Wraps an expression (vacalibration::vacalibration() call) in a stdout
#       sink, parses rstan iteration lines, and re-emits them as ndjson
#       phase="vacalibration" progress events at the every-500-iter cadence
#       required by D-05 / DESIGN.md §3.6.2.
#       Returns the expression result.
#
# Dependencies (sourced by run_job.R ahead of this file):
#   worker/pipeline/ndjson.R  — ndjson_emit()
#   worker/pipeline/cli.R     — frozen_error()
#
# DESIGN.md references:
#   §3.6.2 — FROZEN stan-compile message wording; sampling cadence
#   §4.3   — Stan recompile contract; .rds are Windows-compiled by Plan 06
#   D-05   — MCMC progress at every 500 iterations
#   D-06   — Stan compile-vs-load decision; exact frozen wording
#
# Threat model (T-04-02, T-04-03, T-04-06):
#   - .rds files are trusted (created by Plan 06 on calib-win01; offline app)
#   - stan iteration capture parses ONLY Iteration: N / N patterns
#   - emit one ndjson event per load (audit trail in log.ndjson)

# ---------------------------------------------------------------------------
# ensure_stan_models
# ---------------------------------------------------------------------------

#' Ensure Stan models are compiled and loadable for the current platform.
#'
#' Decision (D-06):
#'   - If the .rds file exists AND loads without error → emit stan-load event
#'   - If the .rds file is absent → compile stan_model(), save .rds,
#'     emit stan-compile events (FROZEN DESIGN.md §3.6.2 wording)
#'   - If the .rds file exists but readRDS() fails → emit error event,
#'     signal stan_load_failure condition (caller routes to exit 1)
#'
#' @param emitter ndjson emitter from ndjson_open() (Plan 02)
#' @return TRUE invisibly on success
ensure_stan_models <- function(emitter) {
  pkg_path <- find.package("vacalibration")
  stan_dir <- file.path(pkg_path, "stan")

  model_names <- c("seqcalib", "seqcalib_mmat")

  for (model_name in model_names) {
    stan_path <- file.path(stan_dir, paste0(model_name, ".stan"))
    rds_path  <- file.path(stan_dir, paste0(model_name, ".rds"))

    if (file.exists(rds_path)) {
      # Load path: .rds present — try to load
      ndjson_emit(emitter, "progress", "stan-load",
                  paste0("Loading precompiled Stan model: ", basename(rds_path)))

      model <- tryCatch(
        readRDS(rds_path),
        error = function(e) {
          # T-04-06 audit: emit the load-failure detail
          ndjson_emit(emitter, "error", "stan-load",
                      paste0("Failed to load ", basename(rds_path), ": ",
                             conditionMessage(e)))
          # Signal stan_load_failure condition so caller maps to frozen wording
          cond <- structure(
            class = c("stan_load_failure", "error", "condition"),
            list(
              message = frozen_error("stan_load_failure"),
              model   = rds_path,
              cause   = conditionMessage(e)
            )
          )
          stop(cond)
        }
      )

      # Successful load — emit audit event (T-04-06 mitigation)
      ndjson_emit(emitter, "progress", "stan-load",
                  paste0("Loaded: ", basename(rds_path)))

    } else {
      # Compile path: .rds absent — compile and save
      # FROZEN DESIGN.md §3.6.2 wording — do NOT alter this string
      ndjson_emit(emitter, "progress", "stan-compile",
                  "Compiling Stan model (first run takes 30-60s)")

      if (!file.exists(stan_path)) {
        cond <- structure(
          class = c("stan_load_failure", "error", "condition"),
          list(
            message = frozen_error("stan_load_failure"),
            model   = stan_path,
            cause   = paste0("Stan source not found: ", stan_path)
          )
        )
        stop(cond)
      }

      model <- tryCatch(
        rstan::stan_model(stan_path),
        error = function(e) {
          ndjson_emit(emitter, "error", "stan-compile",
                      paste0("Compilation failed for ", basename(stan_path), ": ",
                             conditionMessage(e)))
          cond <- structure(
            class = c("stan_load_failure", "error", "condition"),
            list(
              message = frozen_error("stan_load_failure"),
              model   = stan_path,
              cause   = conditionMessage(e)
            )
          )
          stop(cond)
        }
      )

      saveRDS(model, rds_path)
      ndjson_emit(emitter, "progress", "stan-compile",
                  paste0("Compiled and saved: ", basename(rds_path)))
    }
  }

  invisible(TRUE)
}

# ---------------------------------------------------------------------------
# with_mcmc_progress_capture
# ---------------------------------------------------------------------------

#' Run an MCMC expression, capturing rstan iteration output and re-emitting
#' as ndjson progress events at the every-500-iter cadence (D-05).
#'
#' Per D-05 / DESIGN.md §3.6.2:
#'   - Emit phase="vacalibration" start event before the MCMC call
#'   - After the call, parse captured stdout for rstan iteration lines
#'   - Re-emit "Sampling: i / N" only for iterations that are multiples of 500
#'     OR equal to nMCMC (final iteration boundary)
#'   - Warnings from rstan are routed to ndjson type="warn" events
#'   - Emit phase="post-processing" "Calibration complete" after the call
#'
#' Privacy (T-04-03): Only "Iteration: N / N" patterns are parsed and re-emitted.
#' All other captured stdout is silently discarded (never reaches ndjson stream).
#'
#' Sink safety: sink(type="output") is registered in on.exit() BEFORE the
#' MCMC call begins, so it is released even if the call throws an error.
#'
#' @param emitter ndjson emitter from ndjson_open() (Plan 02)
#' @param expr    Expression that calls vacalibration::vacalibration()
#' @param nMCMC   Total MCMC iterations (for progress denominator + boundary)
#' @return The value of `expr`
with_mcmc_progress_capture <- function(emitter, expr, nMCMC) {
  # Open temp file for stdout capture
  tmp_file <- tempfile(pattern = "mcmc_capture_", fileext = ".log")
  file_con <- file(tmp_file, open = "wt")

  # Register cleanup in on.exit BEFORE the sink so the sink is always released
  on.exit({
    # Release stdout sink if still active (idempotent after normal release)
    tryCatch(sink(type = "output"), error = function(e) NULL)
    tryCatch({
      if (isOpen(file_con)) close(file_con)
    }, error = function(e) NULL)
    unlink(tmp_file)
  }, add = TRUE)

  # Emit start event
  ndjson_emit(emitter, "progress", "vacalibration",
              paste0("Running MCMC sampling (nMCMC=", nMCMC, ")"))

  # Start sinking stdout to temp file
  sink(file_con, type = "output")

  # Run MCMC; intercept messages (rstan info) and warnings (rstan diagnostics)
  # withCallingHandlers so we can inspect without stopping the computation.
  result <- withCallingHandlers(
    force(expr),
    message = function(m) {
      # Muffle rstan informational messages — they will be captured via stdout sink
      # or are non-critical; do not let them appear on the ndjson stream.
      invokeRestart("muffleMessage")
    },
    warning = function(w) {
      # Route rstan warnings (R-hat, n_eff, divergences) to ndjson warn stream.
      # These are aggregate diagnostics, not row-level data (T-04-03 safe).
      tryCatch(
        ndjson_emit(emitter, "warn", "vacalibration",
                    paste0("[WARN] ", conditionMessage(w))),
        error = function(e) NULL  # never let ndjson_emit break the computation
      )
      invokeRestart("muffleWarning")
    }
  )

  # Release stdout sink (normal path)
  sink(type = "output")
  tryCatch({
    if (isOpen(file_con)) {
      flush(file_con)
      close(file_con)
    }
  }, error = function(e) NULL)

  # Parse captured rstan iteration lines and re-emit at 500-iter cadence
  # rstan emits lines like: "Chain 1: Iteration:  500 / 5000 [ 10%]  (Warmup)"
  # We normalize to: "Sampling: 500 / 5000"
  tryCatch({
    captured <- readLines(tmp_file, warn = FALSE)
    iter_pattern <- "Iteration:\\s+(\\d+)\\s*/\\s*(\\d+)"

    # Collect all distinct (iter, total) pairs from all chains, keeping first
    # occurrence per iteration number (avoids duplicate events in multi-chain).
    emitted_iters <- integer(0)

    for (line in captured) {
      m <- regmatches(line, regexpr(iter_pattern, line, perl = TRUE))
      if (length(m) == 0L || !nzchar(m)) next

      parts <- regmatches(m, regexec(iter_pattern, m, perl = TRUE))[[1L]]
      iter_n <- as.integer(parts[2L])
      total  <- as.integer(parts[3L])

      if (is.na(iter_n) || is.na(total)) next
      if (iter_n %in% emitted_iters) next  # deduplicate across chains

      # Emit only at 500-iter boundaries OR at the final iteration
      if (iter_n %% 500L == 0L || iter_n == total) {
        tryCatch(
          ndjson_emit(emitter, "progress", "vacalibration",
                      paste0("Sampling: ", iter_n, " / ", total)),
          error = function(e) NULL
        )
        emitted_iters <- c(emitted_iters, iter_n)
      }
    }
  }, error = function(e) {
    # Parsing failed — emit a single warning and continue (D-05 acceptable fallback)
    tryCatch(
      ndjson_emit(emitter, "warn", "vacalibration",
                  paste0("[WARN] Could not parse MCMC iteration output: ",
                         conditionMessage(e))),
      error = function(inner) NULL
    )
  })

  # Post-processing completion event (DESIGN.md §3.6.2 phase list)
  ndjson_emit(emitter, "progress", "post-processing", "Calibration complete")

  result
}
