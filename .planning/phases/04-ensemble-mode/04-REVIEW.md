---
phase: 04-ensemble-mode
reviewed: 2026-05-14T00:00:00Z
depth: standard
files_reviewed: 38
files_reviewed_list:
  - resources/samples/sample-jobs/sample-job-ensemble-2.json
  - resources/samples/sample-jobs/sample-job-ensemble-3.json
  - scripts/smoke/phase-04-ensemble-calib-win01.md
  - scripts/smoke/phase-04-ensemble-macos.md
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
  - src/renderer/src/types/window-api.d.ts
  - src/renderer/src/views/NewJobView.tsx
  - src/renderer/src/views/ProgressView.tsx
  - src/renderer/src/views/ResultsView.tsx
  - src/renderer/src/views/results/CompareTab.tsx
  - src/renderer/src/views/results/FilesTab.tsx
  - src/renderer/src/views/results/MatrixTab.tsx
  - src/shared/contracts.ts
  - tests/main/test-ensemble-manager.mjs
  - tests/renderer/test-ensemble-results-transform.mjs
  - tests/renderer/test-new-job-schema-ensemble.mjs
  - tests/renderer/test-new-job-schema.mjs
  - tests/renderer/test-results-transform.mjs
  - tests/test_ensemble_outputs.R
  - tests/test_job_schema_ensemble.R
  - worker/pipeline/calibration.R
  - worker/pipeline/cli.R
  - worker/pipeline/job_schema.R
  - worker/pipeline/ndjson.R
  - worker/pipeline/outputs.R
  - worker/run_job.R
findings:
  critical: 6
  warning: 7
  info: 3
  total: 16
status: issues_found
---

# Phase 4: Ensemble Mode — Code Review Report

**Reviewed:** 2026-05-14T00:00:00Z
**Depth:** standard
**Files Reviewed:** 38
**Status:** issues_found

## Summary

Phase 4 adds ensemble calibration across all three layers (R worker, Electron main, React renderer). The overall architecture is sound and the no-silent-fallback invariant is consistently enforced. However, six blockers were found spanning incorrect error-emitter behaviour on early exit, a race-free but logically broken single-mode detect in the worker, a type-safety gap in the IPC narrowing surface, silent data corruption in the ensemble misclass-CSV writer, a missing-data silent crash path in the accordion renderer, and an untested but ship-blocking scenario in the test suite. Seven additional warnings cover edge cases that degrade robustness without causing immediate crashes.

---

## Critical Issues

### CR-01: Worker exits before emitting error event on `validate_job` failure (run_job.R)

**File:** `worker/run_job.R:88-94`

**Issue:** When `validate_job` returns `ok=FALSE`, the code writes each error to `stderr` and calls `exit_with(1L)` — but the ndjson emitter has not been opened yet (it is opened at line 111). This means the renderer's `sawTerminalEvent` flag stays `false`, forcing the main process to synthesize an `error` event from `stderrTail`. That synthetic event contains the raw R error text, not a DESIGN.md §5 frozen message. The JOB-07 guarantee (no CSV content in logs) is at risk because the job validation error can include file paths from `csv_path` validation (e.g., "file not found: C:\Users\...").

```r
# CURRENT (lines 88-94): emitter not yet open; errors go only to stderr
job_result <- validate_job(job_raw)
if (!isTRUE(job_result$ok)) {
  for (err in job_result$errors) {
    writeLines(err, con = stderr())    # no ndjson event
  }
  exit_with(1L)                        # no frozen_error() wrapper
}

# FIX: open the emitter first (or emit to stdout before opening the file),
# then emit the validation errors as ndjson before exiting.
# At minimum, wrap with frozen_error("r_crash") to avoid leaking path content:
if (!isTRUE(job_result$ok)) {
  for (err in job_result$errors) {
    writeLines(err, con = stderr())
  }
  # Emit a terminal ndjson line to stdout so the main process sees it:
  cat(jsonlite::toJSON(list(
    type = "error", phase = "data-prep",
    message = job_result$errors[[1]],
    timestamp = format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC")
  ), auto_unbox = TRUE), "\n", sep = "")
  exit_with(1L)
}
```

---

### CR-02: Single-mode detection in `run_job.R` will silently misclassify ensemble jobs where `csv_path` is a JSON object but `algorithm` is still a scalar (R parsing artifact)

**File:** `worker/run_job.R:125-127`

**Issue:** The single-mode detection gate is:

```r
single_mode <- is.character(job$params$algorithm) &&
               length(job$params$algorithm) == 1L &&
               is.character(job$input$csv_path)
```

