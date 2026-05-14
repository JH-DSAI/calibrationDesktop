# worker/pipeline/outputs.R
# Output writers for VA-Calibration Desktop (WORK-10, DESIGN.md §3.7).
#
# Exports:
#   normalize_mmat(mmat)
#       Row-normalise Dirichlet-parameterised misclassification matrix.
#       Ported from comsa_dashboard/backend/jobs/utils.R lines 329-345.
#
#   build_result_object(pipeline_result)
#       Construct the FROZEN §3.7 result object from the pipeline_result
#       returned by run_single_algorithm_calibration().
#
#   write_result_json(result_obj, out_dir, emitter)
#       Serialise result_obj to <out_dir>/result.json.
#
#   write_summary_csv(result_obj, out_dir, emitter)
#       Write calibration_summary.csv (5 columns, cause_order rows).
#
#   write_misclass_csv(result_obj, out_dir, emitter)
#       Write misclass_matrix.csv (CHAMPS_Cause + VA cause columns).
#
# Dependencies (sourced by run_job.R ahead of this file):
#   worker/pipeline/ndjson.R  — ndjson_emit()
#
# DESIGN.md references:
#   §3.7  — frozen result.json schema (14 keys) + CSV schemas
#   §9    — misclassification matrix MUST be row-normalised
#
# Reference:
#   comsa_dashboard/backend/jobs/algorithms/vacalibration.R lines 173-303
#   comsa_dashboard/backend/jobs/utils.R lines 329-345

# ---------------------------------------------------------------------------
# normalize_mmat — ported from reference utils.R lines 329-345 verbatim
# ---------------------------------------------------------------------------

#' Row-normalise a misclassification matrix.
#'
#' Converts Dirichlet scale parameters to proper conditional probabilities
#' so that each row sums to 1.  Handles both 2D (single-algorithm) and 3D
#' (ensemble) arrays.
#'
#' @param mmat  2D matrix [CHAMPS_cause, VA_cause] or
#'              3D array  [algorithm, CHAMPS_cause, VA_cause].
#'              May be NULL (returned as NULL immediately).
#' @return The same shape as the input, with each row divided by its row
#'         sum.  The divide-by-zero guard sets any zero row sum to 1.
normalize_mmat <- function(mmat) {
  if (is.null(mmat)) return(NULL)

  if (length(dim(mmat)) == 2) {
    rs <- rowSums(mmat)
    rs[rs == 0] <- 1  # avoid division by zero
    mmat <- mmat / rs
  } else if (length(dim(mmat)) == 3) {
    for (k in seq_len(dim(mmat)[1])) {
      slice <- mmat[k, , ]
      rs <- rowSums(slice)
      rs[rs == 0] <- 1
      mmat[k, , ] <- slice / rs
    }
  }
  mmat
}

# ---------------------------------------------------------------------------
# build_result_object
# ---------------------------------------------------------------------------

