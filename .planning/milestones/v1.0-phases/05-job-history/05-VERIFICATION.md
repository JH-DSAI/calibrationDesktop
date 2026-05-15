---
phase: 05-job-history
verified: 2026-05-14T20:00:00Z
status: human_needed
score: 4/4 must-haves verified
overrides_applied: 0
human_verification:
  - test: "Execute the Phase 5 smoke checklist — scripts/smoke/phase-05-job-history.md Tests 1-9"
    expected: "All 9 tests PASS (OBSERVATION allowed for cosmetic items). Sign-off block filled with build commit + timestamp from About pane. Test 9 specifically confirms D-10 LOCKED running-row Reopen navigates to Progress without IPC roundtrip and without ReopenIndicatorChip."
    why_human: "SC-1 through SC-4 are all interactive behaviors: rendering live job rows from a real <userData>/jobs/ filesystem, triggering Reopen/Delete/Open-folder IPC calls through the live Electron main process, observing OS file manager opening (SC-4), and verifying visual properties (status badge palettes, indicator chip, modal wording, missing Cancel button in reopen mode). Automated tests prove the scanner classifies correctly (14/14 tests) and the formatter is correct (9/9 tests), but end-to-end navigation — especially SC-2 Results vs Progress routing, SC-3 directory removal, and SC-4 Explorer/Finder opening — requires a live build."
---

# Phase 5: Job History Verification Report

**Phase Goal:** Local runs accumulate in the user data directory and are listed in a Job History view with reopen / delete / open-folder actions. Closes out v1 internal release.
**Verified:** 2026-05-14T20:00:00Z
**Status:** human_needed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| #   | Truth                                                                                                    | Status     | Evidence                                                                                                              |
|-----|----------------------------------------------------------------------------------------------------------|------------|-----------------------------------------------------------------------------------------------------------------------|
| 1   | Job history view lists all local runs with status, created timestamp, mode, algorithms, age group, country | ✓ VERIFIED | HistoryTable.tsx renders 7 columns (STATUS/CREATED/MODE/ALGORITHMS/AGE/COUNTRY/ACTIONS); HistoryView calls `window.api.history.list()` on mount; listJobs() scanner 14/14 tests pass; TypeScript build exits 0 |
| 2   | "Reopen" loads a past job's results into the Results view                                                | ✓ VERIFIED | HistoryView.tsx onReopen branches verified: D-10 running short-circuit at line 139 (pre-IPC), destination="results" sets result+resultFiles+navigates to ResultsView (line 149-159), ReopenIndicatorChip wired in ResultsView; build exits 0 |
| 3   | "Delete" removes the job directory after confirmation                                                    | ✓ VERIFIED | DeleteConfirmModal.tsx exists (149 lines), wired at HistoryView lines 396-401; onConfirmDelete calls `window.api.history.delete()`; optimistic row removal + re-fetch on failure; deleteJob() test (Test 11) passes |
| 4   | "Open folder" reveals the job directory in Windows Explorer                                              | ✓ VERIFIED | `window.api.history.openFolder()` called at HistoryView lines 259, 277; main-process openJobFolder() calls `shell.openPath(jobDir(jobId))`; frozen error string wired on failure |

