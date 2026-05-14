# Roadmap: VA-Calibration Desktop

**Milestone:** v1 — Internal release (single-algo + ensemble + job history)
**Created:** 2026-05-11
**Granularity:** Coarse (5 phases)
**Mode:** YOLO + Parallel
**Build order:** R worker first, then Electron shell
**Source-of-truth design:** `DESIGN.md` (repo root). Every phase plan must read DESIGN.md alongside this roadmap before breaking down tasks.

---

## Phase Summary

| # | Phase | Goal | Requirements | Success criteria |
|---|-------|------|--------------|------------------|
| 1 | R Worker CLI on Windows | Standalone `Rscript run_job.R` runs single-algorithm calibration end-to-end on the Azure Windows VM, producing the deterministic output contract from sample CSVs. | WORK-01..04, WORK-06..12 (11) | 5 |
| 2 | Electron Shell + Job Manager | 7/7 | Complete   | 2026-05-11 |
| 3 | Windows Installer + Offline Bundle | 6/7 | In Progress|  |
| 4 | Ensemble Mode | Multi-file upload runs `vacalibration(..., ensemble=TRUE)` and shows overall + per-algorithm CSMF. | WORK-05, UI-06 (2) | 3 |
| 5 | Job History | Local runs are listed with reopen / delete / open-folder actions. | JOB-06 (1) | 3 |

**Total requirements mapped:** 34 / 34 ✓

---

## Phase Details

### Phase 1: R Worker CLI on Windows

**Goal:** Port the reference R pipeline from `comsa_dashboard/backend/jobs/algorithms/vacalibration.R` into a standalone `Rscript`-invocable worker that runs single-algorithm calibration on the Azure Windows VM, recompiles Stan models on Windows, and writes the deterministic output contract (DESIGN.md §3.7) for all three sample CSVs.

**Requirements:**
- WORK-01: Rscript CLI accepts `--job` and `--out`, exits with stable code
- WORK-02: CSV reader normalizes `cause1` → `cause`
- WORK-03: Cause-mapping contract preserved (DESIGN.md §3.5)
- WORK-04: Single-algorithm calibration for eava / insilicova / interva
- WORK-06: `missmat_type` prior + fixed
- WORK-07: MCMC parameter validation (`nBurn < nMCMC`, `nThin >= 1`)
- WORK-08: Age groups (neonate / child) + 8 country values
- WORK-09: ndjson progress events for the phases in DESIGN.md §3.6.2
- WORK-10: Full output file set
- WORK-11: No silent substitutions on missing matrix
- WORK-12: CSV validator aggregates errors; uses frozen error wording from DESIGN.md §5

**Plans:** 7 plans

Plans:
**Wave 1**
- [x] 01-01-PLAN.md — R worker CLI skeleton + nested job.json reader + MCMC param validation (WORK-01, WORK-07)
- [x] 01-02-PLAN.md — ndjson emitter + CSV reader with aggregated validation (WORK-02, WORK-09, WORK-12)
- [x] 01-03-PLAN.md — Cause-mapping module preserving DESIGN.md §3.5 (WORK-03)
- [x] 01-06-PLAN.md — Provision calib-win01: install R/Rtools/packages, recompile Stan, inventory 48 matrices (WORK-08)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 01-04-PLAN.md — vacalibration() invocation + MCMC progress + no-silent-fallback + Stan compile/load (WORK-04, WORK-06, WORK-08, WORK-09, WORK-11)

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 01-05-PLAN.md — Output writers: result.json, calibration_summary.csv, misclass_matrix.csv (WORK-10)

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 01-07-PLAN.md — Smoke + regression on calib-win01 for all 3 sample CSVs (WORK-01, WORK-04, WORK-09, WORK-10)

**Success criteria:**
1. `Rscript worker/run_job.R --job samples/eava-job.json --out tmp/eava-out/` on `calib-win01` produces all six contract files in `tmp/eava-out/`
2. Same run for insilicova and interva sample CSVs produces correct per-algorithm output
3. Stan `.rds` files are recompiled on `calib-win01` and load on subsequent runs without recompilation
4. ndjson stream contains data-prep → cause-mapping → stan-compile (first run) → MCMC (every 500 iters) → done events with timestamps
5. Regression test verifies output against reference dashboard results within tolerance for the same sample input

**Out of scope for this phase:** Electron, UI, packaging, ensemble.

---

