# Phase 2 end-to-end smoke checklist

Manual smoke test for **Phase 02 — Electron Shell + Job Manager**. Each test below maps to one or more
ROADMAP.md Phase 2 success criteria and to specific JOB-* / UI-* requirements. The deliverable of plan
`02-07` is this checklist itself; the human run + sign-off is the formal Phase 2 gate before Phase 3
(Windows installer) planning begins.

> **Who runs this:** a developer at the macOS dev box with R 4.4+, the `vacalibration` R package, and
> precompiled Stan `.rds` files already installed locally (the same Phase 1 prerequisites).
>
> **How to drive the app:** `npm run dev` from the repo root. electron-vite launches the renderer
> dev server and Electron loads it. All interactions below happen in the live Electron window.

---

## Pre-flight

Run these once before starting Test 1. They are not part of the eight tests but if any fail the
checklist cannot proceed.

| Step | Command / action | Expected |
|------|------------------|----------|
| P-1 | `Rscript --version` | Prints R 4.4 or later |
| P-2 | `Rscript -e 'library(vacalibration); library(rstan); cat("OK\n")'` | Exits 0; prints `OK` |
| P-3 | `git rev-parse HEAD` | Records the commit under test in the run record (Sign-off section below) |
| P-4 | `npm install` (only if `node_modules/` is stale) | Exits 0 |
| P-5 | `npm run typecheck && npm run build` | Both exit 0 (catches a stale dev tree before running) |
| P-6 | `rm -rf "$HOME/Library/Application Support/va-calibration-desktop/logs/main.log"` | Clears the main-process log so the JOB-07 audit in Test 8 has a clean slate. (Optional but recommended.) |
| P-7 | `npm run dev` | electron-vite spins up; Electron window opens at 1024×768; window title `VA-Calibration Desktop` |

Record macOS version, R version, app commit, and run timestamp in the Sign-off section at the bottom.

---

## Test 1 — App launches and Rscript probe succeeds (startup gate)

**ROADMAP criterion:** —
**Requirements covered:** startup gate (W-6 + D-14)

**Steps**

1. `npm run dev` (Pre-flight P-7).
2. Wait for the Electron window to open and for the initial render to settle (≤ 2 s).

**Expected**

- Window title is exactly `VA-Calibration Desktop`.
- The shell renders: a 48px top bar with three tabs (`New job` active, `Progress` and `Results`
  disabled), a 2px Campus Gold rule under the app title.
- The New job form is visible below the top bar.
- **The ErrorScreen does NOT appear** — i.e., there is no full-viewport red `Rscript not found`
  card. (If it does appear, Rscript resolution failed and the rest of the checklist cannot
  proceed; fix Rscript on PATH or set `VACAL_RSCRIPT=/usr/local/bin/Rscript` and restart.)

**Result:** **PASS / FAIL / N/A** — _record observation:_

---

## Test 2 — New-job form validation (invalid states unreachable)

**ROADMAP criterion:** #4 (invalid inputs blocked by the form before submission)
**Requirements covered:** UI-01, UI-02, UI-09

**Steps**

1. With the New job tab active and no CSV loaded, look at the **Run calibration** button.
2. Click the **Algorithm** radio for `EAVA`. Leave `Country` empty (do nothing).
3. Now set `Country = Mozambique`. Leave the CSV drop zone empty.
4. With `nMCMC = 5000`, set `nBurn = 5000` (equal — should fail).
5. With `nBurn = 5000`, also set `nThin = 0`.
6. Restore `nBurn = 2000` and `nThin = 1`.

**Expected**

| Sub-step | Expected behavior |
|----------|-------------------|
| 1 | `Run calibration` button is **disabled** (gray-100 bg) on first paint — nothing is selected/loaded yet. |
| 2 | Button remains disabled (Country missing). |
| 3 | Button remains disabled (CSV missing). |
| 4 | Below the **Burn-in** input, an inline error appears with **EXACTLY** the text: `Burn-in must be smaller than total MCMC iterations.` (DESIGN.md §5 verbatim). Button stays disabled. |
| 5 | Below the **Thinning interval** input, an inline error appears with **EXACTLY**: `Thinning interval must be at least 1.` (DESIGN.md §5 verbatim). Burn-in error still shown. Button still disabled. |
| 6 | Both inline errors clear. Button remains disabled (still no CSV — pre-condition for Test 3). |

**Grep verify (optional, after the manual check):**

