---
phase: 01-r-worker-cli-on-windows
plan: "05"
subsystem: r-worker
tags:
  - r
  - outputs
  - json
  - csv
  - work-10
  - phase-1
dependency_graph:
  requires:
    - 01-01  # cli.R, job_schema.R, run_job.R skeleton
    - 01-02  # ndjson.R, csv_reader.R
    - 01-03  # cause_mapping.R
    - 01-04  # calibration.R, run_single_algorithm_calibration return shape
  provides:
    - worker/pipeline/outputs.R::normalize_mmat
    - worker/pipeline/outputs.R::build_result_object
    - worker/pipeline/outputs.R::write_result_json
    - worker/pipeline/outputs.R::write_summary_csv
    - worker/pipeline/outputs.R::write_misclass_csv
  affects:
    - worker/run_job.R  # extended to call output writers + contract guard
tech_stack:
  added: []
  patterns:
    - jsonlite::toJSON with auto_unbox=TRUE + I() wrapper for forced-array fields
    - utils::write.csv for CSV output (no dependencies beyond base R)
    - output-contract guard pattern (verify all files exist before emitting done)
key_files:
  created:
    - worker/pipeline/outputs.R
    - tests/test_outputs.R
  modified:
    - worker/run_job.R
decisions:
  - "normalize_mmat ported verbatim from reference utils.R lines 329-345 — handles 2D (single-algo) and 3D (ensemble) arrays with zero-row guard"
  - "algorithm wrapped in I(c(algo)) in build_result_object to prevent jsonlite auto-unboxing — Phase 1 emits JSON array even at length-1, identical schema to Phase 4 ensemble"
  - "write_result_json uses auto_unbox=TRUE so n_records and other scalars stay scalars; the I() wrapper overrides auto_unbox only for algorithm"
  - "per_algorithm=NULL with null='null' in toJSON serialises as JSON null preserving the §3.7 key even when absent in Phase 1"
  - "writer calls placed inside same tryCatch as calibration — writer errors use the same frozen wording as calibration errors (r_crash) and exit 1"
  - "WORK-10 output-contract guard verifies all six files exist after writers complete, before emitting done event — prevents silent partial-output bugs (T-05-01)"
metrics:
  duration_minutes: 5
  completed_date: "2026-05-11"
  tasks_completed: 2
  tasks_total: 2
  files_created: 2
  files_modified: 1
---

# Phase 1 Plan 5: Output Writers — DESIGN.md §3.7 Contract Summary

Converts the in-memory `vacalibration()` result into the full six-file FROZEN DESIGN.md §3.7 output deliverable. After this plan, every successful `Rscript worker/run_job.R` run produces all six contract files into `<out>/`.

## What Was Built

### `worker/pipeline/outputs.R` — Five Exported Functions

#### `normalize_mmat(mmat)`

Ported verbatim from `comsa_dashboard/backend/jobs/utils.R` lines 329–345.

- Input: 2D matrix `[CHAMPS_cause, VA_cause]` or 3D array `[algorithm, CHAMPS_cause, VA_cause]` (forward-compatibility for Phase 4 ensemble).
- Each row is divided by its `rowSums`. The divide-by-zero guard sets any zero row sum to 1 (so an all-zero row stays all-zero rather than producing `NaN`).
- Returns same shape as input. Returns `NULL` if input is `NULL`.
- Called exactly once per calibration run from `build_result_object`.

#### `build_result_object(pipeline_result)`

Consumes the `list(vacalibration_result, cause_meta, n_records, job)` shape returned by Plan 04's `run_single_algorithm_calibration()` and produces the FROZEN 14-key DESIGN.md §3.7 result object.

**DESIGN.md §3.7 key set (all 14 keys, exact names):**

