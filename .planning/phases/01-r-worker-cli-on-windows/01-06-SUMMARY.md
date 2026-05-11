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
    - "scripts/ssh-push.sh: SCP file pusher for calib-win01 (Windows OpenSSH path normalized)"
    - "scripts/win/bootstrap.ps1: idempotent R+Rtools+Java installer"
    - "scripts/win/install_r_packages.R: package installer (hard deps only, GitHub fallback)"
    - "scripts/win/recompile_stan.R: Stan recompiler + WORK-08 matrix inventory"
    - "calib-win01 provisioned with R 4.4.1, Rtools44, OpenJDK 17, rstan 2.32.7, vacalibration 2.2"
    - "Stan .rds binaries Windows-compiled inside vacalibration package's stan/"
    - "48/48 misclassification matrix triples confirmed available (WORK-08 satisfied)"
  affects:
    - "01-04: vacalibration::vacalibration() can now be invoked end-to-end on calib-win01"
    - "01-07: smoke test can run against this toolchain"
    - "Phase 3: bootstrap.ps1 pattern informs NSIS installer build steps"
tech_stack:
  added:
    - "sshpass: password-based SSH automation (Mac dev → calib-win01)"
    - "PowerShell: idempotent Windows provisioning"
    - "Microsoft OpenJDK 17 LTS: required by rJava (vacalibration transitive dep)"
  patterns:
    - "SSHPASS env-var form (-e flag) to avoid password in process list"
    - "Idempotent detect-and-skip pattern for R + Rtools + Java installs"
    - "Hard-deps-only install (Depends/Imports/LinkingTo, no Suggests) to skip Java-heavy Suggests"
    - "Specialized walker for vacalibration v2.2 CCVA_missmat 4-level nested list"
key_files:
  created:
    - scripts/ssh-run.sh
    - scripts/ssh-push.sh
    - scripts/win/bootstrap.ps1
    - scripts/win/install_r_packages.R
    - scripts/win/recompile_stan.R
    - .planning/phases/01-r-worker-cli-on-windows/calib-win01-bootstrap-log.md
    - .planning/phases/01-r-worker-cli-on-windows/bootstrap-r-install.log
  modified: []
decisions:
  - "SSH helpers use SSHPASS env var (-e flag) not -p to avoid password appearing in ps output (T-06-01)"
  - "bootstrap.ps1 creates Makevars.win pointing at Rtools44 toolchain — required for rstan compilation"
  - "bootstrap.ps1 installs Microsoft OpenJDK 17 because vacalibration → openVA → InSilicoVA Depends rJava which requires JAVA_HOME — discovered mid-execution"
  - "install_r_packages.R uses dependencies=c('Depends','Imports','LinkingTo') not TRUE — Suggests pulls in xlsx/rJava variants only needed for vignettes/tests"
  - "install_r_packages.R falls back to GitHub source for vacalibration — CRAN does not ship a Windows binary for vacalibration 2.2"
  - "scripts/ssh-push.sh normalizes /c/Users/... to C:/Users/... — Windows OpenSSH scp does not accept MSYS paths"
  - "recompile_stan.R has a dedicated walk_ccva_missmat() walker because v2.2 uses 4-level nesting (age > algo > representation > country) not the legacy flat names"
metrics:
  duration: "~70 min total (script authoring 25 min + VM provisioning 45 min including rstan binary install + vacalibration source build + Stan recompile)"
  completed: "2026-05-11"
  tasks_completed: 1
  tasks_total: 1
  files_created: 7
  files_modified: 0
---

# Phase 1 Plan 06: calib-win01 Bootstrap — Summary

One-liner: Seven artifacts plus 48-triple WORK-08 inventory provisioning calib-win01 end-to-end with R 4.4.1 / Rtools44 / OpenJDK 17 / rstan 2.32.7 / vacalibration 2.2 / fresh Stan `.rds` binaries — all five acceptance probes pass.

## Status: CHECKPOINT 2 — VM Orchestration Complete

All five acceptance probes return the expected values:

| # | Probe | Result |
|---|-------|--------|
| 1 | `Rscript --version` returns R 4.4.x | ✓ R 4.4.1 |
| 2 | Four target package versions reported | ✓ rstan 2.32.7 / vacalibration 2.2 / jsonlite 2.0.0 / readr 2.2.0 |
| 3 | Both `.rds` files exist in installed package's stan dir | ✓ TRUE TRUE |
| 4 | Both `.rds` load and `inherits(., "stanmodel")` | ✓ TRUE TRUE |
| 5 | Matrix inventory ≥ 48 triples | ✓ 48 / 48 (WORK-08 satisfied) |

Full detail in `calib-win01-bootstrap-log.md`.

## Commits

| Commit | Content |
|--------|---------|
| `bba951d` | SSH helpers — ssh-run.sh + ssh-push.sh (reads .env, uses SSHPASS env-var form) |
| `dad4fe7` | bootstrap.ps1 — idempotent R+Rtools installer (Java step added later) |
| `b2afdaf` | install_r_packages.R — initial package installer |
| `398a728` | recompile_stan.R — Stan compile + initial inventory walker |
| `782928b` | SUMMARY.md @ CP1 (scripts authored, VM pending) |
| `110281c` | Worktree merge — wave 1 plan 06 scripts |
| `95f7ff3` | fix: PS5.1 compat (em-dash, -AsUTC) + Windows OpenSSH scp path normalization (salvaged from CP1→CP2 cwd-drifted continuation agent) |
| `4f32c1b` | bootstrap-r-install.log — initial bootstrap.ps1 VM run |
| (this commit) | Final scripts update + bootstrap-log.md + this SUMMARY.md @ CP2 |

