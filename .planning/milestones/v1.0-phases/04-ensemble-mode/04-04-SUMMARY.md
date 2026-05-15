---
phase: 04-ensemble-mode
plan: "04"
subsystem: renderer-form
tags: [typescript, react, ensemble, form, validation, ipc, tdd]

# Dependency graph
requires:
  - 04-03  # widened contracts (JobInput.csv_path, JobParams.algorithm), preload csvSourcePaths

provides:
  - "Ensemble mode enabled in ModeRadio (disabled prop removed)"
  - "FormState extended with algorithms, csvPaths, csvFilenames, csvRowErrorsByAlgo, csvIdColumnsByAlgo, csvCauseColumnsByAlgo (D-02)"
  - "ensembleDefaultAlgorithms() helper (UI-SPEC Surface 1)"
  - "validateForm() branches on mode: single (Phase 2 byte-identical) | ensemble (D-12, D-17)"
  - "ValidationResult.csvSourcePaths convenience field on success path"
  - "NewJobView: ensemble checkbox group + per-algo drop zones + per-zone error banners"
  - "Mode switch handler: file state reset, algorithm selection preserved"
  - "SampleLoadRow hidden in ensemble mode (D-13)"
  - "startJob() signature: string | Record<Algorithm, string> (04-03 preload aligned)"
  - "12/12 passing ensemble + single regression test suite"

affects:
  - 04-05  # Results view reads per_algorithm (no form dependency)
  - 04-06  # E2E smoke submits ensemble job via this form

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "validateForm mode-branching: single branch byte-identical to Phase 2; ensemble branch D-02/D-12/D-17"
    - "validateSharedFields() private helper extracted to avoid duplication between branches"
    - "toggleAlgorithm: setState callback clears per-algo file slots when unchecking (D-01)"
    - "onFileSelectedForAlgo: setState callbacks for per-algo preflight (D-03)"
    - "DESIGN.md §8.2 guard wording embedded verbatim with periods in both schema + view"
    - "sourceRoot/repoRoot split in test harness for git worktree node_modules compatibility"

key-files:
  created:
    - tests/renderer/test-new-job-schema-ensemble.mjs
  modified:
    - src/renderer/src/forms/ModeRadio.tsx
    - src/renderer/src/forms/new-job-schema.ts
    - src/renderer/src/views/NewJobView.tsx
    - src/renderer/src/lib/job-api.ts
    - src/preload/index.ts
    - src/preload/index.d.ts
    - src/renderer/src/types/window-api.d.ts
    - tests/renderer/test-new-job-schema.mjs
    - package.json

key-decisions:
  - "validateForm branches on state.mode (not a separate function) to keep the FormState as a single unified interface"
  - "ensembleDefaultAlgorithms returns sorted pairs matching UI-SPEC Surface 1 pre-check rules"
  - "onFileSelectedForAlgo uses setState callbacks (not update()) to avoid stale closure issues with per-algo state"
  - "ALGO_DISPLAY and ENSEMBLE_ALGO_ORDER constants defined at module level in NewJobView for clarity"
  - "SampleLoadRow rendered only when mode==='single' per D-13 (ensemble sample-load deferred to v2)"
  - "preload/index.ts + .d.ts + window-api.d.ts updated to align with 04-03 csvSourcePaths naming"
  - "Phase 2 test (test-new-job-schema.mjs) Case 7 updated: ensemble now fires §8.2 error not 'not yet available'"

# Metrics
duration: 35min
completed: 2026-05-14
---

# Phase 4 Plan 04: New Job Form — Ensemble Mode Summary

Enabled the New Job form's Ensemble mode: un-disabled the Mode radio, swapped the Algorithm radio for a checkbox group (multi-select), rendered one labeled FileDropZone per checked algorithm with independent per-zone preflight + error banners, enforced DESIGN.md §8.2 verbatim guard messages, and wired the ensemble JobJson + Record<Algorithm,string> csvSourcePaths to the 04-03 main-process IPC handler.

## Performance

- **Duration:** ~35 min
- **Started:** 2026-05-14T16:58:00Z
- **Completed:** 2026-05-14T17:33:00Z
- **Tasks:** 3 (Task 1: schema; Task 2: view + job-api; Task 3: TDD tests)
- **Files modified:** 9

