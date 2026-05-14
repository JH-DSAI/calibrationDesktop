# Phase 5: Job History - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-05-14
**Phase:** 05-job-history
**Areas discussed:** Data source / discovery, List columns + filter, Reopen behavior, Delete UX
**Mode:** Recommendation-first batch (per saved feedback `feedback-show-recommendations-upfront`)

---

## 1. Data source / discovery

| Option | Description | Selected |
|--------|-------------|----------|
| Directory scan on entry (Recommended) | `readdir(<userData>/jobs)` + parallel `readFile(job.json)` + stat on each subdir on `history:list` IPC. Zero state-sync surface; jobs that arrive via manual copy appear automatically. | ✓ |
| Append-only `jobs-index.json` | Job manager maintains an index file in `<userData>/`. Faster on large datasets but introduces a sync responsibility and misses externally-placed jobs. | |
| SQLite (better-sqlite3) | Separate DB file supporting filter/sort/search queries. Overkill for v1 single-user volume. | |

**User's choice:** Directory scan on entry.
**Notes:** Captured as D-01..03 in CONTEXT.md. Status derivation (D-02 / D-02a) requires a new `<jobDir>/cancelled.marker` sidecar so cancelled vs failed can be distinguished unambiguously.

---

## 2. List columns + filter

| Option | Description | Selected |
|--------|-------------|----------|
| Plain sortable table, no filter | Columns from success criteria + sortable headers + default `createdAt desc`. No filter chips, no search box. Simplest, lowest surface. | |
| Table + status filter chips (User override) | Same table + a row of chip-style filters above: `[All N] [Done X] [Running 0/1] [Failed Y] [Cancelled Z]`. Surfaces failure states at-a-glance. | ✓ |
| Table + free-text search + filter | Search box + status filter. Pulled v2 functionality into v1. | |

**User's choice:** Table + status filter chips.
**Notes:** Override from Claude's recommendation. Captured as D-05..09 in CONTEXT.md. Free-text search and multi-status (multi-chip) filtering remain deferred.

---

## 3. Reopen behavior

| Option | Description | Selected |
|--------|-------------|----------|
| Status-aware navigation (Recommended) | One "Reopen" button per row; destination depends on status. done → Results view; cancelled/failed → Progress view in terminal state; running → live Progress view. Button text unchanged across statuses. | ✓ |
| Done-only Reopen | Only `done` rows are reopenable; other statuses only get Open folder. Simpler but obscures why a past run failed. | |
| Per-status separate actions | Different button text per status ("View Results", "View Error", "View Log"). More semantic clarity but 3 button variants to style and maintain. | |

**User's choice:** Status-aware navigation.
**Notes:** Captured as D-10..12 in CONTEXT.md. Reopening does NOT overwrite `currentJob`; a small chip on Results / Progress views signals reopen mode (D-12).

---

## 4. Delete UX

| Option | Description | Selected |
|--------|-------------|----------|
| Per-row Delete + modal confirm (Recommended) | Each row has a Delete button → confirmation modal styled like Phase 2's CancelModal → `fs.rm(jobDir, {recursive:true,force:true})`. Running rows have disabled Delete. | ✓ |
| Multi-select + bulk delete | Checkbox column + bulk-action toolbar. Useful at scale but overkill for v1 internal volume. | |
| Inline confirm (no modal) | Delete button mutates in-place into a "Click again to confirm" affordance. Lower friction but weaker safeguard for an irreversible action. | |

**User's choice:** Per-row Delete + modal confirm.
**Notes:** Captured as D-13..16 in CONTEXT.md. Adds 5 new frozen UI strings (D-15 + D-22) and a `cancelled.marker` sidecar file (D-02a). Deletion is permanent — no Recycle Bin integration (D-23).

---

## Claude's Discretion

The user did not surface the following gray areas during discussion. Claude chose defaults grounded in Phase 1-4 prior decisions:

- **No filesystem watcher in v1** (D-04): rely on explicit refresh triggers (mount, filter change, post-delete, terminal-state webContents.send from manager.ts).
- **Empty-state copy** (D-08): "No jobs yet" + "Start a new calibration job to see it here." + primary "New job" button.
- **No pagination / virtualization in v1** (D-09): plain DOM table; revisit only if >500 rows shows >50ms first paint.
- **IPC surface** (D-17): `history:list`, `history:reopen`, `history:delete`, `history:openFolder` in a new `src/main/jobs/history.ts` module.
- **Renderer file layout** (D-18): new `HistoryView` view + `history/{HistoryTable,FilterChips,EmptyState,DeleteConfirmModal}` component cluster.
- **Zustand slots** (D-19): `historyEntries`, `historyFilter`, `historySort`, `historyLoading`, `historyError`. Default sort `{createdAt, desc}`, default filter `"all"`.
- **`createdAt` source** (D-20): `birthtimeMs` with fallbacks (`job.json` mtime, then `jobId` timestamp prefix).
- **Per-row size byte computation** (D-21): summed over the known job-dir artifacts; surfaced in tooltip + delete modal.
- **Corrupted-job reopen handling** (D-22): top-of-view banner with frozen wording; row stays in the table.
- **Deletion is permanent** (D-23): no Recycle Bin / Trash integration.
- **History persistence under uninstall** (D-24): already guaranteed by Phase 3 D-08; no new work.
- **Testing scope** (D-25): empty-state + mixed-status + each Reopen branch + Delete + Open folder, on macOS dev + `calib-win01`. Cancel marker integration covered.

## Deferred Ideas

- Free-text search box, multi-status filter chips — v2 if usage grows.
- Multi-select + bulk delete — v2.
- Job tagging, pinning, notes — out of v1.
- Re-run job (clone to NewJobView) — capture as v2 candidate.
- Compare two past jobs side-by-side — out of v1.
- Search across `log.ndjson` content — out of v1.
- Filesystem watcher — defer.
- Pagination / virtualization — defer until profiling shows need.
- Recycle-bin-aware delete (`trash` npm) — defer.
- Diagnostic export bundle (SET-02), data retention policy (SET-03), Settings view (SET-01) — v2.
- History export to CSV (the list itself, not a job's results) — defer.
- Job-dir size warning at threshold — defer.
- Reopen "Open in new window" — defer.
- All prior-phase deferred items still apply (DIST-01..03, ensemble sample-load button, polished first-launch wizard, etc.).