#' Construct the FROZEN DESIGN.md §3.7 result object from pipeline output.
#'
#' Branches on isTRUE(pipeline_result$ensemble):
#'
#' SINGLE-ALGORITHM branch (ensemble == FALSE / absent):
#'   Input:  pipeline_result list from run_single_algorithm_calibration()
#'           $vacalibration_result   vacalibration() return value
#'           $cause_meta             list(broad_matrix, display_names, cause_order)
#'           $n_records              nrow(csv_df)
#'           $job                    validated job list
#'
#' ENSEMBLE branch (ensemble == TRUE, Phase 4):
#'   Input:  pipeline_result list from run_ensemble_calibration()
#'           $vacalibration_result   vacalibration(ensemble=TRUE) return value
#'           $cause_metas            named list of cause-mapping results per algo
#'           $cause_order_union      de-duped union cause_order across algos
#'           $display_names_union    union of display_names across algos
#'           $n_records              total record count
#'           $job                    validated job list with params$algorithm as char vector
#'
#' Returns the 14-key list matching DESIGN.md §3.7 EXACTLY.
#' Phase 1 single-algorithm invariants enforced:
#'   ensemble = FALSE  (JSON: false)
#'   algorithm is length-1 character vector wrapped in I() so jsonlite
#'     emits it as a JSON ARRAY even though there is only one element —
#'     maintaining schema identity with the Phase 4 multi-algorithm form.
#'   per_algorithm = NULL  (JSON: null)
build_result_object <- function(pipeline_result) {

  # ----------------------------------------------------------------
  # Phase 4 (D-15): dispatch on ensemble flag.
  # The ensemble flag is set by run_ensemble_calibration(); it is
  # absent (NULL) from Phase 1 pipeline_result — isTRUE(NULL) == FALSE.
  # ----------------------------------------------------------------
  if (isTRUE(pipeline_result$ensemble)) {
    return(.build_result_object_ensemble(pipeline_result))
  }

  # ----------------------------------------------------------------
  # SINGLE-ALGORITHM path (Phase 1, byte-identical)
  # ----------------------------------------------------------------
  result   <- pipeline_result$vacalibration_result
  job      <- pipeline_result$job
  cm       <- pipeline_result$cause_meta
  n_recs   <- pipeline_result$n_records
  algo     <- job$params$algorithm

  # ------------------------------------------------------------------
  # Phase 1 single-algorithm contract anchor.
  # The vacalibration() call in calibration.R sets ensemble=FALSE and
  # passes a single-algorithm va_list; the result must have exactly one
  # label row matching our algorithm name.
  # ------------------------------------------------------------------
  result_labels <- dimnames(result$pcalib_postsumm)[[1]]
  stopifnot(
    length(result_labels) == 1,
    result_labels[1] == algo
  )

  # ------------------------------------------------------------------
  # Extract CSMF arrays — rounded to 4 decimal places (reference line 178-181)
  # ------------------------------------------------------------------
  uncalibrated_csmf   <- as.list(round(result$p_uncalib[algo, ], 4))
  calibrated_csmf     <- as.list(round(result$pcalib_postsumm[algo, "postmean", ], 4))
  calibrated_ci_lower <- as.list(round(result$pcalib_postsumm[algo, "lowcredI", ], 4))
  calibrated_ci_upper <- as.list(round(result$pcalib_postsumm[algo, "upcredI", ], 4))

  # ------------------------------------------------------------------
  # Misclassification matrix (DESIGN.md §9: MUST be row-normalised).
  #
  # vacalibration field-name compatibility:
  #   - v2.2 (calib-win01):  result$Mmat_input / result$Mmat_study (3D)
  #   - v2.0 (some Mac dev): result$Mmat.asDirich_input / result$Mmat.asDirich (3D)
  #
  # Both versions return a 3D array shaped [algo, cause_in, cause_out].
  # For Phase 1 single-algorithm runs the first dim is always 1 and may
  # have NULL dimnames (v2.0 behaviour); we slice it to 2D so the
  # downstream 2D path produces the same exported shape regardless of
  # which package version is installed. The translation is one-to-one;
  # values are unchanged.
  # ------------------------------------------------------------------
  mmat_source <- if (!is.null(result$Mmat_input)) {
    result$Mmat_input
  } else if (!is.null(result[["Mmat.asDirich_input"]])) {
    result[["Mmat.asDirich_input"]]
  } else if (!is.null(result$Mmat_study)) {
    result$Mmat_study
  } else if (!is.null(result[["Mmat.asDirich"]])) {
    result[["Mmat.asDirich"]]
  } else {
    NULL
  }
  # Single-algorithm collapse: 3D [1, c, c] with possibly NULL algo dimname → 2D [c, c].
  if (!is.null(mmat_source) && length(dim(mmat_source)) == 3 && dim(mmat_source)[1] == 1) {
    sliced <- mmat_source[1, , , drop = TRUE]
    sliced_dn <- dimnames(mmat_source)
    if (!is.null(sliced_dn) && length(sliced_dn) >= 3) {
      dimnames(sliced) <- list(sliced_dn[[2]], sliced_dn[[3]])
    }
    mmat_source <- sliced
  }
  mmat_raw <- if (!is.null(mmat_source)) normalize_mmat(mmat_source) else NULL

  # For Phase 1 single-algorithm: mmat_raw is 2D [CHAMPS_cause, VA_cause].
  # Build the per-algo entry (mirror reference vacalibration.R lines 218-226).
  misclassification_matrix <- NULL
  if (!is.null(mmat_raw)) {
    dnames <- dimnames(mmat_raw)
    if (length(dim(mmat_raw)) == 2) {
      misclassification_matrix <- list()
      misclassification_matrix[[algo]] <- list(
        matrix       = lapply(seq_len(nrow(mmat_raw)),
                              function(r) round(mmat_raw[r, ], 4)),
        champs_causes = dnames[[1]],
        va_causes     = dnames[[2]]
      )
    } else if (length(dim(mmat_raw)) == 3) {
      # 3D path kept for forward-compatibility; Phase 4 ensemble uses this.
      misclassification_matrix <- list()
      for (i in seq_len(dim(mmat_raw)[1])) {
        algo_name   <- dnames[[1]][i]
        algo_slice  <- mmat_raw[i, , , drop = TRUE]
        misclassification_matrix[[algo_name]] <- list(
          matrix       = lapply(seq_len(nrow(algo_slice)),
                                function(r) round(algo_slice[r, ], 4)),
          champs_causes = dnames[[2]],
          va_causes     = dnames[[3]]
        )
      }
    }
  }

  # ------------------------------------------------------------------
  # Files map (DESIGN.md §3.7, reference lines 258-302)
  # Single-algorithm: misclass file is "misclass_matrix.csv" (no suffix).
  # Ensemble (Phase 4): each algo uses "misclass_matrix_<algo>.csv".
  # ------------------------------------------------------------------
  files <- list(
    summary = "calibration_summary.csv",
    plot    = "calibration_plot.pdf"
  )
  files[[paste0("misclass_", algo)]] <- "misclass_matrix.csv"

  # ------------------------------------------------------------------
  # Assemble result object — EXACT §3.7 key order.
  #
  # algorithm is wrapped in I() to PREVENT jsonlite auto-unboxing:
  #   Phase 1 emits ["eava"] (JSON array of length 1), NOT "eava" (scalar).
  #   This keeps the schema identical between Phase 1 and Phase 4 ensemble
  #   so Phase 2's TypeScript parser never needs a conditional path.
  # ------------------------------------------------------------------
  list(
    n_records                = n_recs,
    algorithm                = I(c(algo)),    # force JSON array — see note above
    age_group                = job$params$age_group,
    country                  = job$params$country,
    ensemble                 = FALSE,         # Phase 1 single-algorithm invariant
    uncalibrated_csmf        = uncalibrated_csmf,
    calibrated_csmf          = calibrated_csmf,
    calibrated_ci_lower      = calibrated_ci_lower,
    calibrated_ci_upper      = calibrated_ci_upper,
    per_algorithm            = NULL,          # Phase 1 single-algorithm invariant
    misclassification_matrix = misclassification_matrix,
    cause_display_names      = cm$display_names,
    cause_order              = cm$cause_order,
    files                    = files
  )
}

