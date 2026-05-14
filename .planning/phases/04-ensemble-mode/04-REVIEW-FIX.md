---
phase: 04-ensemble-mode
fixed_at: 2026-05-14T00:00:00Z
review_path: .planning/phases/04-ensemble-mode/04-REVIEW.md
iteration: 1
findings_in_scope: 13
fixed: 13
skipped: 0
status: all_fixed
---

# Phase 4: Code Review Fix Report

**Fixed at:** 2026-05-14T00:00:00Z
**Source review:** .planning/phases/04-ensemble-mode/04-REVIEW.md
**Iteration:** 1

**Summary:**
- Findings in scope: 13 (6 Critical + 7 Warning; 3 Info excluded per fix_scope)
- Fixed: 13
- Skipped: 0

## Fixed Issues

### CR-01: Worker exits before emitting error event on validate_job failure

**Files modified:** `worker/run_job.R`
**Commit:** 23f3b7b
**Applied fix:** Added `cat(jsonlite::toJSON(...), "\n", sep="")` block after the `writeLines` stderr loop and before `exit_with(1L)`. The emitted JSON event has type="error", phase="data-prep", message taken from `job_result$errors[[1]]`, and a UTC timestamp — matching the ndjson schema so the main process sets `sawTerminalEvent` rather than synthesizing a stderrTail error with raw path content.

---

### CR-02: Single-mode detection fragile against JSON parsing artifacts

**Files modified:** `worker/run_job.R`
**Commit:** de47cf6
**Applied fix:** Replaced the three-condition check (`is.character(job$params$algorithm) && length(...) == 1L && is.character(job$input$csv_path)`) with `is.character(job$params$algorithm) && !is.list(job$input$csv_path)`. This derives mode from the already-normalized job shape that `validate_job` guaranteed, rather than re-implementing the raw JSON detection. Updated the block comment accordingly.

---

### CR-03: write_misclass_csv throws bare stopifnot on NULL matrix

**Files modified:** `worker/pipeline/outputs.R`
**Commit:** 8c54931
**Applied fix:** Replaced `stopifnot(length(algo_names) >= 1)` with an explicit null/empty guard that calls `ndjson_emit(emitter, "error", "post-processing", ...)` when the matrix is absent and returns `invisible(character(0L))`. This keeps the error visible through the ndjson stream instead of propagating as a bare uncaught R condition.

---

### CR-04: EnsembleAccordionRow throws unguarded on missing per_algorithm data

**Files modified:** `src/renderer/src/components/EnsembleAccordionRow.tsx`
**Commit:** 01d4802
**Applied fix:** Changed the single-expression `const rows: CompareRow[] = result ? buildPerAlgoCompareRows(result, algo) : []` to a `let rows: CompareRow[] = []` with an `if (result) { try { rows = buildPerAlgoCompareRows(result, algo); } catch { /* per_algorithm missing */ } }` block. Prevents an unguarded throw from crashing the React render tree when `per_algorithm` is null or missing the requested algo key.

---

### CR-05: IPC type widening gap — csvSourcePaths typed as Record<string, string>

**Files modified:** `src/preload/index.d.ts`, `src/preload/index.ts`
**Commit:** cd5d910
**Applied fix:** Added `Algorithm` to the import list in both files and changed the `csvSourcePaths` parameter of `job.start` from `string | Record<string, string>` to `string | Record<Algorithm, string>`. TypeScript now rejects renderer-side callers that pass unknown or misspelled algorithm keys at compile time.

---

### CR-06: validate_job ensemble: NULL algorithm emits wrong frozen error

**Files modified:** `worker/pipeline/job_schema.R`
**Commit:** 92260c8
**Applied fix:** Added a type guard `if (is.null(algorithm_raw) || !is.character(algorithm_raw))` before the `length(algorithm_raw) < 2L` check. A missing or non-character algorithm field now emits a clear descriptive error ("job.json: 'params.algorithm' is required and must be a non-empty string array.") rather than the semantically wrong frozen `ensemble_needs_two_algos` message.

---

