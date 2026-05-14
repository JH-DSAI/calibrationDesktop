# Phase 4 — Ensemble Mode macOS E2E Smoke

Manual smoke test for **Phase 04 — Ensemble Mode**. Each test below maps to one or more ROADMAP.md
Phase 4 success criteria and to specific WORK-05 / UI-06 requirements. The deliverable of plan
`04-06` is this checklist itself; the human run + sign-off is the formal Phase 4 gate before
Phase 5 (Job History) planning begins.

> **Who runs this:** a developer at the macOS dev box with R 4.4+, the `vacalibration` R package,
> and precompiled Stan `.rds` files already installed locally (the same Phase 1/2/3 prerequisites).
>
> **How to drive the app:** `npm run dev` from the repo root. electron-vite launches the renderer
> dev server and Electron loads it. All interactions below happen in the live Electron window.
>
> **ROADMAP Phase 4 success criteria covered:**
> 1. Two- and three-algorithm ensemble runs complete end-to-end on macOS dev (Tests 4 + 5).
> 2. `result.json` has `ensemble: true`, per-algorithm rows, and a populated `per_algorithm` block (Test 7).
> 3. Results view shows overall ensemble CSMF as primary chart; per-algorithm breakdowns accessible via accordion (Compare tab) and sub-tabs (Matrix tab) (Tests 4 + 5).
> 4. Per-algorithm misclassification matrices reachable from the Matrix tab without leaving the view (Tests 4 + 5).

---

## Operator

| Field | Value |
|-------|-------|
| Operator | ___________________ |
| Date | ___________________ |
| macOS version (`sw_vers -productVersion`) | ___________________ |
| R version (`Rscript --version`) | ___________________ |
| Node version (`node --version`) | ___________________ |
| App version (commit SHA from About dialog) | ___________________ |
| App build timestamp (from About dialog) | ___________________ |

---

## Pre-flight

Run these once before Test 1. They are not part of the eight numbered tests; if any fail the
checklist cannot proceed.

| # | Command / action | Expected |
|---|-----------------|----------|
| P-1 | `git pull` then `npm install` then `npm run dev` | Electron window opens; About dialog (top bar) reports a commit SHA + build timestamp. Record both in the Operator block above. |
| P-2 | `Rscript -e 'library(vacalibration); library(rstan); cat("OK\n")'` | Exits 0, prints `OK`. If this fails, the Phase 1 R library is not available — halt. |
| P-3 | `ls resources/samples/sample_{eava,insilicova,interva}_neonate.csv` | All three CSVs are present and non-empty. |
| P-4 | `test -f worker/run_job.R && echo FOUND` | Prints `FOUND`. |
| P-5 | `npm run typecheck` | Exits 0 (catches stale type errors before running). |

If P-2 fails: the Phase 1 R library (`vacalibration`, `rstan`) is missing. Run the Phase 1
bootstrap sequence before proceeding.

---

### Test 1 — Phase 1 single-algorithm regression (EAVA, neonate, Mozambique)

**ROADMAP criterion:** Phase 1 regression — proves the single-mode router branch was not broken by Phase 4 changes.
**Requirements covered:** WORK-05 (non-regression), UI-06 (non-regression)

**Goal:** Verify that the existing EAVA single-algorithm path still works end-to-end after the Phase 4 ensemble changes. This must PASS before ensemble tests are trusted.

**Steps**

1. With the Electron app open (Pre-flight P-1 done), confirm the New Job tab is active.
2. Verify **Mode = Single algorithm** is selected (default).
3. Select **Algorithm = EAVA**.
4. Select **Age group = Neonate (0–27 days)**.
5. Select **Country = Mozambique**.
6. Set **Misclassification matrix = Prior (recommended)**.
7. Set nMCMC = `2000`, nBurn = `1000`, nThin = `1`.
8. Drag `resources/samples/sample_eava_neonate.csv` onto the INPUT CSV drop zone. The zone
   shows the filename + size badge; no CSV error banner appears.
9. Confirm the **Run calibration** button is now enabled (Heritage Blue background).
10. Click **Run calibration**.
11. Observe the Progress view phase strip: `DATA PREP → CAUSE MAP → STAN LOAD → MCMC` (STAN COMPILE
    is skipped when the `.rds` is pre-compiled and cached).