`jsonlite::fromJSON(..., simplifyVector=TRUE)` will parse a JSON array of one string `["eava"]` as a character vector of length 1 in R — `is.character` returns `TRUE` and `length == 1L`. So a job sent from the renderer in ensemble mode with exactly one algorithm selected (which `validate_job` already rejects, but if the renderer somehow sends `algorithm: ["eava"]` with a map `csv_path`) would be incorrectly routed to the single-algorithm branch, which then calls `is.character(job$input$csv_path)`. Since `csv_path` is a named list (JSON object), that returns `FALSE`, and the code falls through to the ensemble branch — this particular case is safe. However, the comment in `validate_job` says "detection rule: shape of params$algorithm is authoritative", but the *worker's* gate uses a different combined check. The logic is fragile: any future caller that sends a length-1 character vector for `algorithm` with a scalar `csv_path` would be accepted by both the single-mode validate path AND the single-mode dispatch. The authoritative check should be aligned with `validate_job`'s detection rule, or the worker should re-use `validate_job` output to determine mode.

**Fix:** After `validate_job`, derive mode from the normalized output rather than re-implementing detection:

```r
# After validate_job passes:
job <- job_result$normalized
single_mode <- is.character(job$params$algorithm) && !is.list(job$input$csv_path)
```

This is equivalent to the current logic for valid jobs, but uses the normalized shape (which `validate_job` guarantees) instead of raw JSON parsing ambiguities.

---

### CR-03: `write_misclass_csv` silently writes wrong filename for single-mode jobs that happen to be routed through the ensemble branch

**File:** `worker/pipeline/outputs.R:528`

**Issue:** `write_misclass_csv` determines single vs. ensemble purely by counting keys in `misclassification_matrix`:

```r
is_ensemble_write <- length(algo_names) > 1L
```

For a single-algorithm run, the misclassification matrix has exactly 1 key (e.g., `"eava"`), so it correctly writes `misclass_matrix.csv`. But for an ensemble run where `mmat_source` is `NULL` (all four field names absent from the vacalibration result), `misclassification_matrix` is `NULL` and `names(NULL)` returns `NULL`. The `stopifnot(length(algo_names) >= 1)` on line 523 will then throw a bare `stopifnot` error with no meaningful message, and the emitter is already closed in the error handler, so the error propagates through `tryCatch` in `run_job.R` as an uncaught condition with a message like "length(algo_names) >= 1 is not TRUE" — not a frozen error, and logged to stderr only.

**Fix:** Replace the `stopifnot` with an explicit check that emits a frozen error and permits NULL:

```r
if (is.null(result_obj$misclassification_matrix) || length(names(result_obj$misclassification_matrix)) == 0L) {
  if (!is.null(emitter)) {
    ndjson_emit(emitter, "error", "post-processing",
                "No misclassification matrix available in result object.")
  }
  return(invisible(character(0L)))
}
```

---

### CR-04: `EnsembleAccordionRow` calls `buildPerAlgoCompareRows` which can throw; the throw is unguarded and will crash the React render tree

**File:** `src/renderer/src/components/EnsembleAccordionRow.tsx:124`

**Issue:**

```tsx
const rows: CompareRow[] = result ? buildPerAlgoCompareRows(result, algo) : [];
```

`buildPerAlgoCompareRows` throws if `result.per_algorithm` is null or missing the requested `algo`. Both conditions can occur legitimately: (a) a result.json from an older worker build where `per_algorithm` is `null` even though `ensemble` is `true` (worker contract violation, but the renderer must not crash), and (b) a partial result where the worker wrote ensemble=true but per_algorithm is missing an algo key. Neither case is guarded. The thrown error is not caught, so React renders a blank screen with no error boundary message (the nearest error boundary is at the app root, not per-tab).

**Fix:** Wrap in a try/catch at the call site:

```tsx
let rows: CompareRow[] = [];
if (result) {
  try {
    rows = buildPerAlgoCompareRows(result, algo);
  } catch {
    // per_algorithm data missing for this algo — render empty chart
  }
}
```

Alternatively, add a null guard in `buildPerAlgoCompareRows` to return `[]` instead of throwing when `per_algorithm` is null, reserving the throw only for the `ensemble !== true` programming error.

---

### CR-05: IPC contract type widening gap — `window.api.job.start` accepts `Record<string, string>` but `manager.ts` validates against `VALID_ALGO_KEYS: ReadonlySet<string>` of Algorithm values; TypeScript does not prevent sending arbitrary string keys from the renderer

**File:** `src/preload/index.d.ts:138` and `src/preload/index.ts:261`

