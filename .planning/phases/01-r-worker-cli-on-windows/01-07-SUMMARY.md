---
phase: 01-r-worker-cli-on-windows
plan: "07"
subsystem: verification
tags:
  - smoke-test
  - regression
  - phase-1
  - verification-gate
  - checkpoint
dependency_graph:
  requires:
    - 01-01  # cli.R, job_schema.R, run_job.R skeleton
    - 01-02  # ndjson.R, csv_reader.R
    - 01-03  # cause_mapping.R
    - 01-04  # calibration.R, stan_progress.R
    - 01-05  # outputs.R — full six-file contract
    - 01-06  # calib-win01 provisioned, Stan .rds compiled, 48/48 matrices verified
  provides:
    - resources/samples/sample-jobs/eava-neonate-mozambique.json
    - resources/samples/sample-jobs/insilicova-neonate-mozambique.json
    - resources/samples/sample-jobs/interva-neonate-mozambique.json
    - scripts/smoke/run_all_samples.sh
    - tests/regression/test_regression_csmf.R
    - tests/regression/reference_csmf_baselines.json
    - .planning/phases/01-r-worker-cli-on-windows/calib-win01-smoke-results.md  # written after smoke run
  affects: []
tech_stack:
  added: []
  patterns:
    - end-to-end smoke test via SSH to Azure Windows VM
    - ndjson event sequence validation in bash
    - R regression test with per-cause delta table + tolerance enforcement
key_files:
  created:
    - resources/samples/sample-jobs/eava-neonate-mozambique.json
    - resources/samples/sample-jobs/insilicova-neonate-mozambique.json
    - resources/samples/sample-jobs/interva-neonate-mozambique.json
    - scripts/smoke/run_all_samples.sh
    - tests/regression/test_regression_csmf.R
    - tests/regression/reference_csmf_baselines.json
    - .planning/phases/01-r-worker-cli-on-windows/calib-win01-smoke-results.md  # after smoke run
  modified: []
decisions:
  - "Baseline source is Option B (re-run from worker on calib-win01) because comsa_dashboard reference tests use nMCMC=5000/nBurn=2000 and range-only assertions — not valid at CI fast settings nMCMC=2000/nBurn=1000"
  - "Baseline JSON starts as a stub and is populated from first successful smoke run, then committed as ground truth for future drift detection"
  - "run_all_samples.sh sources .env via set -a to pass AZURE_VM_PASSWORD to sshpass — never hardcodes credentials (T-06-01)"
  - "Smoke runner sets per-algorithm timeout of 15 minutes (T-07-05) and distinguishes timeout vs error"
  - "ndjson sequence validation uses grep on log.ndjson rather than running R on Mac (avoids requiring R on Mac during smoke phase)"
  - "second-run check passes a different --out dir (eava-out-2) to force a new log.ndjson — proves D-06 .rds caching with a clean ndjson stream"
metrics:
  duration_minutes: 20
  completed_date: "2026-05-11"
  tasks_completed: 1
  tasks_total: 2
  files_created: 6
  files_modified: 0
---

# Phase 1 Plan 7: Phase 1 Verification Gate — Smoke + Regression Summary

**Status: PAUSED AT CHECKPOINT 1** — Task 1 artifacts committed; awaiting user approval to run smoke tests on calib-win01.

Phase 1 verification gate. This plan is the final gate before Phase 1 is declared complete. It runs the worker built in Plans 01–05 against all three sample CSVs on the provisioned calib-win01 VM (Plan 06), and compares calibrated CSMF against a committed baseline.

## What Was Built (Task 1 — Pre-Checkpoint Artifacts)

### Three sample job.json files

Paths: `resources/samples/sample-jobs/{eava,insilicova,interva}-neonate-mozambique.json`

- All three use: `age_group=neonate`, `country=Mozambique`, `missmat_type=prior`, `nMCMC=2000`, `nBurn=1000`, `nThin=1` (CI fast settings per D-07)
- VM-native paths: `C:/Users/azureuser/calibrationDesktop/resources/samples/sample_<algo>_neonate.csv`
- Output directories: `C:/Users/azureuser/calibrationDesktop/tmp/<algo>-out`
- These files are reused by Phase 2's IPC tests and Phase 3's first-launch sample wizard

### `scripts/smoke/run_all_samples.sh`

End-to-end smoke runner (Mac-side bash, invokes SSH helpers from Plan 06):

