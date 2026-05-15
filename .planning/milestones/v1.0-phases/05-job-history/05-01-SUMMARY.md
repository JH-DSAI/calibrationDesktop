---
phase: 05-job-history
plan: "01"
subsystem: main-process
tags:
  - job-history
  - ipc
  - main-process
  - frozen-strings
  - cancelled-marker
dependency_graph:
  requires:
    - 04-03 (ensemble IPC widening — contracts.ts JobJson algorithm | Algorithm[] shape)
    - 02-03 (paths.ts, result-reader.ts, ndjson.ts helpers reused verbatim)
  provides:
    - JobHistoryEntry interface (src/shared/contracts.ts)
    - ReopenResult union (src/shared/contracts.ts)
    - IPC.history* channel constants (src/shared/ipc-channels.ts)
    - FROZEN_STRINGS registry (src/shared/frozen-strings.ts)
    - window.api.history.{list,reopen,delete,openFolder,onRefetch}
    - cancelled.marker sidecar write in cancelJob()
    - history:refetch push event from onExit handler
  affects:
    - 05-02 (HistoryView renderer — consumes window.api.history.* + FROZEN_STRINGS)
    - 05-03 (Reopen + Delete flows — consumes ReopenResult + deleteJob surface)
tech_stack:
  added:
    - "src/shared/frozen-strings.ts — renderer-side frozen string registry (5 Phase 5 keys)"
    - "src/main/jobs/history.ts — new history scanner + IPC handler module"
  patterns:
    - "UUIDv4 regex validation on all IPC-received jobIds (T-05-01-01)"
    - "D-02 status derivation: running > cancelled.marker > result.json > log.ndjson tail > orphan"
    - "D-20 createdAt: birthtimeMs > 0 preferred, mtimeMs fallback"
    - "D-21 sizeBytes: single-level file stat sum per job dir"
    - "D-02a cancelled.marker: empty sidecar written after killWorker, caught separately"
    - "D-19 historyRefetch: webContents.send in onExit terminal branch"
    - "getRunningJobId(): Map scan export for deleteJob guard (belt-and-suspenders)"
key_files:
  created:
    - src/shared/frozen-strings.ts
    - src/main/jobs/history.ts
    - tests/main/test-history-scanner.mjs
  modified:
    - src/shared/contracts.ts (JobHistoryEntry, ReopenResult appended)
    - src/shared/ipc-channels.ts (5 history:* constants added)
    - src/main/jobs/manager.ts (cancelled.marker write, historyRefetch push, getRunningJobId export; pre-existing TS errors fixed)
    - src/main/jobs/result-reader.ts (pre-existing TS error fixed)
    - src/main/index.ts (registerHistoryIpc import + call)
    - src/preload/index.ts (window.api.history namespace)
    - src/preload/index.d.ts (HistoryApi interface, RendererApi.history)
    - package.json (test:history-scanner script)
decisions:
  - "getRunningJobId() is the primary delete guard — checks the in-memory jobs Map for status=running. liveJobId IPC arg provides a secondary check. Belt-and-suspenders per plan spec."
  - "Pre-existing TypeScript errors in manager.ts and result-reader.ts (undefined type narrowing) fixed as Rule 1 deviation — they blocked npm run typecheck from passing."
  - "node_modules symlinked into worktree (gitignored) to enable tsc compilation inside the worktree test harness — same pattern needed as main repo."
  - "Frozen string wording is exact per UI-SPEC §Frozen strings — Phase 5: no paraphrasing."
metrics:
  duration: "~45 minutes"
  completed: "2026-05-14"
  tasks_completed: 3
  tasks_total: 3
---

# Phase 5 Plan 01: Main-Process History Foundation Summary

**One-liner:** Filesystem scanner, 4 history:* IPC handlers, cancelled.marker sidecar, and frozen-strings registry built on top of the existing Phase 2/4 job-dir layout — fully typed surface for Wave 2+3 renderer plans.

## What Was Built

### Task 1 — Shared types, IPC channel constants, frozen strings registry

`src/shared/contracts.ts` gains two new exports appended at the end of the file (existing exports untouched):

- `JobHistoryEntry` — the typed row shape for the History view table (D-03, D-20, D-21).
- `ReopenResult` — discriminated union for `history:reopen` return value (D-10, D-22).

