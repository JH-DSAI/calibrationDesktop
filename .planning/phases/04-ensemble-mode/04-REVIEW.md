---
phase: 04-ensemble-mode
reviewed: 2026-05-14T18:30:00Z
depth: standard
iteration: 3
files_reviewed: 30
files_reviewed_list:
  - src/main/jobs/manager.ts
  - src/main/jobs/paths.ts
  - src/main/jobs/result-reader.ts
  - src/preload/index.d.ts
  - src/preload/index.ts
  - src/renderer/src/components/CompareChart.tsx
  - src/renderer/src/components/EnsembleAccordionRow.tsx
  - src/renderer/src/components/LogContainer.tsx
  - src/renderer/src/components/MatrixSubTabs.tsx
  - src/renderer/src/forms/ModeRadio.tsx
  - src/renderer/src/forms/new-job-schema.ts
  - src/renderer/src/lib/algo-display.ts
  - src/renderer/src/lib/job-api.ts
  - src/renderer/src/lib/results-transform.ts
  - src/renderer/src/lib/title.ts
  - src/renderer/src/views/NewJobView.tsx
  - src/renderer/src/views/ProgressView.tsx
  - src/renderer/src/views/ResultsView.tsx
  - src/renderer/src/views/results/CompareTab.tsx
  - src/renderer/src/views/results/FilesTab.tsx
  - src/renderer/src/views/results/MatrixTab.tsx
  - src/shared/contracts.ts
  - tests/main/test-ensemble-manager.mjs
  - tests/test_ensemble_outputs.R
  - tests/test_job_schema_ensemble.R
  - worker/pipeline/calibration.R
  - worker/pipeline/cli.R
  - worker/pipeline/job_schema.R
  - worker/pipeline/ndjson.R
  - worker/pipeline/outputs.R
  - worker/run_job.R
findings:
  critical: 0
  warning: 0
  info: 0
  total: 0
status: clean
---

# Phase 4: Ensemble Mode — Code Review Report (Iteration 3)

**Reviewed:** 2026-05-14T18:30:00Z
**Depth:** standard
**Iteration:** 3 (final re-review after iter-2 fixes on commits 9b3c958 + 32d9952)
**Files Reviewed:** 30
**Status:** clean

## Summary

Both iter-2 fixes are correct and introduce no new defects.

**Commit 9b3c958 — Test 5 rewrite (CR-01 fix):** The test was correctly changed to call `mgr.validateCsvSources({ foo: csvEava })` instead of the now-permissive `createJob`. The return type of `validateCsvSources` carries a `reason` field (manager.ts line 105), and the frozen wording `"Unknown algorithm key in csvSourcePaths."` at manager.ts line 121 exactly matches the `result.reason.includes(...)` assertion in the test. `validateCsvSources` is properly exported via `_internal` at manager.ts line 518. The test no longer calls `makeUserDataDir()` because `validateCsvSources` is a pure validation function that does not touch the filesystem — this is correct. The `VACAL_USER_DATA` environment variable left over from Test 4's `makeUserDataDir()` call has no effect on Test 5. The test count constant (`TOTAL = 7`) remains accurate.

**Commit 32d9952 — Comment fix (WR-01 fix):** The CompareChart.tsx comment at lines 138–141 now accurately describes the offset semantics used by Recharts `ErrorBar`: `ci[0] = calibrated - ciLow`, `ci[1] = ciHigh - calibrated`. This matches the computation in results-transform.ts at lines 113 and 296. The updated comment explicitly warns against converting to absolute bounds, which is the failure mode it was guarding against. No code was changed, only the comment.

All 13 original findings (iter-1 CR-01 through CR-06, WR-01 through WR-07) remain resolved. The 2 iter-2 findings (old CR-01 / WR-01 in iter-2 terms) are now resolved. All reviewed files meet quality standards.

---

_Reviewed: 2026-05-14T18:30:00Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
_Iteration: 3_