12. Observe the MCMC progress bar filling. Window title reads
    `VA-Calibration Desktop — Running EAVA (iter <n> / 2000)` and ticks roughly every 500 iters.
13. Wait for the green **Calibration complete** banner.
14. Click **View Results**. On the Results view:
    - Breadcrumb: `EAVA · Neonate (0–27 days) · Mozambique · <n_records> records`
    - Compare tab: a single grouped bar chart + CSMF table. **No accordion rows** (single mode has
      no per-algorithm breakdown).
    - Matrix tab: a single matrix table with no sub-tabs.
    - Files tab: exactly **6 file entries** in canonical order: `result.json`,
      `calibration_summary.csv`, `misclass_matrix.csv`, `calibration_plot.pdf`, `log.ndjson`,
      `job.json`. **No per-algo misclass files** (single mode only writes `misclass_matrix.csv`).

**Expected**

| Element | Expected state |
|---------|----------------|
| Mode / Algorithm field | Single algorithm / EAVA (unchanged — no regression to Phase 2 UI) |
| Window title (running) | `VA-Calibration Desktop — Running EAVA (iter <n> / 2000)` |
| DoneBanner | Green-50 bg, `CheckCircle2` icon, heading `Calibration complete` |
| Compare tab | Single chart + table; **no accordion rows** (ensemble === false) |
| Matrix tab | Single matrix; **no sub-tabs** (ensemble === false) |
| Files tab count | Exactly 6 files (no per-algo misclass entries) |
| `misclass_matrix.csv` present | Yes (single-mode naming unchanged from Phase 1/2) |

**Result:** **PASS / FAIL / N/A** — _record observation:_

---

### Test 2 — Ensemble form behavior: Mode toggle

**ROADMAP criterion:** Phase 4 success criterion 5 (new-job form Mode radio enables Ensemble).
**Requirements covered:** UI-06

**Goal:** Verify the Ensemble mode radio is enabled (not grayed out) and that selecting it changes
the form's algorithm field and file section reactively.

**Steps**

1. Return to the New Job tab (click **Start new job** or the **New job** tab).
2. Observe the **Mode** radio group: `Single algorithm` + `Ensemble`. Both options are selectable
   (Ensemble is no longer disabled / grayed out).
3. Click **Ensemble**.
4. Observe the Algorithm field:
   - Label changes from `ALGORITHM` to `ALGORITHMS` (plural, uppercase, Label role).
   - The field becomes a **checkbox group** (not a radio group).
   - **EAVA** and **InSilicoVA** are pre-checked by default.
   - **InterVA** is unchecked by default.
5. Observe the File section:
   - Label changes from `INPUT CSV` to `INPUT FILES` (plural).
   - Two drop zones appear (one labeled `EAVA CSV`, one labeled `INSILICOVA CSV`) in alphabetical
     order.
   - The single-mode drop zone is gone.
6. Check **InterVA** in the checkbox group.
7. Observe a **third drop zone** (`INTERVA CSV`) appears below the other two.
8. Uncheck **InterVA**.
9. Observe the `INTERVA CSV` drop zone disappears from the DOM.
10. Confirm the **SampleLoadRow** ("Load EAVA sample" / "Load InSilicoVA sample" / "Load InterVA
    sample" buttons) is **hidden** in Ensemble mode (these buttons only work in Single mode per
    CONTEXT.md D-13).

**Expected**

| Element | Expected state |
|---------|----------------|
| Ensemble radio | Enabled and clickable (not grayed out) |
| Algorithm field label (Ensemble) | `ALGORITHMS` (plural, uppercase) |
| Default checked algorithms | EAVA + InSilicoVA pre-checked; InterVA unchecked |
| File section label (Ensemble) | `INPUT FILES` (plural) |
| Drop zones (2 algos) | `EAVA CSV` zone + `INSILICOVA CSV` zone, alphabetical order |
| InterVA zone (after check) | `INTERVA CSV` zone appears in third position |
| InterVA zone (after uncheck) | `INTERVA CSV` zone removed from DOM |
| SampleLoadRow | Hidden (not visible) in Ensemble mode |

**Result:** **PASS / FAIL / N/A** — _record observation:_

---

### Test 3 — Ensemble form invalid states

