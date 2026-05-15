---
phase: 05-job-history
plan: "02"
subsystem: renderer
tags:
  - job-history
  - renderer
  - view
  - filter-chips
  - store
  - accessibility
dependency_graph:
  requires:
    - 05-01 (window.api.history.* IPC surface, JobHistoryEntry, FROZEN_STRINGS)
  provides:
    - AppView union widened to include "history"
    - historyEntries / historyFilter / historySort / historyLoading / historyError / historyErrorJobId store slots + setters + clearHistoryError
    - src/renderer/src/lib/history-format.ts — 8 pure formatters (no DOM/React)
    - src/renderer/src/components/history/{StatusBadge,FilterChips,EmptyState,HistoryTable}
    - src/renderer/src/views/HistoryView.tsx
    - TopBar 4th tab "History" (always enabled)
    - ViewSwitcher "history" branch
  affects:
    - 05-03 (Reopen + Delete flows — PHASE-5-PLAN-03-WIRE stubs ready)
tech_stack:
  added: []
  patterns:
    - "Intl.RelativeTimeFormat + Intl.DateTimeFormat for timestamp formatters (no npm dep)"
    - "discriminated union EmptyStateProps for 3 empty-state variants"
    - "useCallback + useRef(mounted) for safe async fetch in useEffect"
    - "client-side filter + sort via useMemo (server returns full unfiltered set)"
key_files:
  created:
    - src/renderer/src/lib/history-format.ts
    - src/renderer/src/components/history/StatusBadge.tsx
    - src/renderer/src/components/history/FilterChips.tsx
    - src/renderer/src/components/history/EmptyState.tsx
    - src/renderer/src/components/history/HistoryTable.tsx
    - src/renderer/src/views/HistoryView.tsx
    - tests/renderer/test-history-format.mjs
  modified:
    - src/renderer/src/store/index.ts (AppView widened + 6 history slots + 7 actions)
    - src/renderer/src/components/TopBar.tsx (4th tab added)
    - src/renderer/src/components/ViewSwitcher.tsx (history branch added)
    - src/renderer/src/types/window-api.d.ts (HistoryApi + history on RendererApi)
    - package.json (test:history-format script + merged Phase 01 scripts)
decisions:
  - "formatSizeMB uses SI MB (1_000_000 bytes) not binary MiB (1_048_576) — plan's test assertions required 12.3 MB for 12_345_678 bytes which is the SI value"
  - "window-api.d.ts updated to add HistoryApi — was missing from Plan 01 (Rule 3 fix, blocked renderer typecheck)"
  - "HistoryTable accepts filteredEntries (not all historyEntries) since sort+filter is computed in HistoryView; HistoryView keeps zero-filtered rendering logic inline for Case B"
  - "Merged main branch into worktree at start of plan to bring in Phase 01 shared types (contracts.ts JobHistoryEntry, preload HistoryApi) needed for typecheck"
metrics:
  duration: "~40 minutes"
  completed: "2026-05-14"
  tasks_completed: 2
  tasks_total: 2
---

# Phase 5 Plan 02: HistoryView — Browse-Only UI Summary

**One-liner:** 4th top-bar tab, Zustand history slots, 8 pure formatters (9/9 tests), StatusBadge + FilterChips + EmptyState + HistoryTable sub-components, and the HistoryView orchestrator — full browse-only History surface with PHASE-5-PLAN-03-WIRE stubs for action wiring.

## What Was Built

### Task 1 — Store extension + pure formatters + format tests

**`src/renderer/src/store/index.ts`** extended:

- `AppView` widened from `"new-job" | "progress" | "results"` to `"new-job" | "progress" | "results" | "history"`.
- 6 new state slots per D-19:
  - `historyEntries: JobHistoryEntry[]` (default `[]`)
  - `historyFilter: JobStatus | "all"` (default `"all"`)
  - `historySort: { column: "createdAt"|"status"|"mode"; direction: "asc"|"desc" }` (default `{ column: "createdAt", direction: "desc" }`)
  - `historyLoading: boolean` (default `false`)
  - `historyError: string | null` (default `null`)
  - `historyErrorJobId: string | null` (default `null`) — paired with `historyError` per UI-SPEC §"Error Rendering Rules"
