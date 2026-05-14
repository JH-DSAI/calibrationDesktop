# Phase 5 — Job History Smoke Checklist

Manual smoke test for **Phase 05 — Job History**. Each test below maps to one or more ROADMAP.md
Phase 5 success criteria or CONTEXT.md D-25 testing-scope items. The deliverable of plan `05-04`
is this checklist itself; the human run + sign-off is the formal Phase 5 gate that closes v1.0.

> **Who runs this:** a developer or QA operator on macOS dev (`npm run dev`) or on the packaged
> Windows installer built for `calib-cleanvm`. Both paths must eventually be covered; a single
> successful run on either platform satisfies the Phase 5 gate for that platform.
>
> **Privacy reminder (JOB-07):** Do NOT paste raw input CSV rows or VA record IDs into the Notes
> field of the Sign-off block. Observations are for lifecycle and UI anomalies only.
>
> **Build target:** Record the build commit SHA and About-pane build timestamp in the Pre-flight
> block and the Sign-off block before starting Test 1.
>
> **Prerequisites:** At least four pre-existing jobs in `<userData>/jobs/` for full coverage:
> 1 done, 1 cancelled, 1 failed, plus 1 reserved for deletion. Test 9 additionally requires a
> currently-running job (mid-MCMC). `resources/samples/sample_eava_neonate.csv` is the canonical
> seed CSV for creating new runs.
>
> **After PASS sign-off:** run the milestone lifecycle: `/gsd-audit-milestone v1.0` →
> `/gsd-complete-milestone v1.0` → `/gsd-cleanup-milestone v1.0`.

---

## Test ↔ Criterion Mapping

| Test | Validates |
|------|-----------|
| Test 1 | Empty-state path (zero jobs) — CONTEXT D-25(a) + UI-SPEC §"Case A" |
| Test 2 | List with mixed status rows — ROADMAP success #1 + CONTEXT D-25(b) |
| Test 3 | Filter chip behavior — CONTEXT D-07 + UI-SPEC §"Surface 3" |
| Test 4 | Reopen done job → Results view + indicator chip — ROADMAP #2 + CONTEXT D-25(c)/done + D-10/D-12 |
| Test 5 | Reopen cancelled/failed job → Progress terminal-replay + indicator chip — ROADMAP #2 + CONTEXT D-25(c)/cancelled+failed + D-10 |
| Test 6 | Delete flow (modal + confirm + row disappears + directory gone) — ROADMAP #3 + CONTEXT D-13/D-14 + D-25(d) |
| Test 7 | Open folder → OS file manager opens — ROADMAP #4 + CONTEXT D-16 + D-25(e) |
| Test 8 | Cancelled-marker integration — CONTEXT D-02a, D-25 cancel-marker line |
| Test 9 | Reopen running job → Progress view (live currentJob, no indicator chip) — CONTEXT D-25(c)/running + D-10 LOCKED |

---

## Pre-flight

Run these steps once before Test 1. They are not part of the nine numbered tests. If any step
fails the checklist cannot proceed.

**P-1 — Build target verification**

- macOS dev: `npm run dev` from repo root. Electron window opens. Open the About pane (click the
  app title or find the About menu item) and record the build commit SHA and build timestamp.
- calib-cleanvm (packaged): Install the `.exe` produced by `bash scripts/build-installer.sh` run on
  calib-win01. Open the app. Record the build commit + timestamp from the About pane.

**P-2 — userData cleanup for Test 1 (zero-jobs state)**

macOS:
```bash
rm -rf "$HOME/Library/Application Support/va-calibration-desktop/jobs"
```

Windows (PowerShell):
```powershell
Remove-Item -Recurse -Force "$env:APPDATA\va-calibration-desktop\jobs"
```

> After Test 1, re-seed `<userData>/jobs/` by running 3 or 4 calibration jobs (steps in Test 2
> specify what to seed). The delete command above is only for Test 1; do NOT repeat it unless
> explicitly directed.

**P-3 — Sample CSV availability**

Confirm the canonical seed CSV is present and non-empty:
```bash
ls -la resources/samples/sample_eava_neonate.csv
```
Expected: file exists, size approximately 20 KB.

**P-4 — Build commit + timestamp**

Before starting Test 1, record the following in the Sign-off block at the bottom:
- Build commit (from About pane)
- Build timestamp (from About pane)

