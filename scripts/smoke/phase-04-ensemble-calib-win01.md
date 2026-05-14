# Phase 4 — Ensemble Mode calib-win01 Worker-CLI Smoke

Manual smoke test for **Phase 04 — Ensemble Mode** on the `calib-win01` Windows build VM.
Each test invokes `worker/run_job.R` directly via `Rscript` (no Electron UI) to verify that
the R + Stan + `vacalibration` ensemble pipeline produces the correct output contract for
2-algorithm and 3-algorithm jobs. The Phase 1 single-algorithm regression is also included.

> **Who runs this:** a developer on the `calib-win01` Azure VM (the Phase 1/2/3 build host)
> after ssh-ing in. `R 4.4.1` + the private `vacalibration`/`rstan` package library is already
> installed at `C:/Users/azureuser/AppData/Local/R/win-library/4.4/`.
>
> **No Electron UI required.** All steps use `Rscript` from PowerShell or CMD.
>
> **ROADMAP Phase 4 success criteria covered (worker side):**
> 1. Two- and three-algorithm ensemble runs complete end-to-end on `calib-win01` (Tests 2 + 3).
> 2. `result.json` has `ensemble: true`, algorithm array, per-algorithm rows, and populated
>    `per_algorithm` block (Tests 2 + 3).
> 3. ndjson log carries per-algorithm cause-mapping events and a single MCMC trail (Test 4).
> 4. Missing-matrix guard fires without silent fallback (Test 5).
>
> **Note on Stan compile time:** If the `.rds` files are absent or stale, Test 2 (first
> `vacalibration` run) will compile the Stan models — this takes approximately 5 minutes on
> `calib-win01`. This is expected per CONTEXT.md D-20 (the same `.rds` files bundled in Phase 3
> serve the ensemble case). If you observe Stan compilation, mark Test 2 as
> `EXTENDED RUNTIME` under OPEN ITEMS but still record it as PASS if exit code 0 is returned.

---

## Operator

| Field | Value |
|-------|-------|
| Operator | ___________________ |
| Date | ___________________ |
| calib-win01 R version (`Rscript --version`) | ___________________ |
| vacalibration version (`Rscript -e 'packageVersion("vacalibration")'`) | ___________________ |
| Stan `.rds` files present (`seqcalib.rds` + `seqcalib_mmat.rds`) | ___________________ |
| git commit under test (`git rev-parse HEAD`) | ___________________ |

---

## Pre-flight

Run these on `calib-win01` before Test 1. If any fail, resolve before proceeding.

| # | Command / action | Expected |
|---|-----------------|----------|
| P-1 | `ssh azureuser@<calib-win01-ip>` | Session opens successfully. |
| P-2 | `cd C:/Users/azureuser/calibrationDesktop` then `git pull origin main` | Pulls the latest commits including the Phase 4 worker changes. Exit code 0. |
| P-3 | Check Stan `.rds` files: `Test-Path C:/Users/azureuser/AppData/Local/R/win-library/4.4/vacalibration/stan/seqcalib.rds` and same for `seqcalib_mmat.rds` | Both return `True`. If `False`, the Phase 3 Stan compile artifacts are missing — re-run the Phase 1 bootstrap sequence before proceeding. |
| P-4 | Confirm sample CSVs: `Test-Path resources/samples/sample_eava_neonate.csv`, `sample_insilicova_neonate.csv`, `sample_interva_neonate.csv` | All three return `True`. |
| P-5 | Confirm ensemble fixture files: `Test-Path resources/samples/sample-jobs/sample-job-ensemble-2.json` and `sample-job-ensemble-3.json` | Both return `True`. |
| P-6 | `Rscript -e 'library(vacalibration); library(rstan); cat("OK\n")'` | Exits 0, prints `OK`. |
| P-7 | `New-Item -ItemType Directory -Force -Path tmp` | Creates (or confirms existence of) the `tmp/` working directory for smoke outputs. |