**ROADMAP criterion:** Phase 1/2 regression — DESIGN.md §8.2 guard messages apply in Ensemble mode.
**Requirements covered:** UI-06, UI-02 (guard extension to ensemble)

**Goal:** Verify the two ensemble-specific invalid-state guard messages appear verbatim and block
the Run button.

**Steps**

1. With Mode = Ensemble (from Test 2, or re-select Ensemble mode now).
2. Ensure EAVA + InSilicoVA are checked (the default 2-algorithm state).
3. **Uncheck InSilicoVA** — only EAVA is now checked (1 algorithm selected).
4. Observe:
   - **Run calibration** button is **disabled**.
   - An inline error message appears directly below the Algorithms checkbox group.
   - Read the message exactly.
5. Re-check **InSilicoVA** (back to 2 algorithms checked).
6. Confirm the inline error clears.
7. Leave **both** drop zones empty (do not load any CSV).
8. Observe:
   - **Run calibration** button is **disabled**.
   - (The button was already disabled due to missing CSVs; this confirms the per-zone guard.)
9. Load `resources/samples/sample_eava_neonate.csv` into the **EAVA CSV** zone only. Leave the
   **INSILICOVA CSV** zone empty.
10. Observe:
    - **Run calibration** button is still **disabled**.
    - An inline error message appears directly below the empty **INSILICOVA CSV** drop zone.
    - Read the message exactly.

**Expected**

| Sub-step | Expected behavior |
|----------|-------------------|
| Step 4 — fewer than 2 algorithms | Inline error EXACTLY: `Ensemble calibration requires at least two algorithms.` (DESIGN.md §8.2 verbatim). Run button disabled. |
| Step 6 — 2 algorithms re-checked | Inline error clears. |
| Step 10 — one zone empty | Inline error EXACTLY: `Ensemble mode requires one file per algorithm.` (DESIGN.md §8.2 verbatim) below the empty zone. Run button disabled. |

**Grep verify (optional, after the manual check):**

```bash
grep -r 'Ensemble calibration requires at least two algorithms\.' \
    src/renderer/src/
grep -r 'Ensemble mode requires one file per algorithm\.' \
    src/renderer/src/
```

Both should return at least one match each (the verbatim strings live in the form validation).

**Result:** **PASS / FAIL / N/A** — _record observation (write the exact text you saw for each message):_

---

### Test 4 — 2-algorithm ensemble end-to-end (EAVA + InSilicoVA, neonate, Mozambique, CI fast MCMC)

**ROADMAP criterion:** Phase 4 success criteria 1, 3, 4 (2-algo ensemble run; Results view shows overall + accordion + per-algo matrix).
**Requirements covered:** WORK-05, UI-06

**Goal:** Run a 2-algorithm ensemble calibration end-to-end via the UI and verify all ROADMAP
contracts are satisfied (progress view, window title, results breadcrumb, Compare accordion,
Matrix sub-tabs, Files tab).

**Steps**

1. From the New Job form with Mode = Ensemble and EAVA + InSilicoVA checked:
   - Load `resources/samples/sample_eava_neonate.csv` into the **EAVA CSV** zone.
   - Load `resources/samples/sample_insilicova_neonate.csv` into the **INSILICOVA CSV** zone.
   - Age group = `Neonate (0–27 days)`.
   - Country = `Mozambique`.
   - Misclassification matrix = `Prior (recommended)`.
   - nMCMC = `2000`, nBurn = `1000`, nThin = `1` (CI fast MCMC per CONTEXT.md D-19).
2. Click **Run calibration**.
3. Observe the Progress view:
   - Phase strip shows `DATA PREP → CAUSE MAP → STAN LOAD → MCMC` (same 6-phase strip, no new phases).
   - The scrolling log shows **two cause-mapping events** prefixed `[EAVA]` and `[INSILICOVA]`
     respectively (e.g., `10:00:02  progress  cause-mapping  [EAVA] Mapping 15 causes to 6 broad
     causes`).
   - There is exactly **one MCMC progress bar** (not one per algorithm). The bar fills monotonically.
   - Window title reads VERBATIM: `VA-Calibration Desktop — Running ensemble (iter <n> / 2000)`
     (note: lowercase "ensemble", no algorithm names enumerated in title).
