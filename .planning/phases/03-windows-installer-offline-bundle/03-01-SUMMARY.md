---
phase: 03-windows-installer-offline-bundle
plan: 01
subsystem: ui
tags:
  - electron
  - react
  - ipc
  - radix-dialog
  - framer-motion
  - rscript
  - stan-probe
  - about-pane
  - ui-08
  - pkg-03

# Dependency graph
requires:
  - phase: 02-electron-shell-job-manager
    provides: "Rscript probe + ErrorScreen overlay (D-14); New-job form (FormState + validateForm) ready to extend; resolveRscriptPath() helper; shell:probe-rscript IPC pattern; main.log redactLogInput discipline."
provides:
  - "Three new IPC channels (window.api.shell): resolveSamplePath, probeStanModels, getDiagnostics."
  - "sampleFormState(algorithm, absolutePath, fileName) helper - returns a FormState pre-filled with D-06 sample defaults (algorithm + neonate + Mozambique + prior + 2000/1000/1)."
  - "SampleLoadRow component rendered above the New-job form - three buttons (Load EAVA / InSilicoVA / InterVA) that resolve the bundled CSV via the new IPC."
  - "AboutDialog component triggered from a TopBar 'About' ghost button - 11-field diagnostics table (app version, commit, build timestamp, platform, Electron, Rscript path, R version, JAVA_HOME, vacalibration version, Stan model sizes)."
  - "App.tsx two-step probe chain - Rscript first, Stan-models second; ErrorScreen on either failure with the frozen DESIGN.md section 5 wording on the Stan branch."
  - "build/probe-stan.R - base-R readRDS one-liner used by the Stan probe."
  - "build/build-info.json read path in the diagnostics handler (env > JSON > null fallback order)."
  - "build/.gitkeep + .gitignore allow-lines so build/probe-stan.R + build/.gitkeep survive git clean -fdx."
affects:
  - "03-02 (electron-builder packaging): the new IPC handlers bind to process.resourcesPath for samples/, build/, and r/library/vacalibration/stan/ - the extraResources config in 03-02 MUST cover those directories."
  - "03-04 / 03-05 (R + JRE bundling): the diagnostics handler reads JAVA_HOME and Rscript availability; once bundling lands these fields will populate for end users."
  - "03-06 (build orchestrator): scripts/build-installer.sh MUST emit build/build-info.json BEFORE electron-builder runs - the diagnostics handler reads it as the canonical commit+timestamp source in packaged mode (env vars are dev-only)."

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Two-step startup probe state machine (App.tsx) - generalises the Phase 2 D-14 single-step probe to N gates."
    - "Renderer SampleLoad pattern - sample-button click resolves a path via IPC, then the form treats the result identically to a Browse-selected file (size=-1, raw=null). Zero new code branches in onRun."
    - "Diagnostics IPC pattern - resolution order env -> JSON file -> null, with try/catch around fs.readFileSync and JSON.parse so a missing/malformed file degrades to null rather than throwing."

key-files:
  created:
    - "build/probe-stan.R - base-R readRDS probe helper for PKG-03."
    - "build/.gitkeep - ensures build/ directory survives git clean -fdx."
    - "src/renderer/src/components/SampleLoadRow.tsx - three sample-load buttons."
    - "src/renderer/src/components/AboutDialog.tsx - Radix Dialog modal with the 11-field diagnostics table."
    - ".planning/phases/03-windows-installer-offline-bundle/03-01-SUMMARY.md - this file."
  modified:
    - "src/shared/ipc-channels.ts - added shellResolveSamplePath, shellProbeStanModels, shellGetDiagnostics constants."
    - "src/main/index.ts - registered three new ipcMain.handle entries + helper functions (resolveSampleCsvPath, resolveStanRdsPaths, readBuildInfo, resolveProbeStanScriptPath)."
    - "src/preload/index.ts - extended window.api.shell with resolveSamplePath, probeStanModels, getDiagnostics."
    - "src/preload/index.d.ts + src/renderer/src/types/window-api.d.ts - matching type declarations."
    - "src/renderer/src/forms/new-job-schema.ts - added sampleFormState helper."
    - "src/renderer/src/views/NewJobView.tsx - rendered SampleLoadRow above ModeRadio; onSampleSelected calls sampleFormState and setState."
    - "src/renderer/src/App.tsx - extended ProbeState with `step` field; runs Rscript then Stan probes in sequence; ErrorScreen on either failure."
    - "src/renderer/src/components/TopBar.tsx - added ghost 'About' button on the right of the nav tabs; owns AboutDialog open state."
    - ".gitignore - changed `build/` to `build/*` with !-allow lines for probe-stan.R + .gitkeep."

