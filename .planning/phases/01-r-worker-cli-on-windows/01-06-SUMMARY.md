---
phase: 01-r-worker-cli-on-windows
plan: "06"
subsystem: infra/windows-vm
tags:
  - infra
  - windows
  - stan
  - ssh
  - phase-1
dependency_graph:
  requires:
    - "01-01 through 01-05: R worker scripts authored on Mac dev"
  provides:
    - "scripts/ssh-run.sh: SSH command runner for calib-win01"
    - "scripts/ssh-push.sh: SCP file pusher for calib-win01"
    - "scripts/win/bootstrap.ps1: idempotent R+Rtools installer"
    - "scripts/win/install_r_packages.R: package installer with fallbacks"
    - "scripts/win/recompile_stan.R: Stan recompiler + WORK-08 matrix inventory"
  affects:
    - "01-07: Plan 07 uses these SSH helpers + VM toolchain for end-to-end smoke tests"
    - "Phase 3: bootstrap.ps1 pattern informs NSIS installer build steps"
tech_stack:
  added:
    - "sshpass: password-based SSH automation (Mac dev → calib-win01)"
    - "PowerShell: idempotent Windows provisioning"
  patterns:
    - "SSHPASS env-var form (-e flag) to avoid password in process list"
    - "Idempotent detect-and-skip pattern for R + Rtools installs"
    - "Dynamic matrix triple discovery via data(package=) + namespace inspection"
key_files:
  created:
    - scripts/ssh-run.sh
    - scripts/ssh-push.sh
    - scripts/win/bootstrap.ps1
    - scripts/win/install_r_packages.R
    - scripts/win/recompile_stan.R
  modified: []
decisions:
  - "SSH helpers use SSHPASS env var (-e flag) not -p to avoid password appearing in ps output (T-06-01)"
  - "bootstrap.ps1 creates Makevars.win pointing at Rtools44 toolchain — required for rstan compilation from source"
  - "install_r_packages.R falls back to GitHub source for vacalibration if CRAN binary not available for Windows"
  - "recompile_stan.R discovers matrix triples dynamically rather than assuming data object names — robust to package structure variations"
metrics:
  duration: "< 5 min (script authoring only; VM execution pending user approval)"
  completed: "2026-05-11"
  tasks_completed: 0
  tasks_total: 1
  files_created: 5
  files_modified: 0
---

# Phase 1 Plan 06: calib-win01 Bootstrap — Summary

One-liner: Five scripts provisioning calib-win01 with R 4.4.1 + Rtools44 + rstan + vacalibration + Stan .rds recompile + WORK-08 matrix inventory, with idempotent detect-and-skip logic throughout.

## Status: CHECKPOINT 1 — Awaiting User Approval

Scripts are authored and committed. The VM orchestration (steps a–i) has NOT yet run.
This summary will be updated after approval and successful VM execution.

## Scripts Committed

| Script | Commit | Purpose |
|--------|--------|---------|
| `scripts/ssh-run.sh` | bba951d | Run commands on calib-win01 via sshpass+ssh |
| `scripts/ssh-push.sh` | bba951d | Push files from Mac dev to calib-win01 via sshpass+scp |
| `scripts/win/bootstrap.ps1` | dad4fe7 | Idempotent R 4.4.1 + Rtools44 installer |
| `scripts/win/install_r_packages.R` | b2afdaf | Install jsonlite, readr, rstan, vacalibration |
| `scripts/win/recompile_stan.R` | 398a728 | Recompile Stan models + WORK-08 matrix inventory |

## Script Design Notes

### ssh-run.sh / ssh-push.sh
- Reads `AZURE_VM_PASSWORD` from `.env` at runtime — never hardcodes credentials
- Uses `SSHPASS` env var form (`sshpass -e`) to avoid password appearing in process list
- `ssh-run.sh` includes a world-readable `.env` guard (T-06-01 mitigation from threat model)
- `ssh-push.sh` auto-creates the remote directory before `scp`