---

### Test 1: Empty-state path (zero jobs)

**Validates:** ROADMAP — (pre-condition); CONTEXT D-25(a); UI-SPEC §"Surface 5 Case A"
**Setup:** Complete Pre-flight P-2 to remove the `jobs/` directory entirely (or ensure it has zero
subdirectories). If the app was already open, restart it so the store is fresh.

**Steps:**
1. Launch the app (or confirm it is already open and the History tab has not been visited yet).
2. Click the **History** tab in the top bar (rightmost tab).
3. Observe the view area below the top bar.
4. Click the **New job** button in the empty state.

**Expected:**
- The History tab is **always enabled** — clicking it does not require a job to have been run.
- Filter chip row is **NOT rendered** (there are no jobs to count).
- Centered empty state block renders: `Clock` icon (gray-300, 48px) above heading `"No jobs yet"`
  (Source Serif 4, 18px/600, gray-900) above body `"Start a new calibration job to see it here."`
  (Inter 14px, gray-500) above a primary **New job** button (Heritage Blue bg, white text).
- Clicking **New job** navigates to the New Job tab.
- No error banner, no spinner, no table headers.

**Outcome:** [ ] PASS  [ ] FAIL  [ ] OBSERVATION
**Notes:** ___________________________________

---

### Test 2: List with mixed status rows

**Validates:** ROADMAP success criterion #1; CONTEXT D-25(b); UI-SPEC §"Surface 4"
**Setup:** Seed four jobs by running the following in the UI (or confirm they already exist from
prior sessions). Aim for: (a) one completed run (status `done`), (b) one run that was cancelled
mid-MCMC (status `cancelled`), (c) one run that failed due to invalid parameters (status `failed`),
and (d) optionally one currently running job for Tests 9 below. If seeding fresh: for (a) run
`sample_eava_neonate.csv`, EAVA, Neonate, Mozambique, Prior, nMCMC=1000 and let it finish. For (b)
run same settings nMCMC=5000 and cancel during MCMC. For (c) attempt a run with an algorithm whose
misclassification matrix is unavailable for the selected age/country combination so the worker
emits an error, OR use the dev-only trick of pointing at a corrupted `job.json` in the jobs dir.

**Steps:**
1. Click the **History** tab.
2. Observe the table — it should contain at least 3 rows (done, cancelled, failed).
3. For each row, verify the Status badge, Created timestamp, Mode, Algorithms, Age, and Country
   columns all render.
4. Hover over the relative timestamp ("2 hours ago", "3 days ago", etc.) in the CREATED column and
   observe the native browser tooltip showing the absolute datetime.
5. Verify the actions column shows **Reopen**, **Delete**, and **Open folder** buttons on each row.
6. Verify the **Delete** button on any currently `running` row is **disabled** (gray bg, gray text,
   `cursor: not-allowed`).

**Expected:**
- History view title "History" (Source Serif 4 18px/600) renders above the filter chip row.
- Filter chip row shows: `All {n}` | `Done {n}` | `Running {n}` | `Failed {n}` | `Cancelled {n}`
  in fixed order.
- Each chip shows a count matching the actual number of rows in that status.
- Status badges: `done` = green; `running` = blue with spinning Loader2; `cancelled` = amber
  AlertTriangle; `failed` = red AlertCircle.
- CREATED column shows relative timestamp in Inter 14px gray-900; hovering reveals absolute
  datetime in native tooltip.
- All 7 columns render: STATUS | CREATED | MODE | ALGORITHMS | AGE | COUNTRY | ACTIONS.
- Default sort is `createdAt desc` — newest row appears at the top.
- Refresh button (top-right, RefreshCw icon + "Refresh" label) is visible and clickable.

**Outcome:** [ ] PASS  [ ] FAIL  [ ] OBSERVATION
**Notes:** ___________________________________

---

### Test 3: Filter chip behavior

**Validates:** CONTEXT D-07; UI-SPEC §"Surface 3"
**Setup:** Continue from Test 2. At least 3 rows (done, cancelled, failed) must be present.

**Steps:**
1. With the History tab active and all rows visible (All chip selected), note the count on each
   chip.