key-decisions:
  - "Stan probe spawns Rscript synchronously on build/probe-stan.R (base-R readRDS) with a 15s timeout - no rstan dependency needed at probe time; readRDS catches truncated/corrupt .rds which is the PKG-03 failure mode."
  - "Dev-skipped fallback: when both .rds files are missing AND !app.isPackaged, probeStanModels returns { ok: true, dev_skipped: true } so npm run dev on a Mac without bundled .rds still renders the shell. In packaged mode this branch is unreachable so the PKG-03 acceptance still holds."
  - "Diagnostics commit+timestamp resolution order = env var (VACAL_COMMIT_SHA / VACAL_BUILD_TIMESTAMP) > build/build-info.json > null. Env vars are dev-convenience; the JSON file is the canonical packaged source written by Plan 06's orchestrator."
  - "AboutDialog re-fetches on every open (no persistent cache) so a newly-set JAVA_HOME or swapped Rscript reflects on the next view."
  - "AboutDialog ownership is local TopBar state via useState - no Zustand store key, since the open flag is purely transient UI state."

patterns-established:
  - "Pattern - Algorithm-allowlist defense: shell:resolve-sample-path validates the renderer-supplied algorithm against a three-element literal const before constructing any filesystem path (T-03-01-01 / T-03-01-04)."
  - "Pattern - build-info.json fallback: read env var first, else readFileSync(buildInfoPath, 'utf8') with try/catch wrapping both the read and JSON.parse; missing/malformed files degrade to null."
  - "Pattern - frozen-message anchor: the DESIGN.md section 5 stan_load_failure string lives in three locations now (worker/pipeline/cli.R, src/main/index.ts, src/renderer/src/App.tsx); grep -F across them is the canonical drift-detection gate."

requirements-completed:
  - UI-08
  - PKG-03

# Metrics
duration: ~55min
completed: 2026-05-12
---

# Phase 3 Plan 01: UI-08 sample-load buttons + Stan startup probe + About/Diagnostics pane Summary

**Three new IPC channels (resolveSamplePath, probeStanModels, getDiagnostics) wired to a SampleLoadRow above the New-job form, an About modal launched from the TopBar with 11 diagnostic fields, and a two-step startup probe in App.tsx that surfaces the verbatim DESIGN.md section 5 wording on Stan load failure.**

## Performance

- **Duration:** ~55 minutes (single-agent execution)
- **Started:** 2026-05-12T14:30:00Z (approximate)
- **Completed:** 2026-05-12T15:25:53Z
- **Tasks:** 3 (all `type="auto"`, all green)
- **Files modified:** 11 (5 created, 6 modified)

## Accomplishments

- New IPC surface bound and verified - window.api.shell.{resolveSamplePath, probeStanModels, getDiagnostics} callable from the renderer with the documented result-type shapes.
- UI-08 first-launch UX: clicking any of three "Load sample" buttons on the New-job view populates FormState with the bundled CSV path + D-06 defaults; Run uses the existing startJob path with zero new branches.
- PKG-03 startup gate: App.tsx now runs the Rscript probe followed by the Stan-models probe; on Stan failure ErrorScreen blocks the shell and shows the frozen DESIGN.md section 5 wording verbatim. On the Mac dev host (no bundled .rds) the handler short-circuits via `dev_skipped:true` so the shell renders.
- About / Diagnostics pane: TopBar "About" button opens a Radix modal with 11 diagnostic fields (app version, commit, build timestamp, platform, Electron, Rscript path, R version, JAVA_HOME, vacalibration version, two Stan model file sizes). Build commit + timestamp resolve from build/build-info.json in packaged mode.

