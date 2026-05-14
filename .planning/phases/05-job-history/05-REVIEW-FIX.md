---
phase: 05-job-history
fixed_at: 2026-05-14T20:50:00Z
review_path: .planning/phases/05-job-history/05-REVIEW.md
iteration: 2
findings_in_scope: 9
fixed: 9
skipped: 0
status: all_fixed
---

# Phase 5: Code Review Fix Report

**Fixed at:** 2026-05-14T20:50:00Z
**Source review:** .planning/phases/05-job-history/05-REVIEW.md
**Iteration:** 2 (cumulative — iter-1 fixes + iter-2 regression fix)

**Summary:**
- Findings in scope: 9 (CR-01..CR-03 iter-1, WR-01..WR-05 iter-1, CR-01 iter-2 regression; IN-01..IN-02 excluded per fix_scope=critical-and-warning)
- Fixed: 9
- Skipped: 0

All 9 findings were fixed and committed atomically. Tests: 14/14 history-scanner + 9/9 history-format = 23/23 pass after all fixes.

---

## Fixed Issues

### Iteration 1 Fixes

#### CR-01 (iter-1): ProgressView stale closure — lastErrorMessage always empty for reopened failed jobs

**Files modified:** `src/renderer/src/views/ProgressView.tsx`
**Commit:** b4bfc9d
**Applied fix:** Removed the `lastErrorMessage` state variable. Introduced a new `liveErrorMessage` state (set imperatively by the `subscribeProgress` handler in live mode). Added a `useMemo` in the render path that derives `lastErrorMessage` from `progressEvents` when `reopenedJobId !== null` (reopen mode) or forwards `liveErrorMessage` when in live mode. This eliminates the stale-closure problem entirely — the memo always sees the current `progressEvents` array since it is listed in its dependency array. The `useEffect` dependency array is unchanged (no `progressEvents` added there). Logic classification: **fixed: requires human verification** (the memo correctly scans for the last error event, but only a smoke test with a real reopened failed job can confirm the FailedBanner renders the right message).

---

#### CR-02 (iter-1): IPC handlers access args.jobId without null guard — crashes main process on malformed invocation

**Files modified:** `src/main/jobs/history.ts`
**Commit:** aa93c44
**Applied fix:** Changed the three affected handler signatures from `args: { jobId: string }` to `args: { jobId?: string } | null | undefined` and switched access from `args.jobId` to `args?.jobId ?? ""`. An empty string passes to the existing `isValidUuid()` check which returns false, causing the handler to return `{ ok: false, error: FROZEN_STRINGS.history_reopen_failed }` (or the equivalent frozen string) rather than crashing the main process.

---

#### CR-03 (iter-1): DeleteConfirmModal heading and body are hardcoded JSX literals, not consumed from FROZEN_STRINGS

**Files modified:** `src/renderer/src/components/history/DeleteConfirmModal.tsx`
**Commit:** 48f1978
**Applied fix:** Added `import { FROZEN_STRINGS } from "@shared/frozen-strings"` and a module-level IIFE that splits `FROZEN_STRINGS.history_delete_confirm` at the first `. ` boundary into `DELETE_HEADING` and `DELETE_BODY` string constants. Replaced the hardcoded JSX string literals in `<Dialog.Title>` and `<Dialog.Description>` with `{DELETE_HEADING}` and `{DELETE_BODY}`. (Note: this fix introduced a regression — see CR-01 iter-2 below — because the delimiter `. ` does not appear in the frozen string.)

---

#### WR-01 (iter-1): classifyByLogTail can return "done" without result.json — finishedAt stays null for that path

**Files modified:** `src/main/jobs/history.ts`
**Commit:** 6185404
**Applied fix:** Changed the `done`-event branch inside `classifyByLogTail` from `return "done"` to `return "failed"`. The function is only ever called from the `resultExists === false` branch of `listJobs`, so a job with a `done` event in its log but no `result.json` is semantically a failed run. This prevents a "done" status with `finishedAt: null` from appearing in the history table.

---

#### WR-02 (iter-1): onConfirmDelete captures stale historyEntries snapshot — optimistic removal may drop refetched rows

**Files modified:** `src/renderer/src/views/HistoryView.tsx`
**Commit:** e39a236
**Applied fix:** Replaced the closure-captured `historyEntries.filter(...)` with `useAppStore.getState().historyEntries.filter(...)` so the filter always operates on the current store value at dispatch time rather than the snapshot from when the `useCallback` was last created. Also removed `historyEntries` from the `onConfirmDelete` dependency array since it is no longer closed over.

---

#### WR-03 (iter-1): DeleteConfirmModal focuses Cancel button via document.querySelector — fails if DOM is async or multiple portals exist

**Files modified:** `src/renderer/src/components/history/DeleteConfirmModal.tsx`
**Commit:** a2d1066
**Applied fix:** Added `import { useRef } from "react"`, a `cancelBtnRef = useRef<HTMLButtonElement>(null)` inside the component, attached `ref={cancelBtnRef}` to the Cancel button, and changed `onOpenAutoFocus` to call `cancelBtnRef.current?.focus()` instead of `document.querySelector`. The focus target is now portal-safe and never silently misses a button in a different subtree.

---

#### WR-04 (iter-1): HistoryView renders historyFilter as JobStatus cast — passes "all" as a JobStatus if logic shifts

**Files modified:** `src/renderer/src/views/HistoryView.tsx`
**Commit:** 5957c40
**Applied fix:** Added `historyFilter !== "all"` to the `filteredEntries.length === 0` condition. TypeScript now narrows `historyFilter` from `JobStatus | "all"` to `JobStatus` before it reaches the `<EmptyState status={...}>` prop, eliminating the unsafe `as JobStatus` cast.

---

#### WR-05 (iter-1): handleSort is not memoized — new function reference on every render

**Files modified:** `src/renderer/src/views/HistoryView.tsx`
**Commit:** c578e6f
**Applied fix:** Converted the plain `function handleSort(column)` declaration to `const handleSort = useCallback((column) => { ... }, [historySort, setHistorySort])`. Now consistent with all other action handlers (`handleReopen`, `handleDelete`, `handleOpenFolder`, `onCancelDelete`, `onConfirmDelete`) and safe against future `React.memo` wrapping of `HistoryTable`.

---

### Iteration 2 Fix

#### CR-01 (iter-2): DeleteConfirmModal — wrong split delimiter produces empty body text (regression from iter-1 CR-03 fix)

**Files modified:** `src/renderer/src/components/history/DeleteConfirmModal.tsx`
**Commit:** 8db16a5
**Applied fix:** Changed the split delimiter from `". "` (period-space) to `"? "` (question mark-space), which is the actual sentence boundary in `FROZEN_STRINGS.history_delete_confirm`. Updated the restoration logic to append `"?"` (not `"."`) on the heading half. Result:
- `DELETE_HEADING` = `"Delete this job?"`
- `DELETE_BODY` = `"This will permanently remove the job directory and all of its files."`

The modal now renders the heading and body as separate, correctly split strings rather than the full 80-char run-on in the heading with a blank body. Updated the inline comment to document the `"? "` boundary explicitly so future maintainers do not repeat the mistake.

Tests after fix: 14/14 history-scanner pass, 9/9 history-format pass.

---

## Skipped Issues

None — all in-scope findings were successfully fixed across both iterations.

---

_Fixed: 2026-05-14T20:50:00Z_
_Fixer: Claude (gsd-code-fixer)_
_Iteration: 2_