# ---------------------------------------------------------------------------
# .build_result_object_ensemble (internal — called by build_result_object)
# ---------------------------------------------------------------------------

#' Build DESIGN.md §3.7 result object for an ensemble pipeline_result.
#'
#' Called ONLY when isTRUE(pipeline_result$ensemble) — not exported.
#' Populates:
#'   ensemble         = TRUE
#'   algorithm        = I(algos) — force JSON array, sorted alphabetical
#'   per_algorithm    = named list per algo with 4 CSMF fields
#'   misclassification_matrix = named list per algo (3D Mmat sliced)
#'   top-level CSMF   = extracted from "ensemble" label row of pcalib_postsumm
#'   files            = summary + plot + misclass_<algo> per algo (D-16)
#'
#' Ensemble label compatibility (vacalibration v2.0 vs v2.2):
#'   v2.2 produces a row labeled "ensemble".
#'   v2.0 may use "broad" as the aggregate label.
#'   The intersect lookup resolves both in order.
#'
#' @param pipeline_result  List from run_ensemble_calibration() with ensemble=TRUE.
#' @return 14-key list matching DESIGN.md §3.7 ensemble shape.
.build_result_object_ensemble <- function(pipeline_result) {
  result   <- pipeline_result$vacalibration_result
  job      <- pipeline_result$job
  n_recs   <- pipeline_result$n_records
  algos    <- job$params$algorithm  # sorted char vector, length 2-3

  # ----------------------------------------------------------------
  # 1. Top-level CSMF: overall ensemble values.
  #
  # vacalibration(..., ensemble=TRUE) returns pcalib_postsumm with one
  # row per input algorithm PLUS one aggregate row. The aggregate row
  # is labeled "ensemble" in v2.2 and "broad" in v2.0. We probe both
  # and use the first match so the code runs on both dev and production.
  # ----------------------------------------------------------------
  result_labels   <- dimnames(result$pcalib_postsumm)[[1]]
  ensemble_label  <- intersect(c("ensemble", "broad"), result_labels)[1]
  stopifnot(!is.na(ensemble_label), nzchar(ensemble_label))

  uncalibrated_csmf   <- as.list(round(result$p_uncalib[ensemble_label, ], 4))
  calibrated_csmf     <- as.list(round(result$pcalib_postsumm[ensemble_label, "postmean", ], 4))
  calibrated_ci_lower <- as.list(round(result$pcalib_postsumm[ensemble_label, "lowcredI", ], 4))
  calibrated_ci_upper <- as.list(round(result$pcalib_postsumm[ensemble_label, "upcredI",  ], 4))

  # ----------------------------------------------------------------
  # 2. per_algorithm: one entry per algo, each with 4 CSMF fields.
  # Slice by algo name from the 2D p_uncalib and 3D pcalib_postsumm.
  # ----------------------------------------------------------------
  per_algorithm <- list()
  for (algo in algos) {
    per_algorithm[[algo]] <- list(
      uncalibrated_csmf   = as.list(round(result$p_uncalib[algo, ], 4)),
      calibrated_csmf     = as.list(round(result$pcalib_postsumm[algo, "postmean", ], 4)),
      calibrated_ci_lower = as.list(round(result$pcalib_postsumm[algo, "lowcredI", ], 4)),
      calibrated_ci_upper = as.list(round(result$pcalib_postsumm[algo, "upcredI",  ], 4))
    )
  }

  # ----------------------------------------------------------------
  # 3. misclassification_matrix: per-algo entries from the 3D Mmat.
  #
  # v2.0/v2.2 field-name resolution chain (same as Phase 1 single-algo):
  #   result$Mmat_input                — v2.2 primary
  #   result$Mmat.asDirich_input       — v2.0 primary
  #   result$Mmat_study                — v2.2 fallback
  #   result$Mmat.asDirich             — v2.0 fallback
  #
  # For ensemble the 3D source array has dim [N_algos, champs, va].
  # dimnames[[1]] must be the algo names (populated by vacalibration from
  # its internal registry — T-04-02-04 mitigation: we trust these names).
  # ----------------------------------------------------------------
  mmat_source <- if (!is.null(result$Mmat_input)) {
    result$Mmat_input
  } else if (!is.null(result[["Mmat.asDirich_input"]])) {
    result[["Mmat.asDirich_input"]]
  } else if (!is.null(result$Mmat_study)) {
    result$Mmat_study
  } else if (!is.null(result[["Mmat.asDirich"]])) {
    result[["Mmat.asDirich"]]
  } else {
    NULL
  }

  misclassification_matrix <- NULL
  if (!is.null(mmat_source)) {
    mmat_raw <- normalize_mmat(mmat_source)   # row-normalize 3D array (DESIGN.md §9)
    dnames   <- dimnames(mmat_raw)
    stopifnot(length(dim(mmat_raw)) == 3)
    misclassification_matrix <- list()
    for (i in seq_len(dim(mmat_raw)[1])) {
      algo_name  <- dnames[[1]][i]
      algo_slice <- mmat_raw[i, , , drop = TRUE]
      misclassification_matrix[[algo_name]] <- list(
        matrix        = lapply(seq_len(nrow(algo_slice)),
                               function(r) round(algo_slice[r, ], 4)),
        champs_causes = dnames[[2]],
        va_causes     = dnames[[3]]
      )
    }
  }

  # ----------------------------------------------------------------
  # 4. files map (D-16): summary + plot + N misclass_<algo> keys.
  # ----------------------------------------------------------------
  files <- list(
    summary = "calibration_summary.csv",
    plot    = "calibration_plot.pdf"
  )
  for (algo in algos) {
    files[[paste0("misclass_", algo)]] <- paste0("misclass_matrix_", algo, ".csv")
  }

  # ----------------------------------------------------------------
  # 5. Assemble 14-key result list (DESIGN.md §3.7 ensemble shape).
  #    algorithm wrapped in I() to prevent jsonlite auto-unbox on length-2.
  # ----------------------------------------------------------------
  list(
    n_records                = n_recs,
    algorithm                = I(algos),      # force JSON array (length 2 or 3)
    age_group                = job$params$age_group,
    country                  = job$params$country,
    ensemble                 = TRUE,
    uncalibrated_csmf        = uncalibrated_csmf,
    calibrated_csmf          = calibrated_csmf,
    calibrated_ci_lower      = calibrated_ci_lower,
    calibrated_ci_upper      = calibrated_ci_upper,
    per_algorithm            = per_algorithm,
    misclassification_matrix = misclassification_matrix,
    cause_display_names      = pipeline_result$display_names_union,
    cause_order              = pipeline_result$cause_order_union,
    files                    = files
  )
}

