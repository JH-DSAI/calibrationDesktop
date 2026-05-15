---
phase: 04-ensemble-mode
plan: "02"
subsystem: r-worker
tags: [ensemble, calibration, outputs, dispatcher, ndjson]
dependency_graph:
  requires:
    - 04-01  # job_schema.R ensemble branch + fixtures
    - 01-04  # run_single_algorithm_calibration contract (extended, not replaced)
    - 01-05  # outputs.R Phase 1 shape (single-algo branch preserved byte-identical)
  provides:
    - run_ensemble_calibration() function in calibration.R
    - ensemble branch in build_result_object() / write_misclass_csv() / write_summary_csv()
    - single-vs-ensemble dispatcher in run_job.R
    - optional algorithm= field on ndjson_emit
  affects:
    - 04-03  # TypeScript NdjsonEvent widening to accept optional algorithm field
    - 04-05  # UI Results view reads per_algorithm / misclassification_matrix blocks
    - 04-06  # E2E smoke exercises run_ensemble_calibration via run_job.R
tech_stack:
  added: []
  patterns:
    - ensemble-flag dispatch (isTRUE(pipeline_result$ensemble))
    - 3D Mmat slicing per-algo (normalize_mmat 3D path)
    - union cause_order (first-occurrence, de-duped)
    - ndjson optional algorithm= field (absent for Phase 1, present for per-algo events)
key_files:
  created:
    - tests/test_ensemble_outputs.R
  modified:
    - worker/pipeline/ndjson.R
    - worker/pipeline/calibration.R
    - worker/pipeline/outputs.R
    - worker/run_job.R
decisions:
  - "ndjson_emit optional algorithm=NULL: field absent (not null) when NULL — preserves Phase 1 4-key schema"
  - "misclass file loop branches on length(names(misclassification_matrix)) > 1 — clean single/ensemble split without new flag"
  - "Ensemble label probe: intersect(c('ensemble','broad'), result_labels)[1] — resolves both vacalibration v2.0 and v2.2"
  - "write_summary_csv rows list() approach: build ensemble and per-algo sub-frames, rbind via do.call"
  - "Dispatcher detection: is.character(algorithm) && length==1 && is.character(csv_path) for single; else ensemble"
metrics:
  duration_minutes: 65
  completed_date: "2026-05-14"
  tasks_completed: 3
  files_changed: 5
---

# Phase 4 Plan 02: Ensemble Worker Pipeline Summary

Implemented the ensemble R worker pipeline that DESIGN.md §3.7 declares. After this plan, `run_job.R` dispatches to `run_ensemble_calibration()` for multi-algorithm jobs, which reads N CSVs, maps causes per algorithm, calls `vacalibration(..., ensemble=TRUE)` once, and produces a complete output contract with `ensemble: true`, `per_algorithm`, and per-algo misclassification matrix CSVs.

## Tasks Completed

| Task | Name | Commit | Key Files |
|------|------|--------|-----------|
| 1 | Add run_ensemble_calibration() + extend ndjson_emit | 62e8d00 | worker/pipeline/calibration.R, ndjson.R |
| 2 (RED) | Failing ensemble output tests | d532b32 | tests/test_ensemble_outputs.R |
| 2 (GREEN) | Extend outputs.R for ensemble | 6e087f2 | worker/pipeline/outputs.R |
| 3 | Wire run_job.R dispatcher | 0cdd33f | worker/run_job.R |

## Key Signatures

### run_ensemble_calibration()

```r
run_ensemble_calibration(job, csv_dfs, emitter)
```

- `job`: validated job list; `job$params$algorithm` is a sorted char vector (length 2-3); `job$input$csv_path` is a named list aligned to algorithm
- `csv_dfs`: named list of data.frames keyed by lowercased algo name
- `emitter`: ndjson emitter from `ndjson_open()`

Returns:
```r
list(
  vacalibration_result = result,         # vacalibration(ensemble=TRUE) output
  cause_metas          = cause_metas,    # named list of map_causes_to_broad() results
  cause_order_union    = cause_order_union,   # de-duped first-occurrence union
  display_names_union  = display_names_union, # union, later entries overwrite
  n_records            = <int>,          # total rows across all CSVs
  n_records_per_algo   = <named int vec>,
  job                  = job,
  ensemble             = TRUE
)
```

### ndjson_emit() extended signature

```r
ndjson_emit(emitter, type, phase, message, algorithm = NULL)
```

When `algorithm` is non-NULL and `nzchar(algorithm)`, the emitted JSON line includes an `algorithm` sibling key. Phase 1 callers pass no value — the field is absent (4-key schema preserved).

Example Phase 4 cause-mapping event:
```json
{"type":"progress","phase":"cause-mapping","message":"Cause mapping complete for eava","timestamp":"2026-05-14T16:30:00Z","algorithm":"eava"}
```