## Task Commits

Each task was committed atomically:

1. **Task 1: IPC plumbing + main handlers + R probe helper + build-info.json fallback** - `e019ee6` (feat)
2. **Task 2: SampleLoadRow + NewJobView wiring + sampleFormState helper** - `d0efaf1` (feat)
3. **Task 3: AboutDialog + TopBar trigger + App.tsx Stan probe chain** - `33c19c8` (feat)

## Files Created/Modified

- `build/probe-stan.R` - base-R readRDS one-liner taking two .rds paths; writes "OK" + exit 0 on success, "FAILED: <msg>" + exit 1 on any error.
- `build/.gitkeep` - empty placeholder so the directory survives git clean -fdx.
- `src/shared/ipc-channels.ts` - added 3 channel constants under Phase 3 plan 03-01 comment.
- `src/main/index.ts` - 3 new ipcMain.handle blocks + 4 helper functions (resolveSampleCsvPath, resolveProbeStanScriptPath, resolveStanRdsPaths, readBuildInfo). Frozen Stan-failure string appears in two places (the probe handler returns it; App.tsx renders it).
- `src/preload/index.ts` + `src/preload/index.d.ts` - window.api.shell extended with 3 methods + 3 new result types + SampleAlgorithm + DiagnosticsPayload.
- `src/renderer/src/types/window-api.d.ts` - mirror of preload types for the renderer TS project.
- `src/renderer/src/forms/new-job-schema.ts` - added sampleFormState(algorithm, absolutePath, fileName) at the bottom (no change to existing schema or validator).
- `src/renderer/src/components/SampleLoadRow.tsx` - three secondary buttons; click handler awaits resolveSamplePath then bubbles up via onSampleSelected/onError.
- `src/renderer/src/components/AboutDialog.tsx` - Radix Dialog with framer-motion fade/scale; fetches diagnostics on each open; 11-row key/value table; "Close" secondary button.
- `src/renderer/src/components/TopBar.tsx` - ghost "About" button on the right of the nav tabs owns the AboutDialog open state.
- `src/renderer/src/views/NewJobView.tsx` - imports + renders SampleLoadRow between submit-error block and ModeRadio.
- `src/renderer/src/App.tsx` - ProbeState now has `step: "rscript" | "stan"` on pending; useEffect chains the two probes; ErrorScreen receives title + message + instructions from the error payload; STAN_NOT_AVAILABLE_TITLE exported for greppability.
- `.gitignore` - `build/` -> `build/*` plus `!build/probe-stan.R` and `!build/.gitkeep` allow-lines.

## Decisions Made

See `key-decisions` in the frontmatter for the operational decisions. The plan was followed exactly with no architectural deviations.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] .gitignore allow-line did not actually re-include files inside an ignored directory**
- **Found during:** Task 1 (commit prep)
- **Issue:** The plan instructed adding `!build/probe-stan.R` and `!build/.gitkeep` allow-lines after the existing `build/` ignore. Git's rule is that you cannot re-include a file inside an ignored directory unless the directory itself is re-included; `git check-ignore -v` confirmed both new files were still ignored.
- **Fix:** Changed `build/` to `build/*` so the directory itself is not ignored (only its contents), then the `!build/...` allow-lines work as intended. Verified via `git check-ignore -v build/probe-stan.R` (matches the allow-line) and `git ls-files --others --exclude-standard build/` returns both files.
- **Files modified:** .gitignore
- **Verification:** `git status` shows both probe-stan.R and .gitkeep as untracked (i.e., trackable); `git check-ignore` lists the allow-line as the matching rule. The build-info.json file is still ignored because there is no allow-line for it (matches plan intent - generated at build time by Plan 06).
- **Committed in:** e019ee6 (Task 1 commit)