1. Pushes `worker/`, `resources/samples/` CSV files, and `resources/samples/sample-jobs/` JSON files to calib-win01 via `scripts/ssh-push.sh`
2. For each of the three algorithms: runs `Rscript worker/run_job.R --job ... --out ...` on the VM via `scripts/ssh-run.sh` (prefixing `.libPaths(...)` to ensure the user library is found)
3. Pulls each `<algo>-out` directory back to Mac via scp
4. Verifies all 6 DESIGN.md §3.7 contract files exist per algorithm (WORK-10)
5. Validates ndjson event sequence: data-prep, cause-mapping, stan-compile|stan-load, vacalibration (>=4 progress events), done as final event
6. Runs a second EAVA job to prove D-06: `stan-compile` absent, `stan-load` present
7. Writes `calib-win01-smoke-results.md` with per-algorithm file inventory, runtimes, calibrated CSMF, and all probe outcomes

Per-algorithm timeout: 15 minutes (T-07-05). Distinguishes timeout vs error vs success.

### `tests/regression/test_regression_csmf.R`

R script (Mac-side) that:
- Reads `tests/regression/reference_csmf_baselines.json`
- For each algorithm: reads `tmp/<algo>-out/result.json` (pulled by smoke runner)
- For each broad cause in the baseline: asserts `abs(worker_csmf[cause] - baseline[cause]) <= 0.05`
- Prints a per-cause delta table showing exact values and pass/fail per cause
- Exits 0 if all pass; exits 1 with diagnostic output if any fail
- Validates CSMF sums to ~1.0 and n_records = 1190

### `tests/regression/reference_csmf_baselines.json` (stub)

Stub file with correct schema but placeholder values. Populated after the first successful smoke run on calib-win01 (Option B strategy — see decisions).

**Baseline source decision (Option B):** The reference dashboard tests (`comsa_dashboard/tests/test_vacalibration_backend.R`) use `nMCMC=5000, nBurn=2000` and range-only CSMF assertions (e.g., `abs(sum(calib_mean) - 1) < 0.01`). These are not suitable apples-to-apples baselines at CI fast settings. The one section with exact values (`new_test_data`, section 12) uses a different CSV and `nMCMC=5000`. Therefore the baseline is captured from the first successful worker run on calib-win01 (same package version, same platform as the regression target). This is the cleanest reproducible baseline for this test.

## Checkpoint 1 — Awaiting Approval

The following artifacts are committed (hash `6757b1b`) and ready for the smoke run:

| Artifact | Status |
|----------|--------|
| 3x sample job.json | Committed |
| scripts/smoke/run_all_samples.sh | Committed, executable |
| tests/regression/test_regression_csmf.R | Committed |
| tests/regression/reference_csmf_baselines.json | Committed (stub) |

**To proceed:** Review the three sample job.json files for path correctness on the VM, then type "approved" to trigger the smoke run on calib-win01.

## Task 2 — Regression Baseline Capture (Pending)

After checkpoint 1 approval:
- Smoke runner executes on calib-win01, results pulled to `tmp/`
- `calib-win01-smoke-results.md` written and committed
- `reference_csmf_baselines.json` populated from `tmp/<algo>-out/result.json` values
- `Rscript tests/regression/test_regression_csmf.R` run on Mac

## Deviations from Plan

None yet (Task 1 pre-checkpoint artifacts only).

## Phase 1 Success Criteria Status

| # | Criterion | Status |
|---|-----------|--------|
| 1 | EAVA sample job produces all 6 contract files on calib-win01 | Pending — awaiting smoke run |
| 2 | InSilicoVA + InterVA produce correct per-algorithm output | Pending |
| 3 | Stan .rds recompiled and second run uses stan-load | Pending (D-06 probe in smoke script) |
| 4 | ndjson stream: data-prep → cause-mapping → stan → MCMC → done | Pending |
| 5 | Regression test passes within 0.05 tolerance vs baseline | Pending |

## Handoff Notes for Phase 2

*(To be completed after smoke run succeeds)*

Phase 2 will need to:
- Parse the six contract files from a pulled-back output directory
- Implement Phase 2's job manager using the ndjson event sequence documented in DESIGN.md §3.6.2
- The sample job.json files in `resources/samples/sample-jobs/` serve as the test fixture for Phase 2's IPC smoke test

## Self-Check: PARTIAL

Files confirmed present:
- resources/samples/sample-jobs/eava-neonate-mozambique.json: FOUND
- resources/samples/sample-jobs/insilicova-neonate-mozambique.json: FOUND
- resources/samples/sample-jobs/interva-neonate-mozambique.json: FOUND
- scripts/smoke/run_all_samples.sh: FOUND
- tests/regression/test_regression_csmf.R: FOUND
- tests/regression/reference_csmf_baselines.json: FOUND
- .planning/phases/01-r-worker-cli-on-windows/calib-win01-smoke-results.md: PENDING (written by smoke runner after approval)

Commit `6757b1b` confirmed: feat(01-07): add smoke test artifacts — sample jobs, smoke runner, regression test