### Phase 2: Electron Shell + Job Manager

**Goal:** Build the Electron + React app on macOS (calling `Rscript` on the Mac dev machine via locally-installed R) that lets a user upload a CSV, configure a single-algorithm job, spawn the worker, watch streaming progress, and view CSMF + misclassification matrix from `result.json`. Mac dev workflow proves the IPC contract before Windows packaging.

**Requirements:**
- JOB-01: Job manager creates job directory and writes `job.json`
- JOB-02: Spawns `Rscript` as a main-process child (never renderer)
- JOB-03: Parses ndjson stdout into typed events
- JOB-04: Cancel terminates the R child
- JOB-05: Result reader loads `result.json` + CSV + PDF metadata
- JOB-07: Logs exclude complete input rows
- UI-01: New-job form (mode, algorithm, age group, country, missmat, MCMC, file)
- UI-02: Invalid states unreachable (DESIGN.md §8.2)
- UI-03: Job progress view with cancel
- UI-04: CSMF before/after chart + table with 95% CIs
- UI-05: Misclassification matrix table + PDF access
- UI-07: Export CSV / PDF / full job zip
- UI-09: Error messages verbatim from contract
- UI-10: English-only UI text

**Success criteria:**
1. Single-algorithm job for EAVA sample completes end-to-end via the UI on macOS dev box
2. Progress log updates in real time during MCMC sampling
3. Cancel button stops the R child and marks the job as cancelled
4. Invalid inputs (e.g., `nBurn ≥ nMCMC`) are blocked by the form before submission
5. Results view shows correct CSMF chart, table with CIs, and misclassification matrix

**Plans:** 7/7 plans complete

Plans:
**Wave 1**
- [x] 02-01-PLAN.md — electron-vite scaffold + shared TS contracts + Tailwind v4 @theme tokens (UI-10)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 02-02-PLAN.md — App shell: top-bar nav, Zustand store, electron-log, ErrorBoundary, window-title IPC (UI-10, JOB-07)
- [x] 02-03-PLAN.md — Main-process Job Manager: spawn Rscript, ndjson parser, cancel, result reader, export zip (JOB-01..05, JOB-07)

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 02-04-PLAN.md — New-job form: D-01 single-page layout, D-02 inline validation, D-03 drag-drop + Browse, D-04 row-errors banner (UI-01, UI-02, UI-09, UI-10)
- [x] 02-05-PLAN.md — Progress view: phase strip + MCMC bar + log + cancel modal + done/failed/cancelled banners (UI-03, UI-09, UI-10)
- [x] 02-06-PLAN.md — Results view: Compare/Matrix/Files tabs, Recharts chart, ExportMenu (UI-04, UI-05, UI-07, UI-09, UI-10)

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 02-07-PLAN.md — End-to-end smoke test on macOS dev (EAVA sample, cancel, invalid inputs, export, JOB-07 audit) — validates all five ROADMAP success criteria

**Out of scope for this phase:** Windows packaging, ensemble multi-file UI, job history.

---

### Phase 3: Windows Installer + Offline Bundle

**Goal:** Produce an NSIS `.exe` from Electron Builder that bundles the Electron app, R 4.4+ runtime, **a Java 17 JRE** (new — see Phase 1 discovery below), private R library with pinned versions, precompiled Stan `.rds` (built on `calib-win01`), and the three sample CSVs. Validate on a clean Windows 10 VM with no network.

**Requirements:**
- PKG-01: NSIS installer bundles Electron + R + Java JRE + library + Stan + samples
- PKG-02: Stan `.rds` recompiled on Windows build VM
- PKG-03: First launch verifies Stan models load
- PKG-04: App runs entirely offline
- PKG-05: Clean Windows 10 VM smoke test
- UI-08: First-launch wizard loads bundled sample CSVs

**Success criteria:**
1. `electron-builder` on `calib-win01` produces a single `.exe` installer
2. Clean Windows 10 VM (network disabled) can install, launch, load EAVA sample, run end-to-end, export outputs, uninstall — **without any pre-installed R, Java, or Rtools on the target machine**
3. App launch verifies the bundled Stan `.rds` files and surfaces a clear error if they fail to load
4. Total installer size and disk footprint documented in release notes

**Out of scope for this phase:** Code signing, ensemble, job history.

**⚠ Phase 1 discovery — Java JRE bundling (NOT in original DESIGN.md):**

