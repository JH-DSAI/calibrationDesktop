---
phase: 02
status: passed
date: 2026-05-12
verified: 2026-05-12T14:28:00Z
score: 5/5 must-haves verified (automated); 8/8 manual smoke tests PASS — tester EL — see scripts/smoke/phase-02-e2e.md sign-off
overrides_applied: 0
smoke_signoff:
  tester: EL
  date: 2026-05-12
  status: PASS
  app_commit: 0e99bffba96b0ed7cf55b42510b3356b764f121a
  vacalibration_version: "2.0 (with v2.0/v2.2 compat shim)"
  notes: "Two v2.0/v2.2 API mismatches patched in worker/pipeline/{calibration,outputs}.R (commit 0e99bff). One Zustand selector reference-equality bug fixed (commit 6412b61). calibration_plot.pdf is a placeholder on v2.0 (plot_vacalib not exported); the real chart will render on calib-win01 with v2.2."
human_verification:
  - test: "Test 1 — App launches; ErrorScreen NOT shown (Rscript probe succeeds)"
    expected: "TopBar with three tabs renders; no Rscript-not-found ErrorScreen overlay"
    why_human: "Requires npm run dev on macOS dev box with a display; LLM verifier has no display"
  - test: "Test 2 — Form validation: Run disabled until valid; verbatim §5 wording shown inline (ROADMAP SC #4)"
    expected: "nBurn ≥ nMCMC → 'Burn-in must be smaller than total MCMC iterations.' inline under field; Run remains disabled. nThin < 1 → 'Thinning interval must be at least 1.' inline under field"
    why_human: "Live UI rendering + interaction; partially covered automatically by test:renderer-schema (8 cases pass) but visual verification of inline error placement and Run-disabled state requires display"
  - test: "Test 3 — Drag-drop sample_eava_neonate.csv onto drop zone; filename + size visible (supporting ROADMAP SC #1)"
    expected: "Drop zone enters Loaded state showing filename + size + Replace button; no header/row error banner"
    why_human: "Drag-and-drop input event requires real OS-level drag, plus visual confirmation of the Loaded state"
  - test: "Test 4 — Run EAVA neonate Mozambique end-to-end; phase strip + MCMC bar + log + window title + DoneBanner (ROADMAP SC #1 + #2)"
    expected: "Phase strip advances through DATA PREP → CAUSE MAP → STAN COMPILE/LOAD → MCMC → POST-PROCESS → DONE; MCMC bar fills determinately as 'Sampling: N / M' events arrive; log auto-scrolls with timestamps; window title updates with iter/total; on done a green 'Calibration complete' banner with 'View Results' CTA appears"
    why_human: "Requires real R + vacalibration package + Stan model compilation + multi-minute MCMC run; cannot be exercised in headless LLM environment"
  - test: "Test 5 — Cancel mid-run (ROADMAP SC #3)"
    expected: "Cancel button opens 'Cancel calibration?' modal with verbatim 'The R worker will be stopped and partial results discarded.' body; 'Cancel job' click flips ProgressView to cancelled state; 'Cancelled by user.' literal appears in log; CancelledBanner renders; job directory preserved on disk"
    why_human: "Requires a running worker child and timing of cancel during MCMC sampling"
  - test: "Test 6 — Results view: Compare (chart + table), Matrix (with Open PDF), Files (6 entries + gold rule) (ROADMAP SC #5)"
    expected: "Compare tab shows Recharts grouped BarChart (gray uncalibrated + Heritage Blue calibrated + Spirit Blue ErrorBar on calibrated) with side table (CAUSE / UNCALIB / CALIB / 95% CI); Matrix tab shows misclassification table with row/col headers and 'Open PDF' button; Files tab shows 6 canonical files under a 1px Campus Gold rule"
    why_human: "Requires real result.json + the six on-disk artifacts produced by a successful run; Recharts SVG visual correctness needs display"
  - test: "Test 7 — Export CSV / PDF / full job zip"
    expected: "Each menu item opens a Save dialog; on confirm, the chosen file is written; zip contains all 7 files (job.json + 6 artifacts)"
    why_human: "Requires interacting with the OS Save dialog and inspecting the resulting files on disk"
  - test: "Test 8 — JOB-07 privacy audit on ~/Library/Application Support/va-calibration-desktop/logs/main.log"
    expected: "grep for cause names ('Pneumonia', 'Sepsis', 'Intrapartum', 'Preterm', 'Unspecified') returns 0; grep for raw row IDs (first six EAVA IDs: 12127/5527/7580/11224/13674/3868) returns 0; grep for 'sample_eava_neonate.csv'/'/resources/samples/' returns 0; grep for in-job 'input.csv'/'csv_path' returns 0"
    why_human: "Audit must be performed against the on-disk log produced by a real run on the dev box"
