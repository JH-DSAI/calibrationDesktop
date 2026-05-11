---
phase: 01-r-worker-cli-on-windows
plan: "04"
subsystem: r-worker
tags:
  - r
  - calibration
  - mcmc
  - stan
  - work-11
  - no-silent-fallback
dependency_graph:
  requires:
    - 01-01  # cli.R, job_schema.R, run_job.R skeleton
    - 01-02  # ndjson.R, csv_reader.R
    - 01-03  # cause_mapping.R
  provides:
    - worker/pipeline/calibration.R::run_single_algorithm_calibration
    - worker/pipeline/missing_matrix.R::check_matrix_available
    - worker/pipeline/missing_matrix.R::matrix_unavailable_error
    - worker/pipeline/stan_progress.R::ensure_stan_models
    - worker/pipeline/stan_progress.R::with_mcmc_progress_capture
  affects:
    - worker/run_job.R  # extended to full pipeline
    - worker/pipeline/cli.R  # new missing_matrix frozen_error key
tech_stack:
  added:
    - vacalibration::vacalibration  # v2.2 API on calib-win01
    - rstan::stan_model  # compile path in ensure_stan_models
  patterns:
    - stdout-sink capture for MCMC progress (tempfile + readLines)
    - layered allowlist check (static c(...) + live Mmat_champs probe)
    - structured condition classes (missing_matrix, stan_load_failure)
key_files:
  created:
    - worker/pipeline/missing_matrix.R
    - worker/pipeline/stan_progress.R
    - worker/pipeline/calibration.R
    - tests/test_missing_matrix.R
  modified:
    - worker/pipeline/cli.R  # missing_matrix key added to frozen_error()
    - worker/run_job.R       # full pipeline chain
decisions:
  - "Mmat_champs is the correct data() object name in vacalibration v2.0+ (bootstrap log said CCVA_missmat but that was a session variable name)"
  - "Layer-2 live probe uses Mmat_champs[[age]][[algo]][['postsumm']][[country]] navigation"
  - "Mac dev box has vacalibration v2.0 which uses calibmodel.type not missmat_type; worker exits 1 cleanly with the unused-argument error — correct behavior per plan spec"
  - "with_mcmc_progress_capture uses tempfile sink (not two-process flusher) since we have no database; parses Iteration: N / N regex from captured stdout"
  - "on.exit registered before MCMC call ensures sink is always released"
metrics:
  duration_minutes: 9
  completed_date: "2026-05-11"
  tasks_completed: 3
  tasks_total: 3
  files_created: 4
  files_modified: 2
---

# Phase 1 Plan 4: Calibration Core — WORK-11 Guardrail, Stan Compile/Load, MCMC Progress Summary

Single-algorithm vacalibration() core wired to run_job.R with WORK-11 missing-matrix pre-flight, Stan compile-vs-load branching (D-06), and MCMC iteration capture at 500-iter cadence (D-05).

## What Was Built

### `run_single_algorithm_calibration` Signature and 7-Step Pipeline

```r
run_single_algorithm_calibration(job, csv_df, emitter)
  -> list(vacalibration_result, cause_meta, n_records, job)
```

Seven steps:

1. **WORK-11 pre-flight** — `check_matrix_available(job$params$algorithm, job$params$age_group, job$params$country)`. Hard stop before any expensive work. Emits `type="error" phase="vacalibration"` + signals `missing_matrix` condition if unsupported.
2. **Cause mapping** — `map_causes_to_broad(csv_df, job$params$age_group, emitter)` (Plan 03).
3. **Stan ensure** — `ensure_stan_models(emitter)` — compile or load .rds (D-06).
4. **PDF device open** — `pdf(file.path(job$output_dir, "calibration_plot.pdf"), width=20, height=12)`. Registered in `on.exit(dev.off())`.
5. **vacalibration() invocation** — wrapped in `with_mcmc_progress_capture(emitter, ..., nMCMC)`.
6. **PDF device close** — via `on.exit`, guaranteed even on error.
7. **post-processing event** — `"Calibration complete"` emitted inside `with_mcmc_progress_capture` after the MCMC call.

### `vacalibration()` Argument Mapping (job.json → R call)