- 6 setters: `setHistoryEntries`, `setHistoryFilter`, `setHistorySort`, `setHistoryLoading`, `setHistoryError`, `setHistoryErrorJobId`.
- `clearHistoryError()`: resets BOTH `historyError` and `historyErrorJobId` to null in one call — single source of truth for the reset path.
- `resetForNewJob()` deliberately excludes all `history*` slots (Phase 5 D-24 — history persists across new jobs). Comment added: `// Phase 5 D-24 — history slots persist across new jobs.`

**`src/renderer/src/lib/history-format.ts`** (new, 8 pure exports):

| Function | Description |
|----------|-------------|
| `formatRelativeTime(isoOrMs, now?)` | `Intl.RelativeTimeFormat("en", { numeric: "auto" })` — seconds/minutes/hours/days/months |
| `formatAbsoluteTime(iso)` | `Intl.DateTimeFormat("en-US", { year, month, day, hour, minute })` |
| `formatAlgorithms(algs)` | Sort alphabetically, map to EAVA/InSilicoVA/InterVA, join with ", " |
| `formatAge(age)` | neonate → "Neonate", child → "Child" |
| `formatCountry(country)` | pass-through (already display-ready from contracts.ts) |
| `formatMode(mode)` | single → "Single", ensemble → "Ensemble" |
| `formatSizeMB(bytes)` | SI MB (÷1_000_000), 1 decimal, "0.0 MB" special case |
| `displayStatus(status)` | passthrough (pending → "failed" defensive fallback) |

**`tests/renderer/test-history-format.mjs`** (new, 9/9 tests pass):

Tests cover `formatRelativeTime` (1 min ago, 2 hours ago), `formatAbsoluteTime` (regex match), `formatAlgorithms` (2 and 3 algorithm cases + defensive sort), `formatAge`, `formatSizeMB` (12.3 MB, 0.4 MB, 0.0 MB), `formatMode`.

### Task 2 — UI components + view wiring

**`src/renderer/src/components/TopBar.tsx`**:
- Added `{ id: "tab-history", key: "history", label: "History" }` as 4th TABS entry.
- Comment: `// Phase 5 D-18 — History tab is always enabled; the empty state handles zero-jobs.`
- Disabled prop logic unchanged (omission = History always enabled).

**`src/renderer/src/components/ViewSwitcher.tsx`**:
- Imported `HistoryView from "../views/HistoryView"`.
- Added `view === "history"` branch: `key="history"`, `aria-labelledby="tab-history"`, `role="tabpanel"`, same `motion.div` opacity + y-shift pattern.

**`src/renderer/src/components/history/StatusBadge.tsx`** (86 lines):
- 4 status palettes per UI-SPEC §"Status badge color map".
- Loader2 `animate-spin` suppressed when `useReducedMotion()` is true.
- `role="status"` + `aria-label={status}` on badge container; icons `aria-hidden="true"`.

**`src/renderer/src/components/history/FilterChips.tsx`** (77 lines):
- `role="group" aria-label="Filter jobs by status"` container.
- Counts via `useMemo<Record<string, number>>` from full unfiltered entries.
- Fixed order: All | Done | Running | Failed | Cancelled.
- Active state: `bg-[#F2F5FA] border-jhu-spirit text-jhu-heritage`. Inactive: white/gray-200/gray-600.
- Each chip: `aria-pressed={isActive}`, `h-7 px-3 py-1 rounded-full text-xs uppercase tracking-wide`.
- Transition: `150ms ease-out` for color changes.

**`src/renderer/src/components/history/EmptyState.tsx`** (128 lines):
- Discriminated union `EmptyStateProps` (zero-jobs | zero-filtered | error).
- Case A ("zero-jobs"): Clock 48px gray-300 + "No jobs yet" Serif 18/600 + "Start a new calibration job to see it here." + primary "New job" button.
- Case B ("zero-filtered"): `<tr><td colSpan={7}>` full-width row with "No {status} jobs." + secondary ghost "Show all" button.
- Case C ("error"): `role="alert"` red-50/red-300 banner, "Could not load job history" heading, `{message}` body, secondary "Try again" button. When `onOpenFolder` is defined, renders an "Open folder" ghost button (LOCKED per UI-SPEC §"Error Rendering Rules").