4. Wait for the green **Calibration complete** banner.
5. Click **View Results**.
6. **Breadcrumb** at the top of the Results view: `Ensemble · EAVA + InSilicoVA · Neonate (0–27
   days) · Mozambique · <n_records> records` (the two algorithm display names joined by ` + `).
7. **Compare tab** (default):
   - Section heading: `Overall Ensemble CSMF` (Source Serif 4 18px, gray-900).
   - The primary Recharts bar chart renders (same component as Phase 2, Heritage Blue calibrated
     bars + Spirit Blue error bars). Data source is the overall ensemble CSMF.
   - The CSMF table below shows Cause / Uncalib / Calib / 95% CI columns (overall ensemble values).
   - Below the table: **2 accordion rows** labeled `EAVA breakdown` and `InSilicoVA breakdown`,
     both collapsed by default (just the trigger header visible with `ChevronRight` icon).
   - Click the **EAVA breakdown** row. It expands to reveal a 200px sub-chart and a per-algo CSMF
     table (data from `result.per_algorithm["eava"]`). The `ChevronRight` rotates to `ChevronDown`.
   - Click the **InSilicoVA breakdown** row. It expands independently (both can be open at once).
8. **Matrix tab**:
   - A second-level sub-tab bar appears inside the tab: `EAVA | InSilicoVA`.
   - **EAVA** sub-tab is active by default (first alphabetically).
   - The matrix heading reads `Misclassification matrix — EAVA`.
   - Click the **InSilicoVA** sub-tab. The underline animates across, heading updates to
     `Misclassification matrix — InSilicoVA`. The matrix content updates.
9. **Files tab**:
   - 7 file entries in this exact canonical order:
     1. `result.json`
     2. `calibration_summary.csv`
     3. `misclass_matrix_eava.csv`
     4. `misclass_matrix_insilicova.csv`
     5. `calibration_plot.pdf`
     6. `log.ndjson`
     7. `job.json`
   - Note: `misclass_matrix_eava.csv` comes before `misclass_matrix_insilicova.csv` (alphabetical
     ordering of per-algo files).

**Expected**

| Element | Expected state |
|---------|----------------|
| Log prefix (cause-mapping, 2-algo) | `[EAVA]` prefix on EAVA cause-mapping event; `[INSILICOVA]` on InSilicoVA event |
| MCMC bar count | Exactly ONE bar (single integrated Stan call — CONTEXT.md D-10) |
| Window title (running, ensemble) | `VA-Calibration Desktop — Running ensemble (iter <n> / 2000)` (verbatim) |
| Breadcrumb | `Ensemble · EAVA + InSilicoVA · Neonate (0–27 days) · Mozambique · <N> records` |
| Compare tab heading | `Overall Ensemble CSMF` |
| Accordion row count | 2 rows: `EAVA breakdown` + `InSilicoVA breakdown` |
| Accordion default state | Both collapsed on Results view entry |
| Matrix sub-tabs | 2 sub-tabs: `EAVA` (active by default) + `InSilicoVA` |
| Matrix sub-tab heading | `Misclassification matrix — EAVA` / `Misclassification matrix — InSilicoVA` |
| Files tab count | 7 files (2 per-algo misclass files instead of 1) |
| `misclass_matrix_eava.csv` | Present in Files tab (alphabetical position 3) |
| `misclass_matrix_insilicova.csv` | Present in Files tab (alphabetical position 4) |

**Result:** **PASS / FAIL / N/A** — _record observation (note MCMC runtime and any anomalies):_

---

### Test 5 — 3-algorithm ensemble end-to-end (EAVA + InSilicoVA + InterVA)

**ROADMAP criterion:** Phase 4 success criteria 1, 2, 3, 4 (3-algo ensemble run; all four ROADMAP criteria covered).
**Requirements covered:** WORK-05, UI-06

**Goal:** Run a 3-algorithm ensemble calibration end-to-end and verify the UI correctly extends
to 3 accordion rows, 3 sub-tabs, and 8 files.

**Steps**

