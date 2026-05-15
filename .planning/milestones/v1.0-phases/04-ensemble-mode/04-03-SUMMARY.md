---
phase: 04-ensemble-mode
plan: "03"
subsystem: ts-main-contracts
tags: [typescript, contracts, job-manager, result-reader, ensemble, ipc, tdd]

# Dependency graph
requires:
  - 04-01  # validate_job() ensemble branch + normalized job shape
  - 04-02  # run_ensemble_calibration() + result.json ensemble shape + files map
  - 02-03  # Phase 2 job manager (single-CSV contract extended here)
provides:
  - "Widened JobJson: JobInput.csv_path string | Partial<Record<Algorithm,string>>; JobParams.algorithm Algorithm | Algorithm[]"
  - "EnsemblePerAlgoEntry interface + ResultJson.per_algorithm null | Record<Algorithm,EnsemblePerAlgoEntry>"
  - "NdjsonEvent ProgressEvent + ErrorEvent gain optional algorithm?: Algorithm field (D-09)"
  - "createJob() ensemble branch: copies N CSVs to input_<algo>.csv; writes ensemble jobJson"
  - "inputCsvPathForAlgo(jobId, algo) path helper in paths.ts"
  - "result-reader buildFileList() driven by result.files map (D-16)"
  - "7/7 passing ensemble manager + result-reader unit tests"
affects:
  - 04-04  # renderer form sends csvSourcePaths Record for ensemble mode
  - 04-05  # Results view reads per_algorithm + misclass_matrix (now widened)
  - 04-06  # E2E smoke submits ensemble job via updated IPC shape

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "csvSourcePaths: string | Record<Algorithm,string> unified IPC arg (replaces csvSourcePath)"
    - "Alphabetical key ordering in ensemble branch — deterministic jobJson matches 04-01's normalize"
    - "result.files-driven file enumeration (D-16) — misclass_ keys sorted alphabetically"
    - "Node-ESM test harness with inline tsc compile + stub modules for electron/logging/spawn/rscript"

key-files:
  created:
    - tests/main/test-ensemble-manager.mjs
  modified:
    - src/shared/contracts.ts
    - src/main/jobs/paths.ts
    - src/main/jobs/manager.ts
    - src/main/jobs/result-reader.ts
    - src/preload/index.ts
    - src/preload/index.d.ts
    - src/renderer/src/lib/job-api.ts
    - src/renderer/src/types/window-api.d.ts
    - src/renderer/src/views/ProgressView.tsx
    - src/renderer/src/lib/title.ts
    - package.json

key-decisions:
  - "Phase 2 single-mode createJob() body preserved byte-identical under if (typeof csvSourcePaths === 'string') — no regression risk"
  - "Ensemble branch validates algo keys against VALID_ALGO_KEYS allowlist (T-04-03-01) before any fs.stat or copy"
  - "CANONICAL_FILES replaced with buildFileList() that reads parsed.files; fallback literals used when map key absent — single-mode produces same 6 files"
  - "ProgressView.tsx / title.ts: AlgoDisplay widened to include 'ensemble' per D-18; displayAlgo() uses Array.isArray() to branch"
  - "Preload + job-api.ts: csvSourcePath renamed to csvSourcePaths (unified field) — string still valid for single mode"

# Metrics
duration: 14min
completed: 2026-05-14
---

# Phase 4 Plan 03: TypeScript Contracts + Job Manager Ensemble Extension Summary

Widened TypeScript shared contracts to express the Phase 4 ensemble JobJson + ResultJson shapes (D-12, D-16), extended the main-process job manager to copy N per-algorithm CSVs (D-14), and updated the result-reader to enumerate the Files tab from `result.files` dynamically. All backed by a 7/7 passing test suite.

## Performance

- **Duration:** ~14 min
- **Started:** 2026-05-14T16:42:32Z
- **Completed:** 2026-05-14T16:56:32Z
- **Tasks:** 3 (Task 1: contracts widening; Task 2: manager+paths+result-reader; Task 3: tests TDD)
- **Files modified:** 11