---

### Test 1 — Phase 1 regression: single-algorithm EAVA run

**ROADMAP criterion:** Phase 1 regression — proves single-mode pipeline unchanged after Phase 4 ensemble additions.
**Requirements covered:** WORK-05 (non-regression)

**Goal:** Verify that the Phase 1 EAVA single-algorithm job still exits 0 and produces the
same 6 Phase 2 contract files. The single-mode branch in `worker/run_job.R` must be
byte-identical to Phase 1 behavior.

**Steps**

1. From `C:/Users/azureuser/calibrationDesktop`, run:
   ```powershell
   Rscript worker/run_job.R --job resources/samples/sample-jobs/eava-neonate-mozambique.json --out tmp/smoke-04-single-eava/
   ```
2. Wait for completion (exit code should be 0; ~2–3 minutes with pre-compiled `.rds`).
3. Verify exit code:
   ```powershell
   echo "Exit code: $LASTEXITCODE"
   ```
4. Verify all 6 Phase 2 output files exist in `tmp/smoke-04-single-eava/`:
   ```powershell
   Get-ChildItem tmp/smoke-04-single-eava/ | Select-Object Name
   ```
5. Verify `ensemble` field in `result.json` is `false`:
   ```powershell
   python -c "import json; d=json.load(open('tmp/smoke-04-single-eava/result.json')); print('ensemble:', d['ensemble'])"
   ```
   (Use `python3` if `python` is unavailable; or use PowerShell JSON: `(Get-Content tmp/smoke-04-single-eava/result.json | ConvertFrom-Json).ensemble`)

**Expected**

| Check | Expected output |
|-------|-----------------|
| Exit code | `0` |
| Files in `tmp/smoke-04-single-eava/` | `result.json`, `calibration_summary.csv`, `misclass_matrix.csv`, `calibration_plot.pdf`, `log.ndjson`, `job.json` (6 files; the single-mode output naming is unchanged — no per-algo suffix) |
| `result.json` `ensemble` field | `false` |

**Result:** **PASS / FAIL / N/A** — _record observation (include exit code + file list):_

---

### Test 2 — 2-algorithm ensemble run (sample-job-ensemble-2.json)

**ROADMAP criterion:** Phase 4 success criteria 1 + 2 (2-algo run completes; `result.json` contract correct).
**Requirements covered:** WORK-05

**Goal:** Run the canonical 2-algorithm ensemble fixture and verify the output file set and
`result.json` shape.

**Steps**

1. From `C:/Users/azureuser/calibrationDesktop`, run:
   ```powershell
   Rscript worker/run_job.R --job resources/samples/sample-jobs/sample-job-ensemble-2.json --out tmp/smoke-04-ens-2/
   ```
   The fixture exercises EAVA + InSilicoVA, neonate, Mozambique, `prior` missmat,
   nMCMC=2000, nBurn=1000, nThin=1 (CI fast settings from CONTEXT.md D-19).
   
   > **Stan compile note:** If the `.rds` is absent, this first run will compile Stan models
   > (~5 min). Observe the compile and note it under OPEN ITEMS as EXTENDED RUNTIME — still PASS.

2. Verify exit code:
   ```powershell
   echo "Exit code: $LASTEXITCODE"
   ```
3. Verify output files in `tmp/smoke-04-ens-2/` — should be exactly 7 files:
   ```powershell
   Get-ChildItem tmp/smoke-04-ens-2/ | Select-Object Name, Length
   ```
4. Inspect `result.json`:
   ```powershell
   $r = Get-Content tmp/smoke-04-ens-2/result.json | ConvertFrom-Json
   Write-Host "ensemble:"              $r.ensemble
   Write-Host "algorithm:"             ($r.algorithm -join ", ")
   Write-Host "per_algorithm keys:"    ($r.per_algorithm.PSObject.Properties.Name -join ", ")
   Write-Host "misclass_matrix keys:"  ($r.misclassification_matrix.PSObject.Properties.Name -join ", ")
   Write-Host "files keys:"            ($r.files.PSObject.Properties.Name -join ", ")
   ```