1. Click **Start new job** (or the **New job** tab). On the New Job form:
   - Mode = **Ensemble**.
   - Check **all three algorithms**: EAVA + InSilicoVA + InterVA.
   - Load `resources/samples/sample_eava_neonate.csv` → **EAVA CSV** zone.
   - Load `resources/samples/sample_insilicova_neonate.csv` → **INSILICOVA CSV** zone.
   - Load `resources/samples/sample_interva_neonate.csv` → **INTERVA CSV** zone.
   - Age group = `Neonate (0–27 days)`.
   - Country = `Mozambique`.
   - Misclassification matrix = `Prior (recommended)`.
   - nMCMC = `2000`, nBurn = `1000`, nThin = `1`.
2. Click **Run calibration**. Observe Progress view:
   - Three cause-mapping events in the log: prefixed `[EAVA]`, `[INSILICOVA]`, `[INTERVA]`.
   - One MCMC progress bar (single Stan call for all three algorithms).
   - Window title: `VA-Calibration Desktop — Running ensemble (iter <n> / 2000)`.
3. Wait for the **Calibration complete** banner. Click **View Results**.
4. **Breadcrumb**: `Ensemble · EAVA + InSilicoVA + InterVA · Neonate (0–27 days) · Mozambique · <N> records`.
5. **Compare tab**:
   - `Overall Ensemble CSMF` heading + primary chart.
   - **3 accordion rows**: `EAVA breakdown`, `InSilicoVA breakdown`, `InterVA breakdown` (all
     collapsed by default, alphabetical order).
   - Expand all three — each reveals a 200px sub-chart + per-algo CSMF table.
6. **Matrix tab**:
   - **3 sub-tabs**: `EAVA` (active), `InSilicoVA`, `InterVA`.
   - Click each sub-tab in turn. The underline animates. The matrix heading updates to
     `Misclassification matrix — EAVA` / `Misclassification matrix — InSilicoVA` /
     `Misclassification matrix — InterVA`.
7. **Files tab**:
   - **8 file entries** in this exact canonical order:
     1. `result.json`
     2. `calibration_summary.csv`
     3. `misclass_matrix_eava.csv`
     4. `misclass_matrix_insilicova.csv`
     5. `misclass_matrix_interva.csv`
     6. `calibration_plot.pdf`
     7. `log.ndjson`
     8. `job.json`

**Expected**

| Element | Expected state |
|---------|----------------|
| Breadcrumb | `Ensemble · EAVA + InSilicoVA + InterVA · Neonate (0–27 days) · Mozambique · <N> records` |
| Accordion row count | 3 rows (alphabetical order) |
| Matrix sub-tab count | 3 sub-tabs (alphabetical order) |
| Files tab count | 8 files (3 per-algo misclass files) |
| `misclass_matrix_interva.csv` | Present (alphabetical position 5 in Files tab) |
| All three accordion panels | Each independently expandable; correct per-algo data |

**Result:** **PASS / FAIL / N/A** — _record observation (note MCMC runtime — 3-algo runs longer than 2-algo; note any anomalies):_

---

### Test 6 — Cancel in ensemble mode

**ROADMAP criterion:** Phase 2 cancel-path regression.
**Requirements covered:** JOB-04, UI-03 (Phase 2 carry-over, now exercised in ensemble mode)

**Goal:** Verify cancel works correctly during an ensemble run (the R child process terminates and
no Rscript PID lingers).

**Steps**

1. Click **Start new job**. Configure a 3-algorithm ensemble run (same as Test 5) but set
   nMCMC = `5000` to give more time to cancel.
2. Click **Run calibration**.
3. Once the phase strip enters MCMC (the progress bar starts filling), click **Cancel** in the
   bottom-right of the Progress view.
4. The **Cancel calibration?** modal appears. Read it for verbatim copy. Click **Cancel job** (the
   red-600 primary action).
5. Within ~3 seconds the R worker exits and the CancelledBanner renders.
6. From a second terminal, verify no Rscript child lingers:
   ```bash
   ps aux | grep -E '[R]script .* run_job.R'
   ```

**Expected**

| Element | Expected state |
|---------|----------------|
| CancelModal heading | `Cancel calibration?` (verbatim — same modal as Phase 2) |
| CancelModal body | `The R worker will be stopped and partial results discarded.` (verbatim) |
| Buttons in modal | `Keep running` (gray) + `Cancel job` (red-600) |
| Pressing Esc / clicking Keep running | Closes modal **without** cancelling the job |
| After Cancel job confirm | Within ~3 s, worker exits. `ps aux` shows no `Rscript run_job.R` child |
| CancelledBanner | Amber-50 bg, `AlertTriangle` icon, heading `Cancelled`, primary `Start new job` |
| Window title (cancelled) | `VA-Calibration Desktop — Cancelled` |

