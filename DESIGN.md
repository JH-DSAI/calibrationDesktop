# VA-Calibration Windows Desktop Application — Design Document

## 1. Project Overview

### 1.1 Background

[vacalibration](https://github.com/sandy-pramanik/vacalibration) is an R/Stan package for Bayesian calibration of cause-specific mortality fractions (CSMF) produced by computer-coded verbal autopsy (CCVA) algorithms. Its core functionality, based on misclassification matrices, calibrates raw output from the EAVA, InSilicoVA, and InterVA algorithms, and supports multi-algorithm ensemble calibration.

Currently this package is only usable from the R command line. This project builds a **standalone Windows desktop application** (distributed as an `.exe` installer) that lets public health researchers complete the full VA calibration workflow without writing any R code.

### 1.2 Product Scope

**In scope:**

- Windows 10+ desktop application, distributed as an `.exe` installer
- Fully offline after installation, no remote API calls
- Single-user local job execution
- CSV upload (CCVA algorithm output)
- Single-algorithm calibration (Calibration Only)
- Multi-algorithm ensemble calibration (Ensemble, `vacalibration(..., ensemble=TRUE)`)
- Local job history, logs, result browsing, file export
- Bundled R runtime, R packages, and precompiled Stan models

**Out of scope:**

- Web server, database, containerized deployment
- Full openVA pipeline (WHO2016 → CCVA → vacalibration)
- Multi-user permissions, login authentication
- Online runtime package installation
- Auto-updates (v1)

---

## 2. Technical Architecture

### 2.1 Architectural Approach

Uses an **Electron + React + R sidecar** architecture:

```text
Windows user
  -> Electron main process
  -> React renderer UI
  -> local job manager
  -> bundled Rscript.exe
  -> R pipeline library
  -> local job workspace
  -> CSV, JSON, PDF outputs
```

**Rationale**: The scientific pipeline is already in R. Electron provides the shortest path to a Windows `.exe`, while also allowing the bundled `Rscript.exe` to be invoked as a local sidecar process.

### 2.2 Technology Stack

| Layer | Technology | Rationale |
|-------|------------|-----------|
| **Desktop framework** | Electron 30+ | Mature, reusable React patterns, mature Windows installer support |
| **UI rendering** | React 18 + TypeScript | Reference project already uses React code and UI patterns |
| **R engine** | Bundled R 4.3+ (Rscript.exe) | Scientific pipeline is already in R, zero rewrite cost |
| **R packages** | rstan, vacalibration, jsonlite, readr | Reuse existing scientific computing capability |
| **Packaging tool** | Electron Builder (NSIS) | Mature Windows `.exe` installer |
| **Process communication** | JSON file + ndjson logs | Decouples UI from R process, supports streaming progress display |

### 2.3 Alternatives Considered

| Option | Pros | Cons | Conclusion |
|--------|------|------|------------|
| **Electron + React + R sidecar** | Reuse dashboard frontend patterns, direct R pipeline invocation, mature packaging | Chromium increases bundle size | ✅ **Recommended** |
| Tauri + React + R sidecar | Smaller bundle size | Adds Rust build complexity | Future consideration |

---

## 3. Core Feature Design

### 3.1 Module Overview

```
VA-Calibration Desktop
├── M1: Data Import and Preprocessing
│   ├── M1.1: Calibration mode — CSV data import (single algorithm)
│   ├── M1.2: Ensemble mode — Multi-algorithm CSV import
│   ├── M1.3: Cause mapping (automatic mapping + user confirmation)
│   └── M1.4: Data validation and preprocessing
│
├── M2: Calibration Configuration
│   ├── M2.1: Workflow selection (single algorithm / ensemble)
│   ├── M2.2: Algorithm selection (EAVA / InSilicoVA / InterVA)
│   ├── M2.3: Age group and country selection
│   ├── M2.4: Misclassification matrix type selection (prior / fixed)
│   └── M2.5: MCMC parameter configuration (nMCMC / nBurn / nThin)
│
├── M3: Calibration Execution
│   ├── M3.1: R worker process startup with streaming progress display
│   ├── M3.2: Background asynchronous execution + cancellation support
│   └── M3.3: Error handling and user-friendly messages
│
├── M4: Result Viewing and Export
│   ├── M4.1: Before/after CSMF comparison (bar chart + table)
│   ├── M4.2: Misclassification matrix display (table + PDF chart)
│   ├── M4.3: Ensemble mode — Overall + per-algorithm breakdown view
│   ├── M4.4: Result export (CSV / PDF / full job directory)
│   └── M4.5: Credible intervals and posterior distribution display
│
├── M5: Job Management
│   ├── M5.1: Local job history list
│   ├── M5.2: Job detail view / reopen / delete
│   └── M5.3: Job directory structure management
│
└── M6: System Settings
    ├── M6.1: R runtime status / package version display
    ├── M6.2: Job data retention path
    └── M6.3: Diagnostic information export
```

### 3.2 Calibration Modes

The application has one workflow (calibration) with two modes:

#### Mode 1: Single-Algorithm Calibration

**Input**: One CSV file for a single algorithm
- Required columns: `ID` and `cause` (or `cause1`)
- Each row = one death case
- Algorithm selection: EAVA, InSilicoVA, or InterVA (choose one)

**Processing**:
1. Read CSV, normalize `cause1` to `cause`
2. Clean causes and safe broad mapping
3. Pass matrix to `vacalibration()`
4. Extract primary calibrated results

#### Mode 2: Ensemble Calibration

**Input**: Multiple CSV files (one per algorithm)
- Each file required columns: `ID` and `cause` (or `cause1`)
- Must select **multiple** algorithms: at least two of {EAVA, InSilicoVA, InterVA}
- Can include up to 3 algorithms

**Processing**:
1. Build broad cause matrix per algorithm
2. Pass named list to `vacalibration(..., ensemble=TRUE)`
3. Extract ensemble calibration results + per-algorithm breakdown
4. Display overall CSMF + individual algorithm CSMFs

**Note**: Ensemble is built into the `vacalibration` package (not the openVA full pipeline). The `ensemble=TRUE` parameter triggers integrated calibration across all selected algorithms.

### 3.3 Data Import Module

#### 3.3.1 Input Format

**CSV format (CCVA algorithm output)**
```csv
ID,cause
D001,pneumonia
D002,sepsis
D003,prematurity
...
```

#### 3.3.2 Validation Rules

| Check | Rule | Error Handling |
|-------|------|----------------|
| Required column | Must have `ID` column | "CSV must contain an ID column." |
| Cause column | Must have `cause` or `cause1` | "Calibration input must contain a cause or cause1 column." |
| Empty value check | No empty IDs | Flag invalid rows, aggregate all errors and return at once |

**Validation behavior contract**: The CSV validator MUST aggregate all errors and return them at once; it must NOT fail fast. Whether implemented in the R worker (M002) or the Electron form (M003), both must adhere to this contract. All user-facing error messages must be in English.

#### 3.3.3 Sample Data

The application should bundle the following sample CSV files. Users can import them with one click at first launch for testing, or download them:

| File | Algorithm | Age Group | Records |
|------|-----------|-----------|---------|
| `sample_eava_neonate.csv` | EAVA | Neonate (0-27d) | 1190 |
| `sample_insilicova_neonate.csv` | InSilicoVA | Neonate (0-27d) | 1190 |
| `sample_interva_neonate.csv` | InterVA | Neonate (0-27d) | 1190 |

**Format**: Two columns `ID, cause`. Cause names differ across algorithms (the R worker automatically maps them to CHAMPS broad causes).

**Example data rows:**
```csv
"ID","cause"
12127,"Pneumonia"
5527,"Unspecified"
7580,"Sepsis"
11224,"Intrapartum"
```

### 3.4 Calibration Configuration Module

#### 3.4.1 Scientific Parameters

| UI Field | R Value | Description |
|----------|---------|-------------|
| Algorithm | `interva`, `insilicova`, `eava` | UI labels are uppercase; worker normalizes to lowercase |
| Age group | `neonate`, `child` | Neonate = 0-27 days; Child = 1-59 months |
| Country | `Bangladesh`, `Ethiopia`, `Kenya`, `Mali`, `Mozambique`, `Sierra Leone`, `South Africa`, `other` | Countries covered by the built-in misclassification matrices |
| Misclassification uncertainty propagation | `missmat_type = "prior"` | Recommended; propagates uncertainty |
| Fixed misclassification matrix | `missmat_type = "fixed"` | Does not propagate uncertainty |
| MCMC iterations | `nMCMC`, default `5000` | Same default as the reference dashboard |
| Burn-in | `nBurn`, default `2000` | Must validate `nBurn < nMCMC` |
| Thinning | `nThin`, default `1` | Must validate `nThin >= 1` |

#### 3.4.2 Built-in Misclassification Matrices

A total of **48 matrices** (3 algorithms × 2 age groups × 8 region groups), from Pramanik et al. (2025):

| Algorithm | Age Group | Country Coverage |
|-----------|-----------|------------------|
| EAVA | Neonate (0-27d) | Bangladesh, Ethiopia, Kenya, Mali, Mozambique, Sierra Leone, South Africa, other |
| EAVA | Child (1-59m) | Same as above |
| InSilicoVA | Neonate / Child | Same as above |
| InterVA | Neonate / Child | Same as above |

### 3.5 Cause Mapping Contract

The R worker must preserve the mapping behavior from the reference dashboard, because it handles real-data edge cases not covered by the package defaults.

**Mapping rules:**

1. If the CSV uses `cause1`, rename to `cause`
2. Before calling `vacalibration::cause_map()`, convert `Undetermined` to `other`
3. If unique causes are already broad causes, skip `cause_map()` and build the one-hot broad matrix directly
4. When calling `cause_map()`, add a temporary dummy row for each required broad category and remove them after the call — this avoids failures when input does not contain all broad categories
5. Preserve the display mapping from broad causes back to the user's original cause names
6. Preserve cause ordering based on first occurrence in user input; missing broad causes are appended at the end

**Standard broad causes:**

| Age Group | Broad Causes |
|-----------|--------------|
| `neonate` | `congenital_malformation`, `pneumonia`, `sepsis_meningitis_inf`, `ipre`, `other`, `prematurity` |
| `child` | `malaria`, `pneumonia`, `diarrhea`, `severe_malnutrition`, `hiv`, `injury`, `other`, `other_infections`, `nn_causes` |

### 3.6 Calibration Execution

#### 3.6.1 Worker Process Model

```powershell
# Launch R worker process
Rscript.exe worker\run_job.R --job C:\path\job.json --out C:\path\job-output
```

**R worker behavior:**
- Accepts one job JSON file and one output directory
- Runs `vacalibration` calibration
- Writes deterministic output files
- Emits ndjson progress events via stdout
- Exits with a stable exit code on completion

**Progress event format:**
```json
{"type":"progress","phase":"data-prep","message":"Reading CSV...","timestamp":"2026-05-08T10:00:00Z"}
{"type":"progress","phase":"cause-mapping","message":"Mapping 15 causes to 6 broad causes","timestamp":"2026-05-08T10:00:02Z"}
{"type":"progress","phase":"vacalibration","message":"Running MCMC sampling (nMCMC=5000)","timestamp":"2026-05-08T10:00:05Z"}
{"type":"progress","phase":"vacalibration","message":"Sampling: 2500 / 5000","timestamp":"2026-05-08T10:02:30Z"}
{"type":"done","phase":"vacalibration","message":"Calibration complete","timestamp":"2026-05-08T10:05:00Z"}
{"type":"error","message":"R-hat > 1.05 for cause pneumonia","timestamp":"2026-05-08T10:05:01Z"}
```

#### 3.6.2 Progress Feedback

| Phase | Feedback Content |
|-------|------------------|
| Data preparation | File reading, cause count statistics |
| Cause mapping | How many broad causes were mapped to |
| Stan compilation | "Compiling Stan model (first run takes 30-60s)" |
| MCMC sampling | Real-time sampling progress (updated every 500 iterations) |
| Post-processing | Convergence diagnostics |
| Complete | All output file paths |

### 3.7 Output Contract

Each run creates a local job directory that serves as the source for replay, debugging, and export.

**Required files:**

| File | Purpose |
|------|---------|
| `job.json` | Original job request and parsed parameters |
| `result.json` | UI-friendly result object |
| `log.ndjson` | Machine-readable progress and warning events |
| `calibration_summary.csv` | Cause of death, raw CSMF, calibrated mean, CI lower/upper |
| `misclass_matrix.csv` or `misclass_matrix_<algorithm>.csv` | Row-normalized misclassification matrix |
| `calibration_plot.pdf` | Plot generated from vacalibration results |

**result.json structure:**
```json
{
  "n_records": 1190,
  "algorithm": ["interva", "insilicova"],
  "age_group": "neonate",
  "country": "Mozambique",
  "ensemble": true,
  "uncalibrated_csmf": {},
  "calibrated_csmf": {},
  "calibrated_ci_lower": {},
  "calibrated_ci_upper": {},
  "per_algorithm": {},
  "misclassification_matrix": {},
  "cause_display_names": {},
  "cause_order": [],
  "files": {}
}
```

### 3.8 Result Display Module

```
┌──────────────────────────────────────────────────────────┐
│  Calibration Result Panel                                 │
├──────────────┬───────────────────────────────────────────┤
│  Tab switch  │  Tab: Before/After Comparison              │
│ ┌──────────┐ │ ┌─────────────────────────────────────┐   │
│ │ Compare  │ │ │  [Uncalibrated vs Calibrated CSMF]   │   │
│ │ Matrix   │ │ │  React bar chart component           │   │
│ │ Dist.    │ │ └─────────────────────────────────────┘   │
│ │ Report   │ │ ┌─────────────────────────────────────┐   │
│ └──────────┘ │ │  Cause    │ Raw   │ Calib │ 95%CI   │   │
│              │ │ ├──────────┼───────┼───────┼────────┤   │
│  Table area  │ │ │Pneumonia │  12%  │  18%  │14-23%  │   │
│              │ │ │Sepsis    │  35%  │  28%  │24-32%  │   │
│ │ Cause │ Raw│ Calib  │ 95%CI │ Change │            │   │
│ │ ...   │ ...│  ...   │  ...  │  ...   │           │   │
│ └──────┴─────┴────────┴───────┴────────┘             │   │
│                  [Export CSV] [Export PDF] [Export All]│  │
└──────────────┴─────────────────────────────────────┘   │
```

**Ensemble mode special view:**
- Overall ensemble CSMF as the primary result
- Collapsible sub-tables for each algorithm
- Per-algorithm misclassification matrices
- Download links for each generated file

---

## 4. Deployment and Packaging

### 4.1 Runtime Dependencies (Bundled in Installer)

| Component | Version | Description |
|-----------|---------|-------------|
| R for Windows | 4.3+ | Bundled in installer, independent of user system |
| R packages | Pinned versions | vacalibration, rstan, jsonlite, readr |
| Sample data | — | Three neonate sample CSVs (1190 records each) |
| Electron + Chromium | Latest stable | Packaged inside the .exe |

**Note**: openVA, EAVA, InSilicoVA, InterVA algorithm packages are NOT needed, because this application only consumes CCVA algorithm output (CSV) and does not run the algorithms themselves.

### 4.2 Windows Build Steps

1. Install R for Windows on a Windows build VM
2. Install matching Rtools version (required for Stan compilation)
3. Install R packages into the application's private library
4. **Recompile vacalibration Stan models on Windows** (critical step!)
5. Run a smoke test with the bundled sample data
6. Package Electron, R runtime, private R library, and worker scripts into a Windows installer

### 4.3 Stan Model Recompilation (Critical Requirement)

The Stan model `.rds` files distributed with vacalibration may have been compiled on a different platform and MUST be recompiled on the Windows build machine:

```r
library(rstan)
pkg_path <- find.package("vacalibration")
stan_dir <- file.path(pkg_path, "stan")

# Recompile seqcalib model
seqcalib <- stan_model(file.path(stan_dir, "seqcalib.stan"))
saveRDS(seqcalib, file.path(stan_dir, "seqcalib.rds"))

# Recompile seqcalib_mmat model
seqcalib_mmat <- stan_model(file.path(stan_dir, "seqcalib_mmat.stan"))
saveRDS(seqcalib_mmat, file.path(stan_dir, "seqcalib_mmat.rds"))
```

The installer should distribute the compiled `.rds` files created on the Windows build machine. The first launch should perform a quick verification confirming these files exist and load. Full Stan compilation should NOT run on user machines unless an explicit repair tool is added.

### 4.4 Installation Directory Layout

**Install directory:**
```
App install directory\
  resources\
    electron\           # Electron application code
    r\
      R.exe
      Rscript.exe
      library\          # Private R package library
    worker\
      run_job.R         # R worker entry point
      pipeline\         # vacalibration R pipeline functions
    samples\            # Sample data
      sample_eava_neonate.csv
      sample_insilicova_neonate.csv
      sample_interva_neonate.csv
```

**User data directory:**
```
User data directory\
  jobs\
    <job-id>\
      job.json
      result.json
      log.ndjson
      calibration_summary.csv
      misclass_matrix.csv
      calibration_plot.pdf
      ...
```

### 4.5 Packaging Format

- **Installer**: `.exe` produced by Electron Builder (NSIS)
- **Distribution**: Unsigned installer is acceptable for internal distribution; external distribution requires code signing to reduce SmartScreen friction

---

## 5. Error Handling

Errors should be presented to the user as user-friendly English messages, with diagnostic detail in `log.ndjson`. **This project supports English only; all user-facing messages must be in English.**

| Error Type | User Message (English only) |
|------------|----------------------------|
| Missing ID column | "CSV must contain an ID column." |
| Missing cause/cause1 | "Calibration input must contain a cause or cause1 column." |
| Unsupported cause value | "Some causes could not be mapped to a supported broad category." |
| Unsupported algorithm | "Please select InterVA, InSilicoVA, or EAVA." |
| Stan model load failure | "The bundled calibration model failed to load. Please reinstall or run diagnostics." |
| R process crash | "The R worker stopped before producing results. Export diagnostics for details." |
| `nBurn >= nMCMC` | "Burn-in must be smaller than total MCMC iterations." |
| `nThin < 1` | "Thinning interval must be at least 1." |
| Empty ID row | "Row {n} has an empty ID." (aggregated, listed row by row) |

**Rules**:
- The application MUST NEVER silently substitute a different country, age group, or algorithm. If a matrix is unavailable, the worker should stop and report the parameter combination issue.
- The CSV validator MUST aggregate all errors and return them at once; it must NOT fail fast.
- Error message wording is frozen at the M001 contract layer; M002/M003 consume the contract text directly and must NOT rewrite it.

---

## 6. Local Data and Privacy

All data stays on the user's Windows machine:

- Do not send input files, job metadata, logs, or results to any remote service
- Store jobs in the application's local data directory by default
- Let the user choose the export location for CSV/PDF output
- Do not log complete input rows
- Logs contain only phases, dimensions, parameter selections, warnings, and package errors
- Provide "Delete job" and "Open job folder" actions

---

## 7. Module Responsibilities

| Module | Responsibility |
|--------|----------------|
| **Desktop Shell** | Launch app, own menus, file dialogs, app data paths, process lifecycle, installer integration |
| **Renderer UI** | Present job setup, file selection, progress log, result tables, charts, matrix viewer, export controls |
| **Job Manager** | Create job directory, write job request JSON, launch/cancel R worker process, parse progress events, store job state |
| **R Worker CLI** | Accept one job JSON file and one output directory, run the vacalibration pipeline, write deterministic output files, exit with a stable exit code |
| **R Pipeline Library** | Pure R functions ported from the reference backend; no database, Plumber, or global web app state |
| **Result Reader** | Load `result.json`, CSV, PDF metadata for UI display |

**Key principle**: R code should be extracted into a local package-style layout or a small internal R library. It must NOT depend on the dashboard's database functions such as `add_log()`, `save_job()`, `add_job_file()`. Logs should be emitted as newline-delimited JSON events.

---

## 8. UI Design

### 8.1 Main Views

| View | Content |
|------|---------|
| **New job** | Workflow selector (single algorithm / ensemble), algorithm selector, age group, country, uncertainty setting, MCMC settings, file input, run button |
| **Job progress** | Current phase, progress log, elapsed time, cancel button |
| **Results** | Summary metrics, CSMF comparison chart, CSMF table, credible intervals, misclassification matrix, per-algorithm breakdown, download links |
| **Job history** | List of local runs (status, creation time, parameters, reopen/delete actions) |
| **Settings** | R runtime status, package versions, application version, data retention location, diagnostic export |

### 8.2 Invalid State Prevention

The UI should make invalid states unreachable:

- Ensemble calibration requires at least two algorithms
- Ensemble mode requires one file per algorithm
- Burn-in must be smaller than MCMC iterations
- Age group must be explicitly selected
- Country selector includes an "all other countries" option

### 8.3 Startup Flow

The first screen should be a working tool, not a landing page. **This project supports English only — there are no Chinese-speaking users**. All UI labels, buttons, error messages, wizard text, and menu items must be in English; no internationalization, no language switch. First-launch wizard (English):

```
Step 1/2: Configure R environment (auto-detect bundled R or specify path)
Step 2/2: Try sample data (import bundled sample CSVs or import your own data)
```

**Sample data feature (English-only labels):**
- Provide three sample files (EAVA / InSilicoVA / InterVA) that users can import with one click for testing, with UI buttons like "Load EAVA sample", "Load InSilicoVA sample", "Load InterVA sample"
- Sample files are also available for download for offline use
- Users can import their own CSV files for actual calibration
- Sample data files live in the `resources/samples/` directory

---

## 9. Test Strategy

All tests must perform end-to-end validation using real sample data from the `resources/samples/` directory.

**Sample data files:**

| File | Algorithm | Age Group | Records | Purpose |
|------|-----------|-----------|---------|---------|
| `resources/samples/sample_eava_neonate.csv` | EAVA | Neonate (0-27d) | 1190 | Single-algorithm calibration test |
| `resources/samples/sample_insilicova_neonate.csv` | InSilicoVA | Neonate (0-27d) | 1190 | Single-algorithm calibration test |
| `resources/samples/sample_interva_neonate.csv` | InterVA | Neonate (0-27d) | 1190 | Single-algorithm calibration test |

**Required tests:**

| Test Area | Check | Data Used |
|-----------|-------|-----------|
| Input validation | Sample CSVs have `ID`, `cause`, expected record count, no empty causes | All three sample files |
| Cause mapping | EAVA, InSilicoVA, InterVA sample causes map to correct CHAMPS broad causes | All three sample files |
| Broad matrix construction | Each row sums to 1; columns match neonate or child cause set | All three sample files |
| Single-algorithm calibration | Result contains `p_uncalib`, `pcalib_postsumm`, calibrated mean ≈ 1 | Each sample file individually |
| CSV calibration | Uploading sample CSVs produces correct broad-matrix distribution | All three sample files |
| Ensemble calibration | Two-algorithm and three-algorithm runs contain per-algorithm rows and an `ensemble` row | Combinations of three sample files |
| Misclassification matrix normalization | Dirichlet parameters are row-normalized before display/export | All three sample files |
| Output files | `result.json`, `calibration_summary.csv`, matrix CSV, plot PDF are created | All three sample files |
| Offline packaging | Run completed jobs with network disabled | All three sample files |
| Windows installer smoke test | On a clean Windows 10 VM: install, run a sample, export files, uninstall | All three sample files |

**CI fast test** uses short MCMC settings: `nMCMC = 2000`, `nBurn = 1000`. Production defaults are `5000` and `2000`.

**R test script example:**
```r
# tests/test_end_to_end.R
library(vacalibration)

# Test 1: Single-algorithm calibration (EAVA)
eava_data <- read.csv("resources/samples/sample_eava_neonate.csv")
eava_result <- vacalibration(
  va_data = list(eava = eava_data),
  age_group = "neonate",
  country = "Mozambique",
  nMCMC = 2000,
  nBurn = 1000
)
stopifnot(!is.null(eava_result$p_uncalib))
stopifnot(!is.null(eava_result$pcalib_postsumm))

# Test 2: Ensemble calibration (EAVA + InSilicoVA + InterVA)
eava <- read.csv("resources/samples/sample_eava_neonate.csv")
insilicova <- read.csv("resources/samples/sample_insilicova_neonate.csv")
interva <- read.csv("resources/samples/sample_interva_neonate.csv")

ensemble_result <- vacalibration(
  va_data = list(
    eava = eava,
    insilicova = insilicova,
    interva = interva
  ),
  age_group = "neonate",
  country = "Mozambique",
  nMCMC = 2000,
  nBurn = 1000
)
stopifnot(!is.null(ensemble_result$pcalib_postsumm["ensemble",,]))
stopifnot(nrow(ensemble_result$pcalib_postsumm) == 4)  # 3 algorithms + ensemble
```

---

## 10. Key Risks and Mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| R/Rtools/rstan version drift causes package compilation failure | Unable to install or Stan model incompatible | Build/test on a Windows VM, pin R package versions, ship a private library with the app |
| vacalibration Stan `.rds` files incompatible with target machine | Calibration cannot run | Recompile Stan models on the Windows build machine and verify before packaging |
| MCMC runtime makes the app feel frozen | Poor user experience | Always run R as a child process, stream progress logs, support cancellation |
| Cause mapping changes across package versions | Inconsistent results | Keep regression tests from the reference dashboard, pin package versions for each release |
| Bundled runtime inflates installer size | Slow download | Accept v1 size, since fully offline standalone behavior is a hard requirement |

---

## 11. Infrastructure and Automation

### 11.1 Azure Windows VM Configuration

**VM info:**

| Property | Value |
|----------|-------|
| Name | `calib-win01` |
| Resource group | `JH-DSAI-SSEC-RSE-TEST-RG` |
| Location | `eastus2` |
| Public IP | `20.230.8.21` |
| Private IP | `10.0.0.5` |
| Username | `azureuser` |
| Status | ✅ VM running |

**NSG security group:**

| Rule | Direction | Port | Source | Status |
|------|-----------|------|--------|--------|
| rdp | Inbound | 3389 | `*` | ✅ Allow |
| ssh | Inbound | 22 | `*` | ✅ Allow |

**Windows service status:**

| Service | Status |
|---------|--------|
| OpenSSH Server (sshd) | ✅ Running, port 22 |
| Windows Firewall | ✅ OpenSSH rules enabled |
| Password Auth | ✅ `PasswordAuthentication yes` |
| Public Key Auth | ✅ `PubkeyAuthentication yes` |

### 11.2 SSH Connection

**Mac SSH config** (`~/.ssh/config`):
```
Host calib-win
    HostName 20.230.8.21
    User azureuser
    IdentityFile ~/.ssh/calib-win01
    StrictHostKeyChecking no
```

**SSH keys:**
- Public key: `~/.ssh/calib-win01.pub`
- Private key: `~/.ssh/calib-win01`
- Deployed to VM at: `C:\Users\azureuser\.ssh\authorized_keys`

**Automated connection** (requires `sshpass`; `sshpass -e` reads the password from `SSHPASS` - export it from your local secret store, never commit it; see AUTOMATION.md section 2.4):
```bash
# Install sshpass (Mac)
brew install hudochenkov/sshpass/sshpass

# Test connection
sshpass -e ssh calib-win "echo OK"

# Run command on Windows VM
sshpass -e ssh calib-win "Rscript --version"
```

### 11.3 Windows VM Environment Setup

**Required software:**

| Software | Version | Purpose |
|----------|---------|---------|
| R | 4.4+ | Scientific computing engine |
| Rtools | Matching R version | Stan model compilation |
| Node.js | 22.x | Electron development |
| Git | Latest | Version control |

**Installation script template** (run in Windows PowerShell):
```powershell
# Install R
Invoke-WebRequest -Uri "https://cloud.r-project.org/bin/windows/base/R-4.4.1-win.exe" -OutFile "$env:TEMP\R-4.4.1-win.exe"
Start-Process -FilePath "$env:TEMP\R-4.4.1-win.exe" -ArgumentList "/SILENT" -Wait

# Install Rtools
Invoke-WebRequest -Uri "https://cran.r-project.org/bin/windows/Rtools/rtools44.exe" -OutFile "$env:TEMP/rtools44.exe"
Start-Process -FilePath "$env:TEMP/rtools44.exe" -ArgumentList "/SILENT" -Wait

# Install Node.js
Invoke-WebRequest -Uri "https://nodejs.org/dist/v22.22.2/node-v22.22.2-win-x64.msi" -OutFile "$env:TEMP/node.msi"
Start-Process -FilePath msiexec.exe -ArgumentList "/i $env:TEMP\node.msi /quiet" -Wait

# Install Git
Invoke-WebRequest -Uri "https://github.com/git-for-windows/git/releases/download/v2.47.1.windows.1/Git-2.47.1-64-bit.exe" -OutFile "$env:TEMP\git.exe"
Start-Process -FilePath "$env:TEMP\git.exe" -ArgumentList "/SILENT" -Wait

# Verify installation
Rscript --version
node --version
npm --version
git --version
```

### 11.4 Automation Workflow

**Complete flow for controlling the Windows VM from Mac:**

```bash
# 1. Install dependencies on the VM
sshpass -e ssh calib-win "R -e 'install.packages(c(\"rstan\", \"jsonlite\", \"readr\"), repos=\"https://cloud.r-project.org\")'"

# 2. Push code from Mac to VM
scp -r -o StrictHostKeyChecking=no src/ azureuser@20.230.8.21:/C/Users/azureuser/projects5/calibrationDesktop/

# 3. Build Electron on the VM
sshpass -e ssh calib-win "cd /c/Users/azureuser/projects5/calibrationDesktop && npm install && npm run electron:build"

# 4. Run R tests
sshpass -e ssh calib-win "Rscript /c/Users/azureuser/projects5/calibrationDesktop/tests/test_vacalibration_backend.R"

# 5. Inspect output on the VM
sshpass -e ssh calib-win "Get-ChildItem -Path /c/Users/azureuser/projects5/calibrationDesktop/output -Recurse | Select-Object FullName, Length"
```

**Git automation (on the VM):**
```powershell
# Configure Git on the Windows VM
git config --global user.name "azureuser"
git config --global user.email "azureuser@example.com"

# Initialize Git repository
cd C:\Users\azureuser\projects5\calibrationDesktop
git init
git add .
git commit -m "Initial commit"
```

### 11.5 Environment Variables

```bash
# .env file contents
AZURE_VM_NAME=calib-win01
AZURE_VM_RESOURCE_GROUP=JH-DSAI-SSEC-RSE-TEST-RG
AZURE_VM_LOCATION=eastus2
AZURE_VM_PUBLIC_IP=20.230.8.21
AZURE_VM_USERNAME=azureuser
AZURE_VM_PASSWORD=<set locally from your secret store; never commit>
AZURE_SSH_KEY=~/.ssh/calib-win01
AZURE_SSH_ALIAS=calib-win
```

---

## 12. References

### Reference projects

- COMSA dashboard: `/Users/ericliu/projects5/comsa_dashboard`
- Reference R pipeline: `backend/jobs/algorithms/vacalibration.R`
- Reference tests: `tests/test_vacalibration_backend.R`

### R packages

- vacalibration: https://github.com/sandy-pramanik/vacalibration
- rstan: https://mc-stan.org/rstan/

### Academic literature

- Pramanik et al. (2025): https://doi.org/10.1214/24-AOAS2006
- Pramanik et al. (2026): https://doi.org/10.1136/bmjgh-2025-021747

### Packaging

- Electron packaging: https://www.electronjs.org/docs/latest/tutorial/application-packaging
- Electron Builder NSIS: https://www.electron.build/nsis.html
