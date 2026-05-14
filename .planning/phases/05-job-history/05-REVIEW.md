---
phase: 05-job-history
reviewed: 2026-05-14T00:00:00Z
depth: standard
files_reviewed: 24
files_reviewed_list:
  - scripts/smoke/phase-05-job-history.md
  - src/main/index.ts
  - src/main/jobs/history.ts
  - src/main/jobs/manager.ts
  - src/main/jobs/result-reader.ts
  - src/preload/index.d.ts
  - src/preload/index.ts
  - src/renderer/src/components/TopBar.tsx
  - src/renderer/src/components/ViewSwitcher.tsx
  - src/renderer/src/components/history/DeleteConfirmModal.tsx
  - src/renderer/src/components/history/EmptyState.tsx
  - src/renderer/src/components/history/FilterChips.tsx
  - src/renderer/src/components/history/HistoryTable.tsx
  - src/renderer/src/components/history/ReopenIndicatorChip.tsx
  - src/renderer/src/components/history/StatusBadge.tsx
  - src/renderer/src/lib/history-format.ts
  - src/renderer/src/store/index.ts
  - src/renderer/src/types/window-api.d.ts
  - src/renderer/src/views/HistoryView.tsx
  - src/renderer/src/views/ProgressView.tsx
  - src/renderer/src/views/ResultsView.tsx
  - src/shared/contracts.ts
  - src/shared/frozen-strings.ts
  - src/shared/ipc-channels.ts
  - tests/main/test-history-scanner.mjs
  - tests/renderer/test-history-format.mjs
findings:
  critical: 3
  warning: 5
  info: 2
  total: 10
status: issues_found
---

# Phase 5: Code Review Report

**Reviewed:** 2026-05-14T00:00:00Z
**Depth:** standard
**Files Reviewed:** 24
**Status:** issues_found

## Summary

Phase 5 delivers the Job History view: filesystem-based job scanning, four IPC channels (list/reopen/delete/openFolder), a Zustand store extension, and a full React UI (HistoryView + HistoryTable + FilterChips + DeleteConfirmModal + StatusBadge + ReopenIndicatorChip). The D-10 LOCKED running-row short-circuit is correctly implemented as the first branch of `handleReopen`. D-12 (no currentJob mutation on reopen) is correctly implemented in all branches. JOB-07 privacy constraints are respected in the main-process code — no CSV row content enters any log payload. The five frozen strings from `FROZEN_STRINGS` are present and referenced.

Three blockers require attention before shipping: a stale-closure bug in `ProgressView`'s reopen-mode `useEffect` that causes `lastErrorMessage` to always be empty for reopened failed jobs; an unsafe `args.jobId` access in three IPC handlers that will crash the main process when a malformed invocation arrives; and the `DeleteConfirmModal` renders its heading/body as hardcoded JSX literals instead of consuming `FROZEN_STRINGS.history_delete_confirm`, meaning a future wording change in the registry will silently desync from the rendered UI.

---

## Critical Issues

### CR-01: `ProgressView` stale closure — `progressEvents` missing from `useEffect` dependency array causes `lastErrorMessage` to always be empty for reopened failed jobs

**File:** `src/renderer/src/views/ProgressView.tsx:158-221`

**Issue:** The `useEffect` that handles reopen mode reads `progressEvents` on line 163 to find the last error event and populate `lastErrorMessage` (which the `FailedBanner` renders verbatim). However, `progressEvents` is NOT listed in the effect's dependency array (line 221). The array is `[currentJob, displayAlgo, setResult, setResultFiles, reopenedJobId, reopenedTerminalStatus]`.

Because `progressEvents` is read from a closure that captures the value at the time the effect is created, and the effect only re-runs when `reopenedJobId` changes, the effect sees an empty `progressEvents` array — `HistoryView.handleReopen` calls `clearProgressEvents()` before any `appendProgressEvent()` calls, and the append calls happen in a React state-dispatch loop. By the time the effect in `ProgressView` runs (after the render caused by `setView("progress")`), `progressEvents` may still be stale.

In practice this means the `FailedBanner` always shows an empty error message (`""`) when a failed job is reopened — defeating the entire "verbatim worker error message" requirement documented for Test 5.

**Fix:** Add `progressEvents` to the dependency array. Because the array is populated by `HistoryView` before navigation, the effect must run after those appends are committed. Alternatively, do not derive `lastErrorMessage` from the store in a side-effect at all — derive it directly in the render path, which avoids the stale-closure problem entirely:

```tsx
// In render body, after the empty-state guards:
const lastErrorMessage = useMemo(() => {
  if (reopenedJobId === null) return "";
  const lastErr = [...progressEvents].reverse().find((e) => e.type === "error");
  return lastErr?.message ?? "";
}, [reopenedJobId, progressEvents]);
```