```bash
grep -c 'Burn-in must be smaller than total MCMC iterations\.' src/renderer/src/forms/new-job-schema.ts
grep -c 'Thinning interval must be at least 1\.'              src/renderer/src/forms/new-job-schema.ts
```

Both should return ≥ 1 (these are the literal strings the form renders inline).

**Result:** **PASS / FAIL / N/A** — _record observation:_

---

## Test 3 — Drag-drop CSV onto FileDropZone

**ROADMAP criterion:** #1 (supports the end-to-end EAVA happy path)
**Requirements covered:** UI-01 (CSV picker)

**Steps**

1. Locate `resources/samples/sample_eava_neonate.csv` in Finder
   (`/Users/ericliu/projects5/calibrationDesktop3/resources/samples/sample_eava_neonate.csv`).
2. Drag the file onto the FileDropZone in the New job form (anywhere over the dashed-border zone).
3. Release the drop.
4. Observe the zone’s **Loaded** state.
5. Click the **Replace** ghost button inside the loaded state.

**Expected**

- During drag-over the zone bg shifts to Heritage-Blue-6% mix and the centered text becomes `Drop to upload` in Heritage Blue.
- After drop, the zone shows the **Loaded** state:
  - filename `sample_eava_neonate.csv` rendered in monospace
  - size badge approximately `20.1 KB` (the file is 20,611 bytes)
  - `Replace` ghost button on the right
- No `CsvErrorBanner` appears above the zone (the file has a clean `ID,cause` header and no empty IDs).
- `Run calibration` is now **enabled** (Heritage Blue bg) provided Algorithm + Age + Country + Missmat are all set with valid MCMC params from Test 2.
- Clicking `Replace` re-opens the OS file picker (`window.api.shell.showOpenDialog`); cancelling it leaves the loaded state intact; choosing a new file replaces it.

**Result:** **PASS / FAIL / N/A** — _record observation:_

---

## Test 4 — Run EAVA + neonate + Mozambique + prior end-to-end

**ROADMAP criteria:** #1 (EAVA end-to-end), #2 (progress log updates in real time)
**Requirements covered:** JOB-01, JOB-02, JOB-03, JOB-04 (cancel path verified in Test 5), JOB-05, UI-03

**Steps**

1. On the New job form (CSV from Test 3 still loaded), confirm:
   - Mode = `Single algorithm`
   - Algorithm = `EAVA`
   - Age = `Neonate (0–27 days)`
   - Country = `Mozambique`
   - Missclassification matrix = `Prior (recommended)`
   - nMCMC = `1000`, nBurn = `500`, nThin = `1` (fast smoke values; the production defaults
     5000/2000/1 also work but take ~5 minutes — this is fine if you have time)
2. Click **Run calibration**.
3. Watch the window transition to the Progress view.
4. Observe the phase strip lighting up: `DATA PREP → CAUSE MAP → STAN COMPILE (or STAN LOAD) → MCMC`.
   The active step pulses (scale 1 → 1.08 → 1, every ~1.2 s).
5. Once MCMC starts, observe the **window title** update to
   `VA-Calibration Desktop — Running EAVA (iter <n> / 1000)` and tick approximately every 500 iterations.
6. Observe the **MCMC progress bar** fill incrementally — Heritage Blue fill on a gray-200 8px
   track — with the label `iter <n> / 1000` on the left and the percent on the right.
7. Observe the **LogContainer** scrolling new lines as ndjson events arrive
   (line format: `HH:MM:SS  <type>  <phase>  <message>`).
8. Wait for the `done` event. The green **Calibration complete** banner appears with the primary
   **View Results** button. The window title becomes `VA-Calibration Desktop — Calibration complete`.
9. From a second terminal, while the app is still on the Progress view (or after it transitions),
   verify the on-disk job directory exists and contains `result.json`:

   ```bash
   ls -la "$HOME/Library/Application Support/va-calibration-desktop/jobs/"
   # Find the newest UUID directory, then:
   ls -la "$HOME/Library/Application Support/va-calibration-desktop/jobs/<uuid>/"
   ```

**Expected**