**Issue:** The `JobApi.start` signature in `index.d.ts` and the actual implementation in `index.ts` both declare `csvSourcePaths: string | Record<string, string>` (not `Record<Algorithm, string>`). This is intentionally widened so the renderer can pass arbitrary algo keys. However, the result is that TypeScript will not flag a renderer-side bug where an unknown key (e.g., `"eava "` with a trailing space, or `"EAVA"` uppercase) is passed. The main-process `validateCsvSources` will catch it at runtime, but the compile-time type surface provides no protection and the error message ("Unknown algorithm key in csvSourcePaths.") surfaces to the user without naming the bad key, making debugging difficult.

**Fix:** Tighten the type to `Record<Algorithm, string>` on both the declaration and the preload implementation, accepting that TypeScript now requires callers to supply valid Algorithm keys:

```typescript
// index.d.ts line 138:
start(jobJson: JobJson, csvSourcePaths: string | Record<Algorithm, string>): Promise<JobStartResult>;
```

Import `Algorithm` into `index.d.ts` (it already imports from `@shared/contracts`). The type widening is unnecessary because the renderer only ever constructs this from `FormState.csvPaths` which is already typed `Partial<Record<Algorithm, string>>`.

---

### CR-06: `validate_job` ensemble branch: `algorithm_raw` length check `< 2L` fires even when `algorithm_raw` is `NULL` or not character — producing misleading `ensemble_needs_two_algos` error when the real issue is a missing or wrong-typed `algorithm` field

**File:** `worker/pipeline/job_schema.R:169`

**Issue:**

```r
if (length(algorithm_raw) < 2L) {
  add_error(frozen_error("ensemble_needs_two_algos"))
```

`length(NULL) == 0L < 2L`, so a job with a completely missing `params.algorithm` field that also has a list `csv_path` (triggering ensemble detection via `is_ensemble <- is.list(csv_path_raw)`) will emit "Ensemble calibration requires at least two algorithms." — the DESIGN.md §8.2 frozen message — when the true problem is a malformed job.json with no algorithm field at all. The correct frozen error for a missing algorithm field would be the unsupported_algorithm message or a more specific validation error. This misleads users and violates the "verbatim" contract goal (the message is technically verbatim but semantically wrong).

**Fix:** Add a type check before the length check:

```r
if (is.null(algorithm_raw) || !is.character(algorithm_raw)) {
  add_error("job.json: 'params.algorithm' is required and must be a non-empty string array.")
} else if (length(algorithm_raw) < 2L) {
  add_error(frozen_error("ensemble_needs_two_algos"))
} else if (length(algorithm_raw) > 3L) {
  ...
}
```

---

## Warnings

### WR-01: `validateForm` ensemble branch uses only the first algorithm's preflight headers for `id_column`/`cause_column` — silently discards per-algo header information for all other algorithms

**File:** `src/renderer/src/forms/new-job-schema.ts:342-344`

**Issue:**

```typescript
const firstAlgo = sortedAlgos[0]!;
const id_column = state.csvIdColumnsByAlgo[firstAlgo] ?? "ID";
const cause_column = state.csvCauseColumnsByAlgo[firstAlgo] ?? "cause";
```

The ensemble `JobJson` has a single `id_column`/`cause_column` shared across all algorithm CSVs. If users upload CSVs with different column names (e.g., EAVA CSV uses `"ID"` but InSilicoVA CSV uses `"id"`), the worker will fail on the second CSV's column lookup. The comment says "the worker re-validates each CSV's header independently" — but the worker uses the single `job$input$id_column` for every per-algorithm CSV read (run_job.R lines 230-231: `id_column = job$input$id_column`). The worker will emit an error but the user gets no UI warning that column names must be consistent.

**Fix:** At minimum, add a pre-validation check in `validateForm` or in `onFileSelectedForAlgo` that warns when column names differ across zones. Better: document the constraint in the per-zone FileDropZone label.

---

### WR-02: `run_ensemble_calibration` accumulates `display_names_union` by `c()` concatenation, which creates duplicate keys when the same cause name appears in multiple algos' display_names

**File:** `worker/pipeline/calibration.R:302`

**Issue:**

```r
display_names_union <- c(display_names_union, cm$display_names)
```

R's `c()` on named lists does NOT deduplicate keys — it appends all key-value pairs. If all three algorithms have `list(pneumonia = "Pneumonia")`, the resulting `display_names_union` will have three `"pneumonia"` keys. When `jsonlite::toJSON` serializes a named list with duplicate keys, it emits only the last occurrence (or the first, depending on version). The TypeScript `Record<string, string>` type also has undefined behavior for duplicate keys in JSON. The result is that `cause_display_names` in result.json is non-deterministic.