2. Click the **Done** chip. Observe the table.
3. Click the **Failed** chip. Observe the table.
4. Click the **All** chip. Observe the table.
5. Click the **Cancelled** chip. If 1 cancelled row is present, observe the table. If no cancelled
   row exists, click **Running** (expected to show 0 rows if no running job).
6. From the filtered view showing 0 rows, observe the in-table empty message.
7. Click **Show all** from the in-table message.

**Expected:**
- After clicking **Done**: only done rows visible. Counts on all other chips remain unchanged (chips
  count from the full unfiltered dataset).
- After clicking **Failed**: only failed rows visible. Counts unchanged.
- After clicking **All**: all rows return (same set as before filtering).
- When a chip is active it shows Heritage Blue @ 6% alpha background, jhu-spirit border, Heritage
  Blue text. Inactive chips show white bg, gray-200 border, gray-600 text.
- Clicking a status chip with 0 matching rows shows the in-table message:
  `"No {status} jobs."` (e.g., `"No running jobs."`) in Inter 14px gray-500, with a secondary
  **Show all** ghost button beside it.
- Clicking **Show all** resets to the All filter and all rows reappear.
- Multi-chip selection is NOT supported (clicking Done then Failed filters to Failed only — Done
  chip deactivates when Failed is clicked).

**Outcome:** [ ] PASS  [ ] FAIL  [ ] OBSERVATION
**Notes:** ___________________________________

---

### Test 4: Reopen done job → Results view + indicator chip

**Validates:** ROADMAP success criterion #2; CONTEXT D-25(c)/done; CONTEXT D-10; CONTEXT D-12
**Setup:** A `done` job must exist in the History table (seeded in Test 2 or prior session).

**Steps:**
1. On the History tab, locate the `done` row (green CheckCircle2 badge).
2. Click the **Reopen** button on the `done` row.
3. Observe the view transition.
4. Verify the breadcrumb line in the Results view.
5. Look for the indicator chip below the breadcrumb.
6. Click the **Compare**, **Matrix**, and **Files** tabs and verify each renders content.

**Expected:**
- View switches to the **Results** tab immediately.
- The breadcrumb line shows the correct algorithm, age group, and country from the past job's
  `job.json` (e.g., `"EAVA · Neonate (0–27 days) · Mozambique · <N> records"`).
- An indicator chip renders below the breadcrumb (above the Compare/Matrix/Files tab bar):
  `"Viewing past result — <8-char-jobId> • <date>"` — gray-100 bg, gray-500 text, gray-400 dot
  prefix, `role="status" aria-live="polite"`.
- `currentJob` is NOT changed — if a live run exists it is still reflected on the Progress tab.
- Compare tab: grouped bar chart + CSMF table render from the past job's `result.json`.
- Matrix tab: misclassification matrix renders from the past job's data.
- Files tab: file entries from the past job's directory render.
- The **History** tab is still enabled; clicking it returns to the History table. The indicator
  chip disappears when a new job is started (reopen mode is cleared on `resetForNewJob`).

**Outcome:** [ ] PASS  [ ] FAIL  [ ] OBSERVATION
**Notes:** ___________________________________

---

### Test 5: Reopen cancelled/failed job → Progress terminal-replay + indicator chip

**Validates:** ROADMAP success criterion #2; CONTEXT D-25(c)/cancelled+failed; CONTEXT D-10
**Setup:** Both a `cancelled` and a `failed` job must exist in the History table.

**Steps:**
1. On the History tab, click **Reopen** on the `cancelled` row (amber AlertTriangle badge).
2. Observe the Progress view and the indicator chip.
3. Verify the Cancel button is NOT present.
4. Navigate back: click the **History** tab.
5. Click **Reopen** on the `failed` row (red AlertCircle badge).
6. Observe the Progress view and the indicator chip.
7. Verify the Cancel button is NOT present.

**Expected (cancelled row reopen):**
- View switches to the **Progress** tab.
- The **CancelledBanner** renders: amber-50 bg, `AlertTriangle` icon, heading `"Cancelled"`, body
  `"This calibration was cancelled. Partial results have been discarded."`
- The log area shows the replayed `log.ndjson` events from the cancelled job.
- An indicator chip renders above the PhaseStrip:
  `"Viewing past log — <8-char-jobId> • <date>"` (variant="log", gray-100/gray-500 style).
- The **Cancel** button is NOT rendered (status is `"cancelled"`, not `"running"`).

