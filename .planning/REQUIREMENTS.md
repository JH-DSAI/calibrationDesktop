# Requirements: VA-Calibration Desktop

**Defined:** 2026-05-11
**Core Value:** Public health researchers can take a CSV of CCVA algorithm output and get calibrated CSMFs with credible intervals, on Windows, offline, without writing R code.
**Source-of-truth design:** `DESIGN.md` (repo root). All section references below (`DESIGN.md §X.Y`) point there. If contracts differ between this file and DESIGN.md, DESIGN.md wins — update this file.

## v1 Requirements

Internal release (Milestones 1 + 2). External polish lives in v2.

### Worker (R sidecar)

- [ ] **WORK-01**: `Rscript run_job.R --job <job.json> --out <dir>` accepts a job JSON and an output directory, runs the vacalibration pipeline, writes the deterministic output contract, and exits with a stable exit code
- [ ] **WORK-02**: Worker reads input CSV with `ID` + `cause`/`cause1` columns and normalizes `cause1` → `cause`
- [ ] **WORK-03**: Worker preserves the cause-mapping contract from DESIGN.md §3.5 (Undetermined→other; skip cause_map() when input is already broad; dummy-row trick; display-name preservation; cause ordering by first occurrence)
- [ ] **WORK-04**: Worker runs single-algorithm calibration for one of `eava` / `insilicova` / `interva`
- [ ] **WORK-05**: Worker runs ensemble calibration via `vacalibration(..., ensemble=TRUE)` for 2-3 algorithms and exposes per-algorithm + overall results
- [ ] **WORK-06**: Worker supports `missmat_type = "prior"` (default) and `missmat_type = "fixed"`
- [ ] **WORK-07**: Worker accepts `nMCMC`, `nBurn`, `nThin` parameters and validates `nBurn < nMCMC`, `nThin >= 1`
- [ ] **WORK-08**: Worker supports `neonate` and `child` age groups and all 8 country values from DESIGN.md §3.4.1
- [ ] **WORK-09**: Worker emits ndjson progress events to stdout for the phases listed in DESIGN.md §3.6.2 (data-prep, cause-mapping, stan-compile, MCMC sampling every 500 iters, post-processing, done)
- [ ] **WORK-10**: Worker writes the full output file set per DESIGN.md §3.7: `job.json`, `result.json`, `log.ndjson`, `calibration_summary.csv`, `misclass_matrix.csv` (or per-algorithm variants), `calibration_plot.pdf`
- [ ] **WORK-11**: Worker NEVER silently substitutes country / age group / algorithm — stops and reports the parameter combination on missing matrix
- [ ] **WORK-12**: CSV validator aggregates all row-level errors before returning (no fail-fast); error messages use the frozen wording from DESIGN.md §5

### Desktop shell + renderer UI

- [x] **UI-01**: New-job view lets the user select mode (Single algorithm / Ensemble), one or more algorithms, age group, country, missmat type, and MCMC parameters, then upload one CSV per selected algorithm
- [x] **UI-02**: UI prevents invalid states unreachable per DESIGN.md §8.2 (ensemble needs ≥2 algorithms; one file per algorithm; `nBurn < nMCMC`; age group required; "other countries" selector)
- [x] **UI-03**: Job progress view shows current phase, streaming progress log, elapsed time, and a Cancel button that terminates the R child process
- [x] **UI-04**: Results view shows uncalibrated vs calibrated CSMF (bar chart + table) with 95% credible intervals
- [x] **UI-05**: Results view shows the misclassification matrix (table + access to the PDF chart)
- [ ] **UI-06**: Ensemble results view shows overall ensemble CSMF as the primary panel and a per-algorithm breakdown
- [x] **UI-07**: User can export results as CSV, PDF, or full job directory zip
- [x] **UI-08**: First-launch flow lets the user load one of the bundled sample CSVs ("Load EAVA sample" / "Load InSilicoVA sample" / "Load InterVA sample") to run an end-to-end demo
- [x] **UI-09**: User-facing error messages are presented verbatim from the contract in DESIGN.md §5 (English only)
- [x] **UI-10**: All UI text is English; no internationalization, no language switcher

### Job manager + IPC

- [x] **JOB-01**: Job manager creates a unique job directory under the user data directory and writes `job.json` from the New-job form
- [x] **JOB-02**: Job manager spawns `Rscript.exe worker/run_job.R --job ... --out ...` as a child of the Electron main process (never the renderer)
- [x] **JOB-03**: Job manager parses ndjson stdout into typed progress events and pushes them to the renderer
- [x] **JOB-04**: Cancelling a job terminates the R child process and marks the job as cancelled
- [x] **JOB-05**: Result reader loads `result.json` + CSV + PDF metadata to populate the Results view
- [ ] **JOB-06**: Job history view lists local runs with status, created timestamp, parameters, plus actions: reopen, delete, open folder
- [x] **JOB-07**: Logs MUST NOT contain complete input rows — only phases, dimensions, parameter selections, warnings, errors