| Key | Type | Phase 1 value |
|-----|------|---------------|
| `n_records` | integer scalar | `nrow(csv_df)` |
| `algorithm` | length-1 character wrapped in `I()` | e.g. `["eava"]` (JSON array) |
| `age_group` | character scalar | `"neonate"` or `"child"` |
| `country` | character scalar | one of 8 allowed values |
| `ensemble` | logical `FALSE` | JSON `false` |
| `uncalibrated_csmf` | named list (broad_cause → number) | 4 decimal places |
| `calibrated_csmf` | named list | 4 decimal places (postmean) |
| `calibrated_ci_lower` | named list | 4 decimal places (lowcredI) |
| `calibrated_ci_upper` | named list | 4 decimal places (upcredI) |
| `per_algorithm` | `NULL` | JSON `null` |
| `misclassification_matrix` | named list with one key = `algo` | row-normalised |
| `cause_display_names` | named list | from Plan 03's `build_cause_display_map` |
| `cause_order` | character vector | from Plan 03's `build_cause_order` |
| `files` | named list with keys `summary`, `plot`, `misclass_<algo>` | relative filenames |

**4-decimal rounding convention:** Applied at extract time via `round(..., 4)` on CSMF arrays, matching `comsa_dashboard/backend/jobs/algorithms/vacalibration.R` lines 178–181. The `write_result_json` call uses `digits=NA` to avoid re-rounding at serialization.

**Phase 1 single-algorithm invariants:**
- `ensemble = FALSE` — enforced in `build_result_object`; Phase 4 will set this to `TRUE`
- `algorithm` is always a length-1 JSON array (not scalar) so the Phase 2 TypeScript parser never needs a conditional path. Implemented via `I(c(algo))` which prevents `jsonlite` auto-unboxing.
- `per_algorithm = NULL` (JSON `null`) — key is present but null, not omitted. Phase 4 populates it.
- `stopifnot(length(result_labels) == 1, result_labels[1] == algo)` — contract anchor that locks this to Phase 1 single-algorithm form.

**Misclassification matrix row-normalization rule (DESIGN.md §9):**
- When `result$Mmat.asDirich` is non-null: call `normalize_mmat()` to convert Dirichlet parameters to row-normalized conditional probabilities.
- When `result$Mmat.fixed` is non-null: use directly (already normalized).
- The matrix is stored as a list of row-vectors (one element per CHAMPS cause), each rounded to 4 decimal places.

**File-naming convention:**
- Single-algorithm (Phase 1): misclass file is always `misclass_matrix.csv` (no algorithm suffix). `files` map key is `misclass_<algo>` (e.g., `misclass_eava`) mapping to value `"misclass_matrix.csv"`.
- Ensemble (Phase 4): each algorithm uses `misclass_matrix_<algo>.csv`; `files` map has one key per algorithm.

#### `write_result_json(result_obj, out_dir, emitter)`

Writes `<out_dir>/result.json` using `jsonlite::toJSON` with:
- `auto_unbox = TRUE` — scalars emit as JSON scalars (not 1-element arrays)
- `null = "null"` — `NULL` fields emit as JSON `null` (preserves `per_algorithm` key)
- `na = "null"` — `NA` values emit as JSON `null`
- `digits = NA` — uses R's default representation (rounding already done at extract time)
- `pretty = TRUE` — human-readable output for debuggability

The `algorithm` field is pre-wrapped in `I()` in `build_result_object`, so `auto_unbox = TRUE` does NOT unbox it.

#### `write_summary_csv(result_obj, out_dir, emitter)`