**Result:** **PASS / FAIL / N/A** — _record observation:_

---

### Test 7 — result.json on-disk inspection (ensemble shape)

**ROADMAP criterion:** Phase 4 success criterion 2 (`result.json` has `ensemble: true`, per-algorithm rows, populated `per_algorithm` block).
**Requirements covered:** WORK-05

**Goal:** Verify the on-disk `result.json` from the Test 5 3-algorithm run matches the DESIGN.md §3.7
ensemble shape contract exactly.

**Steps**

1. After Test 5's **Calibration complete** state (or re-run Test 5 if you have cancelled since):
   click **View Results** → **Files tab**.
2. Click **Open** next to `job.json`. Note the job directory path from the Finder / OS title bar —
   it is a UUID directory under `~/Library/Application Support/va-calibration-desktop/jobs/`.
3. In a terminal, navigate to that job directory and inspect `result.json`:
   ```bash
   JOB_DIR="$HOME/Library/Application Support/va-calibration-desktop/jobs/<uuid>"
   # Verify top-level ensemble flag:
   python3 -c "import json,sys; d=json.load(open('$JOB_DIR/result.json')); print('ensemble:', d['ensemble'])"
   # Verify algorithm array:
   python3 -c "import json,sys; d=json.load(open('$JOB_DIR/result.json')); print('algorithm:', d['algorithm'])"
   # Verify per_algorithm length:
   python3 -c "import json,sys; d=json.load(open('$JOB_DIR/result.json')); print('per_algorithm keys:', list(d['per_algorithm'].keys()))"
   # Verify misclassification_matrix length:
   python3 -c "import json,sys; d=json.load(open('$JOB_DIR/result.json')); print('misclass_matrix keys:', list(d['misclassification_matrix'].keys()))"
   # Verify files keys:
   python3 -c "import json,sys; d=json.load(open('$JOB_DIR/result.json')); print('files keys:', list(d['files'].keys()))"
   ```
4. Verify the three per-algo CSV files exist on disk and are non-trivial:
   ```bash
   ls -la "$JOB_DIR"/misclass_matrix_*.csv
   ```

**Expected**

| Check | Expected output |
|-------|-----------------|
| `result.json` `ensemble` field | `true` |
| `result.json` `algorithm` array | `["eava", "insilicova", "interva"]` (alphabetically sorted, all lowercase) |
| `per_algorithm` keys | 3 keys: `eava`, `insilicova`, `interva` — each entry has `uncalibrated_csmf`, `calibrated_csmf`, `calibrated_ci_lower`, `calibrated_ci_upper` |
| `misclassification_matrix` keys | 3 keys: `eava`, `insilicova`, `interva` |
| `files` keys | At minimum: `summary`, `plot`, `misclass_eava`, `misclass_insilicova`, `misclass_interva` |
| `cause_display_names` | Non-empty object |
| `cause_order` | Non-empty array |
| `misclass_matrix_eava.csv` on disk | Exists, size > 200 bytes |
| `misclass_matrix_insilicova.csv` on disk | Exists, size > 200 bytes |
| `misclass_matrix_interva.csv` on disk | Exists, size > 200 bytes |

**Result:** **PASS / FAIL / N/A** — _record observation (paste the key field values observed):_

---

### Test 8 — Export full job (.zip) from ensemble run

**ROADMAP criterion:** Phase 2 export regression + ensemble file coverage.
**Requirements covered:** UI-07, WORK-05

**Goal:** Verify that "Export full job (.zip)" from an ensemble run produces a zip that contains
all 8 output files plus the per-algorithm input CSV copies, and that `calibration_summary.csv`
inside the zip has an `algorithm` column with ensemble and per-algo rows.

**Steps**

1. On the Results view of Test 5's 3-algorithm run (or return to Results from the New job tab):
   click **Export ▾** in the top-right.
2. Click **Export full job (.zip)**. macOS save dialog opens. Save to `/tmp/phase-04-export.zip`.
3. From a terminal:
   ```bash
   unzip -l /tmp/phase-04-export.zip
   ls -la /tmp/phase-04-export.zip
   ```