If the effect approach is kept, the dependency array must be:
```tsx
}, [currentJob, displayAlgo, setResult, setResultFiles, reopenedJobId, reopenedTerminalStatus, progressEvents]);
```

---

### CR-02: IPC handlers access `args.jobId` without null guard — crashes main process on malformed invocation

**File:** `src/main/jobs/history.ts:455-466`

**Issue:** Three of the four history IPC handlers access `args.jobId` directly without any null/undefined guard:

```ts
async (_e, args: { jobId: string }) => reopenJob(args.jobId),
async (_e, args: { jobId: string }) => deleteJob(args.jobId, { liveJobId: getRunningJobId() }),
async (_e, args: { jobId: string }) => openJobFolder(args.jobId),
```

The TypeScript type annotation `args: { jobId: string }` provides no runtime protection. If `args` is `null`, `undefined`, or `{}` (which is possible if the preload bridge sends a malformed payload, or if a future test harness invokes the handler directly), accessing `.jobId` on `null`/`undefined` throws `TypeError: Cannot read properties of null`, which crashes the IPC handler and propagates as an unhandled rejection inside the `app.whenReady().then(...)` promise chain.

By contrast, the `historyList` handler correctly guards with `args ?? {}`. The pattern is inconsistent.

The downstream `isValidUuid()` check in each function would reject an empty string or undefined, but it never gets called when `args` itself is null.

**Fix:** Add null guards consistent with the `historyList` pattern:
```ts
ipcMain.handle(
  IPC.historyReopen,
  async (_e, args: { jobId?: string } | null | undefined) =>
    reopenJob(args?.jobId ?? ""),
);

ipcMain.handle(
  IPC.historyDelete,
  async (_e, args: { jobId?: string } | null | undefined) =>
    deleteJob(args?.jobId ?? "", { liveJobId: getRunningJobId() }),
);

ipcMain.handle(
  IPC.historyOpenFolder,
  async (_e, args: { jobId?: string } | null | undefined) =>
    openJobFolder(args?.jobId ?? ""),
);
```

Each target function already validates the jobId via `isValidUuid()` and returns `{ ok: false, error: FROZEN_STRINGS... }` on failure, so passing `""` on a null args falls through safely.

---

### CR-03: `DeleteConfirmModal` heading and body are hardcoded JSX literals, not consumed from `FROZEN_STRINGS`

**File:** `src/renderer/src/components/history/DeleteConfirmModal.tsx:95-99`

**Issue:** The modal renders:
```tsx
<Dialog.Title ...>Delete this job?</Dialog.Title>
<Dialog.Description ...>
  This will permanently remove the job directory and all of its files.
</Dialog.Description>
```

These are verbatim hardcoded JSX string literals. The file's own JSDoc comment on line 7 says the wording comes from `FROZEN_STRINGS.history_delete_confirm`, but the component never imports `FROZEN_STRINGS` — there is no `import { FROZEN_STRINGS }` anywhere in the file.

The `FROZEN_STRINGS.history_delete_confirm` key holds the full two-sentence string. The modal splits it into heading + body, which is structurally correct. The problem is the modal is not consuming the registry key — it is duplicating the text. If the frozen string is ever updated in `frozen-strings.ts`, the modal will silently display different text from what the frozen string specifies, breaking the D-15 verbatim guarantee.

Additionally, the smoke checklist (Test 6, Expected section) explicitly instructs the operator to read the modal heading and body "exactly" against the frozen wording. This test gate is checking live output against the frozen registry; if the modal and the registry diverge, test 6 will fail on the next wording change without any compile-time warning.

**Fix:** Import `FROZEN_STRINGS` and split the single key at the sentence boundary, or define the two strings as separate derived constants:
```tsx
import { FROZEN_STRINGS } from "@shared/frozen-strings";

// Split: first sentence is the heading, second sentence is the body.
const [HEADING, BODY] = FROZEN_STRINGS.history_delete_confirm.split(". ", 2).map(
  (s, i, arr) => i < arr.length - 1 ? s + "." : s
) as [string, string];
```

Then use `{HEADING}` in `<Dialog.Title>` and `{BODY}` in `<Dialog.Description>`.

---

## Warnings

### WR-01: `classifyByLogTail` can return `"done"` for a log-only job, but `listJobs` does not handle `finishedAt` for that path

**File:** `src/main/jobs/history.ts:167-194`

