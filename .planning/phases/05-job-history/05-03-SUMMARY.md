---
phase: 05-job-history
plan: "03"
subsystem: renderer
tags:
  - job-history
  - reopen-flow
  - delete-modal
  - indicator-chip
  - frozen-strings
  - d10-locked
dependency_graph:
  requires:
    - 05-01 (window.api.history.* IPC surface, ReopenResult, FROZEN_STRINGS)
    - 05-02 (HistoryView stub handlers, store history slots, historyErrorJobId)
  provides:
    - HistoryView fully wired: onReopen (4-branch D-10), onDelete, onOpenFolder
    - DeleteConfirmModal (Radix Dialog, frozen wording + job size line)
    - ReopenIndicatorChip (two variants: result / log)
    - Store reopenedJobId / reopenedCreatedAt / reopenedTerminalStatus / reopenedJobDir slots
    - ResultsView reopen mode: chip below breadcrumb, currentJob-null guard
    - ProgressView reopen mode: terminal-replay, chip above PhaseStrip
  affects:
    - 05-04 (smoke test — all three actions + indicator chip verified end-to-end)
tech_stack:
  added: []
  patterns:
    - "D-10 LOCKED running-row pre-IPC short-circuit as FIRST statement of onReopen"
    - "setReopenedJobId(null) cascades all 4 reopen slots atomically"
    - "reopenedJobDir in store (Rule 2) prevents ExportMenu null-crash in reopen mode"
    - "Optimistic delete-row removal + re-fetch on failure (T-05-03-04 mitigation)"
    - "ProgressView useEffect short-circuits IPC subscription in reopen mode"
key_files:
  created:
    - src/renderer/src/components/history/DeleteConfirmModal.tsx
    - src/renderer/src/components/history/ReopenIndicatorChip.tsx
  modified:
    - src/renderer/src/store/index.ts (4 new reopen slots + setters; resetForNewJob extended)
    - src/renderer/src/views/HistoryView.tsx (3 PHASE-5-PLAN-03-WIRE stubs replaced)
    - src/renderer/src/views/ResultsView.tsx (reopen mode guard + ExportMenu fallback + chip)
    - src/renderer/src/views/ProgressView.tsx (reopen mode short-circuit + chip above PhaseStrip)
decisions:
  - "reopenedJobDir added to store (Rule 2) — ExportMenu needs jobId+jobDir; D-12 LOCKED means currentJob stays null in reopen mode, so without this slot the ExportMenu would crash. Future patch may surface this as v2 polish (pass null and hide ExportMenu in reopen mode) if the export-while-viewing-reopen UX is undesirable."
  - "currentJob early-returns in ResultsView + ProgressView refined to guard only when reopenedJobId === null — this is the minimal surgical change required to let the tabbed layout render from `result` in reopen mode per D-12."
  - "D-10 LOCKED running-row short-circuit confirmed as FIRST statement of onReopen — before setHistoryLoading, before any IPC. The comment explicitly calls out the reason: main-process reopenJob returns history_reopen_failed for a running row (no result.json, no cancelled.marker yet)."
  - "Reopen failure (Branch 4) sets BOTH setHistoryError(res.error) AND setHistoryErrorJobId(entry.jobId) — paired LOCKED slots enable the Open folder ghost button per UI-SPEC Error Rendering Rules."
  - "progressEvents in ProgressView reopen mode: HistoryView's onReopen branch 3 calls clearProgressEvents() then appendProgressEvent() for each event before navigating. ProgressView reads these pre-hydrated events at render time — no additional IPC needed."
metrics:
  duration: "~35 minutes"
  completed: "2026-05-14"
  tasks_completed: 2
  tasks_total: 2
---

# Phase 5 Plan 03: Reopen/Delete/OpenFolder Wiring Summary

**One-liner:** Three PHASE-5-PLAN-03-WIRE stubs replaced with real IPC handlers — D-10 four-branch reopen (running short-circuit LOCKED), DeleteConfirmModal (Radix Dialog, frozen wording), ReopenIndicatorChip (result/log variants) — ResultsView and ProgressView extended for reopen mode.