# ---------------------------------------------------------------------------
# write_result_json
# ---------------------------------------------------------------------------

#' Serialise result_obj to <out_dir>/result.json.
#'
#' Serialization rules (DESIGN.md §3.7 + Phase 2 TypeScript parser contract):
#'   auto_unbox = TRUE  — scalars emitted as scalars (n_records: 1190)
#'   algorithm field is wrapped in I() in build_result_object so auto_unbox
#'     does NOT unbox it — emitted as ["eava"] even when length is 1.
#'   null = "null"      — NULL fields emitted as JSON null (per_algorithm)
#'   na = "null"        — NA values emitted as JSON null
#'   digits = NA        — use full precision (rounding done at extract time)
#'   pretty = TRUE      — human-readable output
#'
#' @param result_obj List returned by build_result_object().
#' @param out_dir    Output directory (must exist).
#' @param emitter    ndjson emitter, or NULL (test mode).
#' @return Absolute path to the written result.json.
write_result_json <- function(result_obj, out_dir, emitter) {
  out_path <- file.path(out_dir, "result.json")

  json_text <- jsonlite::toJSON(
    result_obj,
    pretty      = TRUE,
    auto_unbox  = TRUE,
    null        = "null",
    na          = "null",
    digits      = NA
  )
  writeLines(json_text, con = out_path, useBytes = FALSE)

  if (!is.null(emitter)) {
    ndjson_emit(emitter, "progress", "post-processing", "Wrote result.json")
  }
  invisible(out_path)
}