During Phase 1 verification we discovered that `vacalibration → openVA → InSilicoVA Depends rJava`, and rJava fails to load unless `JAVA_HOME` points at a real JDK/JRE. The build VM `calib-win01` has Microsoft OpenJDK 17 LTS installed (see `01-r-worker-cli-on-windows/calib-win01-bootstrap-log.md`). For Phase 3 the installer MUST bundle a Java runtime so the end user does not need to install Java themselves.

- **Runtime:** Microsoft OpenJDK 17 LTS (full JDK; ~180 MB unpacked). Microsoft does NOT publish a JRE-only download for OpenJDK 17, so v1 redistributes the full JDK. The staging directory keeps the name `jdk-17-jre` per CONTEXT D-03.
- **License:** GPLv2 + Classpath Exception → redistribution allowed; must include the OpenJDK license notice in the installer's third-party licenses doc
- **Install path:** `C:\Program Files\VA-Calibration-Desktop\runtime\jdk-17-jre\` (private, isolated from any system Java)
- **JAVA_HOME handling:** the worker launcher (PowerShell wrapper or Electron main process) MUST set `JAVA_HOME` to the bundled path before spawning `Rscript.exe` — do NOT rely on or override the user's machine-level `JAVA_HOME`
- **Estimated total installer size:** ~670 MB unpacked (R ~250 MB + rstan/StanHeaders ~150 MB + vacalibration + transitive R deps ~80 MB + Java JDK ~180 MB + Stan .rds ~3 MB + Electron app ~70 MB + samples + assets) (W-2 lock: ships full Microsoft OpenJDK 17 in v1 internal; jlink-trim to ~80 MB JRE-only deferred to v2 — would roll the total back to ~570 MB)
- **Alternative considered:** Eclipse Temurin JRE 17 — drop-in replacement, slightly larger community footprint. Decision deferred to Phase 3 planning.

**Plans:** 5/7 plans executed

Plans:
**Wave 1**
- [x] 03-01-PLAN.md — UI-08 sample-load buttons + Stan startup probe + About/Diagnostics pane (UI-08, PKG-03) ✓ 2026-05-12 (e019ee6, d0efaf1, 33c19c8)
- [x] 03-02-PLAN.md — electron-builder.yml + packaged-mode Rscript resolver + JAVA_HOME/R_LIBS_USER spawn env (PKG-01) ✓ 2026-05-12 (475a110, bb0c41e)
- [x] 03-03-PLAN.md — VM scripts: prepare-r-runtime.ps1 + install-pinned-r-library.R (PKG-01) ✓ 2026-05-12
- [x] 03-04-PLAN.md — VM scripts: prepare-jre.ps1 + aggregate-licenses.R + THIRD_PARTY_LICENSES.md seed (PKG-01) ✓ 2026-05-12 (239036d)
- [x] 03-05-PLAN.md — fetch-stan-rds.sh helper (PKG-02)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 03-06-PLAN.md — End-to-end orchestrator scripts/build-installer.sh + preflight-vm.sh (PKG-01) ✓ 2026-05-12 (6617de8)

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 03-07-PLAN.md — Clean Win10 VM smoke checklist scripts/smoke/phase-03-clean-vm.md (PKG-04, PKG-05) ✓ 2026-05-12 (2e27b5e) — checklist authored; human-verify gate OPEN (operator runs `bash scripts/build-installer.sh` then `scripts/smoke/phase-03-clean-vm.md` on a clean Win10 VM)

---

### Phase 4: Ensemble Mode

**Goal:** Add ensemble calibration on top of the working single-algorithm path. Multi-file upload across 2-3 algorithms, `vacalibration(..., ensemble=TRUE)`, and a result view that shows overall ensemble CSMF as the primary panel with per-algorithm breakdown.

**Requirements:**
- WORK-05: Ensemble calibration code path in worker
- UI-06: Ensemble result view (overall + per-algorithm)

**Success criteria:**
1. Two-algorithm and three-algorithm ensemble runs complete end-to-end
2. `result.json` contains per-algorithm rows + an `ensemble` row
3. UI shows overall ensemble CSMF as the primary chart; per-algorithm breakdown is collapsible
4. Per-algorithm misclassification matrices are accessible from the result view

**Plans:** 6 plans

Plans:
**Wave 1**
- [x] 04-01-PLAN.md — R job_schema ensemble branch + 2 frozen error keys + sample-job-ensemble-{2,3}.json fixtures (WORK-05)

**Wave 2** *(blocked on Wave 1)*
- [x] 04-02-PLAN.md — run_ensemble_calibration() + outputs.R ensemble branches + run_job.R dispatcher + ndjson algorithm field (WORK-05)

**Wave 3** *(blocked on Wave 2)*
- [x] 04-03-PLAN.md — Shared contracts widening + main-process job manager multi-CSV copy + result-reader files-driven enumeration (WORK-05, UI-06)

**Wave 4** *(blocked on Wave 3 — parallel: 04-04 + 04-05)*
- [x] 04-04-PLAN.md — NewJobView ensemble: un-disable Mode radio, checkbox group, per-algo drop zones, per-zone preflight, inline guards (UI-06)
- [x] 04-05-PLAN.md — ResultsView ensemble: Compare accordion + Matrix sub-tabs + breadcrumb + window title + FilesTab dynamic order (UI-06)

**Wave 5** *(blocked on Wave 4)*
- [x] 04-06-PLAN.md — Phase 4 e2e smoke checklists (macOS UI + calib-win01 worker-CLI) (WORK-05, UI-06)

**Out of scope for this phase:** Job history.

---

### Phase 5: Job History

**Goal:** Local runs accumulate in the user data directory and are listed in a Job History view with reopen / delete / open-folder actions. Closes out v1 internal release.

**Requirements:**
- JOB-06: Job history list + actions

**Success criteria:**
1. Job history view lists all local runs with status, created timestamp, mode, algorithms, age group, country
2. "Reopen" loads a past job's results into the Results view
3. "Delete" removes the job directory after confirmation
4. "Open folder" reveals the job directory in Windows Explorer

**Plans:** 4 plans

Plans:
**Wave 1**
- [ ] 05-01-PLAN.md — Shared types + IPC channels + frozen strings + history.ts scanner + cancelled.marker write + Node-ESM test suite (JOB-06)

**Wave 2** *(blocked on Wave 1)*
- [ ] 05-02-PLAN.md — Store extension + pure formatters + 4th top-bar tab + HistoryView (table + filter chips + empty states + sub-components) (JOB-06)

**Wave 3** *(blocked on Wave 2)*
- [ ] 05-03-PLAN.md — DeleteConfirmModal + ReopenIndicatorChip + HistoryView action wiring + ResultsView/ProgressView reopen-mode integration (JOB-06)

**Wave 4** *(blocked on Wave 3)*
- [ ] 05-04-PLAN.md — Phase 5 e2e smoke checklist (8 tests on macOS dev + calib-cleanvm) + human-verify sign-off gate (JOB-06)

**Out of scope for this phase:** Settings view (v2), code signing (v2).

---

## Backlog

Unsequenced ideas captured for future planning. Promote with `/gsd-review-backlog`.

### Phase 999.1: Reconsider JRE jlink trim or W-2 size lock (BACKLOG)

**Goal:** [Captured for future planning]
**Requirements:** TBD
**Plans:** 0 plans

Plans:
- [ ] TBD (promote with /gsd-review-backlog when ready)

**Context:** Phase 3 rc5 smoke Test 8 on calib-cleanvm (2026-05-14) measured the unpacked install footprint at **1022 MB**, well above the W-2 lock estimate of 670 ± 50 MB recorded in 03-04. Root cause: the bundled Microsoft OpenJDK 17 distribution is a **JDK**, not a JRE — its unpacked size is ~302 MB, not the ~180 MB W-2 assumed. v1 internal release accepted this as an OBSERVATION (not BLOCKING) on the rationale that rc5 still ships within reach for internal users. For the **v2 external release**, the size budget should be revisited: either (a) flip the `$UseJlink` toggle preserved in `prepare-jre.ps1` to trim the JDK down to a runtime-only image, or (b) update W-2 to reflect that full-JDK is the supported shape and adjust the lock estimate accordingly. Either decision affects download size and SmartScreen friction for external users. Decision is NOT urgent for v1 internal pilot.

---

## v2 Roadmap (Not in this milestone)

Tracked separately. After v1 internal validation, the external-release milestone will cover:

- Settings view + R runtime status (SET-01)
- Diagnostic export bundle (SET-02)
- Configurable data retention path (SET-03)
- Code-signed installer (DIST-01)
- First-launch wizard polish (DIST-02)
- Full error-message audit against DESIGN.md §5 (DIST-03)