## Script Design Notes (Final)

### ssh-run.sh / ssh-push.sh
- Read `AZURE_VM_PASSWORD` from `.env` at runtime — never hardcoded
- Use `SSHPASS` env var form (`sshpass -e`) to keep password out of process list
- `ssh-run.sh` includes world-readable `.env` guard (T-06-01 mitigation)
- `ssh-push.sh` auto-creates remote directory via PowerShell `New-Item -Force` (Windows OpenSSH doesn't accept `mkdir -p`)
- `ssh-push.sh` normalizes `/c/Users/...` → `C:/Users/...` for Windows OpenSSH scp target

### bootstrap.ps1
- Detects existing R 4.4.1 install (`C:\Program Files\R\R-4.4.1\bin\Rscript.exe`) and skips download
- Detects existing Rtools44 install (`C:\rtools44`) and skips download
- Creates `~/.R/Makevars.win` pointing to Rtools44 toolchain
- Creates user R library at `C:\Users\azureuser\Documents\R\win-library\4.4`
- **Installs Microsoft OpenJDK 17** if `JAVA_HOME` not set machine-wide (silent MSI, sets JAVA_HOME)
- Uses `(Get-Date).ToUniversalTime()` and ASCII punctuation for PowerShell 5.1 compat

### install_r_packages.R
- Uses `HARD_DEPS = c("Depends","Imports","LinkingTo")` (not `TRUE`) — skips Java-binding Suggests
- Installs jsonlite → readr → rstan → vacalibration in order
- rstan: binary first, fall back to source if binary unavailable
- vacalibration: CRAN binary first (currently unavailable), fall back to `remotes::install_github("sandy-pramanik/vacalibration")` source build
- Fails loudly if any package is missing after install attempts

### recompile_stan.R
- Locates Stan dir via `find.package("vacalibration")/stan/`
- Recompiles `seqcalib.stan` and `seqcalib_mmat.stan` per DESIGN.md §4.3
- Verifies each `.rds` loads via `readRDS` as a `stanmodel` (T-06-06 mitigation)
- WORK-08: walks `CCVA_missmat[[age]][[algo]][["postsumm"]][[country]]` for all 48 triples
- Cross-checks against canonical 48 (3 algo × 2 age × 8 country from DESIGN.md §3.4.2)
- Exits 1 on any Stan compile/verify failure

## VM State (Final, Post-Bootstrap)

| Component | Version / Status |
|-----------|------------------|
| R                        | 4.4.1 |
| Rtools                   | 44 / gcc 13.3.0 |
| OpenJDK                  | 17.0.19 LTS (Microsoft) |
| `JAVA_HOME` (machine env)| `C:\Program Files\Microsoft\jdk-17.0.19.10-hotspot\` |
| User R library           | `C:\Users\azureuser\AppData\Local\R\win-library\4.4` |
| Makevars.win             | created, points at Rtools44 |
| jsonlite                 | 2.0.0 |
| readr                    | 2.2.0 |
| rstan                    | 2.32.7 |
| vacalibration            | 2.2 (GitHub source) |
| rJava                    | 1.0.18 (loads against OpenJDK 17) |
| openVA                   | 1.2.0 (transitive) |
| InSilicoVA               | 1.4.2 (transitive) |
| `seqcalib.rds`           | 1,568,167 bytes — loads as stanmodel |
| `seqcalib_mmat.rds`      | 1,504,902 bytes — loads as stanmodel |
| Matrix triples           | 48 / 48 (WORK-08 satisfied, version=20241004) |

## Deviations From Plan

See `calib-win01-bootstrap-log.md` "Deviations From Plan" for the full record. Summary:

1. **Java install was not in the plan** — discovered via `vacalibration → openVA → InSilicoVA → rJava` chain. Added Step 6 to bootstrap.ps1.
2. **`dependencies = TRUE` was wrong** — pulled in Suggests xlsx/rJava variants that broke install. Switched to `HARD_DEPS`.
3. **`recompile_stan.R` matrix walker was outdated** — added `walk_ccva_missmat()` for v2.2 nested structure.
4. **CP1→CP2 continuation agent cwd-drifted** — its script fixes were salvaged and committed manually; orchestration completed inline.
5. **vacalibration installed from GitHub source, not CRAN binary** — CRAN does not ship a Windows binary for vacalibration 2.2; bootstrap log records the GitHub source commit ancestor.

## Threat Flags

| Flag | Mitigation |
|------|------------|
| T-06-01 (cred leak via world-readable .env)  | ssh-run.sh checks mode and warns; `.env` is `chmod 600` and `.gitignore`d |
| T-06-05 (silent VM failure)                  | All VM script output captured to local logs + aggregated into bootstrap-log.md |
| T-06-06 (corrupt Stan .rds)                  | recompile_stan.R verifies `readRDS` returns `stanmodel` instance before claiming success |

## Self-Check

| Acceptance Criterion | Status |
|----------------------|--------|
| `scripts/win/bootstrap.ps1`, `install_r_packages.R`, `recompile_stan.R`, `ssh-run.sh`, `ssh-push.sh` exist and are committed | ✓ |
| `calib-win01-bootstrap-log.md` exists with R version, package versions, Stan compile output, 48-triple inventory | ✓ |
| vacalibration install fell back to GitHub source (not CRAN binary) and is recorded in the bootstrap log | ✓ |
| All 48 (algorithm, age_group, country) triples present | ✓ — version=20241004 |
| All five verification probes pass | ✓ |

Credentials in commits: NONE (verified via `git log -p -- scripts/ | grep -i password` → no matches).

**Plan 06 acceptance: PASSED.**