**Issue:** `classifyByLogTail` (line 266) returns `"done"` when the last log event has `type === "done"` and `resultExists` is false (the function is only called in the branch at line 167 where `resultExists` is false). This means a job can be classified as `status = "done"` even though no `result.json` is present — which contradicts the D-02 spec.

More importantly, the `finishedAt` computation block (lines 178-195) handles `status === "done"` only when `resultExists` is true (line 179: `if (status === "done" && resultExists)`). When `status === "done"` but `resultExists` is false (the rogue path), `finishedAt` falls through all branches and remains `null`. A "done" job with `finishedAt: null` is semantically inconsistent and could confuse the Results view if `reopenJob` tries to load `result.json` for such an entry.

**Fix:** Either prevent `classifyByLogTail` from returning `"done"` (change it to return `"failed"` for a `done`-event-only log with no `result.json`), or add a `finishedAt` fallback for the log-based `"done"` path using `logStat.mtime`.

```ts
// Option A: change classifyByLogTail to never return "done" without result.json
// — at line 268, change `if (ev.type === "done") return "done"` to `return "failed"`.

// Option B: handle the missing finishedAt case
} else if (status === "done") {
  // done via log tail but no result.json — use log mtime
  finishedAt = logStat !== null ? logStat.mtime.toISOString() : null;
}
```

---

### WR-02: `HistoryView.onConfirmDelete` captures a stale `historyEntries` snapshot — optimistic removal may restore rows deleted in a concurrent refetch

**File:** `src/renderer/src/views/HistoryView.tsx:208`

**Issue:** The optimistic removal on line 208:
```ts
setHistoryEntries(historyEntries.filter((e) => e.jobId !== entry.jobId));
```

`historyEntries` is captured by the `useCallback` closure at the time `onConfirmDelete` is created (it is listed in the dependency array at line 233). If a `history:refetch` push event arrives between when the user clicks Delete and when `onConfirmDelete` is invoked (e.g., because a background job just finished), a new `historyEntries` array has been written to the store by `fetchHistory`, but `onConfirmDelete`'s closure still holds the old snapshot. The `setHistoryEntries(...)` call at line 208 then overwrites the newly-fetched list with the stale snapshot minus the deleted entry — silently dropping any new rows that arrived in the refetch.

**Fix:** Use a functional updater to operate on the current store value at commit time:
```ts
// Instead of:
setHistoryEntries(historyEntries.filter((e) => e.jobId !== entry.jobId));

// Use functional update (requires setHistoryEntries to accept (prev) => next):
// Or read from the store directly at dispatch time using useAppStore.getState():
const current = useAppStore.getState().historyEntries;
setHistoryEntries(current.filter((e) => e.jobId !== entry.jobId));
```

Alternatively, `deleteCandidate` can be removed from the dependency array and the entry captured at `setDeleteCandidate` time — but the functional-updater approach is cleaner.

---

### WR-03: `DeleteConfirmModal` focuses the Cancel button via a global `document.querySelector` — fails if multiple modals or portals are present

**File:** `src/renderer/src/components/history/DeleteConfirmModal.tsx:81-87`

**Issue:** The `onOpenAutoFocus` handler on the Radix `Dialog.Content` manually focuses the Cancel button using:
```ts
const btn = document.querySelector<HTMLButtonElement>(
  'button[data-delete-modal="cancel"]',
);
btn?.focus();
```

`document.querySelector` searches the entire document. If multiple instances of this modal are ever open simultaneously (unlikely in v1 but not structurally prevented), or if another component in a portal also has `data-delete-modal="cancel"`, the wrong button may receive focus. More practically, the `?.focus()` call is a silent no-op if the selector returns `null` (e.g., if the component tree renders asynchronously and the button has not yet appeared in the DOM). A silent focus failure violates the WCAG destructive-dialog rule that requires the Cancel button to receive initial focus.

Radix Dialog already handles focus management through its `initialFocus` prop (pointing to a React ref). Using a ref is the canonical, portal-safe approach:

**Fix:**
```tsx
const cancelBtnRef = useRef<HTMLButtonElement>(null);

// On Dialog.Content:
onOpenAutoFocus={(e) => {
  e.preventDefault();
  cancelBtnRef.current?.focus();
}}

// On the Cancel button:
<button ref={cancelBtnRef} type="button" data-delete-modal="cancel" ...>
```

---

### WR-04: `HistoryView` renders `historyFilter as JobStatus` cast in `zero-filtered` empty state — passes `"all"` as a `JobStatus` when the filter is `"all"` and entries is empty

**File:** `src/renderer/src/views/HistoryView.tsx:364`