## Accomplishments

### Task 1: Un-disable ModeRadio + extend FormState + ensemble validateForm branch

**ModeRadio.tsx:**
- Removed `disabled: true` and `helperText: "Available in a future release."` from the Ensemble radio option
- Ensemble is now a peer option to Single algorithm

**new-job-schema.ts:**
- Extended `FormState` with six new ensemble fields (D-02):
  - `algorithms: Algorithm[]` — checked algorithms (2-3 in ensemble, empty in single)
  - `csvPaths: Partial<Record<Algorithm, string>>` — absolute path per algorithm
  - `csvFilenames: Partial<Record<Algorithm, string>>` — basename per algorithm
  - `csvRowErrorsByAlgo: Partial<Record<Algorithm, string[]>>` — per-zone errors
  - `csvIdColumnsByAlgo: Partial<Record<Algorithm, string>>` — WR-12 per algo
  - `csvCauseColumnsByAlgo: Partial<Record<Algorithm, string>>` — WR-12 per algo
- Added `ensembleDefaultAlgorithms(currentSingle)` helper:
  - `interva` → `["eava", "interva"]`
  - `null` | `eava` | `insilicova` → `["eava", "insilicova"]`
  - Always returns sorted alphabetically
- Extended `ValidationResult` with `csvSourcePaths?: string | Record<Algorithm, string>`
- Refactored `validateForm()`: branches on `state.mode`
  - Single branch: byte-identical to Phase 2 (including single-mode csvSourcePaths)
  - Ensemble branch (D-02, D-12, D-17): three guards + shared field validation + JobJson assembly
- Extracted `validateSharedFields()` private helper to eliminate duplication
- Ensemble JobJson (D-12): `params.algorithm` is sorted `Algorithm[]`; `input.csv_path` is `Record<Algorithm, string>` aligned 1:1

### Task 2: Update NewJobView + widen startJob

**NewJobView.tsx:**
- Added `ALGO_DISPLAY` and `ENSEMBLE_ALGO_ORDER` constants at module level
- Implemented `onModeChange(newMode)`: clear file state, derive algorithm defaults via `ensembleDefaultAlgorithms`
- Implemented `toggleAlgorithm(algo, checked)`: setState callback maintains sorted `algorithms` + clears per-algo file slots on uncheck (D-01)
- Implemented `onFileSelectedForAlgo(algo, sel)`: per-algo preflight using setState callbacks (avoids stale closure)
- Mode-conditional rendering:
  - Algorithm field: single → RadioGroup (unchanged); ensemble → checkbox group with `<input type="checkbox">` per `ENSEMBLE_ALGO_ORDER`
  - File section: single → Phase 2 FileDropZone (unchanged); ensemble → per-zone `FileDropZone` + `CsvErrorBanner` + per-zone inline guard
- SampleLoadRow: hidden in ensemble mode (`state.mode === "single"` conditional)
- `onRun()`: uses `v.csvSourcePaths` from `ValidationResult` for both modes
- Inline guard messages use DESIGN.md §8.2 verbatim wording with terminal periods

**Ensemble per-zone guard rendering:**
- `errors.algorithms` fires below the checkbox group when `< 2` checked
- `errors.csvPaths` fires below each empty drop zone (per-zone `aria-live="polite"`)

**job-api.ts:** Widened `startJob` param from `csvSourcePath: string` to `csvSourcePaths: string | Record<Algorithm, string>`

**Preload files (04-03 alignment):** Updated `src/preload/index.ts`, `src/preload/index.d.ts`, `src/renderer/src/types/window-api.d.ts` to use `csvSourcePaths` (not the old `csvSourcePath` singular) and widened type.

**csv-preflight.ts:** No change required — signature unchanged, used identically once per dropped File per D-03.

### Task 3: 12/12 Ensemble Test Suite