### Dispatcher Detection Rule

```r
single_mode <- is.character(job$params$algorithm) &&
               length(job$params$algorithm) == 1L &&
               is.character(job$input$csv_path)
```

If `single_mode` is TRUE → Phase 1 single-algo pipeline (byte-identical). Otherwise → ensemble pipeline.

## result.json Ensemble Shape (from synthetic test fixture)

```json
{
  "n_records": 300,
  "algorithm": ["eava", "insilicova", "interva"],
  "age_group": "neonate",
  "country": "Mozambique",
  "ensemble": true,
  "uncalibrated_csmf": { "pneumonia": 0.34, "sepsis": 0.43, "other": 0.23 },
  "calibrated_csmf":   { "pneumonia": 0.33, "sepsis": 0.44, "other": 0.23 },
  "calibrated_ci_lower": { "pneumonia": 0.25, ... },
  "calibrated_ci_upper": { "pneumonia": 0.41, ... },
  "per_algorithm": {
    "eava":       { "uncalibrated_csmf": {...}, "calibrated_csmf": {...}, "calibrated_ci_lower": {...}, "calibrated_ci_upper": {...} },
    "insilicova": { ... },
    "interva":    { ... }
  },
  "misclassification_matrix": {
    "eava":       { "matrix": [...], "champs_causes": [...], "va_causes": [...] },
    "insilicova": { ... },
    "interva":    { ... }
  },
  "cause_display_names": { "pneumonia": "Pneumonia", ... },
  "cause_order": ["pneumonia", "sepsis", "other"],
  "files": {
    "summary": "calibration_summary.csv",
    "plot": "calibration_plot.pdf",
    "misclass_eava": "misclass_matrix_eava.csv",
    "misclass_insilicova": "misclass_matrix_insilicova.csv",
    "misclass_interva": "misclass_matrix_interva.csv"
  }
}
```

## Test Results

```
[PASS] single-mode regression: build_result_object returns Phase 1 shape
[PASS] ensemble: build_result_object populates ensemble shape with per_algorithm and misclassification_matrix
[PASS] ensemble top-level CSMF: extracted from 'ensemble' label slice, per_algorithm uses per-algo slice
[PASS] ensemble files map: has summary, plot, and misclass_<algo> keys with correct filenames
[PASS] write_misclass_csv ensemble: writes 3 per-algo files; single-mode writes misclass_matrix.csv unchanged
[PASS] write_summary_csv ensemble: algorithm column added; ensemble-first row order; single-mode 5-column unchanged

OK: 6/6 tests passed.
```

## Decisions Made During Execution

1. **Ensemble label probe (D-09 vacalibration compat):** Used `intersect(c("ensemble", "broad"), result_labels)[1]` to extract the aggregate CSMF row. `vacalibration` v2.2 labels it `"ensemble"`, v2.0 may use `"broad"`. The intersect order gives v2.2 priority.

2. **ndjson optional algorithm field:** When `algorithm = NULL` (default), the field is absent from the emitted JSON — not set to `null`. This preserves the exact 4-key Phase 1 schema. Only cause-mapping and data-prep events receive the field (per D-09).

3. **write_misclass_csv branch detection:** Branches on `length(names(misclassification_matrix)) > 1` rather than a separate `ensemble` flag. This is equivalent because single-mode always has exactly 1 key. No new function parameter needed.

4. **Ensemble summary CSV rows:** Built as a named list of data.frames, one per algorithm group (ensemble first, then per-algo alphabetical), then `do.call(rbind, ...)`. The `algorithm` column is first so Excel/R `filter(algorithm == "ensemble")` works naturally.

5. **Per-algo matrix pre-flight:** Loop accumulates ALL failures before stopping (not fail-fast per algo). All failing triples emit a per-algo error event with `algorithm=` field. Then stops with a `missing_matrix` condition whose `triple` field is the vector of failing algo names.

## Deviations from Plan

None — plan executed as written. The cherry-pick of 04-01 commits (worktree-agent-a3981a08898266ea2) to bring in the job schema foundation was necessary because 04-01 was completed in a parallel worktree before 04-02 execution. This is a wave-coordination step, not a plan deviation.

## Self-Check

All files exist and commits verified below.

## Self-Check: PASSED

Created files:
- tests/test_ensemble_outputs.R: FOUND
- worker/pipeline/ndjson.R: FOUND (modified)
- worker/pipeline/calibration.R: FOUND (modified)
- worker/pipeline/outputs.R: FOUND (modified)
- worker/run_job.R: FOUND (modified)

Commits:
- 62e8d00: feat(04-02): add run_ensemble_calibration() — FOUND
- d532b32: test(04-02): RED phase tests — FOUND
- 6e087f2: feat(04-02): extend outputs.R — FOUND
- 0cdd33f: feat(04-02): wire run_job.R dispatcher — FOUND