# ---------------------------------------------------------------------------
# write_summary_csv
# ---------------------------------------------------------------------------

#' Write calibration_summary.csv.
#'
#' SINGLE mode (Phase 1 / regression-safe):
#'   5 columns: cause, uncalibrated, calibrated_mean, calibrated_lower,
#'   calibrated_upper. One row per broad cause in cause_order.
#'
#' ENSEMBLE mode (Phase 4, D-16 + CONTEXT.md specifics):
#'   6 columns: algorithm, cause, uncalibrated, calibrated_mean,
#'   calibrated_lower, calibrated_upper.
#'   Row ordering (per CONTEXT.md specifics):
#'     - "ensemble" rows FIRST — one per cause in cause_order
#'     - then per-algorithm alphabetical — one row per cause per algo
#'   Total rows: (N_algos + 1) * length(cause_order)
#'   The `algorithm` column is FIRST so the CSV reads naturally in Excel/R
#'   and `filter(algorithm == "ensemble")` works directly.
#'
#' @param result_obj List returned by build_result_object().
#' @param out_dir    Output directory (must exist).
#' @param emitter    ndjson emitter, or NULL (test mode).
#' @return Absolute path to the written calibration_summary.csv.
write_summary_csv <- function(result_obj, out_dir, emitter) {
  out_path    <- file.path(out_dir, "calibration_summary.csv")
  cause_order <- result_obj$cause_order

  if (isTRUE(result_obj$ensemble)) {
    # ---- Ensemble branch (Phase 4) ----------------------------------------
    algos <- unclass(result_obj$algorithm)   # strip I() wrapper → plain char vector

    # Build ensemble rows (top-level CSMF, algorithm = "ensemble")
    rows <- list()
    rows[["ensemble"]] <- data.frame(
      algorithm        = "ensemble",
      cause            = cause_order,
      uncalibrated     = unlist(result_obj$uncalibrated_csmf[cause_order]),
      calibrated_mean  = unlist(result_obj$calibrated_csmf[cause_order]),
      calibrated_lower = unlist(result_obj$calibrated_ci_lower[cause_order]),
      calibrated_upper = unlist(result_obj$calibrated_ci_upper[cause_order]),
      stringsAsFactors = FALSE,
      row.names        = NULL
    )

    # Per-algorithm rows (alphabetical — algos is already sorted by 04-01)
    for (algo in algos) {
      pa <- result_obj$per_algorithm[[algo]]
      rows[[algo]] <- data.frame(
        algorithm        = algo,
        cause            = cause_order,
        uncalibrated     = unlist(pa$uncalibrated_csmf[cause_order]),
        calibrated_mean  = unlist(pa$calibrated_csmf[cause_order]),
        calibrated_lower = unlist(pa$calibrated_ci_lower[cause_order]),
        calibrated_upper = unlist(pa$calibrated_ci_upper[cause_order]),
        stringsAsFactors = FALSE,
        row.names        = NULL
      )
    }

    df <- do.call(rbind, c(rows, make.row.names = FALSE))

  } else {
    # ---- Single-algorithm branch (Phase 1, byte-identical) ----------------
    df <- data.frame(
      cause             = cause_order,
      uncalibrated      = unlist(result_obj$uncalibrated_csmf[cause_order]),
      calibrated_mean   = unlist(result_obj$calibrated_csmf[cause_order]),
      calibrated_lower  = unlist(result_obj$calibrated_ci_lower[cause_order]),
      calibrated_upper  = unlist(result_obj$calibrated_ci_upper[cause_order]),
      stringsAsFactors  = FALSE,
      row.names         = NULL
    )
  }

  utils::write.csv(df, file = out_path, row.names = FALSE)

  if (!is.null(emitter)) {
    ndjson_emit(emitter, "progress", "post-processing", "Wrote calibration_summary.csv")
  }
  invisible(out_path)
}