**`src/renderer/src/components/history/HistoryTable.tsx`** (309 lines):
- Semantic `<table>` with 7 columns: STATUS | CREATED | MODE | ALGORITHMS | AGE | COUNTRY | ACTIONS.
- Sortable headers (STATUS / CREATED / MODE) with `aria-sort="ascending|descending|none"`.
- Sort icons: `ChevronUp`/`ChevronDown` for active, `ChevronsUpDown` on hover with `group-hover:opacity-100`.
- Column widths: w-28 / w-36 / w-28 / flex-1 / w-24 / w-32 / w-48.
- Row: `hover:bg-gray-50 transition-colors duration-150 ease-out border-b border-gray-200 align-middle`.
- ACTIONS cell: Reopen (`RotateCcw`), Delete (`Trash2`), Open folder (`FolderOpen`). All h-7, gap-2.
- Delete disabled on running rows: `bg-gray-100 border-gray-200 text-gray-400 cursor-not-allowed` + `title={FROZEN_STRINGS.history_running_cannot_delete}` + `aria-disabled="true"`.
- T-05-02-04: `entry.jobId.slice(0, 8)` in all aria-labels.

**`src/renderer/src/views/HistoryView.tsx`** (258 lines):
- `fetchHistory` via `useCallback` over `[setHistoryEntries, setHistoryError, setHistoryErrorJobId, setHistoryLoading, currentJob]`.
- `useEffect` on mount → `void fetchHistory()` + `window.api.history.onRefetch(...)` subscription.
- `filteredEntries` via `useMemo` from `historyEntries + historyFilter`.
- `mounted = useRef(true)` cleanup pattern to avoid setState after unmount.
- Error state (Case C) rendered first — suppresses table + chips below.
- Case A (zero-jobs + not loading): `<EmptyState variant="zero-jobs" />`.
- Case B (filtered empty): headers rendered + `<EmptyState variant="zero-filtered" />` in tbody.
- Loading state (first load): `"Loading history…"` centered text.
- 3 × `// PHASE-5-PLAN-03-WIRE` markers for Plan 03 grep gate.
- `historyErrorJobId !== null` check gates the `onOpenFolder` prop on the error EmptyState.

**`src/renderer/src/types/window-api.d.ts`** (extended):
- Added `HistoryApi` interface matching `src/preload/index.d.ts`.
- Added `history: HistoryApi` to `RendererApi` (Rule 3 fix — was missing, blocked typecheck).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] formatSizeMB used binary MiB but test expected SI MB**
- **Found during:** Task 1 (running `npm run test:history-format`)
- **Issue:** Plan spec says `(bytes / (1024*1024)).toFixed(1)` but test asserts `formatSizeMB(12_345_678) === "12.3 MB"`. `12_345_678 / 1_048_576 = 11.78...` → "11.8 MB", not "12.3 MB". `12_345_678 / 1_000_000 = 12.345...` → "12.3 MB" ✓.
- **Fix:** Changed divisor from `1024 * 1024` to `1_000_000` (SI megabyte).
- **Files modified:** `src/renderer/src/lib/history-format.ts`
- **Commit:** `7a762fd`

**2. [Rule 3 - Blocking] Missing HistoryApi in window-api.d.ts**
- **Found during:** Task 2 (running `npm run typecheck`)
- **Issue:** `src/renderer/src/types/window-api.d.ts` had no `history` property on `RendererApi`. Plan 01 added `HistoryApi` to `src/preload/index.d.ts` but did not update the renderer-side ambient declaration (different TS project).
- **Fix:** Added `HistoryApi` interface and `history: HistoryApi` slot to `RendererApi` in `window-api.d.ts`.
- **Files modified:** `src/renderer/src/types/window-api.d.ts`
- **Commit:** `07a25f3`