## What Was Built

### Task 1 — Store reopen slots + DeleteConfirmModal + ReopenIndicatorChip

**`src/renderer/src/store/index.ts`** extended with 4 new slots:

| Slot | Type | Default | Description |
|------|------|---------|-------------|
| `reopenedJobId` | `string \| null` | `null` | Discriminant for reopen mode. Setting to null cascades all four slots. |
| `reopenedCreatedAt` | `string \| null` | `null` | ISO createdAt of the reopened entry (from JobHistoryEntry). |
| `reopenedTerminalStatus` | `"cancelled" \| "failed" \| null` | `null` | Terminal status when destination === "progress". |
| `reopenedJobDir` | `string \| null` | `null` | Absolute job dir for ExportMenu in reopen mode (Rule 2, prevents null crash). |

`setReopenedJobId(null)` atomically clears all four slots in a single `set()` call. `resetForNewJob()` clears all four as part of the new-run reset.

**`src/renderer/src/components/history/DeleteConfirmModal.tsx`** (new, ~115 lines):
- Radix Dialog mirroring CancelModal structure + animation exactly.
- Props: `{ open, sizeBytes, jobIdShort, onCancel, onConfirm }`.
- Heading: `"Delete this job?"` (verbatim from `FROZEN_STRINGS.history_delete_confirm`).
- Body: `"This will permanently remove the job directory and all of its files."` (same frozen string).
- Job size line: `"Job size: {formatSizeMB(sizeBytes)}"` rendered only when `sizeBytes > 0`.
- `data-delete-modal="cancel"` attribute on Cancel button; `onOpenAutoFocus` focuses it (T-05-03-01 WCAG destructive-dialog focus rule).
- `onOpenChange` routes ESC/backdrop-click to `onCancel` (no action taken).

**`src/renderer/src/components/history/ReopenIndicatorChip.tsx`** (new, ~50 lines):
- Props: `{ variant: "result" | "log"; jobId: string; createdAt: string }`.
- Renders pill: `bg-gray-100 border-gray-200 rounded-full h-7 px-3 py-1 text-sm text-gray-500`.
- Gray-400 6px dot prefix (`aria-hidden="true"`).
- Text: `"Viewing past result — {jobId.slice(0,8)} • {formattedDate}"` or `"Viewing past log — ..."`.
- `role="status" aria-live="polite"` for screen-reader announcement.

### Task 2 — HistoryView wiring + ResultsView + ProgressView indicator chip

**`src/renderer/src/views/HistoryView.tsx`** (3 stubs replaced, ~395 lines total):

`onReopen(entry)` — **D-10 LOCKED four-branch implementation:**

```
BRANCH 1 — entry.status === "running" (FIRST statement, pre-IPC):
  setView("progress"); return;   // currentJob is already the live run

BRANCH 2 — res.ok && res.destination === "results":
  setResult + setResultFiles + setReopenedJobId + setReopenedCreatedAt
  + setReopenedTerminalStatus(null) + setReopenedJobDir + setView("results")

BRANCH 3 — res.ok && res.destination === "progress":
  clearProgressEvents + appendProgressEvent(ev) per event
  + setReopenedJobId + setReopenedCreatedAt + setReopenedTerminalStatus
  + setView("progress")

BRANCH 4 — !res.ok:
  setHistoryError(res.error) + setHistoryErrorJobId(entry.jobId)
  [BOTH set — LOCKED Open folder ghost button affordance]
```

`onDelete(entry)` — sets `deleteCandidate` to open modal.

`onConfirmDelete()` — closes modal immediately, removes row optimistically,
calls `history:delete` IPC. On failure: restores error banner + re-fetches.
On `entry.jobId === reopenedJobId`: clears result + progress + reopen mode
(D-14 — delete of currently-viewed past result).

`onOpenFolder(entry)` — calls `history:openFolder` IPC. On failure: sets
`historyError` but `historyErrorJobId(null)` (no ghost button for open-folder
failures — directory likely gone).