---

# Phase 2: Electron Shell + Job Manager — Verification Report

**Phase Goal (ROADMAP):** Build the Electron + React app on macOS that lets a user upload a CSV, configure a single-algorithm job, spawn the worker, watch streaming progress, and view CSMF + misclassification matrix from `result.json`.

**Verified:** 2026-05-12
**Status:** passed (smoke sign-off complete — tester EL, 2026-05-12)
**Automated score:** 5/5 ROADMAP success criteria have substantive, wired code paths; all 7 automated test gates pass.
**Pending:** 8/8 manual smoke tests in `scripts/smoke/phase-02-e2e.md` (Sign-off block is blank; no human run recorded on disk).

---

## Goal Achievement

### Observable Truths (ROADMAP Success Criteria)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| SC1 | Single-algorithm job for EAVA sample completes end-to-end via the UI on macOS dev box | UNCERTAIN | Code is wired end-to-end (NewJobView.onRun → startJob → main.createJob → spawnWorker → ndjson → DoneBanner → ResultsView), but actually running through the UI requires a human on the macOS dev box. Listed under manual Test 3 + Test 4. |
| SC2 | Progress log updates in real time during MCMC sampling | UNCERTAIN | ProgressView subscribes via `subscribeProgress` + `driveStoreFromProgress` (job-api.ts:74–113); main forwards every parsed ndjson event via `webContents.send(IPC.jobProgress, …)` (manager.ts:174). Real-time-ness requires observing a live MCMC run. Listed under manual Test 4. |
| SC3 | Cancel button stops the R child and marks the job as cancelled | UNCERTAIN | CancelModal.tsx + ProgressView.onCancel call `cancelJob(currentJob.id)` → main `killWorker` sends SIGTERM with 3 s grace then SIGKILL (spawn.ts:158–197); status flips on child `exit` event (T-03-05 ghost-cancel defense in manager.ts); CancelledBanner renders with W-1a literal "Cancelled by user." Listed under manual Test 5. |
| SC4 | Invalid inputs (e.g., `nBurn ≥ nMCMC`) are blocked by the form before submission | VERIFIED (code) + UNCERTAIN (visual) | `validateForm` (new-job-schema.ts:163, 168) emits verbatim DESIGN.md §5 strings under `nBurn`/`nThin`; `NewJobView` (NewJobView.tsx:121) checks `valid` and `disabled={!valid \|\| submitting}` on the Run button; tests/renderer/test-new-job-schema.mjs passes 8 cases including verbatim wording. Visual confirmation of the inline display is manual Test 2. |
| SC5 | Results view shows correct CSMF chart, table with CIs, and misclassification matrix | UNCERTAIN | `ResultsView.tsx` imports `CompareTab` / `MatrixTab` / `FilesTab`; CompareChart.tsx uses Recharts `<BarChart>` + `<ErrorBar>` (#9CA3AF + #002D72 + #68ACE5 stroke) with 95% CI tuple; MatrixTable.tsx uses native `<table>` with `scope="row"` / `scope="col"` and `toFixed(3)`; FilesTab.tsx lists six canonical files + Open PDF via `shell.openPath`. `npm run test:results-transform` passes 12 assertions against the real Phase-1 fixture (tmp/eava-out/result.json). Visual rendering verification is manual Test 6. |

**Score:** 5/5 truths have substantive code wired. Real-world correctness requires the manual smoke (Tests 1–8 in `scripts/smoke/phase-02-e2e.md`); see human_verification block.

---

## Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/main/index.ts` | Electron main entry; registers IPC handlers | VERIFIED | Calls `registerJobIpc()` at line 176; registers 7 ipcMain.handle entries (probeRscript, showOpenDialog, showSaveDialog, openPath, exportZip, copyFile, set-title, log-error) |
| `src/main/jobs/manager.ts` | createJob → spawn → ndjson → cancel → readResult | VERIFIED | 318 lines; `registerJobIpc()` wires job:start (createJob+startJob), job:cancel, job:result. JOB-07: zero `mainLogger.* csv_path` references. |
| `src/main/jobs/spawn.ts` | spawnWorker (no shell) + killWorker (SIGTERM→SIGKILL) | VERIFIED | W-3 preflight literal "Worker script not found at:" present; SIGTERM + SIGKILL + graceMs (default 3000) |
| `src/main/jobs/ndjson.ts` | Line-buffered ndjson parser with 1 MB cap | VERIFIED | maxLineBytes cap; CRLF tolerant; tests/main/test-ndjson-parser.mjs PASS (12 cases) |
| `src/main/jobs/rscript.ts` | D-14 Rscript resolution (VACAL_RSCRIPT → /opt/homebrew → /usr/local → PATH) | VERIFIED | Frozen English message "Rscript not found. …"; tests/main/test-rscript-resolver.mjs PASS (4 cases) |
| `src/main/jobs/result-reader.ts` | Read result.json + stat 6 contract files | VERIFIED | Returns `{ok:true, result, files: ResultFileMeta[]}` or verbatim error |
| `src/main/jobs/export.ts` | Zip job directory via archiver | VERIFIED | T-03-06 directory-existence guard; level 9 compression |
| `src/preload/index.ts` | contextBridge exposes `window.api.{job,shell}` | VERIFIED | `job.{start,cancel,result,onProgress}` + shell utilities |
| `src/renderer/src/store/index.ts` | Zustand store with currentJob/progressEvents/result/currentResultFiles | VERIFIED | 5000-entry cap on progressEvents; useTabsEnabled selector |
| `src/renderer/src/views/NewJobView.tsx` | Mode + 8 controls + drop zone + Run | VERIFIED | ModeRadio + Algorithm/Age/Country/Missmat + MCMC + FileDropZone + Run that calls startJob → setView("progress") |
| `src/renderer/src/views/ProgressView.tsx` | Phase strip + MCMC bar + log + cancel + banners | VERIFIED | PhaseStrip + McmcProgressBar + LogContainer + CancelModal + DoneBanner/FailedBanner/CancelledBanner |
| `src/renderer/src/views/ResultsView.tsx` | Compare/Matrix/Files tabs + Empty/Cancelled/Failed states | VERIFIED | Imports CompareTab, MatrixTab, FilesTab; status-driven branching |
| `src/renderer/src/forms/new-job-schema.ts` | validateForm with verbatim §5 wording | VERIFIED | "Burn-in must be smaller than total MCMC iterations." + "Thinning interval must be at least 1." literal strings |
| `src/renderer/src/forms/csv-preflight.ts` | Header check + empty-ID scan + 50 MB cap | VERIFIED | Frozen literals "CSV must contain an ID column." + "Calibration input must contain a cause or cause1 column." |
| `src/renderer/src/lib/job-api.ts` | startJob/cancelJob/fetchResult/subscribeProgress/driveStoreFromProgress | VERIFIED | 131 lines; MCMC iter/total extraction prefers structured fields, regex fallback |
| `src/renderer/src/components/CompareChart.tsx` | Recharts BarChart + ErrorBar | VERIFIED | `<BarChart>`, two `<Bar>`, `<ErrorBar dataKey="ci" stroke="#68ACE5">`, animation gated by useReducedMotion |
| `src/renderer/src/components/MatrixTable.tsx` | Native table with scope=row/col + toFixed(3) | VERIFIED | "Row-normalized; each row sums to 1." verbatim caption |
| `src/renderer/src/components/ExportMenu.tsx` | CSV / PDF / zip exports via showSaveDialog | VERIFIED | Routes through `window.api.shell.{showSaveDialog, copyFile, exportJobZip}` |
| `scripts/smoke/phase-02-e2e.md` | 8-test manual checklist | VERIFIED (authored, NOT signed off) | 405 lines; 8 tests; Sign-off block present but blank |

---

## Key Link Verification

| From | To | Via | Status | Details |
|------|-----|-----|--------|---------|
| NewJobView form Run button | main job:start handler | `startJob(jobJson, csvFilePath)` → `ipcRenderer.invoke(IPC.jobStart)` → `ipcMain.handle(IPC.jobStart)` | WIRED | NewJobView.tsx:129; manager.ts:276 |
| main ndjson events | renderer ProgressView | `webContents.send(IPC.jobProgress, {jobId, event})` → `subscribeProgress(jobId, handler)` | WIRED | manager.ts:174 ⇄ job-api.ts:74; jobId filtering centralized in subscribeProgress |
| ProgressView Cancel button | main SIGTERM/SIGKILL | `cancelJob(jobId)` → `ipcMain.handle(IPC.jobCancel)` → `killWorker(child, 3000)` | WIRED | ProgressView.tsx:160; manager.ts:304; spawn.ts:158–197 |
| ProgressView done event | ResultsView data | `fetchResult(jobId)` → `setResult` + `setResultFiles` in store | WIRED | ProgressView.tsx (done handler) → useAppStore consumed by ResultsView and FilesTab |
| ResultsView Export menu | main file copy / zip | `showSaveDialog` → `copyFile` / `exportJobZip` | WIRED | ExportMenu.tsx → ipcMain.handle in main/index.ts:148, 157 |
| ResultsView Files tab Open | OS default app | `window.api.shell.openPath(absolutePath)` | WIRED | FilesTab.tsx → ipcMain.handle IPC.shellOpenPath in main/index.ts:143 |

---

## Behavioral Spot-Checks (Automated)

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| TypeScript types check | `npm run typecheck` | exit 0 (no errors) | PASS |
| Production build succeeds | `npm run build` | exit 0 (main 848 KB; preload 4 KB; renderer 1.57 MB) | PASS |
| Form schema unit test | `npm run test:renderer-schema` | exit 0 (8 cases) | PASS |
| Progress helpers unit test | `npm run test:progress-helpers` | exit 0 (10 cases incl. W-7 STAN LOAD) | PASS |
| Results transform unit test | `npm run test:results-transform` | exit 0 (12 assertions vs real Phase-1 fixture) | PASS |
| ndjson parser unit test | `node tests/main/test-ndjson-parser.mjs` | exit 0 (12 cases incl. partial reads / 2 MB flood) | PASS |
| Rscript resolver unit test | `node tests/main/test-rscript-resolver.mjs` | exit 0 (4 cases) | PASS |

---

## Probe Execution

Phase 2 does not declare any `scripts/*/tests/probe-*.sh` probes. The phase-equivalent probe is `scripts/smoke/phase-02-e2e.md` — see "Manual Smoke Checklist Status" below.

---

## Requirements Coverage

| Req | Description | Status | Evidence |
|-----|-------------|--------|----------|
| JOB-01 | Job manager creates job directory + writes job.json | SATISFIED (code) | manager.ts:64 createJob — UUID v4 jobId, copies CSV to `<jobDir>/input.csv`, writes job.json pretty-printed |
| JOB-02 | Spawns Rscript as main-process child (never renderer) | SATISFIED (code) | spawn.ts uses `child_process.spawn(rscriptPath, [...], { stdio: ['ignore','pipe','pipe'] })` (no shell); renderer never holds child_process |
| JOB-03 | Parses ndjson stdout into typed events | SATISFIED (code) | ndjson.ts line-buffered parser; manager.ts forwards `webContents.send(IPC.jobProgress, {jobId, event: NdjsonEvent})` |
| JOB-04 | Cancel terminates R child | SATISFIED (code) | spawn.ts:158 killWorker SIGTERM → 3 s grace → SIGKILL; manager.ts onExit classifies as cancelled/done/failed |
| JOB-05 | Result reader loads result.json + CSV + PDF metadata | SATISFIED (code) | result-reader.ts:48 readResult returns `{result, files: ResultFileMeta[]}` for 6 canonical files |
| JOB-07 | Logs exclude complete input rows | SATISFIED (code) | Grep gate `mainLogger.*csv_path` in manager.ts returns 0; `redactLogInput` helper in logging.ts |
| UI-01 | New-job form: mode, algorithm, age, country, missmat, MCMC, file | SATISFIED (code) | NewJobView.tsx renders ModeRadio + Algorithm RadioGroup + Age RadioGroup + Country Select + Missmat RadioGroup + 3 NumberInputs + FileDropZone |
| UI-02 | Invalid states unreachable (DESIGN.md §8.2) | SATISFIED (code) | validateForm returns `{valid, errors, jobJson?}`; Run button has `disabled={!valid \|\| submitting}` |
| UI-03 | Job progress view with cancel | SATISFIED (code) | ProgressView.tsx — PhaseStrip + McmcProgressBar + LogContainer + Cancel button → CancelModal → cancelJob |
| UI-04 | CSMF chart + table with 95% CIs | SATISFIED (code) | CompareTab.tsx renders CompareChart + side table; CompareChart uses Recharts BarChart + ErrorBar |
| UI-05 | Misclassification matrix + PDF access | SATISFIED (code) | MatrixTab.tsx renders MatrixTable + Open PDF button using `shell.openPath` |
| UI-07 | Export CSV / PDF / zip | SATISFIED (code) | ExportMenu.tsx routes through `showSaveDialog` + `copyFile`/`exportJobZip` |
| UI-09 | Error messages verbatim from contract | SATISFIED (code) | "Burn-in must be smaller than total MCMC iterations." / "Thinning interval must be at least 1." / "CSV must contain an ID column." / FailedBanner renders `{props.message}` verbatim |
| UI-10 | English-only UI text | SATISFIED (code) | No i18n framework; defense-in-depth grep on view files passes (only allowed non-ASCII is en-dash in "Neonate (0–27 days)") |

**Note:** All 14 requirements have substantive code wired. Full validation that the requirements behave correctly under load (real Rscript + Stan + MCMC) requires the manual smoke run. REQUIREMENTS.md already marks these "Complete" — this verifier confirms the code exists; the human Sign-off ratifies real-world behavior.

---

## Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| (none) | — | — | — | Grep for TBD / FIXME / XXX / HACK / TODO across `src/` returns 0 matches |

Zero debt markers, zero placeholders. The 02-02 plan's view stubs (NewJobView / ProgressView / ResultsView) were replaced in place by 02-04 / 02-05 / 02-06 respectively; no stub bodies remain.

---

## Manual Smoke Checklist Status

**File:** `scripts/smoke/phase-02-e2e.md` (405 lines, 8 tests, single commit `7497e58`)

**Sign-off state:** OPEN.

Sign-off block fields (date, macOS version, R version, vacalibration version, app commit, MCMC params for Tests 4 + 5, exported zip size, tester initials, tester signature) are all blank (`__________________________`). The final-line `Status: PASS — Phase 2 ready for Phase 3 packaging.` literal appears in a code-block template only — no human-appended outside-the-codeblock instance exists.

```
grep -c "PASS" scripts/smoke/phase-02-e2e.md                         → 13 (template + checklist examples, not 8 PASS marks)
grep -c "Status: PASS — Phase 2 ready for Phase 3 packaging\." …    → 1 (the template line; no signed copy)
```

The verifier-gate criteria specified in 02-07-SUMMARY require ≥ 9 PASS occurrences (8 per-test + 1 final) AND the final Status line to appear outside the template. Today the file shows 13 PASS occurrences (template references) but the Sign-off block is unfilled — interpreted conservatively, no human has run the smoke yet.

**This is the human-validation gate.** Until a human at the macOS dev box runs `npm run dev`, walks through the 8 tests in `scripts/smoke/phase-02-e2e.md`, marks each PASS/FAIL, and fills in the Sign-off block, Phase 2 cannot be ratified as PASSED.

---

## Gaps Summary

There are no code-level gaps. Every must-have artifact exists, is substantive, is wired into the parent flow, and passes its automated test gate. The 14 phase-required requirements (JOB-01..05, JOB-07, UI-01..05, UI-07, UI-09, UI-10) each map to substantive code.

The phase remains in `human_needed` status because the 5 ROADMAP success criteria are claims about user-observable end-to-end behavior on the macOS dev box. The headless LLM verifier cannot:

1. Spawn `npm run dev` and observe Electron window painting.
2. Drag-drop a real CSV from Finder onto the renderer.
3. Run a multi-minute MCMC job through R + Stan + vacalibration.
4. Click Cancel mid-run and observe SIGTERM-then-exit timing.
5. Open the PDF in macOS Preview.
6. Inspect the Recharts SVG output for visual correctness.
7. Inspect `~/Library/Application Support/va-calibration-desktop/logs/main.log` after a real run for JOB-07 privacy compliance.

Each of these maps to a test in `scripts/smoke/phase-02-e2e.md`. Sign-off there closes Phase 2.

---

## Re-Verification Path

After the human Sign-off lands on `scripts/smoke/phase-02-e2e.md`:

1. Re-run this verifier (`/gsd-verify-phase 2` or equivalent).
2. Detect the filled-in Sign-off block (date + initials + Status PASS line outside the template).
3. Promote status from `human_needed` → `passed`.
4. Mark JOB-01..05 + JOB-07 + UI-01..05 + UI-07 + UI-09 + UI-10 as Complete in REQUIREMENTS.md (REQUIREMENTS.md already shows these as Complete from upstream plan markings — confirm consistency).
5. Queue `/gsd-plan-phase 3` for Windows installer planning.

---

*Verified: 2026-05-11*
*Verifier: Claude (gsd-verifier, Opus 4.7 1M)*