**Score:** 4/4 truths verified

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/shared/contracts.ts` | JobHistoryEntry + ReopenResult exports | ✓ VERIFIED | JobHistoryEntry at line 243, ReopenResult at line 294 |
| `src/shared/ipc-channels.ts` | 5 history:* IPC constants | ✓ VERIFIED | historyList/Reopen/Delete/OpenFolder/Refetch at lines 55-62 |
| `src/shared/frozen-strings.ts` | 5 Phase 5 frozen strings as const | ✓ VERIFIED | All 5 keys confirmed (history_delete_confirm, history_delete_failed, history_running_cannot_delete, history_open_folder_failed, history_reopen_failed) |
| `src/main/jobs/history.ts` | listJobs / reopenJob / deleteJob / openJobFolder / registerHistoryIpc | ✓ VERIFIED | All 5 functions exported; registerHistoryIpc wires all 4 ipcMain.handle channels |
| `src/main/jobs/manager.ts` | cancelled.marker write after killWorker | ✓ VERIFIED | marker write at line 464 inside cancelJob(), caught separately per T-05-01-06 |
| `src/main/index.ts` | registerHistoryIpc import + call | ✓ VERIFIED | Import at line 25, call at line 558 |
| `src/preload/index.ts` | window.api.history namespace | ✓ VERIFIED | history: { list, reopen, delete, openFolder, onRefetch } exposed at line 310 |
| `src/preload/index.d.ts` | HistoryApi interface + RendererApi.history | ✓ VERIFIED | HistoryApi at line 157, RendererApi.history at line 201 |
| `src/renderer/src/store/index.ts` | AppView widened; 6 history slots + setters | ✓ VERIFIED | AppView includes "history" at line 31; 21 grep hits for history slot names |
| `src/renderer/src/components/TopBar.tsx` | 4th History tab | ✓ VERIFIED | tab-history at line 32; always enabled (no disabled gate) |
| `src/renderer/src/components/ViewSwitcher.tsx` | view === "history" branch | ✓ VERIFIED | HistoryView import + branch at line 87 |
| `src/renderer/src/views/HistoryView.tsx` | Full orchestrator (407 lines) | ✓ VERIFIED | fetch on mount + onRefetch subscription + filter + sort + empty-state routing; 0 PHASE-5-PLAN-03-WIRE stubs remaining |
| `src/renderer/src/components/history/HistoryTable.tsx` | 7-column semantic table (309 lines) | ✓ VERIFIED | All 7 columns, sortable headers with aria-sort, disabled Delete on running rows |
| `src/renderer/src/components/history/FilterChips.tsx` | 5 chips with role=group + aria-pressed (77 lines) | ✓ VERIFIED | Fixed order All/Done/Running/Failed/Cancelled, role="group", aria-pressed |
| `src/renderer/src/components/history/StatusBadge.tsx` | 4 status palettes (86 lines) | ✓ VERIFIED | done/running/cancelled/failed with correct palette + icon + aria |
| `src/renderer/src/components/history/EmptyState.tsx` | 3 variant discriminated union (128 lines) | ✓ VERIFIED | zero-jobs/zero-filtered/error; onOpenFolder ghost button locked to error variant |
| `src/renderer/src/lib/history-format.ts` | 8 pure formatters (192 lines) | ✓ VERIFIED | formatRelativeTime/AbsoluteTime/Algorithms/Age/Country/Mode/SizeMB/displayStatus |
| `src/renderer/src/components/history/DeleteConfirmModal.tsx` | Radix Dialog with frozen wording + size (149 lines) | ✓ VERIFIED | Heading "Delete this job?", body frozen string, Job size line, data-delete-modal="cancel" |
| `src/renderer/src/components/history/ReopenIndicatorChip.tsx` | 2-variant chip with aria-live (50 lines) | ✓ VERIFIED | "Viewing past result" / "Viewing past log" variants; aria-live="polite" |
| `src/renderer/src/views/ResultsView.tsx` | ReopenIndicatorChip below breadcrumb | ✓ VERIFIED | Import at line 57, conditional render at line 273 |
| `src/renderer/src/views/ProgressView.tsx` | ReopenIndicatorChip above PhaseStrip + IPC short-circuit | ✓ VERIFIED | Import at line 78, chip at line 319; useEffect short-circuits on reopenedJobId !== null |
| `tests/main/test-history-scanner.mjs` | 14-test Node-ESM scanner suite (780 lines) | ✓ VERIFIED | 14/14 tests PASS (confirmed by running npm run test:history-scanner) |
| `tests/renderer/test-history-format.mjs` | Pure-formatter unit tests | ✓ VERIFIED | 9/9 tests PASS (confirmed by running npm run test:history-format) |
| `scripts/smoke/phase-05-job-history.md` | 9-test smoke checklist (492 lines) | ✓ VERIFIED | 9 H3 test headings; sign-off block with 9 per-test outcome rows; all key content present |

### Key Link Verification

| From | To | Via | Status | Details |
|------|-----|-----|--------|---------|
| `history.ts cancelJob()` | `<jobDir>/cancelled.marker` | fs.writeFile after killWorker resolves | ✓ WIRED | Line 464 in manager.ts; caught separately per T-05-01-06 |
| `manager.ts onExit` | `renderer history:refetch` | webContents.send(IPC.historyRefetch) | ✓ WIRED | Line 410 in manager.ts; guarded by !webContents.isDestroyed() |
| `main/index.ts whenReady` | `registerHistoryIpc()` | single call after registerJobIpc() | ✓ WIRED | Import at line 25, call at line 558 |
| `preload/index.ts` | `window.api.history` | contextBridge.exposeInMainWorld extension | ✓ WIRED | history namespace at line 310 with 5 methods |
| `HistoryView.tsx (mount)` | `window.api.history.list()` | useEffect on mount + onRefetch handler | ✓ WIRED | fetchHistory useCallback; useEffect at lines 101-107 |
| `TopBar.tsx` | `store.setView('history')` | 4th Tab in TABS array | ✓ WIRED | tab-history entry at line 32 |
| `ViewSwitcher.tsx` | `<HistoryView />` | view === 'history' branch | ✓ WIRED | Branch at line 87 |
| `HistoryView.tsx (refetch)` | `window.api.history.onRefetch(cb)` | subscribe on mount, unsubscribe on unmount | ✓ WIRED | Lines 103-106 |
| `EmptyState error variant` | `onOpenFolder prop` calling openFolder IPC | ghost-button rendered when onOpenFolder !== undefined | ✓ WIRED | HistoryView line 273-280; EmptyState line 310 conditional |
| `HistoryView.tsx onReopen (Branch 4)` | `setHistoryError + setHistoryErrorJobId (LOCKED pair)` | both set together for Open folder ghost button | ✓ WIRED | Line 172-173 sets both on res.ok === false |
| `HistoryView.tsx onReopen (Branch 1)` | `setView('progress') pre-IPC short-circuit` | if (entry.status === "running") before IPC call | ✓ WIRED | Line 139 — FIRST statement of onReopen |

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
|----------|--------------|--------|-------------------|--------|
| `HistoryView.tsx` | `historyEntries` | `window.api.history.list()` → `listJobs()` → readdir `<userData>/jobs/` | Yes — real fs.stat + job.json reads | ✓ FLOWING |
| `HistoryTable.tsx` | `entries` prop | Passed from HistoryView filteredEntries (useMemo from historyEntries) | Yes — flows from filesystem scan | ✓ FLOWING |
| `ResultsView.tsx` | `reopenedJobId`, `reopenedCreatedAt` | Set by HistoryView.onReopen Branch 2 after IPC returns real result.json | Yes — real readResult() output | ✓ FLOWING |
| `ProgressView.tsx` | `progressEvents` | Hydrated by HistoryView.onReopen Branch 3 (clearProgressEvents + appendProgressEvent per event) | Yes — real log.ndjson via createNdjsonParser | ✓ FLOWING |
| `DeleteConfirmModal.tsx` | `sizeBytes` | From deleteCandidate.sizeBytes (JobHistoryEntry.sizeBytes from listJobs sum) | Yes — real fs.stat file size sum | ✓ FLOWING |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Scanner classifies done/cancelled/failed/running/orphan correctly | `npm run test:history-scanner` | 14/14 PASS | ✓ PASS |
| Pure formatters produce correct output | `npm run test:history-format` | 9/9 PASS | ✓ PASS |
| TypeScript compilation exits clean | `npm run typecheck` | EXIT:0 | ✓ PASS |
| Production bundle builds without errors | `npm run build` | EXIT:0, 1,656 kB renderer bundle | ✓ PASS |
| Ensemble regression | `npm run test:ensemble-manager` | 7/7 PASS | ✓ PASS |
| Smoke checklist file exists with 9 tests | `grep -c '^### Test [1-9]' scripts/smoke/phase-05-job-history.md` | 9 | ✓ PASS |
| D-10 running-row guard is FIRST statement | `grep -n "entry.status === \"running\"" HistoryView.tsx` | line 139 (before setHistoryLoading) | ✓ PASS |
| All Plan 02 stubs replaced | `grep -c PHASE-5-PLAN-03-WIRE HistoryView.tsx` | 0 | ✓ PASS |
| JOB-07: no CSV content logged in history.ts | `grep -cE 'mainLogger.*(csv_path\|event\.message)' history.ts` | 0 | ✓ PASS |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|-------------|--------|---------|
| JOB-06 | 05-01, 05-02, 05-03, 05-04 | Job history view lists local runs with status, created timestamp, parameters, plus actions: reopen, delete, open folder | ✓ SATISFIED | Full implementation: scanner + IPC handlers (Plan 01), HistoryView + HistoryTable (Plan 02), wired actions (Plan 03), smoke checklist (Plan 04) |

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| (none) | — | No TBD/FIXME/XXX, no placeholder returns, no hardcoded empty arrays in data paths | — | — |

### Human Verification Required

#### 1. Phase 5 Smoke Checklist — 9-Test End-to-End Run

**Test:** Open `scripts/smoke/phase-05-job-history.md` and execute Tests 1-9 in order on macOS dev or calib-cleanvm with the Phase 5 build. Pre-flight: need at least 4 real jobs in `<userData>/jobs/` (1 done, 1 cancelled, 1 failed, 1 to delete). Test 9 additionally requires a currently-running large-MCMC job.

**Expected:**
- Test 1 (empty state): Clock icon + "No jobs yet" heading + "New job" CTA; no filter chip row
- Test 2 (list): all 4 jobs appear with correct STATUS badge color/icon, CREATED relative timestamp with hover tooltip, MODE, ALGORITHMS, AGE, COUNTRY columns
- Test 3 (filter chips): clicking Done shows only done rows; counts remain from full unfiltered set; clicking All restores; zero-filtered case shows "No X jobs." + Show all button
- Test 4 (reopen done): Results tab loads with breadcrumb matching job params, "Viewing past result — {8chars} • {date}" chip below breadcrumb; ExportMenu functional
- Test 5 (reopen cancelled/failed): Progress tab shows CancelledBanner or FailedBanner respectively, "Viewing past log" chip above PhaseStrip, NO Cancel button
- Test 6 (delete): Modal opens with exact wording "Delete this job?" + "This will permanently remove the job directory and all of its files." + "Job size: X.X MB"; Cancel button gets initial focus; ESC closes without deleting; Confirm removes row AND directory from disk
- Test 7 (open folder): Finder (macOS) or Explorer (Windows) opens at `<userData>/jobs/<jobId>/`
- Test 8 (cancelled marker): after cancel, `cancelled.marker` exists at 0 bytes; History row shows amber "cancelled" badge, not red "failed"
- Test 9 (reopen running, D-10 LOCKED): clicking Reopen on a running row switches to Progress tab IMMEDIATELY (no loading delay), live progress events still streaming, NO ReopenIndicatorChip, Cancel button visible

**Why human:** Interactive IPC behaviors, OS file manager invocation (SC-4), visual palette verification, live run timing for Test 9, and real filesystem state cannot be verified by static code inspection or automated unit tests. The smoke checklist itself (Task 1 of Plan 04) is committed and autonomous; the SIGN-OFF execution (Task 2) is the human checkpoint.

---

### Gaps Summary

No code-level gaps. All four ROADMAP success criteria are implemented and verified at the code level (TypeScript, build, and automated tests all pass). The phase goal is blocked only on the human smoke-checklist sign-off, which is the intended gate as designed by Plan 04's `autonomous: false` checkpoint.

The smoke checklist at `scripts/smoke/phase-05-job-history.md` is the runbook. After 9-test PASS sign-off, the milestone lifecycle (`/gsd-audit-milestone v1.0` → `/gsd-complete-milestone v1.0` → `/gsd-cleanup-milestone v1.0`) can proceed.

---

_Verified: 2026-05-14T20:00:00Z_
_Verifier: Claude (gsd-verifier)_