**Fix:** Deduplicate after the loop, or merge explicitly:

```r
# Replace the c() call with a merge that lets later entries overwrite:
display_names_union[names(cm$display_names)] <- cm$display_names
```

---

### WR-03: `MatrixTab` ensemble branch — `algos[0]` fallback hardcodes `"eava"` as the default sub-tab algorithm

**File:** `src/renderer/src/views/results/MatrixTab.tsx:114`

**Issue:**

```tsx
const currentAlgo: Algorithm = activeAlgo ?? algos[0] ?? "eava";
```

The triple-fallback `?? "eava"` is incorrect: if `algos` is empty (which should not happen in ensemble mode but could if `result.algorithm` is corrupted), the component calls `buildMatrixRows(result, "eava")`, which throws `No misclassification matrix for algorithm "eava"`. That unguarded throw propagates out of the render function and crashes the React tree. The fallback should render an empty state instead of defaulting to a potentially-absent algorithm.

**Fix:**

```tsx
if (algos.length === 0) return null;  // defensive: shouldn't happen in ensemble mode
const currentAlgo: Algorithm = activeAlgo ?? algos[0]!;
```

---

### WR-04: `createJob` ensemble branch re-validates `csvSourcePaths` already validated by `validateCsvSources` — divergent logic could accept a record in one check but reject it in the other

**File:** `src/main/jobs/manager.ts:236-255`

**Issue:** `validateCsvSources` is called by the IPC handler (line 496) before `createJob`. Inside `createJob`'s ensemble branch, the same validation logic is duplicated (lines 236-255): checking `!= null`, checking `typeof === "object"`, iterating keys, calling `VALID_ALGO_KEYS.has`, calling `validateCsvSourcePath`. The duplication itself is not a bug, but if either check evolves without updating the other, they will diverge — one could accept input the other rejects, or vice versa. Specifically, the inner `createJob` check (line 251) calls `mainLogger.warn` before throwing, which the outer handler does not expect (it catches the thrown Error at line 515 and re-logs as "job-start-failed"). This means the warn log appears even though the outer handler's error path will also log "job-start-failed", producing double log entries for the same rejection.

**Fix:** Remove the redundant inner validation block in `createJob` and trust that `validateCsvSources` in the IPC handler is the single validation gate. `createJob` should document that it requires pre-validated input.

---

### WR-05: `ndjson.R` allowlist includes `"warn"` as a valid type, but `NdjsonEvent` in `contracts.ts` only defines `ProgressEvent | DoneEvent | ErrorEvent` — no `WarnEvent`

**File:** `worker/pipeline/ndjson.R:7` cross-referenced with `src/shared/contracts.ts:126`

**Issue:**

```r
NDJSON_VALID_TYPES <- c("progress", "done", "error", "warn")
```

The R worker uses `"warn"` for `plot_vacalib` fallback messages (calibration.R lines 164-167, 367-370). These events are emitted to the ndjson stream and forwarded to the renderer via `job:progress` IPC. However, `NdjsonEvent = ProgressEvent | DoneEvent | ErrorEvent` — there is no `WarnEvent` type. The TypeScript discriminated union will not narrow on `event.type === "warn"`, and the `LogContainer` renders `event.type` in gray-500 text. Warn events will render with the literal string "warn" in the type column without any amber styling, even though the UI-SPEC notes amber warning styling for cancelled lines. Not a security issue, but the type mismatch means `event.message` on a "warn" event is never guarded and TypeScript types the `event` as `never` in the default branch of any exhaustive switch.

**Fix:** Either add a `WarnEvent` interface to `contracts.ts` and include it in `NdjsonEvent`, or change the R worker to emit `"progress"` for plot fallback warnings (since they are non-fatal and should not alarm the user).

---

### WR-06: `test-ensemble-manager.mjs` test 4 (50 MB cap) does not verify that NO job-dir files are created when the second file (insilicova) is oversized — the first file (eava) is small, and the early-validation loop in `createJob` stats all files BEFORE allocating `jobId`, but this ordering could silently change

**File:** `tests/main/test-ensemble-manager.mjs:525-530`

**Issue:**

```javascript
// No input_<algo>.csv files should be created (job dir may or may not exist)
// since the validation is per-file, the job dir might not yet exist
rmSync(userDataDir, { recursive: true, force: true });
```