## Accomplishments

### Task 1: Widened shared/contracts.ts

- `JobInput.csv_path` widened: `string` → `string | Partial<Record<Algorithm, string>>`
- `JobParams.algorithm` widened: `Algorithm` → `Algorithm | Algorithm[]`
- `EnsemblePerAlgoEntry` interface added with 4 CSMF maps (uncalibrated_csmf, calibrated_csmf, calibrated_ci_lower, calibrated_ci_upper)
- `ResultJson.per_algorithm` widened: `null` → `null | Record<Algorithm, EnsemblePerAlgoEntry>`
- `ProgressEvent.algorithm?: Algorithm` and `ErrorEvent.algorithm?: Algorithm` added (D-09)
- Phase 2 single-mode shapes remain type-valid at every widened type

### Task 2: Extended main-process files

**paths.ts:**
```typescript
export function inputCsvPathForAlgo(jobId: string, algo: Algorithm): string {
  return path.join(jobDir(jobId), `input_${algo}.csv`);
}
```

**manager.ts:**
- `createJob()` unified signature: `csvSourcePaths: string | Record<Algorithm, string>`
- Single mode (`typeof === "string"`): byte-identical to Phase 2 — copies to `input.csv`
- Ensemble mode (object): validates algo allowlist (T-04-03-01) + per-file 50 MB cap (T-04-03-03); copies to `input_<algo>.csv` in alphabetical key order; writes ensemble-shaped jobJson with algorithm array + csv_path record; logs `mode: "ensemble"` (T-04-03-02)
- `validateCsvSources()` helper dispatches string vs record validation
- IPC handler: `csvSourcePath` (singular) replaced by `csvSourcePaths` (unified)
- JOB-07 preserved: `grep -nE 'mainLogger\.(info|warn|error).*csv_path' src/main/jobs/manager.ts` returns 0

**result-reader.ts:**
- `CANONICAL_FILES` const replaced by `buildFileList(parsed: ResultJson): string[]`
- Canonical order: `result.json` → `summary` → `misclass_*` (sorted alphabetical) → `plot` → `log.ndjson` → `job.json`
- Single-mode: produces same 6 files (no regression)
- Ensemble: produces 6 + (N−1) additional misclass CSVs

### Task 3: 7/7 tests passing

```
[PASS] Test 1 (regression - single CSV): Phase 2 createJob path preserved
[PASS] Test 2 (ensemble 2-algorithm): 2 per-algo CSVs copied, correct jobJson
[PASS] Test 3 (ensemble 3-algorithm): all 3 per-algo CSVs copied, correct jobJson
[PASS] Test 4 (50 MB cap per file): rejected with frozen wording
[PASS] Test 5 (unknown algorithm key): rejected with frozen wording
[PASS] Test 6 (result-reader ensemble enumeration): 8 files in canonical order
[PASS] Test 7 (result-reader single enumeration): 6 files, Phase 2 canonical order

OK: 7/7 tests passed.
```

## Task Commits

| Task | Name | Commit | Key Files |
|------|------|--------|-----------|
| 1 | Widen shared/contracts.ts | `f73c007` | src/shared/contracts.ts, ProgressView.tsx, title.ts |
| 2 | Extend manager + paths + result-reader | `4b65882` | manager.ts, paths.ts, result-reader.ts, preload, job-api.ts |
| 3 | Author 7-test ensemble suite | `87257f2` | tests/main/test-ensemble-manager.mjs, package.json |

## Widened Type Definitions (Final Shapes)

```typescript
// JobInput — D-12
interface JobInput {
  csv_path: string | Partial<Record<Algorithm, string>>;
  id_column: string;
  cause_column: string;
}

// JobParams — D-12
interface JobParams {
  algorithm: Algorithm | Algorithm[];
  // ... other fields unchanged
}

// EnsemblePerAlgoEntry — D-04
interface EnsemblePerAlgoEntry {
  uncalibrated_csmf:   Record<string, number>;
  calibrated_csmf:     Record<string, number>;
  calibrated_ci_lower: Record<string, number>;
  calibrated_ci_upper: Record<string, number>;
}

// ResultJson.per_algorithm — widens null -> union
per_algorithm: null | Record<Algorithm, EnsemblePerAlgoEntry>;

// ProgressEvent / ErrorEvent — D-09
algorithm?: Algorithm;
```