**Expected**

| Check | Expected output |
|-------|-----------------|
| Exit code | `0` |
| Files in `tmp/smoke-04-ens-2/` | 7 files: `result.json`, `calibration_summary.csv`, `misclass_matrix_eava.csv`, `misclass_matrix_insilicova.csv`, `calibration_plot.pdf`, `log.ndjson`, `job.json` |
| `result.json` `ensemble` | `True` |
| `result.json` `algorithm` | `eava, insilicova` (alphabetically sorted array, both lowercase) |
| `per_algorithm` key count | 2 keys: `eava`, `insilicova` |
| `misclassification_matrix` key count | 2 keys: `eava`, `insilicova` |
| `files` keys | At minimum: `summary`, `plot`, `misclass_eava`, `misclass_insilicova` |

**Result:** **PASS / FAIL / N/A** — _record observation (include full file list + key output of `result.json` inspection; note if Stan compile was observed):_

---

### Test 3 — 3-algorithm ensemble run (sample-job-ensemble-3.json)

**ROADMAP criterion:** Phase 4 success criteria 1 + 2 (3-algo run completes; full result.json contract correct).
**Requirements covered:** WORK-05

**Goal:** Run the canonical 3-algorithm ensemble fixture and verify the output file set extends
to 8 files and `result.json` reflects all three algorithms.

**Steps**

1. From `C:/Users/azureuser/calibrationDesktop`, run:
   ```powershell
   Rscript worker/run_job.R --job resources/samples/sample-jobs/sample-job-ensemble-3.json --out tmp/smoke-04-ens-3/
   ```
   The fixture exercises EAVA + InSilicoVA + InterVA, neonate, Mozambique, `prior` missmat,
   nMCMC=2000, nBurn=1000, nThin=1.

2. Verify exit code:
   ```powershell
   echo "Exit code: $LASTEXITCODE"
   ```
3. Verify output files — should be exactly 8 files:
   ```powershell
   Get-ChildItem tmp/smoke-04-ens-3/ | Select-Object Name, Length
   ```
4. Inspect `result.json`:
   ```powershell
   $r = Get-Content tmp/smoke-04-ens-3/result.json | ConvertFrom-Json
   Write-Host "ensemble:"              $r.ensemble
   Write-Host "algorithm:"             ($r.algorithm -join ", ")
   Write-Host "per_algorithm keys:"    ($r.per_algorithm.PSObject.Properties.Name -join ", ")
   Write-Host "misclass_matrix keys:"  ($r.misclassification_matrix.PSObject.Properties.Name -join ", ")
   Write-Host "files keys:"            ($r.files.PSObject.Properties.Name -join ", ")
   Write-Host "cause_order length:"    $r.cause_order.Length
   ```
5. Verify `misclass_matrix_interva.csv` exists and is non-trivial:
   ```powershell
   Get-Item tmp/smoke-04-ens-3/misclass_matrix_interva.csv | Select-Object Name, Length
   ```

**Expected**

| Check | Expected output |
|-------|-----------------|
| Exit code | `0` |
| Files in `tmp/smoke-04-ens-3/` | 8 files: `result.json`, `calibration_summary.csv`, `misclass_matrix_eava.csv`, `misclass_matrix_insilicova.csv`, `misclass_matrix_interva.csv`, `calibration_plot.pdf`, `log.ndjson`, `job.json` |
| `result.json` `ensemble` | `True` |
| `result.json` `algorithm` | `eava, insilicova, interva` (alphabetically sorted, all lowercase) |
| `per_algorithm` key count | 3 keys: `eava`, `insilicova`, `interva` |
| `misclassification_matrix` key count | 3 keys: `eava`, `insilicova`, `interva` |
| `files` keys | At minimum: `summary`, `plot`, `misclass_eava`, `misclass_insilicova`, `misclass_interva` |
| `misclass_matrix_interva.csv` size | Length > 200 bytes |
| `cause_order` | Non-empty array |