`<DeleteConfirmModal open={deleteCandidate !== null} ... />` rendered as portal at bottom of section.

**`src/renderer/src/views/ResultsView.tsx`** (surgical additions):

- `!currentJob` early-return refined to `!currentJob && reopenedJobId === null` (D-12 guard).
- `currentJob.status === "cancelled"` early-return refined to also check `reopenedJobId === null`.
- `currentJob.status === "failed"` early-return refined similarly.
- `exportJobId = reopenedJobId ?? currentJob!.id` and `exportJobDir = reopenedJobDir ?? currentJob!.jobDir` for ExportMenu (null-crash fix, Rule 2).
- Reopen indicator chip after breadcrumb `<p>`:
  ```tsx
  {reopenedJobId !== null && reopenedCreatedAt !== null ? (
    <div className="mt-2">
      <ReopenIndicatorChip variant="result" jobId={reopenedJobId} createdAt={reopenedCreatedAt} />
    </div>
  ) : null}
  ```

**`src/renderer/src/views/ProgressView.tsx`** (surgical additions):

- `useAppStore` selectors for `reopenedJobId`, `reopenedCreatedAt`, `reopenedTerminalStatus`.
- `useEffect` (IPC subscription) short-circuits at top for reopen mode:
  ```ts
  if (reopenedJobId !== null) {
    setStatus(reopenedTerminalStatus === "failed" ? "failed" : "cancelled");
    const lastErr = [...progressEvents].reverse().find(e => e.type === "error");
    setLastErrorMessage(lastErr?.message ?? "");
    return;  // no IPC subscription
  }
  ```
- Empty-state guard refined: `if (!currentJob && reopenedJobId === null)`.
- Reopen indicator chip above `<PhaseStrip>`:
  ```tsx
  {reopenedJobId !== null && reopenedCreatedAt !== null ? (
    <div className="mb-2">
      <ReopenIndicatorChip variant="log" jobId={reopenedJobId} createdAt={reopenedCreatedAt} />
    </div>
  ) : null}
  ```
- Cancel button section unchanged — `{status === "running" ? <button>Cancel</button> : null}` naturally hides Cancel in reopen mode (status is "cancelled" or "failed").

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing Critical Functionality] reopenedJobDir added to store**
- **Found during:** Task 2 implementation
- **Issue:** The plan's `<action>` step 3 (ResultsView) passes `currentJob.id` and `currentJob.jobDir` to `ExportMenu`. In reopen mode (D-12 LOCKED), `currentJob` is null — this would crash with "Cannot read properties of null". The plan noted "whether ExportMenu's currentJob-null behavior in reopen mode is acceptable as-is" as an output item, but leaving it as a null crash is not acceptable.
- **Fix:** Added `reopenedJobDir: string | null` to the store (slot + setter + cascade on null + reset). HistoryView's branch 2 calls `setReopenedJobDir(res.jobDir)` from the IPC result. ResultsView uses `reopenedJobDir ?? currentJob!.id` fallback.
- **Files modified:** `src/renderer/src/store/index.ts`, `src/renderer/src/views/HistoryView.tsx`, `src/renderer/src/views/ResultsView.tsx`
- **Commits:** f0d7960 (partial), 249af08 (complete)

## Key Decision Notes (per plan `<output>`)

### ExportMenu in reopen mode

`ExportMenu` receives `exportJobId = reopenedJobId ?? currentJob!.id` and `exportJobDir = reopenedJobDir ?? currentJob!.jobDir`. This means Export works from a reopened past result — the user can download CSVs/PDFs from any past job without it being the "active" run. This is the correct behavior (no v2 patch needed; Rule 2 prevented the null crash cleanly).

### D-12 "currentJob stays untouched" confirmation

`setCurrentJob` is never called in any branch of `onReopen`. ResultsView's breadcrumb comes from `result` (populated by branch 2). The Progress tab still shows the live `currentJob` even while the Results tab is in reopen mode. The `useTabsEnabled` selector (`results: s.result !== null`) remains accurate — reopen sets `result`, so the Results tab stays enabled.

