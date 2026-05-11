# VA-Calibration Desktop

## What This Is

A standalone Windows desktop application (`.exe`) that lets public health researchers run Bayesian calibration of cause-specific mortality fractions (CSMF) on verbal autopsy outputs without writing R code. Wraps the existing `vacalibration` R/Stan package in an Electron + React UI with a bundled R sidecar, runs fully offline, and supports single-algorithm and multi-algorithm ensemble calibration of EAVA / InSilicoVA / InterVA outputs.

## Core Value

Public health researchers can take a CSV of CCVA algorithm output, click through a wizard, and get calibrated CSMFs with credible intervals — on Windows, offline, without touching R. If everything else fails, this must work.

## Requirements

### Validated

<!-- Shipped and confirmed valuable. -->

(None yet — ship to validate)

### Active

<!-- Current scope. Building toward these. See .planning/REQUIREMENTS.md for the full REQ-ID list. -->

**Milestone 1 — Internal pilot (single-algorithm end-to-end):**
- [ ] R worker CLI runs the vacalibration pipeline on Windows from a job JSON + output directory, producing the deterministic output contract (result.json, calibration_summary.csv, misclass_matrix.csv, calibration_plot.pdf, log.ndjson)
- [ ] Electron + React UI lets a user upload a CSV, pick algorithm / age group / country / MCMC params, run a job, watch streaming progress, and view CSMF before/after + misclassification matrix
- [ ] NSIS installer bundles R 4.4+, private R library, precompiled Stan models, **a Java 17 JRE** (Phase 1 discovery: `vacalibration → openVA → InSilicoVA Depends rJava` — see ROADMAP Phase 3 notes), sample CSVs, and the Electron app; clean Windows 10 VM can install and run a sample end-to-end fully offline **without any pre-installed R, Java, or Rtools**

**Milestone 2 — Internal v1.1 (ensemble + job management):**
- [ ] Ensemble mode: multi-file upload across 2-3 algorithms, `vacalibration(..., ensemble=TRUE)`, overall + per-algorithm result view
- [ ] Job history: list of local runs with reopen / delete / open-folder actions

**Milestone 3 — External release:**
- [ ] Settings view (R runtime status, package versions, diagnostic export)
- [ ] First-launch wizard polish
- [ ] Code-signed installer
- [ ] Error message audit against the frozen contract in DESIGN.md Section 5

### Out of Scope

- **Web server / database / containerized deployment** — single-user local desktop only; no shared state
- **Full openVA pipeline (WHO2016 → CCVA → vacalibration)** — app consumes CCVA algorithm output only; does not run EAVA / InSilicoVA / InterVA itself
- **Multi-user permissions, login authentication** — single-user offline tool
- **Online runtime package installation** — fully offline after install; the bundled R + library is the only R the app uses
- **Auto-updates (v1)** — out of scope for v1; users reinstall to upgrade
- **macOS / Linux builds** — Windows 10+ only for v1
- **Internationalization** — English only; no language switcher
- **Running calibration in the renderer process** — calibration always runs in an Rscript child process via the job manager

## Context

**Source-of-truth design document:** `/Users/ericliu/projects5/calibrationDesktop3/DESIGN.md` — the comprehensive design contract for this project. All section references throughout this document (e.g., "DESIGN.md §3.5") point there. Every planning artifact (PROJECT.md, REQUIREMENTS.md, ROADMAP.md, phase PLAN.md files) MUST treat DESIGN.md as authoritative. If DESIGN.md is updated, PROJECT.md and downstream artifacts should be reviewed for drift.

**Origin.** The scientific pipeline already exists as the R/Stan package `vacalibration` (Pramanik et al. 2025, 2026) and is currently only usable from the R command line. A reference COMSA dashboard at `/Users/ericliu/projects5/comsa_dashboard` already wraps this pipeline in a web app with a Plumber backend; this project extracts that pipeline into a standalone Windows desktop tool.

**Reference assets the project pulls from:**
- `comsa_dashboard/backend/jobs/algorithms/vacalibration.R` — reference R pipeline (must be ported to a CLI-style worker with no DB/Plumber dependencies; no `add_log()`, `save_job()`, `add_job_file()`)
- `comsa_dashboard/tests/test_vacalibration_backend.R` — reference end-to-end tests
- Three bundled sample CSVs (`sample_eava_neonate.csv`, `sample_insilicova_neonate.csv`, `sample_interva_neonate.csv`, 1190 records each) used both as in-app demos and as the test fixture

**Build infrastructure.** Development happens on macOS; all Windows-specific work (Stan recompilation, NSIS packaging, smoke tests) runs on Azure Windows VM `calib-win01` (eastus2, public IP `20.230.8.21`) reached over SSH via `~/.ssh/calib-win01`. Full VM details and SSH automation patterns are documented in DESIGN.md Section 11.

**Cause mapping contract.** The R worker must preserve the exact cause-mapping behavior from the reference dashboard (DESIGN.md Section 3.5) — including the `cause1`→`cause` rename, `Undetermined`→`other` conversion, dummy-row trick for `cause_map()`, and display-name preservation. This handles real-data edge cases not covered by the package defaults; regressing it will silently produce wrong calibrations.