The test comments note ambiguity: the job dir "may or may not exist". In the current `createJob` implementation, the 50 MB stat loop runs before `randomUUID()` and `ensureJobDir()`, so no job dir is created on rejection. However, the test does not assert this — it only asserts that the error message is correct. If a future refactor moves `ensureJobDir` before the file-size loop (to pre-allocate the dir), this test would still pass even though a ghost job dir was leaked. The assertion should explicitly check that no job dirs exist in `userDataDir` after the rejection.

**Fix:**

```javascript
// After catch block, before cleanup:
const jobsDir = path.join(userDataDir, "jobs");
if (existsSync(jobsDir)) {
  assert.equal(readdirSync(jobsDir).length, 0, "No job dir should exist after 50MB rejection");
}
```

---

### WR-07: `CompareChart` passes `ci: [ciLow, ciHigh]` as absolute percentage values to Recharts `<ErrorBar>` — but Recharts `ErrorBar` with `direction="y"` interprets a `[low, high]` array as OFFSETS from the bar value, not absolute bounds

**File:** `src/renderer/src/components/CompareChart.tsx:139-141` and `src/renderer/src/lib/results-transform.ts:111`

**Issue:** The comment in `results-transform.ts` line 139 says "we pass the absolute bounds and let Recharts compute the offset internally." However, Recharts `<ErrorBar dataKey="ci">` when given a two-element array `[low, high]` treats those as `[errorBelow, errorAbove]` — i.e., the distance below and above the bar value, not absolute positions. When `calibrated = 34.82`, `ciLow = 20.11`, and `ciHigh = 47.23`, Recharts will draw error bars at `34.82 - 20.11 = 14.71` and `34.82 + 47.23 = 82.05` — completely wrong. The correct values to pass are `[calibrated - ciLow, ciHigh - calibrated]`.

This is a data rendering bug that makes calibrated interval bars visually incorrect for all runs. The bug exists in Phase 2 as well (not introduced by Phase 4) but is being reviewed here because Phase 4 introduces the same pattern in `buildPerAlgoCompareRows`.

**Fix:**

```typescript
// In buildCompareRows and buildPerAlgoCompareRows:
ci: [calibrated - ciLow, ciHigh - calibrated],  // Recharts offset semantics
```

---

## Info

### IN-01: `LogContainer` uses array index `i` as React list `key` for event rows — will cause spurious re-renders and mismatched DOM nodes when events are prepended or removed (capped at 5000)

**File:** `src/renderer/src/components/LogContainer.tsx:166`

**Issue:**

```tsx
{visible.map((event, i) => (
  <div key={i} className="...">
```

Using the array index as key means that when the oldest events are sliced off (the 5000-cap path at line 108: `events.slice(events.length - MAX_LOG_LINES)`), React keys shift by the truncation count, forcing a full DOM re-render of every visible row. For a long-running ensemble run that hits the cap, this causes a visible flash. The `event.timestamp` combined with `event.type` and `event.message` would make a more stable key, though it is not guaranteed unique. A monotonic sequence number added to the event would be the correct fix.

---

### IN-02: `test-ensemble-results-transform.mjs` uses `process.exit(1)` inside `fail()` — any single test failure aborts the remaining tests, making it impossible to see all failures at once

**File:** `tests/renderer/test-ensemble-results-transform.mjs:210-213`

**Issue:**

```javascript
function fail(name, err) {
  console.error(`[FAIL] ${name}:`, err && err.message ? err.message : err);
  process.exit(1);   // aborts after first failure
}
```

`test-new-job-schema-ensemble.mjs` uses the accumulate-and-summarize pattern (lines 67-74) which is better. The ensemble-results-transform harness uses fail-fast, meaning if test 2 fails, tests 3-6 never run and the developer cannot see if they would have passed.

---

### IN-03: `src/renderer/src/types/window-api.d.ts` duplicates type definitions already expressed in `src/preload/index.ts` — two sources of truth for the IPC API shape

**File:** `src/renderer/src/types/window-api.d.ts` (entire file)

**Issue:** `index.ts` defines all types locally (lines 27-105) and exports `RendererApi`. `window-api.d.ts` re-declares those same types (`JobStartResult`, `JobCancelResult`, etc.) and the `RendererApi` interface. If `index.ts` adds a new field to `job.start` (e.g., a new optional parameter), `window-api.d.ts` may not be updated, causing TypeScript to silently accept calls that mismatch the actual implementation.

**Fix:** Export `RendererApi` from `index.ts` (already done via `export type RendererApi = typeof api`) and have `window-api.d.ts` import it:

```typescript
import type { RendererApi } from "../../preload/index";
declare global {
  interface Window { api: RendererApi; }
}
```

This eliminates the duplicate declaration entirely.

---

_Reviewed: 2026-05-14T00:00:00Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