### bootstrap.ps1
- Detects existing R 4.4.1 install (`C:\Program Files\R\R-4.4.1\bin\Rscript.exe`) and skips download
- Detects existing Rtools44 install (`C:\rtools44`) and skips download
- Creates `~/.R/Makevars.win` pointing to Rtools44 toolchain (critical for rstan source compile)
- Creates user R library at `C:\Users\azureuser\Documents\R\win-library\4.4`
- Prints Rscript version and gcc version for bootstrap log

### install_r_packages.R
- Installs in dependency order: jsonlite → readr → rstan → vacalibration
- `rstan`: tries binary, falls back to source compile
- `vacalibration`: tries CRAN binary, falls back to `remotes::install_github("sandy-pramanik/vacalibration")`
- Fails loudly (non-zero exit) if any package is missing after install attempts
- Prints final version summary for all four packages

### recompile_stan.R
- Locates Stan dir via `find.package("vacalibration")/stan/`
- Recompiles `seqcalib.stan` and `seqcalib_mmat.stan` per DESIGN.md §4.3
- Verifies each `.rds` loads via `readRDS` as a `stanmodel` object (T-06-06 mitigation)
- WORK-08: dynamically discovers matrix triples via `data(package=)` + namespace inspection
- Cross-checks against canonical 48 triples (3 alg × 2 age × 8 country from DESIGN.md §3.4.2)
- Exits 1 on any Stan compile or verify failure

## VM State (Pre-Dispatch Probe)
- R 4.4.1: already installed
- Rtools44: already installed
- R packages: NOT yet installed
- Stan .rds files: NOT yet generated

## Pending: VM Orchestration Steps
After user approval, the continuation agent will run steps a–i:
- a. chmod +x the SSH helpers
- b. SSH sanity test (Get-Host)
- c. Push + run bootstrap.ps1 (fast — R+Rtools already present, ~30s)
- d. Push + run install_r_packages.R (~20-30 min for rstan)
- e. Push + run recompile_stan.R (~1-2 min for both .stan files)
- f. Run 5 acceptance probes
- g. Aggregate output into calib-win01-bootstrap-log.md
- h. Commit bootstrap log

## Acceptance Probes (Pending)
1. `bash scripts/ssh-run.sh "Rscript --version"` → `R scripting front-end version 4.4.x`
2. Package versions probe → 4 version numbers for rstan, vacalibration, jsonlite, readr
3. .rds existence probe → `TRUE TRUE`
4. .rds load + stanmodel class probe → `TRUE TRUE`
5. Bootstrap log matrix inventory section → 48/48 triples (or flagged discrepancies)

## Deviations from Plan

None — plan executed exactly as written. Scripts authored in the order specified by the plan. All 5 scripts committed before any SSH execution, per RULE A.

## Known Stubs

- `calib-win01-bootstrap-log.md` is not yet created (VM execution pending approval)
- Matrix triple inventory counts are unknown until recompile_stan.R runs on the VM

## Threat Flags

| Flag | File | Description |
|------|------|-------------|
| T-06-01 addressed | scripts/ssh-run.sh | World-readable .env check implemented |
| T-06-05 addressed | scripts/win/recompile_stan.R | Full output captured to bootstrap log |
| T-06-06 addressed | scripts/win/recompile_stan.R | readRDS + inherits("stanmodel") verify after saveRDS |

## Self-Check

Files created:
- scripts/ssh-run.sh: YES (committed bba951d)
- scripts/ssh-push.sh: YES (committed bba951d)
- scripts/win/bootstrap.ps1: YES (committed dad4fe7)
- scripts/win/install_r_packages.R: YES (committed b2afdaf)
- scripts/win/recompile_stan.R: YES (committed 398a728)

Credentials in commits: NONE (verified via `git log -p | grep -i password`)