Writes `<out_dir>/calibration_summary.csv` with:
- Header: `cause,uncalibrated,calibrated_mean,calibrated_lower,calibrated_upper`
- Rows: one per broad cause, ordered by `result_obj$cause_order`
- `cause` column uses BROAD cause names (Phase 2's UI joins on `cause_display_names` to show user-typed names)
- Written via `utils::write.csv(..., row.names = FALSE)`

#### `write_misclass_csv(result_obj, out_dir, emitter)`

Writes `<out_dir>/misclass_matrix.csv` with:
- First column: `CHAMPS_Cause` (CHAMPS cause name strings)
- Remaining columns: one per VA cause (from `algo_data$va_causes`)
- Values: row-normalized probabilities (each data row sums to 1.0)
- Mirrors `comsa_dashboard/backend/jobs/algorithms/vacalibration.R` lines 253–266

### `tests/test_outputs.R` — 13 Synthetic Tests

All tests use a synthetic `pipeline_result` fixture (no MCMC run needed). Test cases:

| Case | Description |
|------|-------------|
| (a) schema completeness | `setequal(names(result_obj), <all 14 keys>)` |
| (b) single-algo invariants | `ensemble == FALSE`, `length(algorithm) == 1`, `is.null(per_algorithm)` |
| (c) algorithm is JSON array | `fromJSON(simplifyVector=FALSE)$algorithm` is a list, not a scalar |
| (d) n_records is scalar | parsed `n_records` is length-1, not a list |
| (e) row-normalization | `normalize_mmat` row sums equal 1 within 1e-9 |
| (e-edge) zero-row guard | all-zero row stays all-zero (guard prevents NaN) |
| (f) summary CSV columns | exact 5 columns in correct order |
| (g) summary CSV ordering | rows in `cause_order` order (pneumonia, other, prematurity) |
| (h) misclass CSV columns | first column `CHAMPS_Cause`, remaining = VA causes; each row sums to 1 |
| (i) files map | exact 3 keys (`summary`, `plot`, `misclass_eava`) with exact filenames |
| per_algorithm null | JSON contains `"per_algorithm": null` |
| ensemble false | JSON contains `"ensemble": false` |
| 4-decimal rounding | CSMF values have at most 4 decimal places |

All 13 tests pass: `Rscript tests/test_outputs.R` exits 0.

### `worker/run_job.R` Extension — End-to-End Pipeline

Added after the existing `run_single_algorithm_calibration` call:

1. Source `outputs.R` (line 59 — one additional `source()` call)
2. Inside the **same `tryCatch`** as the calibration call (identical error routing):
   - `build_result_object(pipeline_result)` → `result_obj`
   - `write_result_json(result_obj, args$out_dir, emitter)`
   - `write_summary_csv(result_obj, args$out_dir, emitter)`
   - `write_misclass_csv(result_obj, args$out_dir, emitter)`
3. `echo_job_to_outdir` (existing — writes `job.json`)
4. **WORK-10 output-contract guard** (T-05-01 mitigation): checks all six files exist before emitting `done`:
   - `job.json`, `result.json`, `log.ndjson`, `calibration_summary.csv`, `misclass_matrix.csv`, `calibration_plot.pdf`
   - On any missing file: emits `type="error" phase="post-processing"` with `"Output contract violation: missing files: ..."`, closes emitter, exits 1.
5. Emit `done` event — **after** the guard passes (Phase 2 job manager gate).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Incorrect expected values in normalize_mmat test cases**
- **Found during:** Task 1 test execution (`Rscript tests/test_outputs.R`)
- **Issue:** Test cases (e) and (e-edge) assumed row-major fill order when constructing the test matrix with `matrix(c(2,3,4,5), nrow=2)`. R fills matrices column-major, so the actual values were different from the hard-coded assertions.
- **Fix:** Corrected expected values to match column-major fill: `out["a","x"] == 2/6` (not 2/5), `out["b","y"] == 5/8` (not 5/9). Rewrote zero-row test to construct the all-zero row explicitly rather than relying on fill order.
- **Files modified:** `tests/test_outputs.R`
- **Outcome:** All 13 tests pass after correction.

## Known Stubs

None. All five output functions are fully implemented and produce the correct output files. Plan 07's smoke test on `calib-win01` will confirm end-to-end correctness with a real `vacalibration()` run.

## Threat Flags

No new security-relevant surface beyond what was modeled in the plan's STRIDE threat register:
- T-05-01 (partial output set): WORK-10 contract guard implemented in Task 2.
- T-05-02 (algorithm scalar instead of array): `I(c(algo))` + test case (c) implemented.
- T-05-04 (misclass matrix not row-normalized): `normalize_mmat` + test cases (e), (h) implemented.

## Self-Check: PASSED

Files confirmed present:
- worker/pipeline/outputs.R: FOUND
- tests/test_outputs.R: FOUND
- worker/run_job.R: FOUND (modified)
- .planning/phases/01-r-worker-cli-on-windows/01-05-SUMMARY.md: FOUND (this file)

Commits confirmed:
- 267b325: feat(01-05): implement output writers — result.json, summary CSV, misclass CSV, normalize_mmat
- 23499e2: feat(01-05): wire output writers into run_job.R — complete end-to-end pipeline

Tests: `Rscript tests/test_outputs.R` → 13/13 PASS, exit 0.