| job.json field | R argument | Notes |
|---|---|---|
| `params.algorithm` | `va_data = list(<algo> = cm$broad_matrix)` | lowercase key per D-04 |
| `params.age_group` | `age_group` | "neonate" or "child" |
| `params.country` | `country` | one of the 8 DESIGN.md §3.4.1 strings |
| `params.missmat_type` | `missmat_type` | "prior" or "fixed" (v2.2 API on calib-win01) |
| hardcoded | `ensemble = FALSE` | Phase 1 single-algorithm only; Phase 4 for ensemble |
| `params.nMCMC` | `nMCMC` | default 5000 |
| `params.nBurn` | `nBurn` | default 2000 |
| `params.nThin` | `nThin` | default 1 |
| hardcoded | `verbose = TRUE` | required for stdout capture of iteration lines |

### Stan Compile-vs-Load Branching Rule (D-06)

`ensure_stan_models(emitter)` iterates over `seqcalib` and `seqcalib_mmat`:

- **Load path** (`.rds` present): emit `phase="stan-load"`, `readRDS(rds_path)`, emit audit `"Loaded: <basename>"`. On load failure: signal `stan_load_failure` condition with frozen wording.
- **Compile path** (`.rds` absent): emit FROZEN `phase="stan-compile"` message (see below), `rstan::stan_model(stan_path)`, `saveRDS(model, rds_path)`, emit `"Compiled and saved: <basename>"`.

**FROZEN compile message (DESIGN.md §3.6.2, byte-for-byte):**
```
"Compiling Stan model (first run takes 30-60s)"
```

Stan model locations: `find.package("vacalibration")/stan/seqcalib.stan` and `seqcalib_mmat.stan`. Companion `.rds` files at the same path with `.rds` extension (created by Plan 06 on calib-win01).

### MCMC Progress-Capture Regex Pattern and 500-iter Cadence Rule (D-05)

`with_mcmc_progress_capture(emitter, expr, nMCMC)` uses:

1. `tempfile()` + `sink(con, type="output")` to capture rstan's stdout iteration lines.
2. `withCallingHandlers` intercepts R warnings (R-hat, n_eff) → emits `type="warn" phase="vacalibration"`.
3. After `force(expr)` completes, reads captured lines and applies regex:
   ```
   Iteration:\s+(\d+)\s*/\s*(\d+)
   ```
   Parses `iter_n` and `total` from each matching line.
4. Emits `phase="vacalibration"` progress ONLY for:
   - `iter_n %% 500L == 0L` (every 500-iteration boundary), OR
   - `iter_n == total` (final iteration)
   - Deduplicates across chains (emits each iter number once).
5. Normalized message format: `"Sampling: <iter_n> / <total>"` (matches DESIGN.md §3.6.2 example).
6. `on.exit` guarantees `sink(type="output")` is released even on MCMC error.
7. Acceptable fallback (D-05): if regex parsing fails, emits one `type="warn"` and continues.

### WORK-11 Pre-flight Gate and No-Silent-Substitute Wording

`check_matrix_available(algorithm, age_group, country)` enforces two layers:

**Layer 1 — static allowlist** (runs on Mac dev box without vacalibration):
```r
MATRIX_ALGORITHMS <- c("eava", "insilicova", "interva")
MATRIX_AGE_GROUPS <- c("neonate", "child")
MATRIX_COUNTRIES  <- c("Bangladesh", "Ethiopia", "Kenya", "Mali",
                        "Mozambique", "Sierra Leone", "South Africa", "other")
```
Any value outside these three `c(...)` vectors returns `list(ok=FALSE, error=<frozen wording>)` immediately.

**Layer 2 — live Mmat_champs probe** (when vacalibration is installed):
Navigates `Mmat_champs[[age_group]][[algorithm]][["postsumm"]][[country]]` to confirm the matrix exists in the installed package bundle. Data object name is `Mmat_champs` (not `CCVA_missmat` — that was a session variable name in the bootstrap log).

**Frozen no-substitute wording** (WORK-11 / DESIGN.md §5):
```
"No misclassification matrix is available for algorithm='<A>', age_group='<AG>', country='<C>'.
The worker will not silently substitute. Please pick a supported combination."
```
The exact triple is embedded. This wording is also registered as `frozen_error("missing_matrix")` in `cli.R` for documentation purposes.