`src/shared/ipc-channels.ts` gains 5 new constants in the `IPC` literal:

```
historyList: "history:list"
historyReopen: "history:reopen"
historyDelete: "history:delete"
historyOpenFolder: "history:open-folder"
historyRefetch: "history:refetch"
```

`src/shared/frozen-strings.ts` (new) exports `FROZEN_STRINGS as const` with the 5 Phase 5 frozen strings verbatim from UI-SPEC §"Frozen strings — Phase 5":

| Key | Value |
|-----|-------|
| `history_delete_confirm` | "Delete this job? This will permanently remove the job directory and all of its files." |
| `history_delete_failed` | "Could not delete the job directory. Check that no other program has the folder open." |
| `history_running_cannot_delete` | "Cancel the job before deleting." |
| `history_open_folder_failed` | "Could not open the job folder. The job directory may have been moved or removed outside the app." |
| `history_reopen_failed` | "Could not read this job's files. The job directory may be corrupted." |

**Pre-existing TS error fixes (Rule 1 — Bug):**
- `manager.ts` line 240: `sourcePath` typed as `string | undefined` — added undefined guard.
- `result-reader.ts` line 88: `filesMap[key]` could be undefined — added conditional push.
Both fixes were required for `npm run typecheck` to exit 0.

### Task 2 — history.ts scanner + IPC handlers + cancelled.marker write

`src/main/jobs/history.ts` (new, ~470 lines):

- `listJobs({ liveJobId? })` — D-01 directory scan, D-02 status derivation, D-20 createdAt, D-21 sizeBytes, D-06 newest-first sort. JOB-07 safe: no CSV content or event messages logged.
- `reopenJob(jobId)` — D-10 status-aware routing: `readResult()` for done, `createNdjsonParser()` log replay for cancelled/failed, D-22 corrupted-dir `ok: false` fallback.
- `deleteJob(jobId, opts)` — D-14 running guard via `getRunningJobId()` + `opts.liveJobId`; D-23 `fs.rm({ recursive: true, force: true })`; T-05-01-01 UUID validation.
- `openJobFolder(jobId)` — D-16 `shell.openPath(jobDir(jobId))`; T-05-01-03 UUID validation before path construction.
- `registerHistoryIpc()` — 4 `ipcMain.handle` registrations for all channels.

`src/main/jobs/manager.ts` surgical edits:

- `cancelJob()`: writes `<jobDir>/cancelled.marker` (empty file) after `killWorker` resolves, before the `job-cancelled` log line. Marker write failure is caught and logged as `cancelled-marker-write-failed` but does not fail the cancel call (T-05-01-06).
- `onExit` handler: calls `webContents.send(IPC.historyRefetch, { jobId })` in the terminal-state branch (`done | cancelled | failed`) guarded by `!webContents.isDestroyed()` (D-19).
- New export `getRunningJobId()`: scans the `jobs` Map for the first entry with `status === "running"`, returns the jobId or null.

`src/main/index.ts`: added `import { registerHistoryIpc }` and `registerHistoryIpc()` call after `registerJobIpc()`.

`src/preload/index.ts`: added `window.api.history` namespace with `list`, `reopen`, `delete`, `openFolder`, `onRefetch` methods. `onRefetch` returns an unsubscribe closure (same idiom as `job.onProgress`).

`src/preload/index.d.ts`: added `HistoryApi` interface and extended `RendererApi` with `history: HistoryApi`.

### Task 3 — Node-ESM unit test suite (14 tests)

`tests/main/test-history-scanner.mjs` (780 lines) follows the compile-and-run pattern of `test-ensemble-manager.mjs`:
- Inline tsc compile step stubs out Electron, mainLogger, spawn, rscript.
- `seedJobDir()` helper builds synthetic job directories for each test scenario.
- 14 tests covering all D-02 status paths, D-06 sort, D-21 sizeBytes, D-14 delete guard, D-22 corrupted reopen, D-10 destination routing.