```
[PASS] Test 1 (Phase 2 single regression): valid state returns valid:true, scalar algorithm
[PASS] Test 2 (Phase 2 invalid nBurn regression): nBurn=5000,nMCMC=5000 -> §5 verbatim
[PASS] Test 3 (ensemble valid 2-algo): 2 algos + both CSVs -> valid:true, array algorithm
[PASS] Test 4 (ensemble valid 3-algo): 3 algos -> jobJson.params.algorithm is array[3]
[PASS] Test 5 (ensemble alphabetical sort): non-alphabetical input -> sorted jobJson
[PASS] Test 6 (< 2 algorithms): errors.algorithms = §8.2 verbatim
[PASS] Test 7 (missing CSV for one algo): errors.csvPaths = §8.2 verbatim
[PASS] Test 8 (ensemble + per-zone row errors): csvRowErrorsByAlgo non-empty -> invalid
[PASS] Test 9 (ensemble + shared field fail): nBurn >= nMCMC -> errors.nBurn verbatim
[PASS] Test 10 (ensembleDefaultAlgorithms helper): all three documented cases
[PASS] Test 11 (single-mode csvSourcePaths shape): csvSourcePaths is a string
[PASS] Test 12 (ensemble csv_path keys aligned with algorithm vector)

OK: 12/12 tests passed.
```

## Task Commits

| Task | Name | Commit | Key Files |
|------|------|--------|-----------|
| 1 | Un-disable Ensemble + extend FormState | `505c11d` | ModeRadio.tsx, new-job-schema.ts, test-new-job-schema.mjs |
| 2 | NewJobView ensemble surfaces + startJob widening | `c58fb4a` | NewJobView.tsx, job-api.ts, preload/index.ts, preload/index.d.ts, window-api.d.ts |
| 3 | Ensemble test suite 12/12 | `1a6c4a1` | tests/renderer/test-new-job-schema-ensemble.mjs, package.json |

## Widened FormState Shape (Final)

```typescript
export interface FormState {
  mode: Mode;
  // SINGLE mode (Phase 2):
  algorithm: Algorithm | null;
  csvFilename: string | null;
  csvFilePath: string | null;
  csvRowErrors: string[];
  csvIdColumn: string | null;
  csvCauseColumn: string | null;
  // ENSEMBLE mode (Phase 4 — D-02):
  algorithms: Algorithm[];
  csvPaths: Partial<Record<Algorithm, string>>;
  csvFilenames: Partial<Record<Algorithm, string>>;
  csvRowErrorsByAlgo: Partial<Record<Algorithm, string[]>>;
  csvIdColumnsByAlgo: Partial<Record<Algorithm, string>>;
  csvCauseColumnsByAlgo: Partial<Record<Algorithm, string>>;
  // Shared:
  age_group: AgeGroup | null;
  country: Country | null;
  missmat_type: MissmatType | null;
  nMCMC: number;
  nBurn: number;
  nThin: number;
}
```

## ensembleDefaultAlgorithms Pre-Check Rules

| currentSingle | Result (sorted) |
|--------------|-----------------|
| `null` | `["eava", "insilicova"]` |
| `"eava"` | `["eava", "insilicova"]` |
| `"insilicova"` | `["eava", "insilicova"]` |
| `"interva"` | `["eava", "interva"]` |

## validateForm Ensemble Branch Logic

```typescript
// ENSEMBLE branch:
// 1. algorithms.length < 2 -> errors.algorithms = "Ensemble calibration requires at least two algorithms."
// 2. any algo missing csvPaths -> errors.csvPaths = "Ensemble mode requires one file per algorithm."
// 3. per-zone row errors -> errors.csvRowErrorsByAlgo = "{n} row error(s) across {m} file(s) must be resolved."
// 4. validateSharedFields(): age_group, country, missmat_type, nMCMC, nBurn, nThin
// 5. On success: sort algos alphabetically, build JobJson + csvSourcePaths Record
```

## NewJobView Conditional Render Structure

```
Mode Radio (unconditional)
  |
  |-- mode==="single":
  |     Algorithm field: <RadioGroup> (Phase 2 path, unchanged)
  |     File section: single <FileDropZone> (Phase 2 path, unchanged)
  |     SampleLoadRow: rendered
  |
  |-- mode==="ensemble":
        Algorithm field: <fieldset role="group"> with 3 <input type="checkbox">
                         + inline §8.2 guard below when errors.algorithms
        File section: {ensembleZoneAlgos.map((algo) => (
                        label + CsvErrorBanner? + FileDropZone + §8.2 per-zone guard?
                      ))}
        SampleLoadRow: hidden
```

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Worktree missing 04-03 preload changes**