**2. [Rule 1 - Bug] Removed non-ASCII characters from new source files**
- **Found during:** Task 2 (UI-10 grep audit)
- **Issue:** My initial Task 2 commit included em-dash (U+2014) and right-arrow (U+2192) characters in JSDoc comments inside new-job-schema.ts and SampleLoadRow.tsx. The plan's UI-10 acceptance grep allows en-dash but rejects other non-ASCII codepoints.
- **Fix:** Replaced em-dashes with hyphens and right-arrows with ASCII text ("becomes", "to") in the new code only. Existing Phase 2 source files retain their non-ASCII characters (out of scope).
- **Files modified:** src/renderer/src/components/SampleLoadRow.tsx, src/renderer/src/forms/new-job-schema.ts, src/renderer/src/views/NewJobView.tsx, src/renderer/src/components/AboutDialog.tsx, src/renderer/src/components/TopBar.tsx, src/renderer/src/App.tsx
- **Verification:** `LC_ALL=C grep -RIn '[^\x00-\x7F]' <new-files>` returns 0 lines.
- **Committed in:** d0efaf1 (Task 2 commit) and 33c19c8 (Task 3 commit)

---

**Total deviations:** 2 auto-fixed (both Rule 1 bugs in my initial implementation).
**Impact on plan:** No scope creep. The .gitignore fix changes the *form* of the ignore rule (`build/` -> `build/*`) but keeps the semantic intent (only build/probe-stan.R and build/.gitkeep are tracked; build-info.json and any other files are ignored). The non-ASCII cleanup preserves UI-10 (English-only) discipline.

## Issues Encountered

- Plan's verification grep `head -1 sample_*.csv | grep -Ei '^(ID|id)[,;]'` does NOT match the bundled CSVs because the headers are CSV-quoted (`"ID","cause"`). The substantive requirement ("ID" or "id" is the first column) IS met - the worker uses `id_column = "ID"` as its default and the CSV reader strips quotes. The regex anomaly in the plan's verify block is documentation-only; the operative behavior (worker preflight succeeds with csvIdColumn=null) works. Documented here for the next executor's awareness.

## User Setup Required

None - no external service configuration required. The handlers gracefully degrade in dev (build-info.json absent -> null fields in About dialog; bundled .rds absent -> dev_skipped Stan probe).

## Next Phase Readiness

- Plan 03-02 (electron-builder NSIS config) MUST list `resources/samples`, `resources/r`, `resources/runtime`, `worker`, AND `build/` (or specifically `build/probe-stan.R` + `build/build-info.json`) in `extraResources` so the resolvers in this plan find their files at user runtime.
- Plan 03-06 (build orchestrator) MUST emit `build/build-info.json` (with `commit` + `buildTimestamp` keys) BEFORE invoking electron-builder so the About dialog shows real build metadata on user machines. The JSON is the canonical source; the VACAL_* env vars are dev-only.
- Plan 03-04 (R bundling) and 03-05 (Stan .rds copy) populate the paths the Stan probe + diagnostics handler resolve against (`resources/r/library/vacalibration/stan/seqcalib*.rds`). Until those land, the dev_skipped fallback masks the absence in `npm run dev`.

## Self-Check: PASSED

Verified post-write:
- `build/probe-stan.R` and `build/.gitkeep` exist (FOUND).
- `src/renderer/src/components/SampleLoadRow.tsx` and `src/renderer/src/components/AboutDialog.tsx` exist (FOUND).
- All three commits in git log:
  - `e019ee6` Task 1 (FOUND)
  - `d0efaf1` Task 2 (FOUND)
  - `33c19c8` Task 3 (FOUND)
- `npm run typecheck` exit 0 (PASSED).
- `npm run build` exit 0 (PASSED).
- `npm run test:renderer-schema` PASS.
- `npm run test:progress-helpers` PASS.
- `npm run test:results-transform` PASS.
- `node tests/main/test-ndjson-parser.mjs` PASS.
- `node tests/main/test-rscript-resolver.mjs` PASS.
- Frozen DESIGN.md section 5 string appears in both src/main/index.ts AND src/renderer/src/App.tsx (grep -F count = 4, two in each file due to handler + comment / error + variable definition).
- JOB-07 defense-in-depth grep returns 0 lines.

---

*Phase: 03-windows-installer-offline-bundle*
*Plan: 03-01*
*Completed: 2026-05-12*