## createJob Ensemble Branch Logic

```typescript
// Ensemble mode (typeof csvSourcePaths !== "string")
// 1. Validate keys against VALID_ALGO_KEYS allowlist
// 2. Validate each path via validateCsvSourcePath
// 3. Per-file 50 MB cap
// 4. Sort keys alphabetically
// 5. Copy each to inputCsvPathForAlgo(jobId, algo)
// 6. Rewrite jobJson: { algorithm: sortedAlgos, csv_path: csvPathRecord }
// 7. Log: { jobId, algorithm, ..., mode: "ensemble" }
```

## result-reader Files-Map Enumeration Order (D-16)

| Index | Single Mode | Ensemble Mode |
|-------|------------|---------------|
| 0 | result.json | result.json |
| 1 | calibration_summary.csv | calibration_summary.csv |
| 2 | misclass_matrix.csv | misclass_matrix_eava.csv |
| 3 | calibration_plot.pdf | misclass_matrix_insilicova.csv |
| 4 | log.ndjson | misclass_matrix_interva.csv |
| 5 | job.json | calibration_plot.pdf |
| 6 | | log.ndjson |
| 7 | | job.json |

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] ProgressView.tsx / title.ts: fix consumer narrowing on widened algorithm type**

- **Found during:** Task 1 TypeScript compilation check
- **Issue:** `ProgressView.tsx` used `ALGO_DISPLAY[currentJob.jobJson.params.algorithm]` — TypeScript error TS2538 "Type 'Algorithm[]' cannot be used as an index type" after widening `algorithm: Algorithm | Algorithm[]`.
- **Fix:** Extended `AlgoDisplay` in `title.ts` to include `"ensemble"` per D-18. Updated `displayAlgo` memo in `ProgressView.tsx` to branch on `Array.isArray(algo)` — returns `"ensemble"` for multi-algo runs.
- **Files modified:** `src/renderer/src/lib/title.ts`, `src/renderer/src/views/ProgressView.tsx`
- **Commit:** `f73c007`

**2. [Rule 3 - Blocking] Update preload + type declarations for new csvSourcePaths field name**

- **Found during:** Task 2 — old `csvSourcePath` (singular) in preload would have sent wrong key name to the IPC handler expecting `csvSourcePaths` (plural).
- **Fix:** Updated `src/preload/index.ts`, `src/preload/index.d.ts`, `src/renderer/src/lib/job-api.ts`, `src/renderer/src/types/window-api.d.ts` to use the new unified field name. Signature widened to `string | Record<string, string>`.
- **Commit:** `4b65882`

**Total deviations:** 2 auto-fixed (Rule 1 — Bug; Rule 3 — Blocking)

## Self-Check

### Files Exist
- src/shared/contracts.ts: FOUND (modified)
- src/main/jobs/paths.ts: FOUND (modified)
- src/main/jobs/manager.ts: FOUND (modified)
- src/main/jobs/result-reader.ts: FOUND (modified)
- tests/main/test-ensemble-manager.mjs: FOUND (created)

### Commits Exist
- f73c007: feat(04-03): widen shared/contracts.ts — FOUND
- 4b65882: feat(04-03): extend job manager + paths + result-reader — FOUND
- 87257f2: test(04-03): add tests/main/test-ensemble-manager.mjs — FOUND

## Self-Check: PASSED

## Known Stubs

None — all implementation is fully wired. The `_REFERENCE_FILES` const in result-reader.ts is kept as `@deprecated` documentation only; the live code uses `buildFileList()`.

## Threat Surface Scan

No new network endpoints, auth paths, or schema changes introduced. The ensemble IPC handler validates at the same trust boundary as Phase 2 (renderer → main). Per-algo csv_path values are never logged (JOB-07 contract preserved).