### Packaging + offline operation

- [x] **PKG-01**: NSIS `.exe` installer produced by Electron Builder bundles the Electron app, R 4.4+, private R library, precompiled Stan `.rds`, and three sample CSVs
- [x] **PKG-02**: Stan `.rds` files are recompiled on the Windows build VM (`calib-win01`) before packaging and shipped as compiled artifacts
- [x] **PKG-03**: First launch verifies the bundled Stan `.rds` files load successfully and reports a clear error if not
- [ ] **PKG-04**: Installed app runs entirely offline — no remote API calls, no telemetry, no package installation at runtime
- [ ] **PKG-05**: Clean Windows 10 VM smoke test: install → load EAVA sample → run end-to-end → verify output files → uninstall

## v2 Requirements

Deferred to external release. Tracked but not in current roadmap.

### Settings + diagnostics

- **SET-01**: Settings view shows R runtime status, bundled package versions, application version, data retention path
- **SET-02**: User can export a diagnostic bundle (logs + system info, no calibration inputs) for support
- **SET-03**: User can change the job data retention directory

### Distribution hardening

- **DIST-01**: Installer is code-signed to reduce Windows SmartScreen friction
- **DIST-02**: First-launch wizard polished for external researchers (R environment auto-detect, sample-data onboarding)
- **DIST-03**: Error-message audit — every contract message has UI coverage and matches the frozen wording byte-for-byte

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
|---------|--------|
| Web server / database / containerized deployment | Single-user local desktop only; no shared state |
| Full openVA pipeline (WHO2016 → CCVA → vacalibration) | App consumes CCVA output only; running the algorithms themselves is a different product |
| Multi-user permissions / login auth | Single-user offline tool |
| Online runtime package installation | Hard requirement that the app is fully offline after install |
| Auto-updates (v1) | Users reinstall to upgrade in v1 |
| macOS / Linux builds | Windows 10+ only for v1 |
| Internationalization / language switcher | English only — confirmed in DESIGN.md §5 + §8.3 |
| Running calibration in the renderer process | Always run as `Rscript.exe` child of main process |
| Telemetry / remote logging | Privacy hard requirement |

## Traceability

Phase mapping populated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| WORK-01 | Phase 1 | Pending |
| WORK-02 | Phase 1 | Pending |
| WORK-03 | Phase 1 | Pending |
| WORK-04 | Phase 1 | Pending |
| WORK-06 | Phase 1 | Pending |
| WORK-07 | Phase 1 | Pending |
| WORK-08 | Phase 1 | Pending |
| WORK-09 | Phase 1 | Pending |
| WORK-10 | Phase 1 | Pending |
| WORK-11 | Phase 1 | Pending |
| WORK-12 | Phase 1 | Pending |
| JOB-01 | Phase 2 (02-03) | Complete |
| JOB-02 | Phase 2 (02-03) | Complete |
| JOB-03 | Phase 2 (02-03) | Complete |
| JOB-04 | Phase 2 (02-03) | Complete |
| JOB-05 | Phase 2 (02-03) | Complete |
| JOB-07 | Phase 2 (02-03) | Complete |
| UI-01 | Phase 2 | Complete |
| UI-02 | Phase 2 | Complete |
| UI-03 | Phase 2 (02-05) | Complete |
| UI-04 | Phase 2 | Complete |
| UI-05 | Phase 2 | Complete |
| UI-07 | Phase 2 | Complete |
| UI-09 | Phase 2 | Complete |
| UI-10 | Phase 2 | Complete |
| PKG-01 | Phase 3 | Complete |
| PKG-02 | Phase 3 | Complete |
| PKG-03 | Phase 3 | Complete |
| PKG-04 | Phase 3 | Pending |
| PKG-05 | Phase 3 | Pending |
| UI-08 | Phase 3 | Complete |
| WORK-05 | Phase 4 | Pending |
| UI-06 | Phase 4 | Pending |
| JOB-06 | Phase 5 | Pending |

**Coverage:**
- v1 requirements: 34 total
- Mapped to phases: 34
- Unmapped: 0 ✓

---
*Requirements defined: 2026-05-11*
*Last updated: 2026-05-11 after initial definition*