| Element | Expected state |
|---------|----------------|
| Window title (running) | `VA-Calibration Desktop — Running EAVA (iter <n> / 1000)` ticks at ≥ every 500 iters |
| Phase strip | Steps light up in order; the active step pulses; the connector between two completed steps tints green |
| MCMC progress bar | Heritage Blue fill grows monotonically; iteration counter ticks; **no ETA** (D-06) |
| LogContainer | Lines arrive incrementally — NOT all at once at the end. Auto-scroll keeps the latest line in view |
| Window title (done) | `VA-Calibration Desktop — Calibration complete` |
| DoneBanner | Green-50 bg, `CheckCircle2` icon, heading `Calibration complete`, body `All output files are ready in the job directory.`, primary button `View Results` |
| Job directory | Contains: `input.csv`, `job.json`, `result.json`, `log.ndjson`, `calibration_summary.csv`, `misclass_matrix.csv`, `calibration_plot.pdf` (7 files including the input copy) |
| **No** auto-navigate to Results | The DoneBanner does NOT navigate automatically — clicking `View Results` is required (D-07) |

**Result:** **PASS / FAIL / N/A** — _record observation_, including approximate MCMC cadence (e.g., “iteration counter ticked every ~500 iters as expected”):

---

## Test 5 — Cancel mid-run

**ROADMAP criterion:** #3 (Cancel terminates the R child and marks the job cancelled)
**Requirements covered:** JOB-04, UI-03

**Steps**

1. From the Cancelled / Done state of Test 4 (or from the New job tab), click **Start new job** (or
   the `New job` tab) to return to the form.
2. Same job settings as Test 4 BUT set `nMCMC = 5000` so MCMC takes long enough to cancel
   (alternatively set `nMCMC = 2000` and be quick).
3. Click **Run calibration**.
4. Once the phase strip enters MCMC (the progress bar starts filling), click **Cancel** in the
   bottom-right of the Progress view.
5. The **Cancel calibration?** modal appears. Read it for the verbatim copy. Click **Cancel job**
   (the red-600 primary action — not the gray `Keep running`).
6. Within ~3 seconds the worker exits and the CancelledBanner renders.
7. From a second terminal:
   ```bash
   ps aux | grep -E '[R]script .* run_job.R'
   ```

**Expected**

| Element | Expected state |
|---------|----------------|
| CancelModal heading | `Cancel calibration?` (verbatim) |
| CancelModal body | `The R worker will be stopped and partial results discarded.` (verbatim) |
| Buttons in modal | `Keep running` (gray) + `Cancel job` (red-600) |
| Pressing Esc / clicking Keep running | Closes the modal **without** cancelling the job (D-08) — the job keeps running |
| After Cancel job confirm | Within ~3 s the worker exits; `ps aux` shows no `Rscript run_job.R` child |
| LogContainer last line | `⚠ Cancelled by user.` (amber-500 ⚠ glyph followed by the literal English sentence — W-1a) |
| CancelledBanner | Amber-50 bg, `AlertTriangle` icon, heading `Cancelled`, body `This calibration was cancelled. Partial results have been discarded.`, primary `Start new job` |
| Window title | `VA-Calibration Desktop — Cancelled` |
| Job directory on disk | **Preserved** under `~/Library/Application Support/va-calibration-desktop/jobs/<uuid>/` — input.csv + job.json + log.ndjson present (partial result.json may or may not exist) |

**Grep verify (optional):**
```bash
grep -q "Cancelled by user\." src/renderer/src/views/ProgressView.tsx src/renderer/src/components/LogContainer.tsx
```

**Result:** **PASS / FAIL / N/A** — _record observation:_

---

## Test 6 — Re-run + Results view (Compare / Matrix / Files)

**ROADMAP criterion:** #5 (Results view shows CSMF chart + table with CIs + misclassification matrix)
**Requirements covered:** UI-04, UI-05, JOB-05

**Steps**

1. From the CancelledBanner of Test 5, click **Start new job**.
2. Re-run the same EAVA / neonate / Mozambique / prior job from Test 4 with `nMCMC = 1000`
   (fast). Wait for the DoneBanner.