- **Found during:** Task 2 TypeScript compilation
- **Issue:** The worktree was created before 04-03 committed its preload changes (`csvSourcePath` → `csvSourcePaths`). `src/preload/index.ts`, `src/preload/index.d.ts`, and `src/renderer/src/types/window-api.d.ts` in the worktree still had the old Phase 2 singular `csvSourcePath` signature, causing a type mismatch when `job-api.ts` was updated to use the new unified field.
- **Fix:** Applied the same preload changes that 04-03 made to the main repo, updating all three files in the worktree.
- **Files modified:** `src/preload/index.ts`, `src/preload/index.d.ts`, `src/renderer/src/types/window-api.d.ts`
- **Commit:** `c58fb4a`

**2. [Rule 1 - Bug] Phase 2 test Case 7 would fail with new ensemble branch**

- **Found during:** Task 1 — reasoning about existing test coverage
- **Issue:** The old Phase 2 test Case 7 asserted `errors.mode === "Ensemble mode is not yet available."`. Since Phase 4 removes this defensive check, the ensemble branch now fires `errors.algorithms = "Ensemble calibration requires at least two algorithms."` instead.
- **Fix:** Updated Case 7 in `test-new-job-schema.mjs` to assert the new §8.2 message. Also updated the contracts stub in that test to include Phase 4 widened types (`Algorithm | Algorithm[]`, `csv_path: string | Partial<Record<Algorithm, string>>`).
- **Files modified:** `tests/renderer/test-new-job-schema.mjs`
- **Commit:** `505c11d`

**3. [Rule 2 - Missing critical functionality] sourceRoot/repoRoot split for git worktree compatibility**

- **Found during:** Task 3 — first test run failed with "tsc compile failed" because the test's `repoRoot` resolved to the worktree root (no `node_modules`)
- **Issue:** Standard `path.resolve(__dirname, "..", "..")` pattern resolves to the worktree root in a git worktree, but `node_modules` is only in the main repo.
- **Fix:** Added `findNodeModulesRoot()` helper that walks up from `sourceRoot` until it finds a directory with `node_modules/.bin/tsc`. The `sourceRoot` (for reading source files) remains at the worktree level; `repoRoot` (for finding tsc) is resolved dynamically.
- **Files modified:** `tests/renderer/test-new-job-schema-ensemble.mjs`
- **Commit:** `1a6c4a1`

**Total deviations:** 3 auto-fixed (Rule 3 — Blocking; Rule 1 — Bug; Rule 2 — Missing critical functionality)

## Known Stubs

None — all implementation is fully wired. The per-algo drop zones render real `FileDropZone` instances with live preflight and state. The `startJob` wrapper passes through to the real IPC handler.

## Threat Surface Scan

No new network endpoints, auth paths, or external data sources introduced. Per T-04-04-03: `validateForm` sorts `state.algorithms` and aligns `csvPaths` keys 1:1 with the sorted array before building `JobJson` — algorithm and CSV cannot diverge on the wire. Test 12 asserts this property. Per T-04-04-04: `preflightCsv` enforces a 50 MB cap per file; called once per dropped File across N zones.

## Self-Check

### Files Exist
- `src/renderer/src/forms/ModeRadio.tsx`: FOUND (modified)
- `src/renderer/src/forms/new-job-schema.ts`: FOUND (modified)
- `src/renderer/src/views/NewJobView.tsx`: FOUND (modified)
- `src/renderer/src/lib/job-api.ts`: FOUND (modified)
- `tests/renderer/test-new-job-schema-ensemble.mjs`: FOUND (created)

### Commits Exist
- `505c11d`: feat(04-04): un-disable Ensemble mode radio + extend FormState — FOUND
- `c58fb4a`: feat(04-04): render ensemble form surfaces + widen startJob signature — FOUND
- `1a6c4a1`: test(04-04): add tests/renderer/test-new-job-schema-ensemble.mjs — FOUND

## Self-Check: PASSED