4. Verify the zip contains the 8 output files **plus** the input CSV copies for all 3 algorithms:
   - `result.json`, `calibration_summary.csv`, `misclass_matrix_eava.csv`,
     `misclass_matrix_insilicova.csv`, `misclass_matrix_interva.csv`, `calibration_plot.pdf`,
     `log.ndjson`, `job.json`
   - `input_eava.csv`, `input_insilicova.csv`, `input_interva.csv` (the copies made by the main
     process into the job dir — CONTEXT.md D-14)
5. Extract `calibration_summary.csv` from the zip and inspect it:
   ```bash
   unzip -p /tmp/phase-04-export.zip calibration_summary.csv | head -20
   ```
   Verify:
   - First column header is `algorithm`.
   - Rows with `algorithm = "ensemble"` appear (the overall calibrated values, one row per cause).
   - Rows with `algorithm = "eava"`, `algorithm = "insilicova"`, `algorithm = "interva"` appear
     (per-algo rows in alphabetical order after the ensemble rows).

**Expected**

| Verification | Expected output |
|--------------|-----------------|
| `unzip -l` output | Contains all 8 output files + 3 `input_<algo>.csv` copies (11 files minimum) |
| `.zip` size | Non-trivially larger than Test 5's single-algo zip (more files) |
| `calibration_summary.csv` header | First column header is `algorithm` |
| Ensemble rows | Rows with `algorithm = "ensemble"` present (one per cause) |
| Per-algo rows | Rows with `algorithm = "eava"`, `algorithm = "insilicova"`, `algorithm = "interva"` each present |

**Result:** **PASS / FAIL / N/A** — _record observation (include the zip size from `ls -la /tmp/phase-04-export.zip`):_

---

## Verdict

When all 8 tests above are recorded as PASS:

- The full Phase 4 ROADMAP success criteria (4/4) are validated end-to-end against the macOS
  dev build via the Electron UI.
- Phase 4 (WORK-05 + UI-06) is ready to hand off; Phase 5 (Job History) planning can begin.

Append the final status line below when all 8 are PASS:

```
Status: PASS — Phase 4 macOS E2E smoke complete; ready for Phase 5.
```

**If any test is FAIL**, file an issue referencing the failing test number(s); do NOT advance to
Phase 5 planning. Most likely root causes per test:

- Test 1 FAIL → Phase 4 changes broke the single-mode router branch — check `worker/run_job.R` switch
- Test 2 FAIL → Mode radio still disabled, or per-algorithm drop zones not rendering reactively
- Test 3 FAIL → Guard messages not wired or incorrect wording (must match DESIGN.md §8.2 verbatim)
- Test 4 FAIL → 2-algo ensemble pipeline error, or UI accordion / sub-tabs not rendering
- Test 5 FAIL → 3-algo ensemble pipeline error, or Files tab missing `misclass_matrix_interva.csv`
- Test 6 FAIL → Cancel path broken in ensemble mode (worker PID not killed)
- Test 7 FAIL → `result.json` missing `ensemble: true`, or `per_algorithm` not populated
- Test 8 FAIL → Export zip missing per-algo files, or `calibration_summary.csv` missing `algorithm` column

---

## Sign-off

Filled in by the human tester after completing all 8 tests above.

| Field | Value |
|-------|-------|
| Operator name | __________ |
| Run date / time (local) | __________ |
| macOS version | __________ |
| R version | __________ |
| App commit SHA | __________ |
| MCMC settings used (Tests 4 + 5) | nMCMC = 2000, nBurn = 1000, nThin = 1 |
| Observed runtime — Test 4 (2-algo, approx.) | __________ |
| Observed runtime — Test 5 (3-algo, approx.) | __________ |
| Phase 4 macOS PASS/FAIL | __________ |

| Test | Result |
|------|--------|
| Test 1 | ___ |
| Test 2 | ___ |
| Test 3 | ___ |
| Test 4 | ___ |
| Test 5 | ___ |
| Test 6 | ___ |
| Test 7 | ___ |
| Test 8 | ___ |

```
Status: ___________________________
```

### OPEN ITEMS

Observations that do not block PASS (record here; address in follow-up issues):

- ___
