---
status: partial
phase: 04-ensemble-mode
source: [04-VERIFICATION.md]
started: 2026-05-14T16:30:00.000Z
updated: 2026-05-14T16:30:00.000Z
---

## Current Test

[awaiting human testing — both smoke environments require physical access (macOS desktop UI + SSH to calib-win01)]

## Tests

### 1. macOS UI ensemble smoke
expected: 8 tests in `scripts/smoke/phase-04-ensemble-macos.md` all PASS. Validates Phase 4 Surface 1 (form), Surface 2 (results), Surface 3 (progress + log) end-to-end on the Mac dev machine through the Electron renderer. Specifically exercises SC-1 (2-algo + 3-algo end-to-end), SC-3 (ensemble Compare accordion), SC-4 (per-algo Matrix sub-tabs), plus the §8.2 guard verbatim wording and the `[EAVA]` log prefix.
result: [pending]

### 2. calib-win01 worker-CLI ensemble smoke
expected: 6 tests in `scripts/smoke/phase-04-ensemble-calib-win01.md` all PASS. Validates Phase 4 worker (R/Stan) on Windows via direct `Rscript worker/run_job.R` invocation against `sample-job-ensemble-{2,3}.json`. Specifically exercises SC-1 live Stan ensemble call, SC-2 result.json shape (ensemble=true, algorithm[], per_algorithm, misclassification_matrix per algo), and the missing-matrix guard.
result: [pending]

## Summary

total: 2
passed: 0
issues: 0
pending: 2
skipped: 0
blocked: 0

## Gaps
