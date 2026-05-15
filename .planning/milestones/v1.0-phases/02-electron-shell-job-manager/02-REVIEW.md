---
phase: 02
status: fixed
date: 2026-05-11
fixed_at: 2026-05-11
depth: deep
files_reviewed: 56
findings:
  blocker: 1
  warning: 14
  info: 6
  total: 21
fixes:
  BL-01: FIXED   # ProgressView state reset on rerun
  WR-01: FIXED   # shell.openPath path allowlist (jobsRoot)
  WR-02: FIXED   # shell.copyFile src path allowlist (jobsRoot)
  WR-03: FIXED   # openPath input validation (string + non-empty)
  WR-04: FIXED   # cross-platform basename helper (Windows \ vs POSIX /)
  WR-05: FIXED   # spawn 'error' translates to synthetic exit
  WR-06: DEFERRED # cancel UX unconditional flip is contract per 02-05-SUMMARY
  WR-07: FIXED   # RadioGroup tabIndex when value === null
  WR-08: FIXED   # dropped STAN_LABELS dead code; literals stay in comments
  WR-09: FIXED   # useMemo for PhaseStrip computeStepStates
  WR-10: FIXED   # cap latestPhase backward scan window
  WR-11: FIXED   # NumberInput parseInt + schema integer check
  WR-12: FIXED   # case-preserved id_column / cause_column via PreflightHeaders
  WR-13: FIXED   # 50 MB cap enforced in main.createJob
  WR-14: DEFERRED # linked to WR-06 — same contract constraint
  IN-01: FIXED   # explicit webSecurity / allowRunningInsecureContent
  IN-02: FIXED   # app.whenReady().then().catch()
  IN-03: WONTFIX # _build pattern refactor — out of fix scope
  IN-04: WONTFIX # byte-for-byte fixture infra — out of fix scope
  IN-05: FIXED   # FilesTab Number.isNaN consistency
  IN-06: WONTFIX # AbortController modernization — v2 nice-to-have
---

<!--
WR-06 / WR-14 DEFERRAL RATIONALE
================================
The reviewer's WR-06/WR-14 fix is to NOT call setStatus("cancelled") when
cancelJob returns {ok:false} (worker already exited / no running job),
letting the actual terminal event decide the banner.

02-05-SUMMARY.md explicitly documents the OPPOSITE behavior as a contract:

  > "Cancel UX: setStatus('cancelled') runs unconditionally on confirm. If
  >  the main-side cancelJob call returns ok:false (e.g., race: worker
  >  exited between Cancel and our IPC), the UI still flips to the cancelled
  >  state — the user's intent is what drives the banner. The synthetic
  >  terminal-event path in 02-03's manager.ts ensures the underlying job
  >  state is consistent regardless of timing."

The fix-scope instructions forbid breaking 02-XX-SUMMARY.md contracts. The
correct path is a future plan that revises the cancel UX contract first,
then fixes the renderer to match. Filed for Phase 4 / Phase 5 backlog.
-->


# Phase 02 Code Review — Electron Shell + Job Manager

**Reviewed:** 2026-05-11
**Scope:** Phase 2 source (`src/main/**`, `src/preload/**`, `src/renderer/**`, `src/shared/**`, `tests/main/**`, `tests/renderer/**`, `scripts/smoke/phase-02-e2e.md`, `electron.vite.config.ts`, `package.json`, tsconfigs)
**Status:** issues_found

## Summary

The Phase 2 implementation correctly enforces most of the architecture's hard rules: the renderer never imports `child_process`, never touches `ipcRenderer` directly, and runs with `contextIsolation: true / nodeIntegration: false / sandbox: true`. The job manager spawns Rscript via `child_process.spawn(...)` with array argv (no shell, no interpolation), generates jobIds server-side, validates the CSV with `fs.stat().isFile()` before copy, and SIGTERM→3s→SIGKILL is wired with a status flip on the child's `exit` event (T-03-05 ghost-cancel defense holds).