All 14 pass. Existing `test:ensemble-manager` (7/7) unaffected.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Pre-existing TypeScript errors blocking typecheck**
- **Found during:** Task 1 (running `npm run typecheck`)
- **Issue:** `manager.ts` line 240 used `(csvSourcePaths as Record<string, string>)[key]` without undefined narrowing (TS2769). `result-reader.ts` line 88 similarly (TS2345).
- **Fix:** Added explicit `string | undefined` type annotation with undefined guard in manager.ts; added conditional push in result-reader.ts.
- **Files modified:** `src/main/jobs/manager.ts`, `src/main/jobs/result-reader.ts`
- **Commit:** `3dd9aa0`

**2. [Rule 3 - Blocking] Missing node_modules in worktree**
- **Found during:** Task 3 (running `npm run test:history-scanner`)
- **Issue:** The git worktree at `.claude/worktrees/agent-ab16fa32b5ab586b3/` had no `node_modules` directory; the test harness's tsc compile step failed.
- **Fix:** Created a symlink `node_modules -> /Users/ericliu/projects5/calibrationDesktop3/node_modules` in the worktree root. This is gitignored.
- **Note:** The same issue affects `test:ensemble-manager` when run from the worktree.

## Frozen String Wording (anchor for future grep gates)

The 5 committed string values are recorded verbatim here so plan 05-02/05-03 acceptance criteria can grep against this SUMMARY:

1. `history_delete_confirm`: `"Delete this job? This will permanently remove the job directory and all of its files."`
2. `history_delete_failed`: `"Could not delete the job directory. Check that no other program has the folder open."`
3. `history_running_cannot_delete`: `"Cancel the job before deleting."`
4. `history_open_folder_failed`: `"Could not open the job folder. The job directory may have been moved or removed outside the app."`
5. `history_reopen_failed`: `"Could not read this job's files. The job directory may be corrupted."`

## Delete Guard Mechanism

`deleteJob()` uses **both** checks (belt-and-suspenders):

1. `opts.liveJobId != null && jobId === opts.liveJobId` — the IPC caller (`registerHistoryIpc`) passes `getRunningJobId()` as the live ID arg.
2. `getRunningJobId() === jobId` — independent scan of the in-memory jobs Map.

Since `registerHistoryIpc()` already passes `getRunningJobId()` as `opts.liveJobId`, both checks will agree in production. The `getRunningJobId()` export is the wired mechanism; `liveJobId` provides defense-in-depth for callers that bypass the IPC registration.

## cancelled.marker Edge Cases

No Windows `EBUSY` issues observed during testing (macOS dev). The marker write is unconditional after `killWorker` resolves (which itself handles SIGTERM → 3s grace → SIGKILL). If the marker write throws (e.g., `EACCES` on a path the OS locked), it is caught and logged as `cancelled-marker-write-failed` — the cancel result still returns `{ ok: true }` since the process kill succeeded. Old jobs from Phases 1–4 (no marker) will be classified as `failed` per D-02a and documented in release notes.

## JOB-07 Compliance

Grep gates pass for `history.ts`:

```
grep -nE 'mainLogger\.(info|warn|error).*(csv_path|event\.message)' src/main/jobs/history.ts
```

Returns 0 lines. Log calls in history.ts are restricted to `{ jobId }`, `{ jobId, destination }`, `{ jobId, reason }` shapes.

## Self-Check: PASSED

- `src/shared/frozen-strings.ts` — exists, 5 frozen string keys confirmed
- `src/main/jobs/history.ts` — exists, listJobs/reopenJob/deleteJob/openJobFolder/registerHistoryIpc exported
- `src/shared/contracts.ts` — JobHistoryEntry at line 243, ReopenResult at line 294
- `src/shared/ipc-channels.ts` — 5 history:* constants confirmed
- `src/main/jobs/manager.ts` — cancelled.marker write at line 464, historyRefetch at line 410
- `src/main/index.ts` — registerHistoryIpc import + call (count: 2)
- `src/preload/index.ts` — window.api.history namespace confirmed
- `src/preload/index.d.ts` — HistoryApi interface confirmed
- Commits: 3dd9aa0 (task 1), 14c9375 (task 2), 436e59b (task 3)
- `npm run typecheck` — exits 0
- `npm run test:history-scanner` — 14/14 tests passed
- `npm run test:ensemble-manager` — 7/7 tests passed (no regression)