### Return-Value Shape Plan 05 Consumes

```r
list(
  vacalibration_result = <vacalibration() return value>,
  cause_meta           = list(broad_matrix, display_names, cause_order),  # from Plan 03
  n_records            = nrow(csv_df),
  job                  = <normalized job list>
)
```

Plan 05 uses `vacalibration_result` to produce `result.json`, `calibration_summary.csv`, and `misclass_matrix.csv` (DESIGN.md §3.7 output contract).

### Updated `worker/run_job.R` Pipeline

Sources 8 pipeline modules in dependency order, then chains:
1. Parse CLI args
2. Read + validate job.json (aggregated errors → exit 1)
3. Open ndjson emitter at `<out>/log.ndjson`
4. Read input CSV → validate CSV (aggregated errors → exit 1)
5. `run_single_algorithm_calibration(job, csv_df, emitter)` with tryCatch routing `missing_matrix`, `stan_load_failure`, and generic errors to frozen wordings
6. `echo_job_to_outdir(job, args$out_dir)` — replayable job.json
7. `ndjson_emit(emitter, "done", "done", "Calibration complete")` — final terminator
8. `ndjson_close(emitter)` + `exit_with(0L)`

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Data object name correction: CCVA_missmat → Mmat_champs**
- **Found during:** Task 1 — `Rscript tests/test_missing_matrix.R` failed with `data set 'CCVA_missmat' not found`
- **Issue:** The plan's wave_1_artifacts note referenced `CCVA_missmat[[age]][[algo]]` from the calib-win01 bootstrap log, but this was the session variable name used in an R session, not the `data()` object name in the vacalibration package.
- **Fix:** Used `Rscript -e 'meta <- readRDS(...); print(meta)'` to enumerate available data objects, found `Mmat_champs`. Updated Layer 2 probe to `data("Mmat_champs", package="vacalibration", envir=env)`.
- **Files modified:** `worker/pipeline/missing_matrix.R`
- **Commit:** f454d1e

### Mac Dev Box API Mismatch (vacalibration v2.0 vs v2.2)

**Not a code bug — environment difference documented:**
- Mac has vacalibration v2.0 which uses `calibmodel.type = "Mmatprior"/"Mmatfixed"` instead of `missmat_type = "prior"/"fixed"` (v2.2 API used on calib-win01).
- Behavior: worker reaches the `vacalibration()` call, exits 1 with `"unused argument (missmat_type = ...)"` error.
- This is the correct Mac dev box behavior per plan spec: "exit 1 with a clean error if vacalibration is not installed (or incompatible)".
- The code uses the v2.2 API as specified by DESIGN.md §3.4.1 and the plan. calib-win01 runs v2.2 and is the only valid full verification target (per D-08).
- No code change needed — documented as environment boundary.

## Known Stubs

None. The calibration pipeline is fully implemented. Plan 05 writes the output contract files (`result.json`, `calibration_summary.csv`, `misclass_matrix.csv`) using the `vacalibration_result` returned by this plan.

## Threat Flags

No new security-relevant surface beyond what was modeled in the STRIDE threat register (T-04-01 through T-04-06). All mitigations implemented:
- T-04-01 (silent substitution): `check_matrix_available` pre-flight fires before vacalibration()
- T-04-03 (iteration output leaking row content): only `Iteration: N / N` pattern parsed
- T-04-06 (no audit for which .rds loaded): `ensure_stan_models` emits load event per model

## Self-Check: PASSED

Files confirmed present:
- worker/pipeline/missing_matrix.R: FOUND
- worker/pipeline/stan_progress.R: FOUND
- worker/pipeline/calibration.R: FOUND
- tests/test_missing_matrix.R: FOUND
- worker/run_job.R: FOUND (modified)
- worker/pipeline/cli.R: FOUND (modified)

Commits confirmed:
- f454d1e: feat(01-04): implement WORK-11 missing-matrix pre-flight check
- d3752f4: feat(01-04): add Stan compile-vs-load branching and MCMC progress capture
- 23152ca: feat(01-04): add calibration orchestrator and wire run_job.R end-to-end

Tests: `Rscript tests/test_missing_matrix.R` → 77/77 PASS, exit 0.