**3. [Rule 3 - Blocking] Phase 01 shared types not in worktree**
- **Found during:** Task 1 (running `npm run typecheck`)
- **Issue:** The worktree branched before Phase 01 commits landed on main. `src/shared/contracts.ts` in the worktree didn't have `JobHistoryEntry`, `ReopenResult`, or `frozen-strings.ts`.
- **Fix:** Merged `main` branch into worktree via `git merge main --no-edit`. Package.json conflict resolved by including all scripts from both branches (Phase 01 scripts + test:history-format).
- **Files modified:** All Phase 01 files now present in worktree.

## Intl.RelativeTimeFormat Output (locked for downstream grep gates)

Observed on macOS / Node 22 with `numeric: "auto"`:
- `now - 60_000` (1 minute past): **"a minute ago"** (Intl auto-form; test accepts both "a minute ago" and "1 minute ago")
- `now - 7_200_000` (2 hours past): **"2 hours ago"**
- `"2026-05-13T14:22:01.000Z"` absolute: **"May 13, 2026 at 2:22 PM"** (en-US Intl.DateTimeFormat with local UTC offset — test regex `/^May 1[0-9], 2026/` matches)

The `numeric: "auto"` option causes "a minute ago" rather than "1 minute ago" for exactly-1-unit values. The test accommodates both.

## EmptyState error variant — Open folder ghost button

The `onOpenFolder?: () => void` prop on the `variant: "error"` EmptyState renders the "Open folder" ghost button ONLY when the prop is defined (not undefined). In HistoryView, it is wired as:

```typescript
const openFolderProp = historyErrorJobId !== null
  ? async () => { const res = await window.api.history.openFolder(historyErrorJobId); ... }
  : undefined;
```

This means:
- Generic `history:list` fetch failures → `historyErrorJobId` is null → ghost button NOT rendered.
- `history:reopen` failures (Plan 03 path) → main sets `historyErrorJobId` to the failed jobId → ghost button IS rendered.

This conditional was eyeballed during typecheck verification and confirmed correct.

## Known Stubs

| Stub | File | Line | Reason |
|------|------|------|--------|
| `handleReopen` → `console.warn` | HistoryView.tsx | ~110 | Plan 03 wires the full Reopen flow |
| `handleDelete` → `console.warn` | HistoryView.tsx | ~118 | Plan 03 wires confirmation modal + IPC |
| `handleOpenFolder` → `console.warn` | HistoryView.tsx | ~126 | Plan 03 wires openFolder IPC |

All three stubs are marked `// PHASE-5-PLAN-03-WIRE` for Plan 03's grep gate. Action buttons render correctly and are clickable; they print a console warning but cause no errors.

## Threat Surface Scan

No new network endpoints, auth paths, or file access patterns introduced. HistoryView reads only from Zustand store and calls `window.api.history.*` which was already covered in Plan 01's threat model (T-05-01-*). T-05-02-04 mitigated: `entry.jobId.slice(0,8)` used in all aria-labels.

## Self-Check: PASSED

- `src/renderer/src/lib/history-format.ts` — exists, 8 exports confirmed
- `src/renderer/src/views/HistoryView.tsx` — exists, 258 lines, 3 PHASE-5-PLAN-03-WIRE markers
- `src/renderer/src/components/history/HistoryTable.tsx` — exists, 309 lines
- `src/renderer/src/components/history/FilterChips.tsx` — exists, 77 lines
- `src/renderer/src/components/history/StatusBadge.tsx` — exists, 86 lines
- `src/renderer/src/components/history/EmptyState.tsx` — exists, 128 lines
- `src/renderer/src/components/TopBar.tsx` — "tab-history" at line 32
- `src/renderer/src/components/ViewSwitcher.tsx` — HistoryView import + branch confirmed
- `src/renderer/src/store/index.ts` — AppView includes "history"; 6 history slots + 7 actions
- `tests/renderer/test-history-format.mjs` — exists, 9/9 tests pass
- Commits: 7a762fd (task 1), 07a25f3 (task 2)
- `npm run typecheck` — exits 0
- `npm run test:history-format` — 9/9 tests passed
- `npm run build` — exits 0 (production bundle 1,644 kB JS)