# ---------------------------------------------------------------------------
# write_misclass_csv
# ---------------------------------------------------------------------------

#' Write misclassification matrix CSV(s).
#'
#' SINGLE mode (Phase 1 / regression-safe):
#'   Writes one file: <out_dir>/misclass_matrix.csv.
#'   The Phase 1 contract is preserved byte-for-byte — file name unchanged.
#'
#' ENSEMBLE mode (Phase 4, D-16):
#'   When result_obj$misclassification_matrix has more than 1 key, each key
#'   is treated as a separate algorithm and written to its own file named
#'   <out_dir>/misclass_matrix_<algo>.csv.
#'   NOTE: D-09 specifies the algorithm= field on data-prep / cause-mapping
#'   events only. Post-processing emit calls do NOT carry the algorithm= field.
#'
#' Column spec (reference vacalibration.R lines 253-256):
#'   CHAMPS_Cause  (first column; factor/character)
#'   <va_cause_1>  ... <va_cause_N>  (remaining columns; numeric probabilities)
#'
#' @param result_obj List returned by build_result_object().
#' @param out_dir    Output directory (must exist).
#' @param emitter    ndjson emitter, or NULL (test mode).
#' @return Invisible character vector of written file paths.
write_misclass_csv <- function(result_obj, out_dir, emitter) {

  algo_names <- names(result_obj$misclassification_matrix)

  # Guard: handle NULL or empty misclassification_matrix gracefully.
  # A NULL result_obj$misclassification_matrix indicates the vacalibration
  # result did not contain any recognised matrix field — emit a frozen error
  # and return empty rather than throwing a bare stopifnot message.
  if (is.null(result_obj$misclassification_matrix) || length(algo_names) == 0L) {
    if (!is.null(emitter)) {
      ndjson_emit(emitter, "error", "post-processing",
                  "No misclassification matrix available in result object.")
    }
    return(invisible(character(0L)))
  }

  # ---- Branch: single vs ensemble ----------------------------------------
  # Single mode: exactly 1 key → write misclass_matrix.csv (Phase 1 name, unchanged)
  # Ensemble mode: >1 keys → write misclass_matrix_<algo>.csv per algo (D-16)
  is_ensemble_write <- length(algo_names) > 1L

  written_paths <- character(0L)

  for (algo in algo_names) {
    algo_data <- result_obj$misclassification_matrix[[algo]]

    # Reconstruct matrix from list-of-row-vectors
    mmat_df <- as.data.frame(do.call(rbind, algo_data$matrix),
                              stringsAsFactors = FALSE)
    colnames(mmat_df) <- algo_data$va_causes

    # Prepend CHAMPS_Cause as first column (reference lines 254-256)
    mmat_df <- cbind(
      CHAMPS_Cause = algo_data$champs_causes,
      mmat_df,
      stringsAsFactors = FALSE
    )

    out_file <- if (is_ensemble_write) {
      paste0("misclass_matrix_", algo, ".csv")
    } else {
      "misclass_matrix.csv"
    }
    out_path <- file.path(out_dir, out_file)

    utils::write.csv(mmat_df, file = out_path, row.names = FALSE)
    written_paths <- c(written_paths, out_path)

    if (!is.null(emitter)) {
      ndjson_emit(emitter, "progress", "post-processing",
                  paste0("Wrote ", out_file))
      # NOTE: algorithm= field is NOT added on post-processing events (D-09 scope:
      # data-prep + cause-mapping only). The filename itself identifies the algo.
    }
  }

  invisible(written_paths)
}