### WR-01: validateForm uses only first algorithm's column headers for all CSVs

**Files modified:** `src/renderer/src/forms/new-job-schema.ts`
**Commit:** 1388555
**Applied fix:** Added a column-name consistency check (check 5 in the ensemble validation sequence) that compares `csvIdColumnsByAlgo` and `csvCauseColumnsByAlgo` across all algorithms that have uploaded CSVs. If any mismatch is found, sets `errors.csvPaths` to "All algorithm CSV files must use the same ID and cause column names." — surfaces the constraint at submit time rather than letting the worker fail on the second CSV. All 12 existing schema tests pass.

---

### WR-02: display_names_union accumulates duplicate keys via c()

**Files modified:** `worker/pipeline/calibration.R`
**Commit:** 2f86f29
**Applied fix:** Replaced `display_names_union <- c(display_names_union, cm$display_names)` with `display_names_union[names(cm$display_names)] <- cm$display_names`. The named-list assignment deduplicates by overwriting existing keys in place rather than appending, producing a deterministic single-entry-per-cause result.

---

### WR-03: MatrixTab hardcodes "eava" as fallback in ensemble mode

**Files modified:** `src/renderer/src/views/results/MatrixTab.tsx`
**Commit:** 9d78a0d
**Applied fix:** Added `if (algos.length === 0) return null;` guard before the `currentAlgo` assignment, and changed `activeAlgo ?? algos[0] ?? "eava"` to `activeAlgo ?? algos[0]!`. The hardcoded "eava" fallback was removed since `buildMatrixRows(result, "eava")` throws if "eava" is absent, which would crash the render tree.

---

### WR-04: createJob ensemble branch duplicates validateCsvSources validation

**Files modified:** `src/main/jobs/manager.ts`
**Commit:** 5700f61
**Applied fix:** Removed the 20-line redundant inner validation block (null check, empty keys check, per-key allowlist check, per-path format check with `mainLogger.warn`) from `createJob`'s ensemble branch. The IPC handler's `validateCsvSources()` call is now the single validation gate. Added a comment documenting that `createJob` requires pre-validated input. All 7 ensemble manager tests pass.

---

### WR-05: ndjson.R emits "warn" events with no matching TypeScript type

**Files modified:** `src/shared/contracts.ts`
**Commit:** 2d80c7b
**Applied fix:** Added a `WarnEvent` interface (`type: "warn"; phase: NdjsonPhase; message: string; timestamp: string; algorithm?: Algorithm`) and included it in the `NdjsonEvent` discriminated union. TypeScript can now narrow on `event.type === "warn"` without falling into the `never` branch of exhaustive switches.

---

### WR-06: Test 4 does not assert no ghost job dir after 50 MB rejection

**Files modified:** `tests/main/test-ensemble-manager.mjs`
**Commit:** 3d59e86
**Applied fix:** Added a check after the catch block that inspects `path.join(userDataDir, "jobs")` — if the directory exists, asserts `readdirSync(jobsDir).length === 0`. This will catch future refactors that move `ensureJobDir()` before the file-size loop, which would leak ghost job dirs. All 7 manager tests pass.

---

### WR-07: CompareChart ErrorBar receives absolute CI bounds instead of offsets

**Files modified:** `src/renderer/src/lib/results-transform.ts`
**Commit:** d918e3e
**Applied fix:** Changed `ci: [ciLow, ciHigh]` to `ci: [calibrated - ciLow, ciHigh - calibrated]` in both `buildCompareRows` and `buildPerAlgoCompareRows`. Recharts `<ErrorBar direction="y">` treats the two-element array as `[errorBelow, errorAbove]` — offsets from the bar value — not absolute axis positions. The old code drew error bars at incorrect positions (e.g., `34.82 - 20.11 = 14.71` and `34.82 + 47.23 = 82.05` instead of `20.11` and `47.23`). Updated the JSDoc comment in `CompareRow` to document the offset semantics. All results-transform tests pass.

---

_Fixed: 2026-05-14T00:00:00Z_
_Fixer: Claude (gsd-code-fixer)_
_Iteration: 1_