**Result:** **PASS / FAIL / N/A** — _record observation (include full file list + key fields from `result.json`):_

---

### Test 4 — ndjson log inspection (ensemble per-algorithm events + single MCMC trail)

**ROADMAP criterion:** Phase 4 success criterion — ensemble ndjson contract (CONTEXT.md D-09 + D-10).
**Requirements covered:** WORK-05

**Goal:** Verify the ndjson log from the 3-algorithm run (Test 3) contains:
(a) per-algorithm cause-mapping events with `algorithm` field set to each of the three algorithms;
(b) exactly ONE MCMC trail with no per-algorithm breakdown; and (c) a terminal `done` event.

**Steps**

1. Inspect `tmp/smoke-04-ens-3/log.ndjson` (output from Test 3):
   ```powershell
   Get-Content tmp/smoke-04-ens-3/log.ndjson
   ```
2. Count distinct cause-mapping events with an `algorithm` field:
   ```powershell
   Get-Content tmp/smoke-04-ens-3/log.ndjson |
     ForEach-Object { try { $_ | ConvertFrom-Json } catch {} } |
     Where-Object { $_.phase -eq "cause-mapping" -and $_.algorithm -ne $null } |
     Select-Object algorithm, message |
     Format-Table -AutoSize
   ```
   Verify at least one entry each for `eava`, `insilicova`, and `interva`.
3. Verify there are NO `vacalibration`-phase progress events that carry an `algorithm` field
   (the MCMC bar is a single un-keyed progress bar — CONTEXT.md D-10):
   ```powershell
   Get-Content tmp/smoke-04-ens-3/log.ndjson |
     ForEach-Object { try { $_ | ConvertFrom-Json } catch {} } |
     Where-Object { $_.phase -eq "vacalibration" -and $_.algorithm -ne $null } |
     Measure-Object | Select-Object Count
   ```
   Expected: Count = 0.
4. Verify a terminal `done` event exists at the end of the log:
   ```powershell
   (Get-Content tmp/smoke-04-ens-3/log.ndjson)[-1] | ConvertFrom-Json | Select-Object phase, type
   ```
   Expected: `phase = "done"`.

**Expected**

| Check | Expected output |
|-------|-----------------|
| Cause-mapping events with `algorithm = "eava"` | At least 1 event |
| Cause-mapping events with `algorithm = "insilicova"` | At least 1 event |
| Cause-mapping events with `algorithm = "interva"` | At least 1 event |
| `vacalibration`-phase events with `algorithm` field | Count = 0 (single MCMC call — no per-algo MCMC events) |
| Last event `phase` | `"done"` |

**Result:** **PASS / FAIL / N/A** — _record observation (paste the per-algorithm cause-mapping table and the last-event output):_

---

### Test 5 — Missing matrix guard (no silent fallback)

**ROADMAP criterion:** DESIGN.md §5 + CONTEXT.md D-17 — "no silent fallback" contract (WORK-11).
**Requirements covered:** WORK-05, WORK-11

**Goal:** Verify that when an ensemble job requests a country / algorithm / age-group combination
for which no misclassification matrix exists, the worker exits with code 1 and emits a
structured error event — and does NOT produce a `result.json` file.

**Steps**

1. Make a copy of the 2-algorithm fixture and change the `country` to a combination known to
   have no EAVA neonate matrix (e.g., `"Bangladesh"` — this combination was confirmed absent in
   the Phase 1 calib-win01 bootstrap log):
   ```powershell
   Copy-Item resources/samples/sample-jobs/sample-job-ensemble-2.json tmp/bad-ensemble.json
   # Edit the country field:
   (Get-Content tmp/bad-ensemble.json) -replace '"Mozambique"', '"Bangladesh"' |
     Set-Content tmp/bad-ensemble.json
   # Set a distinct output directory:
   (Get-Content tmp/bad-ensemble.json) -replace '"output_dir":.*', '"output_dir": "C:/Users/azureuser/calibrationDesktop/tmp/smoke-04-ens-bad/"' |
     Set-Content tmp/bad-ensemble.json
   Get-Content tmp/bad-ensemble.json
   ```