**Error message contract.** All user-facing error messages are frozen in DESIGN.md Section 5. The R worker (M002 layer) defines them; the Electron form (M003 layer) consumes the text directly and MUST NOT rewrite. The CSV validator MUST aggregate all errors and return at once — it must NOT fail fast. English only.

**Stan compilation is the riskiest unknown.** The `.rds` Stan files distributed with `vacalibration` were compiled on some other platform and MUST be recompiled on the Windows build VM before being shipped in the installer (DESIGN.md Section 4.3). User machines should never compile Stan models at runtime.

## Constraints

- **Platform**: Windows 10+ (x64) — no macOS, no Linux for v1. macOS only used for development; Windows VM is the build/test target.
- **Distribution**: Internal first (unsigned `.exe` acceptable), external second (requires code signing to reduce SmartScreen friction)
- **Offline**: Fully offline after install — no remote API calls, no telemetry, no online package installation. All data stays on the user's machine.
- **Privacy**: Do not log complete input rows. Logs contain only phases, dimensions, parameter selections, warnings, errors. No remote upload.
- **Language**: English only. No internationalization. No language switcher.
- **R runtime**: R 4.4+ bundled in installer, independent of any R the user may have installed. Private package library (`vacalibration`, `rstan`, `jsonlite`, `readr`) pinned at release.
- **Java runtime** (Phase 1 discovery, not in original DESIGN.md): a Java 17 JRE (Microsoft OpenJDK 17 LTS, ~80 MB) bundled in the installer because `vacalibration → openVA → InSilicoVA Depends rJava`. The launcher sets `JAVA_HOME` to the bundled path before spawning `Rscript.exe`; the user's machine-level Java (if any) is NEVER consulted. License: GPLv2 + Classpath Exception.
- **Stack pinned by DESIGN.md**: Electron 30+, React 18 + TypeScript, Electron Builder (NSIS), JSON file + ndjson logs as IPC. Tauri considered but deferred.
- **Process model**: Calibration runs in an `Rscript.exe` child process spawned by the Electron main process — never in the renderer. UI talks to the worker via a job JSON file (in) + ndjson stream (progress) + deterministic output files (results).
- **No silent fallbacks**: The app MUST NEVER silently substitute a different country / age group / algorithm. If a misclassification matrix is unavailable, the worker stops and reports the parameter combination as an error.

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Electron + React + R sidecar (vs Tauri) | Shortest path to a Windows `.exe`; reuses React patterns from the reference dashboard; mature NSIS packaging. Tauri defers to a future consideration if bundle size becomes a problem. | — Pending |
| Bundle R runtime + private library inside installer | Hard requirement: fully offline standalone behavior. Accepts the installer-size cost. | — Pending |
| Recompile Stan `.rds` on Windows build VM, ship the compiled artifacts | The `.rds` from CRAN may target a different platform; runtime Stan compilation on user machines is too slow and fragile. | — Pending |
| JSON-file job request + ndjson progress + deterministic output files (no IPC channels for results) | Decouples UI from R process; survives process crashes; supports replay and debugging from the local job directory. | — Pending |
| Build R worker CLI first, then Electron shell | The R contract is what everything binds to; smoke-testing on the Azure VM via CLI de-risks Stan + R packaging before any UI work. | — Pending |
| MVP = single-algorithm end-to-end packaged on Windows | Exercises the entire stack (R + Stan + Electron + installer + offline). Ensemble is additive once the path is proven. | — Pending |
| Error message wording is frozen at the contract layer (DESIGN.md §5) | Prevents M002 and M003 from drifting into inconsistent phrasing; UI consumes contract text directly. | — Pending |
| CSV validator aggregates all errors, never fails fast | DESIGN.md §3.3.2 / §5 — the contract is explicit. Users get one full report, not a sequence of single-error retries. | — Pending |

## References

| Document | Path | Role |
|----------|------|------|
| **Design Document** | `DESIGN.md` (repo root) | **Source of truth** — architecture, modules, contracts, error wording, packaging, infrastructure |
| Reference R pipeline | `/Users/ericliu/projects5/comsa_dashboard/backend/jobs/algorithms/vacalibration.R` | Pipeline to port (strip DB / Plumber dependencies) |
| Reference tests | `/Users/ericliu/projects5/comsa_dashboard/tests/test_vacalibration_backend.R` | Regression test target |
| vacalibration package | https://github.com/sandy-pramanik/vacalibration | Upstream R/Stan package |
| rstan | https://mc-stan.org/rstan/ | Stan R interface |
| Pramanik et al. (2025) | https://doi.org/10.1214/24-AOAS2006 | Method paper |
| Pramanik et al. (2026) | https://doi.org/10.1136/bmjgh-2025-021747 | Application paper |
| Electron Builder NSIS | https://www.electron.build/nsis.html | Packaging tool docs |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-05-11 after initialization*
