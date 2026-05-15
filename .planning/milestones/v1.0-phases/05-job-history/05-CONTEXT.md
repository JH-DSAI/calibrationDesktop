# Phase 5: Job History - Context

**Gathered:** 2026-05-14
**Status:** Ready for planning
**Mode:** Smart-discuss — user reviewed 4 gray areas with upfront recommendations; accepted 3 recommended defaults, overrode 1 (added status filter chips).

<domain>
## Phase Boundary

Add a Job History view that surfaces every past run accumulated under `<userData>/jobs/` and gives the user three actions per row: **Reopen** (load a past job's results / log back into the app), **Delete** (remove the job directory after confirmation), and **Open folder** (reveal the job directory in the OS file manager). Phase 5 closes out the v1 internal milestone.

This phase delivers:

1. **JOB-06 (renderer + main)** — A new top-level view (4th tab in the existing top-bar: New Job / Progress / Results / **History**) that lists local runs with status, created timestamp, mode, algorithms, age group, country, plus the three actions.
2. **History data layer (main)** — A directory-scan-based discovery model that enumerates `<userData>/jobs/*/` on view entry, reads each `job.json` + (if present) `result.json` + `log.ndjson` stat, and returns a typed `JobHistoryEntry[]` to the renderer. No separate index file, no SQLite.
3. **History IPC surface (main)** — New handlers `history:list`, `history:reopen`, `history:delete`, `history:openFolder` paralleling the existing `job:*` surface.

Phase 5 builds on locked Phase 1–4 contracts:
- `<userData>/jobs/<jobId>/{job.json, result.json, log.ndjson, ...}` directory layout is already authoritative (Phase 2 D-13, Phase 4 D-14 for ensemble's `input_<algorithm>.csv`).
- `JobJson` shape — Phase 5 reads it to derive Mode / Algorithms / Age / Country for each row. After Phase 4 widening, `algorithm` may be string or array — the renderer normalizes for display.
- `ResultJson` — Phase 5 hands this to the existing Results view on Reopen (`status: done`).
- `log.ndjson` — Phase 5 replays this into the Progress view's terminal state on Reopen for cancelled / failed runs.
- Frozen error wording (DESIGN.md §5) and English-only constraint apply to any new strings.
- Phase 3 D-08: uninstaller preserves `%APPDATA%\va-calibration-desktop\` precisely so history survives reinstalls / upgrades — Phase 5 is the consumer this was designed for.

**Out of scope for this phase:**
- Settings view, R-runtime status, diagnostic export, configurable data retention path (SET-01..03) — v2.
- Code-signed installer (DIST-01) — v2.
- Polished first-launch wizard (DIST-02) — v2.
- Search box (free-text filter by algorithm/country) — deferred to v2.
- Multi-select + bulk delete — deferred (single-row delete is sufficient for v1 internal).
- Job tagging / favorites / notes — out of v1.
- Cloud sync, cross-machine history — out of project scope (offline single-user).
- Re-running a past job with one click (clone-to-new-job) — defer unless user feedback demands it.

The phase is proven done when:
1. A clean Win10 VM with at least 2 prior jobs in `%APPDATA%\va-calibration-desktop\jobs\` (mix of done + cancelled + failed) shows them all in the History view on launch, with correct status / created / mode / algorithms / age / country columns.
2. Status filter chips correctly partition the list.
3. **Reopen** on a `done` job loads `result.json` + result files and navigates to the Results view; on a `cancelled` or `failed` job it loads `log.ndjson` and navigates to the Progress view's terminal banner state; on a `running` job (edge case) it switches to the live Progress view for the current job.
4. **Delete** on a row pops a confirmation modal; confirming removes the job directory from disk and the row from the list; the Delete button on a `running` row is disabled with a tooltip.
5. **Open folder** on a row opens the job directory in Windows Explorer (and Finder on macOS dev).
6. History view continues to work after one full job-create → done → reopen → delete cycle without a reload.

</domain>

<decisions>
## Implementation Decisions

### Data source / discovery (main process)

- **D-01 (directory scan, no index file):** History data is computed on demand from the filesystem. On `history:list` IPC, the main process reads `<userData>/jobs/`, lists subdirectories, and for each subdir attempts to read `job.json` (required) + `result.json` (optional, may be missing for cancelled/failed/running) + `fs.stat` for `log.ndjson` and the job directory itself. No separate index file, no SQLite, no job-manager bookkeeping. Rationale: zero state-sync surface area; jobs that arrive via a manual copy (support workflow, restored backups) appear automatically; survives renaming / migration of `<userData>` without schema considerations. Cost: ~10ms per 100 jobs (each `readFile` + `JSON.parse` of `job.json` ≤ 1KB) on local SSD — acceptable for the v1 single-user scale.

- **D-02 (status derivation):** For each job dir, the entry's `status` is derived by file inspection:
  - `result.json` exists AND parses → `done`
  - `log.ndjson` ends with an `{"type":"error", ...}` event → `failed`
  - `log.ndjson` ends with a cancellation marker (Phase 2 D-08 writes `⚠ Cancelled by user` as a client-side marker but the worker also emits an error on SIGTERM exit — main writes a sidecar `<jobDir>/cancelled.marker` empty file on confirmed cancel) → `cancelled`
  - The currently-active `currentJob.id` from the Zustand store (passed via IPC arg) matches this dir → `running`
  - None of the above (orphan: process killed by OS / hard crash before any terminal state) → `failed` with a synthetic last-event "Worker exited without emitting a terminal event"
  - **D-02a (cancel marker file):** Phase 5 introduces `<jobDir>/cancelled.marker` (empty file) written by main in `cancelJob()` right after SIGTERM/SIGKILL completes successfully. This is the canonical "cancelled" signal. Reason: distinguishing cancelled from failed by parsing `log.ndjson` tail is fragile (the cancel signal interleaves with worker-side error events). A sidecar marker is unambiguous and cheap. **Backward compatibility:** old cancelled jobs from Phases 1–4 (no marker file) will be classified `failed` by Phase 5; documented as expected v1.0-era data and noted in the release notes.

- **D-03 (typed entry surface):** A new TypeScript interface `JobHistoryEntry` in `src/shared/contracts.ts`:
  ```ts
  interface JobHistoryEntry {
    jobId: string;
    jobDir: string;
    status: JobStatus;
    createdAt: string;        // ISO from `jobDir` stat mtime; cross-checked against job.json timestamp if present
    finishedAt: string | null; // ISO from result.json mtime for done; log.ndjson last event for cancelled/failed; null for running
    mode: "single" | "ensemble";
    algorithms: Algorithm[];   // Always an array — single mode has length 1
    ageGroup: AgeGroup;
    country: Country;
    sizeBytes: number;         // Sum of bytes for the directory (for support / disk usage signaling)
  }
  ```
  Built entirely from `job.json` + filesystem stats. No new field needed in `result.json`. Rationale: keep the canonical contracts unchanged; the history entry is a derived projection.

### Filesystem watching (Claude's discretion, locked here for plan visibility)

- **D-04 (no FS watcher in v1):** History view fetches via `history:list` IPC on view-mount + on user click on a "Refresh" affordance + automatically after a successful Delete or after a new job transitions to `done`/`failed`/`cancelled` via the existing job manager. No `chokidar` / `fs.watch` running in main. Rationale: the user is the only writer to `<userData>/jobs/` in normal use; reactive updates from inside the app cover 99% of cases; an external file-system change (rare) is picked up on next Refresh / view re-mount.

### List columns + filter (renderer)

- **D-05 (column set — locked by ROADMAP success criterion #1):** Columns left-to-right: **Status** (badge) | **Created** (relative + tooltip with absolute) | **Mode** (Single / Ensemble) | **Algorithms** (comma-separated, e.g. "EAVA, InSilicoVA") | **Age** | **Country** | **Actions** (Reopen / Delete / Open folder buttons inline).

- **D-06 (default sort + sortable columns):** Default = `createdAt desc` (newest first). Click on column header toggles sort by that column (asc / desc cycling); Status sort uses a sensible default order (running > done > failed > cancelled). Sort state is **not persisted** across app restarts in v1.

- **D-07 (status filter chips — user override):** A row of chip-style filter buttons above the table: `[All N] [Done X] [Running 0/1] [Failed Y] [Cancelled Z]` where the count next to each chip reflects the current dataset. Clicking a chip narrows the list to that status; clicking `[All]` resets. Multi-select between non-All chips is **not** supported in v1 — single-status filter or All. Chips render in fixed order regardless of counts (running second to keep "0/1 Running" stable when no job is in flight). Rationale: matches user's intent to surface failure states at-a-glance without paying the cost of a full free-text search box. Free-text search and algorithm-specific filter chips deferred (see Deferred Ideas).

- **D-08 (empty state):** When `<userData>/jobs/` has 0 entries (first-launch case): the table area renders a centered empty state — heading "No jobs yet" + body "Start a new calibration job to see it here." + a primary "New job" button that calls `setView("new-job")`. When the current filter chip yields 0 rows but other jobs exist: render an in-table message "No {status} jobs" + a secondary "Show all" button that resets the chip to `[All]`.

- **D-09 (no pagination / no virtualization in v1):** Render all rows in a single DOM table. Acceptable up to ~500 rows (well past the v1 internal usage envelope of dozens). If profiling at the end of Phase 5 shows >50ms first-paint for the History view with >500 rows on the slowest target machine, add `react-window` virtualization before sign-off; otherwise defer.

### Reopen behavior (renderer + main)

- **D-10 (status-aware navigation):** A single "Reopen" button per row whose action branches on the entry's `status`:
  - `status: done` → main loads `result.json` + result files (reuse the existing `readResult()` helper from Phase 2) via `history:reopen` IPC; renderer puts the result into the Zustand `currentResult` slot and `setView("results")`.
  - `status: cancelled` / `status: failed` → main reads the full `log.ndjson` into memory, parses each line, returns the event array; renderer puts it into the `progressEvents` slot, sets the appropriate terminal banner state (CancelledBanner / FailedBanner — Phase 2 components, already exist), and `setView("progress")`. The Cancel button on Progress view stays hidden (the run is already terminal).
  - `status: running` → renderer just calls `setView("progress")`; no IPC needed because `currentJob` is already the active run. (This is a degenerate path — clicking Reopen on the row matching the active run is identical to clicking the Progress tab.)
  - Button text is always "Reopen" — does NOT change per status — because the user mental model is one consistent verb. The destination differs; the action label doesn't.

- **D-11 (reopen safety — discarding state):** Reopening replaces the in-memory `currentResult` / `progressEvents` for the current session. There is **no** confirmation modal asking "Discard current view?" because no edits live in those slots — they are purely derived from disk artifacts and can be re-derived. Phase 2 Cancel modal pattern is for destructive ops only.

- **D-12 (reopen does not change `currentJob`):** Reopening a past `done` job loads its `result.json` into `currentResult` but does NOT overwrite the live `currentJob` slot — that slot stays bound to the most recently created run (if any) so the Progress tab still reflects the live job's state. The Results view in Reopen mode shows past results without claiming "this is the active job". A small in-view chip ("Viewing past result — {jobId.slice(0,8)} • {createdAt}") signals reopen mode to the user. Same chip pattern on Progress view when reopening a terminal log replay.

### Delete UX (renderer + main)

- **D-13 (per-row Delete + modal confirm):** Each row has a "Delete" button in the Actions column. Click → confirmation modal styled identically to the Phase 2 CancelModal (same component family, same shadow / typography / button order). Modal body uses the wording: **"Delete this job? This will permanently remove the job directory and all of its files."** (new entry in the frozen-error registry / DESIGN.md §5; see D-15 for the wording-extension protocol). Buttons: `Cancel` (secondary) and `Delete` (primary, danger color). On confirm: `history:delete` IPC removes the job directory recursively via `fs.rm(jobDir, { recursive: true, force: true })`; renderer optimistically removes the row and refetches; on IPC error a top-of-view error banner appears with the frozen wording.

- **D-14 (delete guards):**
  - `status: running` rows: Delete button is **disabled** (greyed) with tooltip "Cancel the job before deleting." Single-source-of-truth: a job can only be deleted from a terminal state. The user cancels via the Progress view first (Phase 2 D-08 path), then the row becomes deletable on the next refresh.
  - Reopened (viewed) past job is freely deletable from the History view; the renderer detects whether the deleted entry was the one currently loaded into `currentResult` and, if so, clears that slot + falls back the view to `new-job` (history-view delete on the currently-viewed result clears the result; same pattern as deleting a file you have open elsewhere).

- **D-15 (frozen-error wording extension):** Phase 5 introduces 4 new user-facing strings that need to live in the frozen registry (`worker/pipeline/cli.R` `frozen_error` table + the renderer-side mirror). Names + wording, locked here:
  1. `history_delete_confirm` → "Delete this job? This will permanently remove the job directory and all of its files."
  2. `history_delete_failed` → "Could not delete the job directory. Check that no other program has the folder open."
  3. `history_running_cannot_delete` → "Cancel the job before deleting."  (used as a tooltip on the disabled Delete button)
  4. `history_open_folder_failed` → "Could not open the job folder. The job directory may have been moved or removed outside the app."
  None are emitted by the R worker; they are pure renderer / main-process strings, but they live in the frozen registry to preserve the project-wide "no UI paraphrasing" rule. Added under `src/shared/frozen-strings.ts` if a renderer-side mirror doesn't already exist; otherwise extend the existing module.

### Open folder UX (renderer + main)

- **D-16 (Open folder = `shell.openPath`):** `history:openFolder` IPC calls `shell.openPath(jobDir)` (Electron API). On Windows this opens the folder in File Explorer; on macOS dev this opens it in Finder. Same API Phase 2 D-17 uses for the PDF open path — proven pattern. On failure (returns non-empty string per Electron API contract), renderer shows the `history_open_folder_failed` frozen message.

### Claude's Discretion

The user did not surface the following gray areas during discussion. Claude chose defaults grounded in Phase 1-4 prior decisions. The user can override any of these by editing this CONTEXT.md before `/gsd-plan-phase 5`, or by raising them during plan review.

- **D-17 (IPC surface naming):** New IPC channels: `history:list` → `Promise<JobHistoryEntry[]>`, `history:reopen` → `Promise<ReopenResult>` (a discriminated union by destination view), `history:delete` → `Promise<{ok: true} | {ok: false; error: string}>`, `history:openFolder` → `Promise<{ok: true} | {ok: false; error: string}>`. Registered alongside the existing `job:*` and `shell:*` channels via `registerHistoryIpc()` in `src/main/jobs/history.ts` (new module). Renderer preload exposes them under `window.api.history.*`.

- **D-18 (renderer file layout):** New `src/renderer/src/views/HistoryView.tsx` + supporting components `src/renderer/src/components/history/{HistoryTable,FilterChips,EmptyState,DeleteConfirmModal}.tsx`. `DeleteConfirmModal` is a thin wrapper over the existing modal primitive (mirror the CancelModal style). Top-bar `TopBar.tsx` gets a 4th tab "History" (always enabled — no enablement gate; history works even at zero rows via the empty state).

- **D-19 (Zustand store extension):** Add slots `historyEntries: JobHistoryEntry[]`, `historyFilter: JobStatus | "all"` (default "all"), `historySort: { column, direction }` (default `{ column: "createdAt", direction: "desc" }`), `historyLoading: boolean`, `historyError: string | null`. Refetch on view mount, on `setHistoryFilter`, on any post-delete callback, and when the live `currentJob` transitions to a terminal state (the existing onExit handler in `manager.ts` calls a renderer-side `refetchHistory()` via `webContents.send`).

- **D-20 (createdAt source):** The History entry's `createdAt` uses `fs.stat(jobDir).birthtimeMs` when available on the filesystem; falls back to `mtimeMs` of `job.json` when `birthtimeMs` is unreliable (some Linux FS — irrelevant for v1 Windows / macOS dev but kept as a guard). Job manager from Phase 2 already names directories `<timestamp>-<random>` (see `manager.ts` for the exact format) — parse the timestamp from `jobId` as a tertiary fallback if both stat fields fail.

- **D-21 (size computation):** `sizeBytes` for each entry sums the sizes of: `input.csv` (or `input_<algorithm>.csv` × N for ensemble), `job.json`, `result.json` (if present), `log.ndjson`, `calibration_summary.csv` (if present), `calibration_plot.pdf` (if present), each `misclass_matrix*.csv`. Computed once per `history:list` call (no caching). Used in the column tooltip ("Created: ... • 12.3 MB on disk") and informs the user before a Delete confirms (modal body appends "Job size: 12.3 MB" beneath the main message). This is a small ergonomic touch that doesn't require user input to decide.

- **D-22 (reopen of corrupted job dir):** If `history:reopen` fails (e.g., `result.json` is malformed for a `done` row, `log.ndjson` truncated for a failed row), main returns an error string; renderer shows a top-of-view banner with frozen wording "Could not read this job's files. The job directory may be corrupted." + a "Open folder" affordance so the user can inspect manually. The row stays in the table. Adds a 5th frozen string: `history_reopen_failed` to the D-15 list.

- **D-23 (deletion is irreversible — no trash):** `fs.rm({ recursive: true, force: true })` is permanent; no integration with Windows Recycle Bin or macOS Trash for v1. Rationale: simplicity, no extra dependency, and the confirmation modal carries the weight. (Cross-platform recycle-bin support would require `trash` npm package or platform-specific shell calls — defer.)

- **D-24 (history persistence under uninstall):** Already guaranteed by Phase 3 D-08 — `%APPDATA%\va-calibration-desktop\` is preserved across uninstall + reinstall, so history survives v1 → v1.x upgrades. No Phase 5 work required.

- **D-25 (testing scope):** End-to-end smoke covers: (a) launch with 0 jobs → empty state renders; (b) launch with 3 jobs (1 done, 1 cancelled, 1 failed) → all visible, filter chips count correctly; (c) Reopen each status type → lands in correct view with correct banner; (d) Delete → modal → confirm → row gone, dir gone; (e) Open folder → File Explorer / Finder opens. Runs on macOS dev AND `calib-win01`. Cancel marker (D-02a) integration: cancel a running job, observe History entry as `cancelled` rather than `failed`.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Source of truth

- `DESIGN.md` (repo root) — authoritative design contract:
  - §3.7 — output contract; the `<jobDir>/{job.json, result.json, log.ndjson, ...}` layout that Phase 5 enumerates
  - §5 — frozen error catalog; Phase 5 extends with 5 new keys (D-15 + D-22) — wording locked there
  - §6 — local data + privacy; Phase 5's history view must not log entry contents (only spawn / delete / IPC lifecycle events)
  - §8.1 (line 483) — `Job history` view definition; the table-of-runs UX target
  - §10 — risks; history doesn't introduce new privacy risk (data is already on disk per §6)

### Project planning

- `.planning/PROJECT.md` — project scope; Milestone 2 line item for job history
- `.planning/REQUIREMENTS.md` — JOB-06 (line 46) — the only requirement this phase delivers
- `.planning/ROADMAP.md` §"Phase 5: Job History" (lines 190-203) — goal, success criteria (the 4 deliverables this phase is graded on), out-of-scope

### Phase 1 hand-off (job-dir contract — Phase 5 reads, doesn't extend)

- `worker/run_job.R` — writes `result.json`, `log.ndjson`, etc. into `--out <dir>`; Phase 5 consumes those files
- `worker/pipeline/cli.R` — `frozen_error` registry; Phase 5 mirrors 5 new strings on the renderer side (D-15)
- `.planning/phases/01-r-worker-cli-on-windows/01-CONTEXT.md` D-03 — JobJson nested shape Phase 5 parses for the row columns
- `resources/samples/sample-jobs/*.json` — canonical JobJson examples (single + ensemble after Phase 4)

### Phase 2 hand-off (job-dir creation + cancel + Results view — Phase 5 extends + reuses)

- `.planning/phases/02-electron-shell-job-manager/02-CONTEXT.md` D-08 — Cancel UX (SIGTERM → modal → CancelledBanner). Phase 5 adds `cancelled.marker` sidecar in this same code path (D-02a).
- `.planning/phases/02-electron-shell-job-manager/02-CONTEXT.md` D-13 — `<jobDir>/input.csv` location convention
- `.planning/phases/02-electron-shell-job-manager/02-CONTEXT.md` D-17 — `shell.openPath()` pattern Phase 5 reuses for Open folder (D-16)
- `src/main/jobs/paths.ts` — `jobsRoot()`, `jobDir(jobId)`, `jobJsonPath(jobId)`, etc. helpers. Phase 5 reuses ALL of these via `import`. Add nothing — the existing helpers cover history needs.
- `src/main/jobs/manager.ts` — `cancelJob()` is the function that gets the `cancelled.marker` write (D-02a); `createJob()` already creates the dir; new `historyList()` / `historyDelete()` etc. live in a new `src/main/jobs/history.ts` to keep manager.ts focused.
- `src/main/jobs/result-reader.ts` — `readResult()` helper Phase 5 reuses for `history:reopen` on `done` jobs
- `src/renderer/src/components/TopBar.tsx` — 3-tab top-bar; Phase 5 adds 4th "History" tab here
- `src/renderer/src/components/ViewSwitcher.tsx` — view router; Phase 5 adds `view === "history"` branch
- `src/renderer/src/components/{CancelModal, CancelledBanner, FailedBanner, DoneBanner}.tsx` — reused for Reopen-into-Progress's terminal states (D-10)
- `src/renderer/src/store/*.ts` — Zustand store; Phase 5 adds `history*` slots (D-19)
- `src/shared/contracts.ts` — `JobJson`, `ResultJson`, `JobStatus` types Phase 5 imports; Phase 5 adds `JobHistoryEntry` here (D-03)

### Phase 3 hand-off (installer — Phase 5 has no installer changes)

- `.planning/phases/03-windows-installer-offline-bundle/03-CONTEXT.md` D-08 — uninstaller preserves `%APPDATA%\va-calibration-desktop\`; this is why history survives (D-24)
- No new bundle additions for Phase 5 — pure JS / TS changes inside the existing Electron app

### Phase 4 hand-off (ensemble — Phase 5 displays both modes)

- `.planning/phases/04-ensemble-mode/04-CONTEXT.md` D-12 — JobJson shape after ensemble widening (`algorithm: Algorithm | Algorithm[]`, `csv_path: string | Record<Algorithm,string>`). Phase 5's `JobHistoryEntry` normalizes to always-array form (D-03).
- Phase 4 D-14 — `<jobDir>/input_<algorithm>.csv` naming for ensemble; Phase 5's size computation (D-21) iterates over both single and ensemble cases.

### External docs

- Electron `shell.openPath` — https://www.electronjs.org/docs/latest/api/shell#shellopenpathpath (reused for Open folder)
- Electron `app.getPath('userData')` — https://www.electronjs.org/docs/latest/api/app#appgetpathname (source of `<userData>/jobs/`)
- Node `fs.rm` recursive — https://nodejs.org/api/fs.html#fsrmpath-options-callback (Delete implementation)

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets

- **`src/main/jobs/paths.ts`** — provides `jobsRoot()`, `jobDir(jobId)`, `jobJsonPath(jobId)`, `resultJsonPath(jobId)`, `logNdjsonPath(jobId)`. Phase 5's history scanner imports these wholesale; **no new path helpers needed**. The `VACAL_USER_DATA` test-injection hook (paths.ts line 27) already supports node-side unit testing — Phase 5 history tests use the same hook.

- **`src/main/jobs/result-reader.ts`** — `readResult(jobDir)` already returns the typed `ResultJson` + result file metadata used by the Results view. `history:reopen` on a `done` job calls this exact helper. **Zero new parsing code needed for the Reopen-into-Results path.**

- **`src/main/jobs/manager.ts`** — owns `createJob()` (creates jobDir + writes job.json) and `cancelJob()` (the SIGTERM path). Phase 5 modifies `cancelJob()` minimally to write `<jobDir>/cancelled.marker` on successful cancel (D-02a). The rest of `manager.ts` is read-only from Phase 5's perspective.

- **`src/main/jobs/ndjson.ts`** — `parseNdjsonLine()` parses one line of `log.ndjson` into a typed `NdjsonEvent`. `history:reopen` for cancelled/failed jobs reads the file line-by-line and reuses this parser. **Zero new ndjson code.**

- **`src/renderer/src/components/{CancelModal, CancelledBanner, FailedBanner, DoneBanner}.tsx`** — terminal-state banners Phase 5 renders for the Progress view in Reopen mode (D-10). Reused 1:1.

- **`src/renderer/src/components/Tab.tsx` + `TabsBar.tsx`** — the matrix-tab pattern Phase 4 introduces and Phase 5's filter chips could mirror visually if needed. Filter chips (D-07) are likely a separate component for semantic clarity (chips ≠ tabs).

- **`src/renderer/src/components/ui/`** — UI primitives directory; presumably hosts button / modal / table primitives. Phase 5's `HistoryTable`, `DeleteConfirmModal`, `FilterChips` either use these primitives or live alongside them.

### Established Patterns

- **`<userData>/jobs/<jobId>/`** is the authoritative directory layout (Phase 2 D-13 + Phase 4 D-14). Phase 5 reads this; never writes a new file outside an existing `<jobDir>` except for the `cancelled.marker` (D-02a, inside the dir) and never creates files at the root of `<userData>` (no index file — D-01).
- **IPC surfaces are namespaced** (`job:*`, `shell:*`). Phase 5 follows with `history:*` (D-17).
- **Frozen UI strings live in a registry** (Phase 2 D-12; mirror of `worker/pipeline/cli.R` `frozen_error`). Phase 5 extends with 5 new keys (D-15 + D-22) — wording locked in this CONTEXT.md.
- **`webContents.send` for main → renderer push** (Phase 2 D-10). Phase 5 uses this for the post-job-terminal history-refetch trigger (D-19).
- **English only / no i18n** (UI-10). All Phase 5 strings inlined in TSX.
- **No silent fallback** (WORK-11). When `history:reopen` fails, the renderer surfaces the failure with frozen wording (D-22); does NOT pretend the row succeeded.
- **`shell.openPath()` for folder/file open** (Phase 2 D-17). Phase 5 reuses for Open folder (D-16).

### Integration Points

- **TopBar** (`src/renderer/src/components/TopBar.tsx`) — adds a 4th tab. The existing `useTabsEnabled` hook gating Progress / Results does NOT apply to History (always enabled).
- **ViewSwitcher** (`src/renderer/src/components/ViewSwitcher.tsx`) — adds `view === "history"` branch rendering `<HistoryView />`.
- **AppView type** (Zustand store, line 28) — extends from `"new-job" | "progress" | "results"` to `"new-job" | "progress" | "results" | "history"`.
- **Job manager's onExit handler** (`manager.ts`) — already exists for the live job; Phase 5 hooks a `webContents.send('history:refetch')` call into the terminal-state branch so the History view auto-refreshes when the live run ends (D-19).
- **Cancel path** (`manager.ts` `cancelJob`) — Phase 5 adds a single line: `await fs.writeFile(path.join(jobDir, "cancelled.marker"), "")` after the SIGTERM/SIGKILL settles successfully (D-02a). Marker is empty; existence is the signal.
- **`AppStore.currentResult` + `progressEvents`** — Phase 5's `history:reopen` populates these slots; the existing Results / Progress views render from them without any view-side changes (D-10..12).

</code_context>

<specifics>
## Specific Ideas

- **"Created" column rendering**: use `Intl.RelativeTimeFormat` for the relative ("2 hours ago", "3 days ago") with the absolute timestamp in a `title` tooltip ("2026-05-13T14:22:01Z" → "May 13, 2026 2:22 PM"). Don't roll a custom formatter.
- **Status badge colors** (mirror Phase 2 Progress view's phase pill palette): `done` → green; `running` → blue (with subtle pulse if feasible — `animate-pulse` on the badge dot only, not the row); `cancelled` → amber/orange; `failed` → red. All using the existing Heritage Blue palette extensions in `src/renderer/src/assets/`.
- **Algorithms column rendering**: array → `"EAVA, InSilicoVA"` with display-case from DESIGN.md §3.4.1 (`Algorithm` type is lowercase; render layer applies the canonical case). For 3-algorithm ensemble: full list `"EAVA, InSilicoVA, InterVA"` is short enough not to wrap; no truncation needed.
- **Filter chip count rendering**: counts re-derive from the unfiltered dataset every render (not from the filtered list), so `[Done 5]` stays at 5 even when `[Failed]` is the active chip. The user can see the size of each bucket at a glance.
- **Delete modal "job size" line** (D-21 hook): "Job size: 12.3 MB" rendered in muted text under the main message. For ensemble jobs with multiple CSVs this naturally shows the bigger size — surfacing the "this is bigger than you might think" signal before destruction.
- **Reopen indicator chip on Results view**: "Viewing past result — {jobId.slice(0,8)} • May 13, 2026" rendered above the Compare/Matrix/Files tab bar. Click to dismiss returns to whatever `currentJob` is. Same chip pattern on Progress view in terminal-state replay.
- **History tab position in top-bar**: rightmost of the four, after Results. Reads left-to-right as the user's workflow: New Job → Progress → Results → History. Don't insert between Progress and Results.
- **"Open folder" button icon**: small folder glyph; consistent with the existing Export button in the Results view (Phase 2 D-17).
- **Cancel marker file naming** (D-02a): `cancelled.marker` (lowercase, no extension period collision risk). Filename was chosen to be obvious to a support engineer reading the directory listing.
- **History view scroll**: the table area scrolls inside the view; the filter chip row and top-bar tabs stay sticky. Standard pattern, no special design choice.

</specifics>

<deferred>
## Deferred Ideas

- **Free-text search box** (filter by algorithm/country/job id substring) — defer to v2. Filter chips (D-07) cover the most common cut; full text adds a search box, debouncing, highlight rendering — non-trivial for v1.
- **Multi-select + bulk delete** — defer. Adds checkbox column, "Select all" header logic, bulk-action toolbar. Single-row delete is sufficient for v1 internal volume.
- **Job tagging / pin to top / notes** — out of v1.
- **Re-run job (clone to new-job form)** — defer. Would be a fourth action ("Re-run") that prefills NewJobView from a past `job.json`. Useful but adds form-state surgery. Capture as a v2 candidate.
- **Compare two past jobs side-by-side** — out of v1; researchers can use the file export for offline comparison.
- **Search across `log.ndjson` content** — out of v1.
- **Filesystem watcher** (D-04 alternative) — defer; current refresh triggers cover normal use.
- **Pagination / virtualization** — defer unless profiling shows the need (D-09).
- **Recycle-bin-aware delete** (D-23) — defer; would require `trash` npm package and adds a dependency. Confirmation modal carries enough weight.
- **Diagnostic export bundle** (SET-02) — v2 Settings view feature; would package selected History entries into a zip for support. Different scope.
- **Configurable data retention policy** (SET-03) — v2 Settings view; "auto-delete jobs older than N days" lives there.
- **History export to CSV** (export the history list itself, not a job's results) — defer.
- **Job dir size warning when `<userData>/jobs/` exceeds N GB** — defer; users can see size per row (D-21) and act manually.
- **Reopen UX improvements**: "Open in new window" so the user can compare across history without losing the current view — defer.
- **Ensemble sample-load button (UI-08 extension, deferred from Phase 4)** — still v2 polish.
- **Polished first-launch wizard (DIST-02)**, **Settings view (SET-01..03)**, **Code-signed installer (DIST-01)**, **Error-message audit (DIST-03)** — all v2 per project roadmap.

</deferred>

---

*Phase: 05-job-history*
*Context gathered: 2026-05-14*