2. Run the job:
   ```powershell
   Rscript worker/run_job.R --job tmp/bad-ensemble.json --out tmp/smoke-04-ens-bad/
   echo "Exit code: $LASTEXITCODE"
   ```
3. Verify exit code is `1`.
4. Verify no `result.json` was written (worker stopped before output):
   ```powershell
   Test-Path tmp/smoke-04-ens-bad/result.json
   ```
   Expected: `False`.
5. Inspect the `log.ndjson` for the error event:
   ```powershell
   Get-Content tmp/smoke-04-ens-bad/log.ndjson |
     ForEach-Object { try { $_ | ConvertFrom-Json } catch {} } |
     Where-Object { $_.type -eq "error" } |
     Select-Object type, message, algorithm |
     Format-List
   ```
   Verify:
   - At least one error event is present.
   - The `algorithm` field on the error event identifies which algorithm triggered the failure.
   - The `message` field contains the missing-matrix error wording (DESIGN.md §5 frozen wording).

**Expected**

| Check | Expected output |
|-------|-----------------|
| Exit code | `1` |
| `tmp/smoke-04-ens-bad/result.json` exists | `False` (no result written on failure) |
| Error event in `log.ndjson` | At least 1 event with `type = "error"` |
| Error event `algorithm` field | Set to the failing algorithm (e.g., `"eava"` if EAVA matrix is missing for Bangladesh neonate) |
| Error event `message` content | Contains the missing-matrix frozen wording from DESIGN.md §5 (e.g., references the algorithm, age group, country combination) |

> **Alternate country:** If `"Bangladesh"` happens to have an EAVA neonate matrix in the bundled
> data, try `"Australia"` or another country not in the vacalibration misclassification matrix
> dataset. Check the Phase 1 bootstrap log for confirmed absent combinations. Mark the actual
> country used in the observation slot.

**Result:** **PASS / FAIL / N/A** — _record observation (include exit code, whether result.json was absent, and the error event message text):_

---

### Test 6 — calibration_summary.csv ensemble row structure

**ROADMAP criterion:** Phase 4 success criterion 2 (result file structure — per-algo + ensemble rows).
**Requirements covered:** WORK-05

**Goal:** Verify `calibration_summary.csv` from the 3-algorithm run (Test 3) has the correct
`algorithm` column and the correct row ordering: ensemble rows first, then per-algorithm rows in
alphabetical order.

**Steps**

1. Inspect the first 25 rows of `tmp/smoke-04-ens-3/calibration_summary.csv`:
   ```powershell
   Get-Content tmp/smoke-04-ens-3/calibration_summary.csv | Select-Object -First 25
   ```
2. Verify the column headers:
   - First column: `algorithm`
   - Remaining columns include: `cause`, `uncalibrated`, `calibrated_mean`, `calibrated_lower`,
     `calibrated_upper` (5 additional columns after `algorithm`).
3. Verify the row ordering:
   - The first N rows (one per cause) have `algorithm = "ensemble"` (overall calibrated values).
   - After the ensemble rows: rows with `algorithm = "eava"` (alphabetically first).
   - Then: `algorithm = "insilicova"`.
   - Then: `algorithm = "interva"`.