**Expected (failed row reopen):**
- View switches to the **Progress** tab.
- The **FailedBanner** renders: red-50 bg, `AlertCircle` icon, heading `"Failed"`, body showing
  the verbatim worker error message from the past job's `log.ndjson`.
- Log area shows the replayed events.
- Indicator chip renders: `"Viewing past log — <8-char-jobId> • <date>"`.
- The **Cancel** button is NOT rendered.

**In both cases:**
- `currentJob` slot is NOT changed by the reopen operation (D-12 LOCKED).
- No `history_reopen_failed` error banner appears.

**Outcome:** [ ] PASS  [ ] FAIL  [ ] OBSERVATION
**Notes:** ___________________________________

---

### Test 6: Delete flow (modal + confirm + row disappears + directory gone)

**Validates:** ROADMAP success criterion #3; CONTEXT D-13/D-14; CONTEXT D-25(d)
**Setup:** A non-running job (preferably the `failed` row from Test 2) exists in the table. A
currently-running job must also exist OR the test can simply verify the Delete button disabled
state on any running row if one is present.

**Steps:**
1. On the History tab, click **Delete** on the `failed` row.
2. Observe the confirmation modal.
3. Read the modal heading and body text exactly. Note the "Job size" line if rendered.
4. Press **Esc** (or click **Cancel** in the modal).
5. Confirm no deletion occurred (row still present in table).
6. Click **Delete** on the same row again to re-open the modal.
7. Click the primary **Delete** button inside the modal to confirm deletion.
8. Observe the table update.
9. From a terminal (or File Explorer/Finder), verify the job directory is gone:
   ```bash
   # macOS — replace <jobId> with the first 8 chars observed in the History table CREATED tooltip
   ls "$HOME/Library/Application Support/va-calibration-desktop/jobs/" | grep <jobId-prefix>
   ```
   ```powershell
   # Windows
   Get-ChildItem "$env:APPDATA\va-calibration-desktop\jobs\" | Select-Object Name
   ```
10. If a `running` row is visible, observe the Delete button state on it.

**Expected:**
- Modal opens with exact heading: `"Delete this job?"` (verbatim — first sentence of
  `history_delete_confirm` frozen string).
- Modal body text: `"This will permanently remove the job directory and all of its files."`
  (verbatim — second sentence of `history_delete_confirm`).
- A muted "Job size: X.X MB" line renders below the body text (when `sizeBytes > 0`).
- The **Cancel** button receives initial focus when the modal opens (WCAG destructive-dialog rule).
- Pressing **Esc** closes the modal without deleting.
- After confirming: the deleted row disappears from the table immediately (optimistic removal).
- The job directory no longer exists on disk.
- If a `running` row is present: the **Delete** button on it is **disabled** (gray-100 bg, gray-200
  border, gray-400 text). Hovering it shows the native tooltip `"Cancel the job before deleting."`
  (verbatim — `history_running_cannot_delete` frozen string). `aria-disabled="true"`.

**Outcome:** [ ] PASS  [ ] FAIL  [ ] OBSERVATION
**Notes:** ___________________________________

---

### Test 7: Open folder → OS file manager opens

**Validates:** ROADMAP success criterion #4; CONTEXT D-16; CONTEXT D-25(e)
**Setup:** Any non-deleted job must remain in the History table.

**Steps:**
1. On the History tab, click the **Open folder** button (`FolderOpen` icon + "Open folder" label)
   on any row.
2. Observe the OS file manager behavior.
3. In the file manager window, verify the directory contents.