### D-10 running-row short-circuit placement

The `if (entry.status === "running") { setView("progress"); return; }` guard is confirmed as the **first statement** of `onReopen`, before `setHistoryLoading(true)` and before any `window.api.history.reopen()` call. If this guard were absent, a running row's reopen would call `reopenJob()` in main, which returns `ok: false` (no result.json, no cancelled.marker yet) — causing a spurious `history_reopen_failed` banner.

### Reopen failure — paired LOCKED slots

Branch 4 sets `setHistoryError(res.error)` and `setHistoryErrorJobId(entry.jobId)` together. The `historyErrorJobId !== null` condition in HistoryView's error-state render path enables the `onOpenFolder` prop on `EmptyState variant="error"`, which renders the LOCKED "Open folder" ghost button per UI-SPEC §"Error Rendering Rules".

### UI nit observed

None observed (no manual smoke run possible in this environment; smoke is Plan 04's scope).

## Frozen String Wording Check

| Key | Rendered verbatim in |
|-----|---------------------|
| `history_delete_confirm` (first sentence) | `DeleteConfirmModal` `<Dialog.Title>` heading |
| `history_delete_confirm` (second sentence) | `DeleteConfirmModal` `<Dialog.Description>` body |
| Chip "result" | `ReopenIndicatorChip` variant="result" label |
| Chip "log" | `ReopenIndicatorChip` variant="log" label |

## Known Stubs

None. All three PHASE-5-PLAN-03-WIRE markers have been removed:
```
grep -c "PHASE-5-PLAN-03-WIRE" src/renderer/src/views/HistoryView.tsx
→ 0
```

## Threat Surface Scan

No new network endpoints, auth paths, or file access patterns introduced. All IPC calls (`history.reopen`, `history.delete`, `history.openFolder`) were declared in Plan 01's threat model (T-05-01-01 through T-05-01-06) and registered via `registerHistoryIpc()`. The renderer passes only `jobId` (UUID-validated by main) to each handler. No user-CSV content flows through these paths.

T-05-03-01 (accidental Delete confirm) mitigated: Cancel button receives initial focus via `data-delete-modal="cancel"` + `onOpenAutoFocus`.

## Self-Check: PASSED

Files exist:
- `src/renderer/src/components/history/DeleteConfirmModal.tsx` — exists ✓
- `src/renderer/src/components/history/ReopenIndicatorChip.tsx` — exists ✓
- `src/renderer/src/views/HistoryView.tsx` — exists, 0 PHASE-5-PLAN-03-WIRE markers ✓
- `src/renderer/src/views/ResultsView.tsx` — exists, ReopenIndicatorChip import + render ✓
- `src/renderer/src/views/ProgressView.tsx` — exists, ReopenIndicatorChip import + render ✓
- `src/renderer/src/store/index.ts` — exists, 4 reopened* slots + setters ✓

Acceptance criteria:
- `npm run typecheck` exits 0 ✓
- `npm run build` exits 0 ✓
- D-10 running-row guard at line 133 of HistoryView.tsx ✓
- `api.history.reopen` count: 1 ✓
- `api.history.delete` count: 1 ✓
- `api.history.openFolder` count: 2 (handleOpenFolder + error-banner inline fn) ✓
- `PHASE-5-PLAN-03-WIRE` count in HistoryView: 0 ✓
- DeleteConfirmModal: import + render in HistoryView (lines 24, 385) ✓
- ReopenIndicatorChip: import + render in ResultsView (lines 57, 273) ✓
- ReopenIndicatorChip: import + render in ProgressView (lines 78, 305) ✓
- reopenedJobId/CreatedAt/TerminalStatus in ProgressView: 17 occurrences ≥ 3 ✓
- `setHistoryErrorJobId(entry.jobId)` at line 167 of HistoryView ✓
- JOB-07: 0 csv_path-related console.log calls ✓

Commits:
- f0d7960: Task 1 (store slots + DeleteConfirmModal + ReopenIndicatorChip)
- 249af08: Task 2 (HistoryView wiring + ResultsView + ProgressView)