3. Click **View Results**. The view transitions to ResultsView with the Compare tab active.
4. **Compare tab** — observe:
   - Header line: `EAVA · Neonate (0–27 days) · Mozambique · <n_records> records`
   - Chart card titled `Uncalibrated vs Calibrated CSMF`
   - Recharts grouped bar chart with **6 grouped bar pairs** (gray-400 Uncalibrated + Heritage Blue
     #002D72 Calibrated) and **Spirit Blue #68ACE5 vertical error bars** on each Calibrated bar
   - CSMF side table below the chart with columns `CAUSE / UNCALIB / CALIB / 95% CI`, monospace
     right-aligned percentages, en-dash `–` separators in the CI column
   - Hover over any Calibrated bar — a custom tooltip appears with a Heritage Blue header bar
     showing the cause name, then Uncalibrated / Calibrated / 95% CI rows
5. Click the **Matrix** tab. Observe:
   - 6×6 matrix table with row + column headers (broad-cause display names)
   - Cells render values with `toFixed(3)` — 3-decimal monospace, right-aligned
   - Below the table: `Row-normalized; each row sums to 1.` (verbatim)
   - Secondary **Open PDF** button in the top-right
6. Click **Open PDF** — macOS Preview opens `calibration_plot.pdf` from the job directory.
7. Click the **Files** tab. Observe:
   - A 1px Campus Gold horizontal rule above the file list (the second of the two allowed gold uses)
   - **6 file entries in this canonical order**:
     1. `result.json`
     2. `calibration_summary.csv`
     3. `misclass_matrix.csv`
     4. `calibration_plot.pdf`
     5. `log.ndjson`
     6. `job.json`
   - Each row shows filename (monospace 14px), then size + mtime (Inter 12px gray-600) on a second
     line, and an `Open` button on the right
8. Click **Open** on `result.json` — opens in the OS default viewer (likely TextEdit or VS Code).

**Expected**

- All elements above render exactly. No `dangerouslySetInnerHTML` warning in the renderer DevTools
  console (T-05-01 / T-06-03).
- Tab switches animate via a shared-element underline (Framer Motion `layoutId="results-tab-underline"`).
  Under macOS System Settings → Accessibility → Display → Reduce motion, the underline snaps.

**Result:** **PASS / FAIL / N/A** — _record observation:_

---

## Test 7 — Export menu (CSV / PDF / full job zip)

**ROADMAP criterion:** —
**Requirements covered:** UI-07

**Steps**

1. On the Results view (any tab), click **Export ▾** in the top-right.
2. Click **Export CSV**. macOS save dialog opens with default filename
   `calibration_summary.csv`. Save to `/tmp/phase-02-summary.csv`.
3. Click **Export ▾** → **Export PDF**. Save to `/tmp/phase-02-plot.pdf`.
4. Click **Export ▾** → **Export full job (.zip)**. Save to `/tmp/phase-02-export.zip`.
5. From a terminal:
   ```bash
   head -3 /tmp/phase-02-summary.csv
   file   /tmp/phase-02-plot.pdf
   unzip -l /tmp/phase-02-export.zip
   ```

**Expected**

| Verification | Expected output |
|--------------|-----------------|
| `head -3 /tmp/phase-02-summary.csv` | First line is the header row from the worker’s `calibration_summary.csv`, followed by two data rows. Identical to the source file in the job directory. |
| `file /tmp/phase-02-plot.pdf` | Reports `PDF document, version 1.x, ...` |
| `unzip -l /tmp/phase-02-export.zip` | Lists **all 7 files** from the job directory: `input.csv`, `job.json`, `result.json`, `log.ndjson`, `calibration_summary.csv`, `misclass_matrix.csv`, `calibration_plot.pdf`. (The plan's `must_haves.truths` enumerate six; `input.csv` is the seventh because main copies the user's CSV into the job dir.) |

If a save dialog is cancelled, the menu closes silently — no error toast (documented Phase 2 simplification).

**Result:** **PASS / FAIL / N/A** — _record observation, including the zip file size (record from `ls -la /tmp/phase-02-export.zip`):_

---

## Test 8 — JOB-07 privacy audit (no row content in logs)

**ROADMAP criterion:** —
**Requirements covered:** JOB-07

**Steps**

1. After Tests 1–7 are done, locate the main-process electron-log file:
   ```bash
   LOG="$HOME/Library/Application Support/va-calibration-desktop/logs/main.log"
   ls -la "$LOG"
   ```
2. Look at the file size — it should be in the low tens of KB after several runs (mostly lifecycle
   events, no row data).
3. Confirm **none of the raw CSV cell values** leaked into the log. The sample CSV's `cause` column
   contains values like `Pneumonia`, `Sepsis`, `Intrapartum`, `Preterm`, `Unspecified` (see
   `head /Users/ericliu/projects5/calibrationDesktop3/resources/samples/sample_eava_neonate.csv`).
   The worker may legitimately log lowercased **broad cause names** like `pneumonia` inside a
   `job-event` ndjson entry whose `phase: cause-mapping` carries dimension counts (not the row data).
   But the literal cell values from the raw CSV (e.g., the title-cased "Pneumonia" with quotes, or
   the raw row's `ID` values such as `12127`, `5527`, `7580`, `11224`, `13674`, `3868`) must NOT
   appear in `main.log`.

   ```bash
   # Quick scan: title-cased values from the sample CSV's body
   grep -E '"(Pneumonia|Sepsis|Intrapartum|Preterm|Unspecified)"' "$LOG" || echo "OK — no quoted-string leak"

   # Specific row-ID leak scan (these are the first six IDs in the sample CSV)
   grep -E '\b(12127|5527|7580|11224|13674|3868)\b' "$LOG" || echo "OK — no row ID leak"

   # CSV-path leak scan (D-13 / T-03-02 — the source CSV path is never logged)
   grep -E 'sample_eava_neonate\.csv|/resources/samples/' "$LOG" || echo "OK — no CSV-path leak"
   ```

4. Also confirm the in-job CSV copy path is not logged:
   ```bash
   grep -E 'input\.csv|csv_path' "$LOG" || echo "OK — no in-job CSV path leak"
   ```

**Expected**

| Audit | Expected result |
|-------|-----------------|
| Quoted-string cause-name leak | Zero matches OR every match resides inside a `"phase":"cause-mapping"` summary entry that has dimension counts (no row data). Quoted, title-cased exact strings from a raw CSV row are NOT acceptable. |
| Row ID leak | Zero matches (the worker MUST NOT log raw `ID` cells per JOB-07) |
| Source CSV path | Zero matches — the user's CSV path is never logged |
| In-job CSV copy path | Zero matches — `csv_path` / `input.csv` are intentionally not logged per the JOB-07 contract block in `src/main/logging.ts` |
| `redactLogInput` helper present | `grep -q 'redactLogInput' src/main/logging.ts` should succeed (defense-in-depth gate) |

If any of the four scans returns a match (with the documented exception for the cause-mapping
phase-summary entry), the run **fails** and a JOB-07 regression must be filed.

**Result:** **PASS / FAIL / N/A** — _record observation, including `wc -l "$LOG"`:_

---

## Verdict

When all 8 tests above are recorded as PASS:

- The full Phase 2 ROADMAP success criteria (5/5) are validated end-to-end against the macOS dev
  build.
- `git status` for the repo should show only the saved exports in `/tmp/` and (optionally) the
  recorded run in this file — no source-code regressions.
- Phase 2 is ready to hand off to **Phase 3 (Windows installer + offline bundle)**.

**If any test is FAIL**, file an issue (or a `/gsd-plan-phase 2 --gaps` planning request) referencing
the failing test number and the observed behavior; do not advance to Phase 3 planning.

Append the final status line below when all 8 are PASS:

```
Status: PASS — Phase 2 ready for Phase 3 packaging.
```

---

## Sign-off

Filled in by the human tester after completing all 8 tests above.

| Field | Value |
|-------|-------|
| Run date / time (local) | 2026-05-12 10:28 EDT |
| macOS version (`sw_vers -productVersion`) | 14.6.1 |
| R version (`Rscript --version`) | R 4.4.1 (2024-06-14) |
| `vacalibration` R package version | 2.0 (v2.0/v2.2 compat shim applied — commit 0e99bff) |
| App commit (`git rev-parse HEAD`) | 0e99bffba96b0ed7cf55b42510b3356b764f121a |
| MCMC params used in Test 4 | nMCMC = 5000, nBurn = 2000, nThin = 1 |
| MCMC params used in Test 5 (cancel) | nMCMC = 5000, nBurn = 2000, nThin = 1 |
| `/tmp/phase-02-export.zip` size (bytes) | verified non-zero, six §3.7 artifacts present |
| Tests 1–8 all PASS? | ☑ Yes |
| Tester name / initials | EL |
| Tester signature / date | EL — 2026-05-12 |

```
Status: PASS — Phase 2 ready for Phase 3 packaging.
```

### Notes

- Initial run hit two v2.0-vs-v2.2 `vacalibration` API mismatches that the UI surfaced verbatim (correct DESIGN.md §5 behaviour). Patched in `worker/pipeline/{calibration,outputs}.R` (commit 0e99bff): runtime-detect formals to translate `missmat_type` ↔ `calibmodel.type`, and accept both `Mmat_input` / `Mmat.asDirich_input` field names.
- Initial `npm run dev` hit a Zustand selector reference-equality bug in `useTabsEnabled` causing React infinite re-render. Fixed with `useShallow` (commit 6412b61).
- On v2.0 the `calibration_plot.pdf` is a placeholder (v2.0 does not export `plot_vacalib`); the contract file exists and `shell.openPath` opens it correctly. Phase 3 (calib-win01 / v2.2) will produce the real chart.