4. Count total rows to verify the formula `(N_algos + 1) × N_causes`:
   ```powershell
   $rows = Import-Csv tmp/smoke-04-ens-3/calibration_summary.csv
   Write-Host "Total data rows:"     $rows.Count
   Write-Host "Ensemble rows:"       ($rows | Where-Object { $_.algorithm -eq "ensemble" }).Count
   Write-Host "EAVA rows:"           ($rows | Where-Object { $_.algorithm -eq "eava" }).Count
   Write-Host "InSilicoVA rows:"     ($rows | Where-Object { $_.algorithm -eq "insilicova" }).Count
   Write-Host "InterVA rows:"        ($rows | Where-Object { $_.algorithm -eq "interva" }).Count
   ```
   Expected: each per-algo row count equals the ensemble row count (all = N_causes, the number
   of broad causes); total = (3 + 1) × N_causes.

**Expected**

| Check | Expected output |
|-------|-----------------|
| First column header | `algorithm` |
| Additional column headers | `cause`, `uncalibrated`, `calibrated_mean`, `calibrated_lower`, `calibrated_upper` |
| Ensemble rows present | Yes — rows with `algorithm = "ensemble"` (one per broad cause) |
| Per-algo rows present | Yes — rows with `algorithm = "eava"`, `"insilicova"`, `"interva"` each |
| Row counts equal | All four groups (ensemble, eava, insilicova, interva) have the same row count (N_causes) |
| Total row count | `(3 + 1) × N_causes` where N_causes is the number of broad causes for neonate Mozambique |
| Row ordering | Ensemble rows first, then eava → insilicova → interva (alphabetical) |

**Result:** **PASS / FAIL / N/A** — _record observation (paste the row counts and the first 5 rows of `calibration_summary.csv`):_

---

## Verdict

When all 6 tests above are recorded as PASS:

- The Phase 4 R + Stan + `vacalibration` ensemble pipeline is confirmed working on `calib-win01`
  for both 2-algorithm and 3-algorithm runs.
- Combined with the macOS E2E smoke (PASS on `phase-04-ensemble-macos.md`), Phase 4 (WORK-05 +
  UI-06) is fully signed off.

Append the final status line below when all 6 are PASS:

```
Status: CALIB-WIN01-PASS — Phase 4 worker-CLI ensemble smoke complete.
```

**If any test is FAIL**, investigate and file an issue before advancing. Most likely root causes per test:

- Test 1 FAIL → Phase 4 changes broke the single-mode router branch in `worker/run_job.R`
- Test 2 FAIL → `sample-job-ensemble-2.json` fixture path mismatch, or ensemble pipeline error; check `log.ndjson` for the error event
- Test 3 FAIL → Same as Test 2 for 3-algo; check if `misclass_matrix_interva.csv` was written
- Test 4 FAIL → `algorithm` field missing on cause-mapping events (CONTEXT.md D-09); or MCMC events incorrectly carry `algorithm` field (CONTEXT.md D-10 violation)
- Test 5 FAIL → Worker did not exit 1 on missing matrix (silent fallback regression — WORK-11 critical); or `result.json` was written despite failure
- Test 6 FAIL → `calibration_summary.csv` missing `algorithm` column or rows out of order

---

## Sign-off

Filled in by the human tester after completing all 6 tests above.

| Field | Value |
|-------|-------|
| Operator name | __________ |
| Run date / time (UTC) | __________ |
| calib-win01 hostname | __________ |
| Windows version | __________ |
| R version | __________ |
| vacalibration version | __________ |
| App commit SHA under test | __________ |
| MCMC settings used (Tests 2 + 3) | nMCMC = 2000, nBurn = 1000, nThin = 1 |
| Observed runtime — Test 2 (2-algo, approx.) | __________ |
| Observed runtime — Test 3 (3-algo, approx.) | __________ |
| Phase 4 calib-win01 PASS/FAIL | __________ |

| Test | Result |
|------|--------|
| Test 1 | ___ |
| Test 2 | ___ |
| Test 3 | ___ |
| Test 4 | ___ |
| Test 5 | ___ |
| Test 6 | ___ |

```
Status: ___________________________
```

### OPEN ITEMS

Observations that do not block PASS (record here; address in follow-up issues):

- ___