**Expected:**
- macOS: Finder opens a window focused on `~/Library/Application Support/va-calibration-desktop/jobs/<jobId>/`.
- Windows: File Explorer opens at `%APPDATA%\va-calibration-desktop\jobs\<jobId>\`.
- The directory contents include at minimum: `job.json` and `log.ndjson` (for cancelled/failed) or
  `job.json`, `result.json`, `log.ndjson`, `calibration_summary.csv`, `misclass_matrix.csv`,
  `calibration_plot.pdf` (for a done job).
- No error banner (`history_open_folder_failed` message) appears in the app.
- The app remains responsive (clicking Open folder does not freeze or navigate away).

**Outcome:** [ ] PASS  [ ] FAIL  [ ] OBSERVATION
**Notes:** ___________________________________

---

### Test 8: Cancelled-marker integration (D-02a)

**Validates:** CONTEXT D-02a; CONTEXT D-25 cancel-marker line
**Setup:** The app must be running (`npm run dev` or packaged installer open). A fresh calibration
run is needed — use `sample_eava_neonate.csv`, EAVA, Neonate, Mozambique, Prior, nMCMC=5000,
nBurn=2000, nThin=1 to give enough MCMC time to cancel.

**Steps:**
1. On the New Job tab, configure and start the run described in Setup. Click **Run calibration**.
2. Watch the Progress view. Once the phase strip enters **MCMC** (the progress bar starts filling),
   click **Cancel** (bottom-right of Progress view).
3. The Cancel confirmation modal appears. Click **Cancel job** (the red-600 button).
4. Observe the **CancelledBanner** appears within ~3 seconds.
5. From a terminal, verify the `cancelled.marker` sidecar file was written:
   ```bash
   # macOS — find the newest job dir
   JOB_DIR=$(ls -td "$HOME/Library/Application Support/va-calibration-desktop/jobs/"*/ | head -1)
   ls -la "$JOB_DIR"
   # Expected: cancelled.marker (0 bytes) present
   cat "$JOB_DIR/cancelled.marker" && echo "marker is empty (correct)"
   ```
   ```powershell
   # Windows
   $jobDir = Get-ChildItem "$env:APPDATA\va-calibration-desktop\jobs\" |
               Sort-Object CreationTime -Descending | Select-Object -First 1 -ExpandProperty FullName
   Get-ChildItem $jobDir
   # Expected: cancelled.marker (0 bytes) present
   ```
6. Switch to the **History** tab and locate the row for the cancelled job just observed.
7. Click the **History** tab once more (or the Refresh button) to confirm the row is stable.

**Expected:**
- `cancelled.marker` is a zero-byte file in `<userData>/jobs/<jobId>/`.
- The History row for this job shows the **`cancelled`** status badge (amber AlertTriangle), NOT
  `failed`.
- After refreshing the History view, the status classification remains `cancelled` (stable across
  multiple fetches).
- The `cancelled.marker` distinguishes this run from `failed` (which has no marker). Old jobs from
  Phases 1–4 that predate this marker mechanism may appear as `failed` — this is expected and
  documented in the v1.0 release notes.

**Outcome:** [ ] PASS  [ ] FAIL  [ ] OBSERVATION
**Notes:** ___________________________________

---

### Test 9: Reopen running job → Progress view (live currentJob, no indicator chip)

**Validates:** CONTEXT D-25(c)/running; CONTEXT D-10 LOCKED (renderer short-circuit); the
`entry.status === "running"` pre-IPC branch that fires before `window.api.history.reopen` is called
**Setup:** Start a fresh run with a large MCMC budget so the job stays in the `running` state long
enough to exercise this test. Recommended: `sample_eava_neonate.csv`, EAVA, Neonate, Mozambique,
Prior, nMCMC=20000, nBurn=10000, nThin=1. While the job is still running (progress events still
streaming in the Progress view), navigate away to the History tab.

**Steps:**
1. Start the large-MCMC run described in Setup. Confirm the Progress view is streaming events
   (MCMC progress bar filling, iteration counter ticking in the window title).
2. While the job is still in the `running` state, click the **History** tab.
3. Confirm the running job appears in the History table with the `running` status badge (blue
   jhu-spirit border, spinning Loader2 icon).
4. Click the **Reopen** button on the running row.

**Expected:**
- View switches to the **Progress** tab **IMMEDIATELY** — no loading spinner, no perceptible IPC
  roundtrip. The renderer short-circuits via D-10 LOCKED: `if (entry.status === "running") {
  setView("progress"); return; }` fires as the FIRST statement of `onReopen`, before any IPC call.
- The Progress view shows the **LIVE running job** (`currentJob` is unchanged — D-12). The MCMC
  progress bar continues to fill. The window title still shows
  `VA-Calibration Desktop — Running EAVA (iter <n> / 20000)`.
- **NO ReopenIndicatorChip** is rendered. The live run is not a replay — `reopenedJobId` remains
  `null`. The indicator chip ("Viewing past result" or "Viewing past log") is absent.
- **NO error banner** appears. The renderer never called `window.api.history.reopen` so
  `history_reopen_failed` cannot fire.
- The **PhaseStrip** continues to update with new progress events as the worker streams them —
  the IPC subscription is intact (ProgressView's `useEffect` short-circuits only in reopen mode;
  here `reopenedJobId === null` so the full subscription runs).
- The **Cancel** button is visible and functional (`status === "running"`).
- If you wait for the job to finish naturally, the existing terminal-state UX runs (DoneBanner or
  CancelledBanner or FailedBanner depending on outcome). This is the same code path as a job
  started in the same session — no special handling.

**Outcome:** [ ] PASS  [ ] FAIL  [ ] OBSERVATION
**Notes:** ___________________________________

---

## Verdict

When all 9 tests above are recorded as PASS:

- The full Phase 5 ROADMAP success criteria (4/4) are validated end-to-end:
  1. History view lists all local runs with status, created timestamp, mode, algorithms, age, country.
  2. Reopen loads a past job's results into the Results view (done) or terminal-state Progress view (cancelled/failed) or live Progress view (running).
  3. Delete removes the job directory after confirmation.
  4. Open folder reveals the job directory in the OS file manager.
- D-02a cancelled-marker integration is validated (Test 8).
- D-10 LOCKED running-row Reopen short-circuit is validated (Test 9).
- All four D-25(c) Reopen status branches are covered: done (Test 4), cancelled (Test 5),
  failed (Test 5), running (Test 9).

Phase 5 is the **v1.0 FINAL phase**. After a PASS sign-off, proceed with the milestone lifecycle:
`/gsd-audit-milestone v1.0` → `/gsd-complete-milestone v1.0` → `/gsd-cleanup-milestone v1.0`.

Append the final status line below when all 9 are PASS:

```
Status: PASS — Phase 5 smoke complete; v1.0 milestone lifecycle can proceed.
```

**If any test is FAIL**, do NOT mark Phase 5 complete. Capture the failure as a backlog item and
run `/gsd-plan-phase 05 --gaps` for gap closure. Most likely root causes per test:

- Test 1 FAIL → EmptyState not rendering, filter chips showing when jobs=0, or "New job" CTA
  navigation broken
- Test 2 FAIL → History scanner not picking up jobs, status derivation wrong, columns missing
- Test 3 FAIL → Filter chip counts wrong, zero-filtered in-table message absent, "Show all" broken
- Test 4 FAIL → Reopen branch 2 (done → results) broken, indicator chip absent, D-12 violated
- Test 5 FAIL → Reopen branch 3 (cancelled/failed → progress replay) broken, banners wrong,
  Cancel button visible when it should be hidden
- Test 6 FAIL → Modal wording not verbatim, ESC not closing, delete guard broken on running row,
  directory not removed after confirm
- Test 7 FAIL → shell.openPath not called, wrong directory opened, error banner appears
- Test 8 FAIL → cancelled.marker not written, row shows `failed` instead of `cancelled`
- Test 9 FAIL → Reopen on running row triggers IPC (D-10 short-circuit missing or not first),
  ReopenIndicatorChip appears, error banner fires, or live job subscription drops

---

## Sign-off

Filled in by the operator after completing all 9 tests above.

| Field | Value |
|-------|-------|
| Operator | _________________ |
| Date | _________________ |
| Build commit | _________________ (from About pane) |
| Build timestamp | _________________ (from About pane) |
| Platform | macOS dev / calib-cleanvm / other: _____ |
| userData path used | _________________ |
| Test 1 outcome | PASS / FAIL / OBSERVATION |
| Test 2 outcome | PASS / FAIL / OBSERVATION |
| Test 3 outcome | PASS / FAIL / OBSERVATION |
| Test 4 outcome | PASS / FAIL / OBSERVATION |
| Test 5 outcome | PASS / FAIL / OBSERVATION |
| Test 6 outcome | PASS / FAIL / OBSERVATION |
| Test 7 outcome | PASS / FAIL / OBSERVATION |
| Test 8 outcome | PASS / FAIL / OBSERVATION |
| Test 9 outcome | PASS / FAIL / OBSERVATION |
| Overall | PASS / FAIL |
| Notes | __________________________________ |

---

### OPEN ITEMS

Observations that do not block PASS (cosmetic or non-critical — record here; address in v1.x
follow-up issues):

- ___