That said, the review surfaced a number of real defects. The single BLOCKER is a state-leak bug in `ProgressView` whose user-visible effect is "running a second calibration after one has finished shows the previous run's banner/title/error message until the second run produces its first event." Beyond that, the renderer hands main-process IPC handlers (`openPath`, `copyFile`, `showSaveDialog`, `setTitle`) entirely unvalidated string payloads from `window.api.shell.*`; `openPath` in particular invokes `shell.openPath(String(p))` on whatever the caller sends (including `file://` URLs or arbitrary OS paths), and `copyFile` will overwrite any destination the renderer asks for. None of these are renderer-side-exploitable in the current code base (the renderer only ever passes paths derived from main's stat), but the surface is broader than the threat-model claims.

There is also a subtle JOB-07 hole: the `MatrixTab` and `FilesTab` components match `currentResultFiles` entries against canonical filenames using `path.endsWith("/" + name)` — which fails on Windows (path separator is `\`). This is a real Phase 3 regression hiding in Phase 2 code (Phase 3 is the Windows installer phase per CLAUDE.md). Phase 2's macOS smoke will not catch it.

## BLOCKER Findings

### BL-01: ProgressView leaks terminal state across consecutive jobs

**File:** `src/renderer/src/views/ProgressView.tsx:86-89` + `141-145`
**Severity:** BLOCKER (state corruption / wrong user-visible content)

**Issue:** `status`, `lastErrorMessage`, and `fetchingResult` are component-local `useState`/`useRef` values that are initialized once on mount. The `useEffect` at line 109-151 re-subscribes when `currentJob` changes, but it does NOT reset these three state slots. Concretely:

1. User runs job A → worker emits `error` → `setStatus("failed")`, `setLastErrorMessage("foo")`, FailedBanner renders.
2. User clicks "Start new job" → `resetForNewJob()` clears the store, view switches to NewJobView. ProgressView UNMOUNTS, so this scenario is safe.
3. BUT: user runs job A → `done` → `setStatus("done")`, `fetchingResult.current = true`. User clicks "View Results", then later navigates back to "New job" tab WITHOUT clicking Start-new-job, fills the form again, hits Run. `setCurrentJob(record)` updates the store; ProgressView re-renders BUT IT IS STILL MOUNTED (`AnimatePresence mode="wait"` only unmounts the OUTGOING view). Wait — actually, looking at ViewSwitcher.tsx, transitioning "new-job"→"progress"→"results"→"new-job"→"progress" does unmount and remount ProgressView each time it leaves the active view, so for the user flow this is mostly safe.
4. The real failure mode: in `onRun()` (NewJobView.tsx:134), `useAppStore.getState().resetForNewJob()` is called, then `setCurrentJob(record)` then `setView("progress")`. AnimatePresence will animate the new ProgressView in fresh. So for the "View Results → New Job → Run again" path, state IS reset.
5. **The real bug:** Run job A → it succeeds → DoneBanner renders. User clicks the "Progress" tab in the TopBar instead of "View Results" — this fires `setView("progress")` without `resetForNewJob()` or `setCurrentJob()`. ProgressView is already showing because we were on "progress". No state change. Fine.
6. **Confirmed bug:** in `onConfirmCancel` (line 157-172), `setStatus("cancelled")` is called regardless of whether `cancelJob` returned ok. The `useEffect` deps array `[currentJob, displayAlgo, setResult, setResultFiles]` will re-fire and re-subscribe on every render that the deps change. `displayAlgo` is `useMemo`-stable, but `setResult` and `setResultFiles` are NOT stable Zustand actions (they would be if pulled via the per-selector pattern; the code uses that pattern, so they should be stable across renders within one store instance). So this isn't a re-subscription bug.

**Actual defect:** `fetchingResult.current` is set to `true` when the first `done` event arrives but it is **NEVER reset to false** for the same job. If the worker emits a duplicate `done` (e.g., the synthetic terminal event in manager.ts line 191-208 emits AFTER the real `done` event because `sawTerminalEvent` is set to `true` on the first `done`, so this is OK). HOWEVER, if subsequent jobs are run within the same ProgressView mount lifetime (e.g., via hot-reload in dev, or any path that updates `currentJob` without remount), `fetchingResult.current === true` from the previous run will block the new job's `fetchResult` call.

**Independent of the above:** the `status` `useState("running")` initial value is set ONCE at mount. The hook deps array `[currentJob, ...]` means the subscription re-fires when `currentJob` changes — but `setStatus("running")` is never called inside the effect, so a remounted view starting from a non-fresh state (e.g., a previous failed run still in the store) will show whatever the last `setStatus(...)` left in place. Specifically: if `currentJob` is updated in place (same React fiber), the existing `status === "done"` and `lastErrorMessage` from the previous run will persist visually until the new job's first event arrives, and `fetchingResult.current` blocks the new `fetchResult` call.

The `useEffect` cleanup correctly unsubscribes from the IPC stream, but does not reset state. The fix is one of:

```tsx
useEffect(() => {
  if (!currentJob) return;
  // Reset view-local state for the new job.
  setStatus("running");
  setLastErrorMessage("");
  fetchingResult.current = false;

  const unsubscribeStore = driveStoreFromProgress(currentJob.id);
  // ... rest of the effect
}, [currentJob, displayAlgo, setResult, setResultFiles]);
```

This is BLOCKER because the user-visible failure (showing a stale Cancel/Done/Failed banner during the first ~1s of a new run, or silently skipping the result fetch on a second run) directly contradicts the "user's intent is what drives the banner" contract documented in 02-05-SUMMARY.md, and breaks the Run→Progress→Done→New-job→Run→Progress retry loop that 02-07 Test 6 exercises.

---

## WARNING Findings

### WR-01: `shell.openPath` accepts arbitrary strings without path-allowlist validation

**File:** `src/main/index.ts:143-145`

**Issue:**
```ts
ipcMain.handle(IPC.shellOpenPath, async (_e, p: unknown) => {
  return await shell.openPath(String(p));
});
```

The renderer can pass any string — including `file:///etc/passwd`, an absolute path outside the job directory, or even a URL scheme (`http://`, `vscode://`, …). `shell.openPath` will hand it to the OS default handler with the user's privileges. The threat model in 02-06-SUMMARY.md (T-06-01) claims "the renderer never constructs paths from user input" — this is true today, but the IPC handler does not enforce that contract. Any future renderer regression that passes user-derived input here becomes an OS-level "open arbitrary file" gadget.

**Fix:** Constrain to known-good paths.
```ts
ipcMain.handle(IPC.shellOpenPath, async (_e, p: unknown) => {
  const requested = path.resolve(String(p ?? ""));
  // Allowlist: must be under jobsRoot() (this user's job directories).
  const allowedRoot = jobsRoot();
  if (!requested.startsWith(allowedRoot + path.sep)) {
    mainLogger.warn("open-path-rejected", { reason: "outside jobs root" });
    return "rejected: path outside jobs root";
  }
  return await shell.openPath(requested);
});
```

### WR-02: `shell.copyFile` writes to any destination the renderer requests, without confirmation

**File:** `src/main/index.ts:157-173`

**Issue:** `fs.copyFile(String(args.src), String(args.dest))` happily overwrites any path the renderer hands it. Today the renderer only passes destinations chosen via `dialog.showSaveDialog` (which the OS already gates), and sources are job-dir-relative — but the handler does not enforce either constraint. A future renderer bug that lets `dest` be `/etc/hosts` or `args.src` be `/etc/passwd` (followed by `dest` set to a publicly-shared location) would silently succeed.

**Fix:** Validate `src` against the job tree allowlist (must resolve under `jobsRoot()`). Optionally reject overwrites of files outside a user-blessed directory (e.g., require `dest` to be inside the user's home `Documents`/`Downloads`, or simply trust the save-dialog return value because the OS user chose it). At minimum, log the resolved paths so JOB-07 audit catches regressions.

### WR-03: `shell.openPath` payload typed `unknown` but no input validation

**File:** `src/main/index.ts:143-145`, `src/preload/index.ts:111-116`

**Issue:** The preload bridge types this as `(absolutePath: string)` but `String(p)` in the handler silently coerces `null`/`undefined`/objects. Calling `await window.api.shell.openPath(null as any)` would attempt to open `"null"` as a path — harmless, but the handler also returns a `string` per the `Promise<string>` signature, hiding the failure. A defensive return of `{ok: false, error: "..."}` on malformed input matches every other IPC handler in this file.

**Fix:** Reject non-string inputs explicitly; mirror the `{ok, error}` shape used everywhere else.

### WR-04: `FilesTab` and `MatrixTab` basename matching uses `/` separator — will fail on Windows (Phase 3 latent regression)

**File:** `src/renderer/src/views/results/FilesTab.tsx:88`, `src/renderer/src/views/results/MatrixTab.tsx:71`

**Issue:**
```ts
const found = currentResultFiles?.find((f) => f.path.endsWith("/" + name));
```

On Windows, `currentResultFiles[i].path` comes from `path.join(jobDir, filename)` in `result-reader.ts`, which uses `path.sep === "\"`. The `endsWith("/result.json")` check returns false for `C:\Users\...\jobs\<uuid>\result.json`, the function falls through to the hardcoded fallback row, which sets `bytes: -1` (rendered as "—") and `mtime: ""`. The Files tab will look as if every file is missing on Windows.

Phase 3 is the Windows installer phase per CLAUDE.md. This is a Phase 2 regression that will surface in Phase 3's manual smoke. It is in scope for Phase 2 review because the same path-join concern applies to:
- `ResultsView.tsx:142` — `currentJob!.jobDir + "/log.ndjson"` (still resolves correctly because `shell.openPath` accepts forward slashes on Windows, but inconsistent)
- `MatrixTab.tsx:73` — `currentJob.jobDir + "/calibration_plot.pdf"` (same)
- `FilesTab.tsx:94` — `currentJob.jobDir + "/" + name` (same)
- `ExportMenu.tsx:50,63` — `jobDir + "/" + "calibration_summary.csv"` (same)

**Fix:** Use Node's `path.basename` semantics for the comparison and join with a renderer helper that's separator-agnostic, e.g.:
```ts
function basename(p: string): string {
  const idx = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
  return idx >= 0 ? p.slice(idx + 1) : p;
}
const found = currentResultFiles?.find((f) => basename(f.path) === name);
```
The renderer cannot use Node's `path` module (sandboxed), so a small basename helper is the right call.

### WR-05: `child.on("error", ...)` swallows fatal spawn failures without resolving the job

**File:** `src/main/jobs/spawn.ts:148-153`

**Issue:**
```ts
child.on("error", (err: Error) => {
  stderrBuf = `[spawn error] ${err.message}\n${stderrBuf}`.slice(
    0,
    STDERR_BUFFER_CAP,
  );
});
```

If `child_process.spawn` fails to actually start (e.g., the Rscript path resolves to a non-executable, or ENOSPC on fork), Node emits an `error` event INSTEAD OF an `exit` event. This handler appends the error message to the stderr buffer — but `onExit` will never fire. The `await killWorker(child)` promise in `cancelJob` will block forever (its `child.once("exit", resolve)` never resolves). The `entry.status` stays `"running"` forever. `startJob` already returned `{ok: true}` because the spawn call itself returned a child object.

The JSDoc comment at line 146-147 claims "ENOENT / EACCES on the Rscript binary surfaces as 'error' before 'exit'. Translate to an exit with code=-1 so callers see a uniform terminator." — but the code does NOT do that translation. It only mutates `stderrBuf`.

**Fix:**
```ts
child.on("error", (err: Error) => {
  stderrBuf = `[spawn error] ${err.message}\n${stderrBuf}`.slice(0, STDERR_BUFFER_CAP);
  // Translate to a synthetic exit so the job manager's terminal-event
  // path runs and the renderer leaves the running state.
  onExit(-1, null, stderrBuf);
});
```

Note: Node may also fire `exit` after `error` in some cases — guard with a `settled` flag to avoid double-callback.

### WR-06: Renderer-side cancel UX flips status to "cancelled" even when cancelJob rejects, masking the failure

**File:** `src/renderer/src/views/ProgressView.tsx:157-172`

**Issue:** `onConfirmCancel` calls `await cancelJob(currentJob.id)` and unconditionally calls `setStatus("cancelled")` afterward, even if `res.ok === false`. The CancelledBanner then renders with body text claiming "This calibration was cancelled. Partial results have been discarded." — even when the cancel call failed (e.g., because the worker had already exited a moment earlier, or `entry.child === null` in manager.ts:234). The user sees a "cancelled" banner for a job that may have actually completed successfully.

This is documented as intentional in 02-05-SUMMARY.md ("the user's intent is what drives the banner") but the documentation overstates the case — the renderer's claim that results were discarded is false when the worker had already finished. The job's actual on-disk state (results may exist!) is hidden from the user.

**Fix:** Honor the `cancelJob` return value. If `res.ok === false` AND the failure mode is "no running job", check whether a `done` event subsequently arrives and flip to `done` instead. Alternatively, emit a banner that says "Cancel could not be sent — job may have completed; click View Results to check."

### WR-07: `RadioGroup` `value === null` falls through to all-unchecked but native radios then have no "selected" — keyboard arrow-key cycling won't work

**File:** `src/renderer/src/components/ui/RadioGroup.tsx:34-95`

**Issue:** When `value === null` (the DEFAULT state for `algorithm`/`age_group`/`missmat_type` per `DEFAULT_FORM_STATE`), no radio's `checked` prop is true. Native HTML radio groups need at least one `checked` member for arrow-key cycling between siblings to work. A user pressing Tab into the algorithm radio group and pressing Right-Arrow expects InSilicoVA→EAVA cycling — but gets nothing until they click one.

Additionally, the keyboard tab-order from the form will skip the entire radio group on Tab if every radio is unchecked (browsers treat the group as a single tab stop and focus the first checked or first focusable in the group; with none checked, focus lands on the first radio which is then tabbable — actually this part works).

**Fix:** Either set sensible defaults in `DEFAULT_FORM_STATE` (e.g., `algorithm: "interva"` since that's the first option) or document this UX in the form, OR add `tabIndex={0}` on only the first radio when nothing is selected so keyboard users can enter the group.

### WR-08: Static `STAN_LABELS` constant is created then immediately discarded via `void` — code smell that violates ESLint no-unused

**File:** `src/renderer/src/components/PhaseStrip.tsx:29-33`

**Issue:**
```ts
const STAN_LABELS = {
  compile: "STAN COMPILE",
  load: "STAN LOAD",
} as const;
void STAN_LABELS;
```

The constant exists solely to satisfy a grep gate. This is an anti-pattern: the constant is dead code that survives tree-shaking only because of the `void` reference. If a reader (or future linter strict mode) removes the `void`, the build's tree-shaker will drop the literals and the grep gate that was supposed to fail will silently pass. The grep gate itself is fragile — it asserts the presence of strings in source that have no runtime role.

**Fix:** Either (a) actually use STAN_LABELS at runtime (replace the inline `step.labelDefault` / `step.labelLoad` lookups with these constants), or (b) remove the constants and let the labels live only in `phase-mapping.ts` `PHASE_STEPS`, then update the grep gate to point at the canonical location.

### WR-09: PhaseStrip's `useEffect`-free phase computation runs on every render of every progress event — quadratic with event count

**File:** `src/renderer/src/components/PhaseStrip.tsx:39-40`, `src/renderer/src/lib/phase-mapping.ts:119-182`

**Issue:** `PhaseStrip({events})` calls `computeStepStates(events)` directly in the render body — no `useMemo`. `computeStepStates` walks the entire events array. With the store cap at 5000 events and a typical run emitting ~10 events per second (every-500-iter MCMC + phase events), a long run will re-run a 5000-element loop on every event arrival. Performance is out of v1 scope (per `<review_scope>`), but the implementation here is also a correctness concern: it means the live phase strip is computed from the FULL event history every tick, which is functionally fine but pulls every event back into the React reconciliation budget. A `useMemo([events.length])` is essentially free and noticeably reduces re-renders.

NOTE: this is filed under WARNING because it pairs with WR-10 below — the renderer also re-runs `parseMcmcProgress` for every progress event via `subscribeProgress` AND via `driveStoreFromProgress`. Dual-subscription is documented but the duplicate parse work is not.

**Fix:** Wrap `computeStepStates` in `useMemo`:
```ts
const steps = useMemo(() => computeStepStates(events), [events]);
```

### WR-10: ProgressView's "latestPhase" useMemo over `progressEvents` runs on every store change — re-renders every component on every progress tick

**File:** `src/renderer/src/views/ProgressView.tsx:98-104`

**Issue:** `useMemo` with `[progressEvents]` re-computes only when the array reference changes, which is fine. But because the Zustand store creates a new array via `[...s.progressEvents, e]` on every `appendProgressEvent`, every progress event triggers a new memo run that walks the array backward. With 5000 events and 10/sec progress, this is ~50k iterations/sec. The other useMemos (e.g., `displayAlgo`) are correctly stable. Again, performance is out of v1 scope, but a single boolean derived state via `useMemo([progressEvents.length])` plus a scan of only the last event would be O(1) per tick.

**Fix:** Track the latest non-terminal phase directly in the store (`latestPhase: NdjsonPhase | null` field updated by `appendProgressEvent`), or scan only the last 1-2 events in the memo.

### WR-11: `Number()` parsing in NumberInput silently converts decimal input to a non-integer for nMCMC/nBurn/nThin

**File:** `src/renderer/src/components/ui/NumberInput.tsx:50-51`

**Issue:**
```ts
const parsed = Number(raw);
onChange(Number.isFinite(parsed) ? parsed : 0);
```

`Number("5000.5")` returns `5000.5`. The schema's `nBurn < nMCMC` check works with floats, but `nMCMC: 5000.5` will be written to `job.json` and passed to the R worker, which expects an integer. The Phase 1 worker may silently truncate or error. The UI authorship error message `"MCMC iterations must be at least 1."` does not catch non-integer values.

**Fix:** Use `parseInt(raw, 10)` instead of `Number(raw)`, and/or add a `Number.isInteger(state.nMCMC)` check in `validateForm`.

### WR-12: CSV header parser does case-insensitive ID match, but the JobJson hardcodes `id_column: "ID"` — uppercase-only

**File:** `src/renderer/src/forms/csv-preflight.ts:89-95`, `src/renderer/src/forms/new-job-schema.ts:197`

**Issue:** `preflightCsv` accepts any case for the ID column (`headerLower.indexOf("id")`), but `validateForm` hardcodes `id_column: "ID"` in the constructed `JobJson`. A user CSV with header `id,cause` will pass the renderer's preflight but the R worker will look for column `"ID"` (case-sensitive in `readr::read_csv` selection) and fail. The renderer should pass the user's actual ID column name in `id_column` (the same applies to `cause` vs `cause1`).

Cross-reference: 02-04-SUMMARY.md notes `input.id_column: "ID"` is hardcoded, but the contract from Phase 1 D-03 reads as if this field should follow the CSV header case. This is a defect to verify against the worker, not just the schema.

**Fix:** Pass the matched case-preserved header value through to `JobJson.input.id_column` and `cause_column` rather than hardcoding `"ID"` / `"cause"`.

### WR-13: 50 MB preflight cap on drag-drop is bypassable; main process accepts CSVs of any size

**File:** `src/renderer/src/forms/csv-preflight.ts:18,68-73`, `src/main/jobs/manager.ts:79-91`

**Issue:** The 50 MB cap is enforced only in the renderer for drag-drop. Browse-selected files don't reach `preflightCsv` at all (per 02-04-SUMMARY.md "Browse-vs-drag preflight asymmetry"). The main-process `createJob` validates the source exists and is a file but does NOT check size. A Browse-selected 10 GB file will be `fs.copyFile`'d into `<jobDir>/input.csv`, blocking the renderer's `await window.api.job.start(...)` call for tens of seconds while the disk fills. There's no progress feedback and no cancel-during-copy path.

**Fix:** Enforce a hard size cap in main's `createJob` (`fs.stat().size > MAX_CSV_BYTES` → reject with a verbatim message). Either add the same 50 MB cap to maintain consistency, or document a separate cap (e.g., 200 MB) on the worker-trusted path.

### WR-14: `cancelJob` early-returns ok:false when child is null but `setStatus("cancelled")` already fires in renderer — and there is no way to recover

**File:** `src/main/jobs/manager.ts:232-235`, `src/renderer/src/views/ProgressView.tsx:160-167`

**Issue:** Linked to WR-06. If the renderer calls `cancelJob` but the job entry has `child === null` (e.g., `startJob` failed earlier or the job already exited), main returns `{ok: false, error: "No running job with id ${jobId}"}`. The renderer ignores `res.ok` and flips to cancelled UX. No path exists to recover — the renderer cannot tell whether the worker is still running or has already produced result.json. Combined with WR-06 the bug compounds: the user can end up in a state where a successful run is presented as "cancelled" with the "Start new job" CTA, even though `result.json` is on disk and the Results tab would render it correctly if they clicked it.

**Fix:** Same as WR-06; treat the `{ok:false}` cancel as "job is no longer running — let the next event decide the terminal state."

---

## INFO Findings

### IN-01: `webPreferences` is missing explicit `webSecurity: true`

**File:** `src/main/index.ts:37-43`

`webSecurity` defaults to `true` in Electron when `sandbox: true`, so this is not a defect — but explicit configuration is cheaper than reading the Electron docs to verify the implicit default. Same for `allowRunningInsecureContent: false`. Defense-in-depth.

### IN-02: `app.whenReady().then(...)` does not `.catch`

**File:** `src/main/index.ts:73-185`

If anything in the `whenReady` callback throws synchronously (e.g., `registerJobIpc()` registering a duplicate handler on hot-reload), the rejected promise is unhandled. The `uncaughtException` handler at line 195 does NOT catch unhandled promise rejections. Add `.catch((e) => mainLogger.error("startup-failed", { message: e.message, stack: e.stack }))`.

### IN-03: `tests/main/_build` and `tests/renderer/_build` exist on disk (verified, gitignored) but compile-on-every-test pattern is fragile

**File:** `tests/main/test-ndjson-parser.mjs:26-80`, similar in other test files

Each test re-runs `tsc` from scratch — slow (~3s per test) and fragile if the source's path-alias is changed. The tests pull the `.ts` source, regex-rewrite `@shared/contracts` imports to relative, and compile to `_build/`. A future refactor that adds a new shared import (e.g., a third file added under `@shared/`) will need to update each test independently. Consider a single shared test-setup module that copies and compiles every `@shared/`-importing source once.

### IN-04: Verbatim error wording test missing a "byte-for-byte" assertion against DESIGN.md

**File:** `tests/renderer/test-new-job-schema.mjs` (not opened above; per 02-04-SUMMARY.md test list)

The grep gates in 02-04 verify the literal strings appear in source. None of the runtime tests cross-check the literals against a known-good fixture or DESIGN.md §5 directly. A typo in a future refactor (e.g., changing `"Burn-in must be smaller…"` to `"Burn‑in must be smaller…"` with a non-breaking hyphen) would pass grep gates that don't escape Unicode correctly. Consider keeping the §5 strings in a const file and importing in both source and a test fixture; assert string equality against a separate fixture file checked into resources.

### IN-05: `Number.isNaN(d.getTime())` vs the standard `isNaN()` distinction — defensive but inconsistent

**File:** `src/renderer/src/components/LogContainer.tsx:66`, `src/renderer/src/views/results/FilesTab.tsx:70`

`LogContainer` uses `Number.isNaN(d.getTime())` (correct). `FilesTab` uses `isNaN(d.getTime())` (works, but the global `isNaN` coerces and is widely flagged). Pick one and stick to it.

### IN-06: `cancellable cleanup` pattern with `cancelled` flag in App.tsx is verbose; modern alternative is `AbortController`

**File:** `src/renderer/src/App.tsx:38-61`

The probe IPC call uses a `cancelled` boolean to drop late results after unmount. This is correct but `AbortController` is the modern equivalent. Not a defect; consider for v2.

---

## Out-of-scope but worth surfacing

- **No automated test of the IPC contract.** Tests cover the ndjson parser, Rscript resolver, form schema, progress helpers, and results transform. There is NO test of `createJob → startJob → onEvent` end-to-end — the most security-sensitive surface ships entirely on manual smoke (02-07). A small node-side test that spawns a fake-Rscript shell script and exercises the manager's IPC handlers would close the gap.
- **The smoke checklist does not verify that `mode` is absent from `job.json` on disk.** A reviewer should `jq 'has("mode")' <jobDir>/job.json` against any sample run.
- **The synthetic terminal event in `manager.ts:191-208` slices the last 512 bytes of stderr into the error message** — this WILL forward CSV-derived text from any R warning that quotes a row value (e.g., R's `Warning: NAs introduced by coercion at <value>`). The renderer's FailedBanner renders it verbatim. This is technically not a JOB-07 *log* leak (the title is not logged), but a CSV-derived string can reach the user-visible UI via a frozen contract. Document the risk or filter the stderr tail.
- **`tests/main/_build/` and `tests/renderer/_build/`** exist on the working tree as untracked directories. The gitignore covers them but they survive checkout — a `git clean -fdx` is needed to fully reset. Document this in CLAUDE.md or move the build target to `node_modules/.cache/`.

---

_Reviewed: 2026-05-11_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: deep_

## CODE REVIEW COMPLETE — status: findings (1 BLOCKER, 14 WARNING, 6 INFO)
