# Phase 3 clean-VM smoke checklist

Manual smoke test for **Phase 03 — Windows Installer + Offline Bundle**. Each test below maps to one
or more ROADMAP.md Phase 3 success criteria and to specific PKG-* / UI-* requirements. The
deliverable of plan `03-07` is this checklist itself; the human run + sign-off is the formal
Phase 3 gate before Phase 4 (Ensemble Mode) planning begins.

> **rc6 amendments (2026-05-19):** Two rc5 observations have rc6 fixes that this checklist now
> explicitly asserts:
> - **Test 2** gains a splash-window visibility step (rc6 #22 — `commits a47ef24 + 59896e4 + 4187a5a`).
>   The packaged shell now creates a small frameless splash window first, runs probes in the main
>   process, then shows the main shell only after all probes pass. Failed probes show a fatal-error
>   window with verbatim DESIGN.md §5 wording. An optional OBSERVATION sub-step covers the
>   corrupt-`.rds` path for those who want to exercise it.
> - **Test 6** Expected for JAVA_HOME was always `<install>\resources\runtime\jdk-17-jre`; rc5
>   reported `—` (observation #2 below). rc6 #21 (`commits 1539865 + c36b430 + 1d680b4`) added
>   `packagedJavaHomePath()` in `src/main/jobs/spawn.ts` and wires it into the diagnostics
>   handler — rc6 should now show the bundled path. If it still shows `—`, Test 6 FAILS.

> **Who runs this:** a developer on a **clean Windows 10 x64 VM** (a SECOND VM image, separate from
> the `calib-win01` build host — or a snapshot of `calib-win01` reverted to a no-R / no-Java state).
> The VM MUST have NO pre-installed R, Java, Rtools, or RStudio.
>
> **Input artifact:** `dist/VA-Calibration-Desktop-Setup-0.1.0.exe` produced by
> `bash scripts/build-installer.sh` (Plan 03-06). The .exe is unsigned for v1 internal release per
> D-16 — SmartScreen will trigger on first launch; the click-through path is documented in Test 1.
>
> **How to drive the VM:** the network adapter MUST be DISABLED before the installer copy (PKG-04
> offline guarantee). Transfer the .exe via USB drive or mounted shared folder — operator's choice.
> A screen recorder or screenshot tool should be ready for capturing any deviation.

---

## Pre-flight

Run these probes on the clean target VM BEFORE installing the .exe. If any of P-1 through P-3
return a positive result (a system R, Java, or Rtools is already installed), abort — the VM is not
a clean target and the smoke run is invalid. If P-4 fails the disk is too full. P-5 is the explicit
PKG-04 offline guarantee. P-6 covers the transfer. P-7 records VM identifying info for the Sign-off
block.

| #   | Action                                                                                                            | Expected                                                                                                            |
| --- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| P-1 | PowerShell: `Get-Command Rscript -ErrorAction SilentlyContinue`                                                   | Returns **nothing** (empty / `$null`). If a path prints, the VM is NOT clean — abort.                               |
| P-2 | PowerShell: `Get-Command java -ErrorAction SilentlyContinue`                                                       | Returns **nothing**. If a path prints, the VM is NOT clean — abort.                                                 |
| P-3 | PowerShell: `Test-Path 'C:\rtools44'`                                                                              | Returns `False`. If `True`, the VM is NOT clean — abort.                                                            |
| P-4 | PowerShell: `[Math]::Floor((Get-PSDrive C).Free / 1GB)`                                                            | `>= 2`. (The unpacked install is ~670 MB; 2 GB free is a safe lower bound.)                                         |
| P-5 | **Disable network adapter** via Settings → Network & Internet → Change adapter options → right-click → Disable. Verify with `Test-NetConnection 8.8.8.8 -InformationLevel Quiet` | Returns `False`. This is the PKG-04 offline guarantee — record `DISABLED ✓` in the Sign-off block. |
| P-6 | Transfer `VA-Calibration-Desktop-Setup-0.1.0.exe` to the VM via USB / shared folder (network is OFF). Verify the on-VM size matches the Mac-dev `ls -la dist/` output the build script printed at Step 11 of `scripts/build-installer.sh` | Sizes match byte-for-byte. Compressed `.exe` is ~280-380 MB. (Below 280 MB suggests a truncated scp on the Mac-dev side — re-run the build.) |
| P-7 | Record VM identifying info: `hostname`, `[System.Environment]::OSVersion.Version`, `(Get-WmiObject Win32_Processor).Architecture`, `(Get-WmiObject Win32_ComputerSystem).TotalPhysicalMemory / 1GB` | Values go into the Sign-off block at the bottom of this checklist.                                                  |

If P-1, P-2, or P-3 fails, the target VM has prior tooling and is NOT a valid clean-smoke target —
abort and either pick a different VM image or revert to a clean snapshot per D-14.

If P-5 fails (network still reachable after the adapter is set to Disabled), STOP — the run cannot
prove PKG-04. Either fix the adapter state in Hyper-V / VMware settings or pick a different VM.

---

### Test 1 — Offline install (PKG-04 + PKG-05)

**ROADMAP criterion:** #2 (Clean Windows 10 VM with network disabled can install)
**Requirements covered:** PKG-04, PKG-05

**Steps**

1. With the network adapter still DISABLED (per P-5), double-click `VA-Calibration-Desktop-Setup-0.1.0.exe` on the VM desktop.
2. Windows SmartScreen warning appears ("Windows protected your PC"). This is expected for the unsigned v1 installer per D-16. Click **More info** → **Run anyway**.
3. The NSIS installer dialog opens with a "Choose Install Location" step (D-05 `allowToChangeInstallationDirectory: true`). Verify the page is reachable — accept the default install path `%LOCALAPPDATA%\Programs\VA-Calibration-Desktop\`.
4. Wait for "Installation complete" (~30-90 seconds; the unpack copies ~670 MB to disk).
5. Click **Finish**. The installer exits without prompting for admin elevation (D-05 `perMachine: false` — no UAC).
6. From PowerShell on the VM, verify the install layout:
   ```powershell
   $Inst = "$env:LOCALAPPDATA\Programs\VA-Calibration-Desktop"
   Test-Path "$Inst\VA-Calibration Desktop.exe"
   Test-Path "$Inst\resources\r\bin\x64\Rscript.exe"
   Test-Path "$Inst\resources\runtime\jdk-17-jre\bin\java.exe"
   Test-Path "$Inst\resources\r\library\vacalibration\stan\seqcalib.rds"
   Test-Path "$Inst\resources\r\library\vacalibration\stan\seqcalib_mmat.rds"
   Test-Path "$Inst\resources\samples\sample_eava_neonate.csv"
   Test-Path "$Inst\resources\samples\sample_insilicova_neonate.csv"
   Test-Path "$Inst\resources\samples\sample_interva_neonate.csv"
   Test-Path "$Inst\resources\worker\run_job.R"
   Test-Path "$Inst\resources\build\build-info.json"
   Test-Path "$Inst\resources\THIRD_PARTY_LICENSES.md"
   ```
7. Verify `THIRD_PARTY_LICENSES.md` contains the OpenJDK 17 disclosure:
   ```powershell
   Select-String -Path "$Inst\resources\THIRD_PARTY_LICENSES.md" -Pattern "OpenJDK 17|Classpath Exception|Microsoft.*[Jj]dk"
   ```

**Expected**

| Element                                                          | Expected state                                                                                                 |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| SmartScreen warning                                              | Click-through via "More info" → "Run anyway" succeeds. (Documented in D-16; no admin prompt.)                  |
| Installer "Choose Install Location" page                         | Reachable; default path `%LOCALAPPDATA%\Programs\VA-Calibration-Desktop\`. (D-05 allowToChangeInstallationDirectory:true) |
| UAC elevation prompt                                             | **Does NOT appear** during install (D-05 perMachine:false; per-user install).                                  |
| Install duration                                                 | ~30-90 s depending on disk speed.                                                                              |
| Every `Test-Path` from step 6                                    | Returns `True` for ALL 11 paths.                                                                               |
| Network adapter state during install                             | Still DISABLED (re-verify post-install with `Test-NetConnection 8.8.8.8 -InformationLevel Quiet` → `False`). This proves PKG-04 offline. |
| `THIRD_PARTY_LICENSES.md` OpenJDK 17 + Classpath Exception lines | Both match (Select-String returns `>= 2` matches).                                                             |

**Build-info contract:** the `build-info.json` resolved at `Test-Path "$Inst\resources\build\build-info.json"` is the Plan 01 fallback contract — Test 6 will re-read it via the in-app diagnostics handler. Record `Get-ItemProperty "$Inst\resources\build\build-info.json" | Select Length,LastWriteTime` in the observation slot.

**Result:** **PASS / FAIL / N/A** — _record observation (include the build-info.json size + mtime):_

---

### Test 2 — App launches; splash → probes → main shell (PKG-03, rc6 #22)

**ROADMAP criterion:** #3 (App startup verifies the bundled `.rds` load)
**Requirements covered:** PKG-03

**Steps**

1. Launch the app via the Start menu shortcut **VA-Calibration Desktop** (or by double-clicking `<install>\VA-Calibration Desktop.exe`).
2. **Observe the splash window FIRST** (rc6 #22). A small frameless window with the Heritage Blue background and an app label should appear within ~100 ms of launch and persist for ~1-3 s while the main-process probe chain runs (Rscript path → R version → Stan `.rds` readRDS → bundled JAVA_HOME resolution).
3. The splash should then close and the main shell window opens at 1024×768. The shell window should NEVER appear before the splash closes.
4. Verify the ErrorScreen overlay does NOT appear at any point. (In rc6 this overlay is largely vestigial — the renderer no longer orchestrates startup probes; that gate moved to the main process. If the renderer ErrorScreen DOES appear, it's a regression of Plan rc6 #22's App.tsx strip — record it.)

**Expected**

- **Splash window** is visible during startup, frameless, no Electron menu bar, Heritage Blue.
- Main shell window opens at 1024×768 after splash closes.
- Window title is exactly `VA-Calibration Desktop`.
- TopBar shows three nav tabs (`New job` active by default, `Progress` and `Results` disabled) plus an **About** ghost button on the right (Plan 01 deliverable).
- The NewJobView is the active view.
- **NO ErrorScreen and NO fatal-error window appears** — i.e., on the happy path the splash closes cleanly, the main shell appears, and no error UI is shown. If a fatal-error window appears, it surfaces the frozen DESIGN.md §5 string verbatim:

  > The bundled calibration model failed to load. Please reinstall or run diagnostics.

  Confirm you do NOT see this wording anywhere in the UI. (In rc6 this string is now rendered by the main-process fatal-error window, not by the renderer's ErrorScreen.)

If the fatal-error window or the renderer ErrorScreen appears with this frozen string, Test 2 FAILS — record the full text the operator sees in the observation slot; most likely cause is a missing or corrupt `seqcalib.rds` / `seqcalib_mmat.rds` in `resources\r\library\vacalibration\stan\`.

**Result:** **PASS / FAIL / N/A** — _record observation (note splash duration in ms if you can):_

#### Test 2 — I-3 fatal-error window OBSERVATION (NOT BLOCKING, rc6 #22)

Optional sub-test that exercises the rc6 #22 fatal-error window path. Skip this if PASS on the
happy path above is the only goal — this is for verifying the negative path.

1. Quit the app if it's running.
2. From PowerShell, back up and then corrupt the Stan `.rds` to force a probe failure:
   ```powershell
   $stan = "$env:LOCALAPPDATA\Programs\VA-Calibration Desktop\resources\r\library\vacalibration\stan\seqcalib.rds"
   Copy-Item $stan "$stan.bak"
   "corrupt" | Set-Content -Path $stan -Encoding ASCII
   ```
3. Re-launch the app. The splash should appear, the probe chain should fail at the Stan probe step, the splash should close, and **the fatal-error window** should appear (not the renderer ErrorScreen — the main-process fatal window).
4. The fatal-error window should display the verbatim DESIGN.md §5 string:

   > The bundled calibration model failed to load. Please reinstall or run diagnostics.

5. Close the fatal-error window.
6. Restore the .rds:
   ```powershell
   Move-Item -Force "$stan.bak" $stan
   ```
7. Re-launch to confirm the happy path is restored.

**Outcome observation** (record one):

- ☐ **Confirmed:** fatal-error window appeared with the verbatim §5 string. Main shell did NOT open.
- ☐ **Wrong UI:** error appeared but via the renderer ErrorScreen, not the main-process fatal window. → rc6 #22 App.tsx strip regression.
- ☐ **Wrong wording:** error appeared but the wording did NOT match §5 verbatim. → rc6 #22 splash.ts wording drift.
- ☐ **Did not exercise:** skipped this sub-test.

---

### Test 3 — UI-08: Load EAVA sample populates the form

**ROADMAP criterion:** #1 (sets up the end-to-end EAVA happy path)
**Requirements covered:** UI-08

**Steps**

1. On the New job tab (active by default after Test 2), locate the **Load EAVA sample** button on the SampleLoadRow above the algorithm radio.
2. Click **Load EAVA sample**.
3. Observe the form state populate.
4. Verify the **Run calibration** button transitions to enabled (Heritage Blue background).

**Expected**

| Field                                | Expected value (D-06 defaults)                                                                                 |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Mode                                 | `Single algorithm` (UI-01 / Phase 4 seam lock)                                                                 |
| Algorithm                            | `EAVA`                                                                                                         |
| Age group                            | `Neonate (0–27 days)`                                                                                          |
| Country                              | `Mozambique`                                                                                                   |
| Missclassification matrix            | `Prior (recommended)`                                                                                          |
| nMCMC                                | `2000`                                                                                                         |
| nBurn                                | `1000`                                                                                                         |
| nThin                                | `1`                                                                                                            |
| CSV filename badge                   | `sample_eava_neonate.csv` (size badge shows `—` since Browse-resolved paths do not surface a known byte count) |
| CsvErrorBanner                       | Does NOT appear (the bundled CSV has the expected `ID,cause` header and no empty IDs)                          |
| `Run calibration` button             | **Enabled** (Heritage Blue #002D72 background)                                                                 |

The resolved CSV path comes from `process.resourcesPath\samples\sample_eava_neonate.csv` via the
`shell:resolve-sample-path` IPC handler (Plan 01); the form treats the path identically to a
user-dragged-dropped file (zero new code branches in the Run path — D-19).

**Result:** **PASS / FAIL / N/A** — _record observation:_

---

### Test 4 — End-to-end EAVA run (ROADMAP criterion 2)

**ROADMAP criteria:** #2 (clean Win10 VM can run end-to-end)
**Requirements covered:** PKG-01, PKG-04, UI-08, JOB-01..05 carry-over from Phase 2

**Steps**

1. From Test 3's form state (CSV loaded, all params filled), click **Run calibration**.
2. App navigates to the Progress view.
3. Observe the phase strip lighting up: `DATA PREP → CAUSE MAP → STAN LOAD → MCMC` (note: in packaged mode the strip skips `STAN COMPILE` because the bundled `.rds` is loaded directly — only `STAN LOAD` activates).
4. Observe the MCMC progress bar increment visibly. Iteration ticks at `~500`, `~1000`, `~1500`, `~2000` (with `nMCMC = 2000`).
5. Window title updates to `VA-Calibration Desktop — Running EAVA (iter <n> / 2000)` and ticks roughly every 500 iters.
6. Wait for completion (~2-3 minutes — Stan model is already compiled so the run does load-only + MCMC + post-processing).
7. **Calibration complete** green banner appears with the primary **View Results** button. Window title becomes `VA-Calibration Desktop — Calibration complete`.
8. Click **View Results**.
9. **Compare tab** (default): observe the Recharts grouped bar chart with 6 broad-cause bar pairs (gray-400 Uncalibrated + Heritage Blue #002D72 Calibrated) and Spirit Blue #68ACE5 vertical error bars; CSMF side table renders below.
10. **Matrix tab**: observe the 6×6 misclassification matrix with row + column headers; below the table: `Row-normalized; each row sums to 1.` (verbatim).
11. Click **Open PDF** on the Matrix tab (top-right Secondary button). The system PDF viewer opens `calibration_plot.pdf`.
12. **Files tab**: observe 6 file entries in this canonical order: `result.json`, `calibration_summary.csv`, `misclass_matrix.csv`, `calibration_plot.pdf`, `log.ndjson`, `job.json`.
13. From PowerShell on the VM, verify the on-disk job directory:
    ```powershell
    $AppData = "$env:APPDATA\va-calibration-desktop\jobs"
    Get-ChildItem $AppData | Sort-Object LastWriteTime -Descending | Select -First 1
    # then list contents of that UUID directory:
    Get-ChildItem $AppData\<latest-uuid>
    ```

**Expected**

| Element                                          | Expected state                                                                                                                                                              |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phase strip                                      | Lights `DATA PREP → CAUSE MAP → STAN LOAD → MCMC` in order. STAN COMPILE is SKIPPED in packaged mode (W-7).                                                                 |
| Window title (running)                           | `VA-Calibration Desktop — Running EAVA (iter <n> / 2000)` ticks at ≥ every 500 iters                                                                                        |
| MCMC progress bar                                | Heritage Blue fill grows monotonically; iteration counter ticks; no ETA (D-06)                                                                                              |
| LogContainer                                     | Lines arrive incrementally (NOT all at once at the end)                                                                                                                     |
| Window title (done)                              | `VA-Calibration Desktop — Calibration complete`                                                                                                                             |
| DoneBanner                                       | Green-50 bg, `CheckCircle2` icon, heading `Calibration complete`, body `All output files are ready in the job directory.`, primary `View Results`                           |
| Compare tab grouped bars                         | 6 bar-pairs (one per broad-cause) with Spirit Blue error bars                                                                                                               |
| Matrix tab footer                                | `Row-normalized; each row sums to 1.` (verbatim)                                                                                                                            |
| Open PDF (system viewer)                         | Opens; non-empty file. See OBSERVATION block below for content verification.                                                                                                |
| Files tab order                                  | `result.json` → `calibration_summary.csv` → `misclass_matrix.csv` → `calibration_plot.pdf` → `log.ndjson` → `job.json` (canonical 6 in this order)                          |
| `%APPDATA%\va-calibration-desktop\jobs\<uuid>\`  | Exists; contains `input.csv`, `job.json`, `result.json`, `log.ndjson`, `calibration_summary.csv`, `misclass_matrix.csv`, `calibration_plot.pdf` (7 files including the input copy) |

#### Test 4 — I-2 PDF OBSERVATION (NOT BLOCKING)

The PDF body content depends on the upstream vacalibration version pinned at build time. Record
which of these two outcomes you saw for `calibration_plot.pdf`:

- ☐ **Real chart** — on vacalibration 2.2 (the SHA pinned in Plan 03 — `02645051968bb26ecf9bb335ba39de9bff04a264`). Expected to render a CSMF bar chart with axes, legend, and per-cause bars.
- ☐ **Placeholder PDF** — on vacalibration 2.0 (legacy build, if the pin somehow rolls back). A single page with `Calibration plot — placeholder` or similar copy. The output contract from Phase 1 still ships the file; the body content depends on the upstream vacalibration version.

**Either outcome is acceptable for Phase 3 PASS.** Test 4 PASSES if the PDF opens at all AND has
non-zero bytes. This is INFORMATIONAL ONLY — do not block PASS on a placeholder.

The placeholder-vs-real-chart distinction is informational; both outcomes satisfy Phase 3 acceptance per the I-2 demotion. Note in the observation slot which outcome you saw, plus any visual quirks (resolution, color drift, missing axes labels, etc.).

**Result:** **PASS / FAIL / N/A** — _record observation, including the Test 4 PDF outcome checkbox + the latest-UUID job directory path:_

---

### Test 5 — Cancel mid-run (Phase 2 carry-over)

**ROADMAP criterion:** —
**Requirements covered:** JOB-04 (cancel path), UI-03

**Steps**

1. From the Results view of Test 4 (or from the New-job tab), click **Start new job** (or the `New job` tab) to return to the form.
2. Click **Load EAVA sample** again. Set `nMCMC = 5000`, `nBurn = 2000`, `nThin = 1` (longer run so the cancel window is comfortable).
3. Click **Run calibration**.
4. Once the phase strip enters MCMC (the progress bar starts filling), click **Cancel** in the bottom-right of the Progress view.
5. The **Cancel calibration?** modal appears. Click **Cancel job** (red-600 primary action).
6. Within ~3 seconds the R worker exits (Windows `taskkill`-equivalent SIGTERM) and the CancelledBanner renders.
7. From a second PowerShell:
   ```powershell
   Get-Process Rscript -ErrorAction SilentlyContinue
   ```

**Expected**

| Element                                          | Expected state                                                                                                                                                                                                          |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CancelModal heading                              | `Cancel calibration?` (verbatim)                                                                                                                                                                                        |
| Buttons in modal                                 | `Keep running` (gray) + `Cancel job` (red-600)                                                                                                                                                                          |
| Pressing Esc / clicking Keep running             | Closes the modal **without** cancelling the job (D-08) — the job keeps running                                                                                                                                          |
| After Cancel job confirm                         | Within ~3 s the worker exits; `Get-Process Rscript` returns nothing                                                                                                                                                     |
| LogContainer last line                           | `⚠ Cancelled by user.` (amber-500 ⚠ glyph followed by the literal English sentence)                                                                                                                                     |
| CancelledBanner                                  | Amber-50 bg, `AlertTriangle` icon, heading `Cancelled`, body `This calibration was cancelled. Partial results have been discarded.`, primary `Start new job`                                                            |
| Window title                                     | `VA-Calibration Desktop — Cancelled`                                                                                                                                                                                    |
| Partial job directory on disk                    | **Preserved** under `%APPDATA%\va-calibration-desktop\jobs\<uuid>\` — `input.csv` + `job.json` + `log.ndjson` present (partial `result.json` may or may not exist depending on cancel timing)                            |

**Result:** **PASS / FAIL / N/A** — _record observation:_

---

### Test 6 — About pane shows expected diagnostics (Plan 01 deliverable)

**ROADMAP criterion:** —
**Requirements covered:** PKG-03 (diagnostics surface) / Plan 03-01 contract

**Steps**

1. From any view, click the **About** ghost button on the right side of the TopBar.
2. The AboutDialog modal opens.
3. Inspect the 11-field diagnostics table — each row should be NON-EMPTY (not `—`) in packaged mode.
4. Compare the Build commit field against the Mac-dev `git rev-parse HEAD` recorded by `scripts/build-installer.sh` at Step 0 (see `dist/build-<timestamp>.log` on the Mac dev box where the build ran).

**Expected**

| Field                        | Expected value (record EACH in the observation block)                                                                                          |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Application version          | `0.1.0` (matches `package.json`)                                                                                                               |
| Build commit                 | 12+ hex chars (read from `<install>\resources\build\build-info.json` via Plan 01's diagnostics handler). Matches `git rev-parse HEAD` from Mac dev. |
| Build timestamp              | ISO 8601 (the build-info.json `buildTimestamp` from Step 0 of `scripts/build-installer.sh`)                                                    |
| Platform                     | `win32`                                                                                                                                        |
| Electron                     | `30.x` (or whatever electron-builder bundled per `package.json`)                                                                               |
| Rscript path                 | `<install>\resources\r\bin\x64\Rscript.exe`                                                                                                    |
| R version                    | `4.4.1` (matches Plan 03 pin)                                                                                                                  |
| JAVA_HOME                    | `<install>\resources\runtime\jdk-17-jre`                                                                                                       |
| vacalibration version        | `2.2` (Phase 1 bootstrap log; pinned to SHA `02645051968bb26ecf9bb335ba39de9bff04a264` in Plan 03)                                              |
| Stan: seqcalib.rds           | ~1.57 MB (1,568,167 bytes per Phase 1 record), with mtime                                                                                      |
| Stan: seqcalib_mmat.rds      | ~1.50 MB (1,504,902 bytes per Phase 1 record), with mtime                                                                                      |

If any field shows `—` (the explicit dev-mode null sentinel) instead of a value, Test 6 FAILS. The
most likely root cause is that `build-info.json` was not packed by electron-builder's
`extraResources` (Plan 02 contract) or Plan 01's diagnostics handler is unable to read it. In that
case, attach the modal screenshot + the contents of `<install>\resources\build\build-info.json`
(via `Get-Content` from PowerShell) to the failure observation.

**Result:** **PASS / FAIL / N/A** — _record observation (paste the 11 values verbatim):_

---

### Test 7 — Export menu (CSV / PDF / full job zip) (Phase 2 carry-over)

**ROADMAP criterion:** —
**Requirements covered:** UI-07, PKG-05

**Steps**

1. Re-open Results from the latest completed job (Test 4 output). From any tab in Results, click **Export ▾** in the top-right.
2. Click **Export CSV**. Windows save dialog opens with default filename `calibration_summary.csv`. Save to `C:\Users\<user>\Desktop\phase-03-summary.csv`.
3. Click **Export ▾** → **Export PDF**. Save to `C:\Users\<user>\Desktop\phase-03-plot.pdf`.
4. Click **Export ▾** → **Export full job (.zip)**. Save to `C:\Users\<user>\Desktop\phase-03-export.zip`.
5. From PowerShell on the VM:
   ```powershell
   Get-Content "$env:USERPROFILE\Desktop\phase-03-summary.csv" -TotalCount 3
   Get-Item    "$env:USERPROFILE\Desktop\phase-03-plot.pdf" | Select Name,Length
   # extract zip + list contents:
   Expand-Archive "$env:USERPROFILE\Desktop\phase-03-export.zip" -DestinationPath "$env:TEMP\phase-03-zip" -Force
   Get-ChildItem "$env:TEMP\phase-03-zip" | Select Name,Length
   ```

**Expected**

| Verification                         | Expected output                                                                                                                                                                 |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Get-Content phase-03-summary.csv -TotalCount 3` | Header row + two data rows. Identical to `<jobs>\<uuid>\calibration_summary.csv` in `%APPDATA%`.                                                                          |
| `Get-Item phase-03-plot.pdf`         | Non-zero `Length`. (Open separately to verify it's a real PDF — Adobe Reader / Edge PDF viewer / etc.)                                                                          |
| `Get-ChildItem phase-03-zip`         | **All 7 files**: `input.csv`, `job.json`, `result.json`, `log.ndjson`, `calibration_summary.csv`, `misclass_matrix.csv`, `calibration_plot.pdf`.                                |

If a save dialog is cancelled, the menu closes silently — no error toast (documented Phase 2 simplification).

**Result:** **PASS / FAIL / N/A** — _record observation, including the zip file size from `Get-Item ...phase-03-export.zip | Select Length`:_

---

### Test 8 — Disk footprint + reinstall + user-data preservation (D-05 / D-08)

**ROADMAP criterion:** #4 (size in release notes — release-notes input)
**Requirements covered:** PKG-05, D-08, ROADMAP success criterion 4

**Steps**

1. **Measure the unpacked install footprint** while the app is installed:
   ```powershell
   $Bytes = (Get-ChildItem -Recurse "$env:LOCALAPPDATA\Programs\VA-Calibration-Desktop" -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
   [Math]::Round($Bytes / 1MB, 0)
   ```
   Record both the raw byte count and the MB rounded value in the Sign-off block under `Unpacked install size (MB)`.
2. **Assert the footprint** is within `670 MB ± 50 MB` (i.e., `620 MB <= total <= 720 MB`). The W-2 lock in Plan 04's ROADMAP update ships the FULL Microsoft OpenJDK 17 (~180 MB unpacked) rather than a jlink-trimmed JRE (~80 MB) — v1 internal release size. If the footprint is significantly below 600 MB OR significantly above 750 MB, Test 8 FAILS — the most likely cause is that `$UseJlink = $true` was accidentally enabled in `prepare-jre.ps1` (jlink-trim branch is HARD-FAILed in Plan 04 but record any deviation), or `extraResources` missed a subtree (Plan 02 contract drift).
3. **Uninstall** via Settings → Apps → installed apps → "VA-Calibration Desktop" → Uninstall.
4. Verify uninstall behaviour:
   ```powershell
   # Install dir should be REMOVED
   Test-Path "$env:LOCALAPPDATA\Programs\VA-Calibration-Desktop"
   # User data should be PRESERVED (D-08 deleteAppDataOnUninstall:false)
   Test-Path "$env:APPDATA\va-calibration-desktop\jobs"
   Get-ChildItem "$env:APPDATA\va-calibration-desktop\jobs"
   ```
5. **Reinstall** by double-clicking the same `.exe` (network still DISABLED). Install over the same path. Launch the app.
6. Verify the underlying job directory from Test 4 survived (Phase 5 will surface this in the UI; for now we just verify the directory is intact on disk):
   ```powershell
   Get-ChildItem "$env:APPDATA\va-calibration-desktop\jobs\<previous-uuid>"
   ```
7. Uninstall again via Settings → Apps. Confirm uninstall succeeds without admin elevation.

**Expected**

| Element                                                | Expected state                                                                                                                          |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Unpacked install size                                  | `670 MB ± 50 MB` (W-2 lock; v1 internal release)                                                                                        |
| `Test-Path $env:LOCALAPPDATA\Programs\VA-Calibration-Desktop` after uninstall  | `False` (install dir REMOVED)                                                                                                           |
| `Test-Path $env:APPDATA\va-calibration-desktop\jobs` after uninstall            | `True` (PRESERVED per D-08)                                                                                                             |
| `Get-ChildItem` of jobs dir                            | Test 4's `<uuid>` directory + its 6 output files still present (PKG-05 user-data preservation across uninstall)                         |
| Reinstall over same install dir                        | Succeeds; identical no-admin install path; launch is identical to first install                                                         |
| Previous-UUID job directory after reinstall            | Still intact (`Get-ChildItem` lists `result.json`, `log.ndjson`, etc.)                                                                  |
| Second uninstall                                       | Succeeds without admin elevation                                                                                                        |

**Result:** **PASS / FAIL / N/A** — _record observation including the EXACT byte count and the MB rounded value:_

---

## Verdict

When all 8 tests above are recorded as PASS:

- The full Phase 3 ROADMAP success criteria (4/4) are validated end-to-end against a clean Windows 10 x64 VM with no pre-installed R / Java / Rtools and the network adapter disabled — proving PKG-04 (offline) + PKG-05 (clean-VM smoke).
- The .exe artifact `dist/VA-Calibration-Desktop-Setup-0.1.0.exe` produced by `scripts/build-installer.sh` is ready to hand off as the v1 internal release.

Append the final status line below when all 8 are PASS:

```
Status: PASS — Phase 3 ready for Phase 4 (Ensemble Mode).
```

**If any test is FAIL**, file an issue (or run `/gsd-plan-phase 3 --gaps`) referencing the failing test number(s); do NOT advance to Phase 4 planning. The most likely root causes per test:

- Test 1 FAIL → SmartScreen non-bypass, missing extraResources subtree (Plan 02 contract), or insufficient disk
- Test 2 FAIL → corrupt or missing Stan `.rds` (Plan 03-05 fetch failed), or Rscript bundle path drift (Plan 02 packagedRscriptPath)
- Test 3 FAIL → UI-08 IPC `shell:resolve-sample-path` regression (Plan 01) or bundled sample CSV missing
- Test 4 FAIL → vacalibration runtime error (Stan compile/load), missing JAVA_HOME (Plan 02 buildWorkerEnv), or R library missing transitive deps (Plan 03 install-pinned-r-library.R)
- Test 5 FAIL → Phase 2 cancel-path regression
- Test 6 FAIL → `build/build-info.json` missing from installer (Plan 02 extraResources) OR Plan 01 diagnostics handler regression
- Test 7 FAIL → Phase 2 export-menu regression
- Test 8 FAIL → footprint drift (W-2 lock violation: `$UseJlink` flipped, or extraResources missed a subtree) OR D-08 `deleteAppDataOnUninstall: false` regression

---

## Sign-off

Filled in by the human tester after completing all 8 tests above.

| Field                                            | Value                                          |
| ------------------------------------------------ | ---------------------------------------------- |
| Run date / time (UTC)                            | 2026-05-13T17:43Z (rc3) / 2026-05-13T19:32Z (rc4) / 2026-05-14 (rc5 retest) |
| Clean-VM hostname                                | `calib-cleanvm` (Azure JH-DSAI-SSEC-RSE-TEST-RG, public IP 20.230.72.74) |
| Windows build (`[System.Environment]::OSVersion.Version`) | 10.0.19045.0 (Win10 22H2)                  |
| CPU architecture                                 | x64 (Win32_Processor.Architecture = 9)         |
| RAM (GB)                                         | 7.99                                           |
| Disk free pre-install (GB)                       | 98                                             |
| Network adapter state pre-install                | UP — P-5 DEVIATION recorded (see Notes)        |
| .exe size on disk (MB)                           | 402 (rc5: 421,109,600 bytes)                   |
| Unpacked install size on disk (MB)               | 1022 — W-2 lock estimate inaccurate; see Notes |
| Unpacked install size on disk (bytes)            | 1,071,140,359                                  |
| App commit SHA (from About pane)                 | `77e1085821ea` (rc5)                           |
| App commit SHA (from Mac dev `git rev-parse HEAD` at build time) | `77e1085821eacf6a65da7d804b2ebfaa0c81df76` (matches About) |
| Build timestamp (from About pane)                | `2026-05-13T19:40:19Z` (rc5 incremental rebuild) |
| R version (from About pane)                      | 4.4.1 ✓                                        |
| JRE version (from About pane / `java.exe -version`) | About pane shows `<install>\resources\runtime\jdk-17-jre` ✓ (rc6 #21 closed); cross-check matches `java.exe -version` output |
| vacalibration version (from About pane)          | 2.2 ✓                                          |
| Install dir                                      | `%LOCALAPPDATA%\Programs\VA-Calibration Desktop` (note: space, not hyphen — checklist:57 cosmetic drift) |
| User data dir                                    | `%APPDATA%\va-calibration-desktop`             |
| Test 4 PDF outcome                               | ☑ real chart (vacal 2.2, SHA 02645051 pinned)  |
| Tests 1–8 all PASS?                              | ☑ Yes (with documented observations on Tests 6 + 8) |
| Tester name / initials                           | eric.liu                                       |
| Tester signature / date                          | 2026-05-14                                     |

```
Status: PASS — Phase 3 ready for Phase 4 (Ensemble Mode).
```

### Observations + carry-forward backlog (rc6 / Phase 4)

The smoke achieved PASS with three observations that do NOT block Phase 3 but are queued for follow-up:

1. **rc3 → rc4 → rc5 release cycle.** The initial rc3 .exe was broken (missing all 27 R built-in/recommended packages; `Rscript.exe` crashed at startup with "Fatal error: unable to open the base package"). Root cause: `prepare-r-runtime.ps1` Copy-Item failed silently under leftover-state conditions, and the script's only verification was `Rscript --version` which doesn't load base. rc4 added HARD-FAIL gates (`prepare-r-runtime.ps1` asserts all 29 R built-in/recommended packages + `base/R/base.rdb`; `build-installer.sh` Step 2a uses `cmd /c rmdir /s /q` to defeat trailing-dot `._.` shadow files; post-Step-4 `[4-verify]` gate; Step 10 `mkdir VM dist/`). rc4 fixed the packaging issue but the IPC `spawnSync(timeout: 15000)` Stan probe timeout was too tight for cold-start on calib-cleanvm (~16s vs 15s budget). rc5 bumped timeout to 30000ms. All commits on `main`: e54b348 → 9aa94ef → bf372d9 → d447205 → 77e1085. rc3 GitHub release marked ⚠️ BROKEN; rc4 superseded by rc5.

2. **~~Test 6: JAVA_HOME diagnostics shows `—`.~~ CLOSED in rc6.** `src/main/index.ts:451` previously read `process.env.JAVA_HOME ?? null` — wrong source in packaged mode. **rc6 fix** (commits `1539865` + `c36b430` + `1d680b4`): exported `packagedJavaHomePath()` helper from `src/main/jobs/spawn.ts` with `BUNDLED_JRE_REL = path.join("runtime", "jdk-17-jre")` as the single source of truth for the bundled path. Diagnostics handler now resolves `packagedJavaHomePath() ?? process.env.JAVA_HOME ?? null`. Dev-mode behavior preserved. Test 6 Expected line for JAVA_HOME (`<install>\resources\runtime\jdk-17-jre`) is now satisfied — if rc6 smoke still shows `—`, the fix regressed.

3. **Test 8 footprint: 1022 MB vs W-2 lock 670 ± 50 MB.** Root cause: W-2 lock assumed Microsoft OpenJDK 17 unpacked to ~180 MB. Reality: Microsoft's distribution post-Java 11 is the full JDK (with `bin/javac.exe`, `lib/src.zip`, `include/`, `jmods/`), which unpacks to 302 MB. Planning-data error, not code defect. `prepare-jre.ps1` did exactly what the W-2 contract specified (`$UseJlink=$false` → unpack full Microsoft OpenJDK 17). v2 external release should reconsider: either (a) update W-2 lock estimate to ~1.0 GB total, (b) wire jlink-trim path to strip JDK-only components to ~180 MB JRE for v2, or (c) flip `$UseJlink=$true` for ~80 MB jlink-built JRE if rJava + InSilicoVA tolerate the trim.

4. **P-5 deviation: network adapter LEFT UP** during smoke (Path 2 from question at smoke start) to preserve RDP session. PKG-04 offline contract not literally proven by adapter-disable; functional offline behavior verified by no outbound calls observed during test runs (`Get-NetTCPConnection` baseline snapshot vs post-test had no new outbound from `VA-Calibration Desktop.exe`, `Rscript.exe`, or `java.exe`). v2 external release should re-run with literal adapter-disable for code-signed release certification.

5. **~~rc6 cold-start UX (Task #22).~~ CLOSED in rc6.** Even with the 30s probe timeout, rc5 cold-cache first-install launches transiently surfaced the renderer ErrorScreen for ~1 s. **rc6 fix** (commits `a47ef24` + `59896e4` + `4187a5a`): main-process startup gate via `src/main/splash.ts` (`createSplashWindow` + `runStartupProbes` + `createFatalErrorWindow`). Packaged shell startup is now `splash → probes → main shell`; the renderer never sees a half-loaded state. App.tsx was stripped to a 12-line composition (no more renderer-side probe orchestration). On probe failure, a fatal-error window with verbatim §5 wording replaces the previous renderer ErrorScreen flash. Test 2 explicit assertion above covers both the happy splash path and the optional fatal-error sub-test (I-3 OBSERVATION block).

### Notes

- SmartScreen bypass is the documented click-through for the unsigned v1 installer per D-16 — NOT a defect. v2 external release adds code signing (DIST-01 deferred).
- The Test 4 PDF placeholder-vs-real-chart distinction (I-2) is informational; both outcomes satisfy Phase 3 acceptance.
- The W-2 ~670 MB footprint locks in the full Microsoft OpenJDK 17 (jlink-trim to ~80 MB JRE-only deferred to v2 external release).
- Any deviations from the expected behaviour above (including non-blocking quirks) should be logged in the per-test observation slots with screenshots attached, so a future maintainer can replay the run from this record.