**Issue:** The `zero-filtered` empty state path (when `filteredEntries.length === 0`) casts `historyFilter as JobStatus` unconditionally:
```tsx
<EmptyState
  variant="zero-filtered"
  status={historyFilter as JobStatus}
  onShowAll={() => setHistoryFilter("all")}
/>
```

`historyFilter` is typed as `JobStatus | "all"`. The branch condition `filteredEntries.length === 0` fires when the filter is any active chip that matches zero rows, which could include a chip for a valid status. However, the `filteredEntries` memo at line 111 returns all entries when `historyFilter === "all"`, meaning `filteredEntries.length === 0` when `historyFilter === "all"` is only possible when `historyEntries` is also empty — which is already handled by the `historyEntries.length === 0` guard at line 328.

But the TypeScript `as JobStatus` cast bypasses the type system without a narrowing check. If the logic shifts (e.g., the "all" chip is clicked after a fetch that clears entries concurrently), `"all"` would be rendered as the `status` prop and `EmptyState` would display "No all jobs." — an invalid string. This is a type safety hole.

**Fix:** Add an explicit guard before the cast, or narrow the type:
```tsx
{filteredEntries.length === 0 && historyFilter !== "all" ? (
  <EmptyState
    variant="zero-filtered"
    status={historyFilter}   // TypeScript now knows it is JobStatus (not "all")
    onShowAll={() => setHistoryFilter("all")}
  />
) : null}
```

---

### WR-05: `handleSort` in `HistoryView` is not memoized — new function reference on every render causes `HistoryTable` to re-render unnecessarily

**File:** `src/renderer/src/views/HistoryView.tsx:116-125`

**Issue:** `handleSort` is a plain `function` declaration inside the component body, recreated on every render. It is passed as the `onSort` prop to `HistoryTable`. `HistoryTable` is not memoized with `React.memo`, so this does not cause a correctness bug, but it is a pattern inconsistency: `handleReopen`, `handleDelete`, `handleOpenFolder`, `onCancelDelete`, and `onConfirmDelete` are all wrapped in `useCallback`, but `handleSort` is not. If `HistoryTable` is wrapped in `React.memo` in the future, `handleSort` will defeat the memoization.

**Fix:** Wrap `handleSort` in `useCallback`:
```tsx
const handleSort = useCallback((column: SortColumn) => {
  setHistorySort(
    column === historySort.column
      ? { column, direction: historySort.direction === "asc" ? "desc" : "asc" }
      : { column, direction: "asc" },
  );
}, [historySort, setHistorySort]);
```

---

## Info

### IN-01: UUID regex is not strictly UUIDv4 — accepts any version nibble in position 13

**File:** `src/main/jobs/history.ts:59-60` and `src/main/jobs/manager.ts:51`

**Issue:** Both files define:
```ts
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
```

This regex matches any UUID of the form `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx` where the version nibble (position 13, which must be `4` in UUIDv4) and the variant nibble (position 17, which must be `8`, `9`, `a`, or `b` in UUIDv4) are unconstrained. Since `randomUUID()` in Node.js always generates canonical UUIDv4 values, this is not a functional issue in practice. However, the regex is documented as "UUID v4 shape" and would accept UUIDs from other versions (v1, v5, etc.), weakening the input-validation guarantee.

**Fix:** Tighten to canonical UUIDv4 for defense-in-depth:
```ts
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
```

---

### IN-02: `HistoryView` uses paired `setHistoryError(null)` inside `fetchHistory` instead of `clearHistoryError()` — leaves `historyErrorJobId` stale on successful refetch

**File:** `src/renderer/src/views/HistoryView.tsx:79`

**Issue:** Inside `fetchHistory`, on successful list completion:
```ts
setHistoryEntries(entries);
setHistoryError(null);   // <-- does NOT clear historyErrorJobId
```

The store's JSDoc for `clearHistoryError` says "Always use this for the 'Try again' / 'Show all' reset paths so the paired slots stay consistent." The Refresh button at line 297 correctly calls `clearHistoryError()` before `fetchHistory()`, but `fetchHistory` itself only calls `setHistoryError(null)`, leaving `historyErrorJobId` at its previous value. If a reopen failure set `historyErrorJobId` to a specific jobId, then the user manually triggers a refresh that succeeds, `historyError` becomes `null` (hiding the error banner), but `historyErrorJobId` retains the stale jobId. On the next reopen failure that sets only `historyError` (and not `historyErrorJobId`), the stale jobId from the previous failure would be used for the "Open folder" affordance — pointing to the wrong job.

**Fix:** Replace `setHistoryError(null)` in `fetchHistory` with `clearHistoryError()`:
```ts
setHistoryEntries(entries);
clearHistoryError();
```

---

_Reviewed: 2026-05-14T00:00:00Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
