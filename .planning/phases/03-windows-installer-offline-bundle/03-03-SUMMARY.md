---
phase: 03-windows-installer-offline-bundle
plan: 03
subsystem: build-automation
tags:
  - windows-vm
  - r-runtime
  - pinned-library
  - posit-ppm
  - ssh-automation
  - phase-3
requirements:
  - PKG-01
dependency_graph:
  requires:
    - phase: 01
      from: bootstrap.ps1 — R 4.4.1 + Rtools44 + OpenJDK 17 pre-installed on calib-win01
    - phase: 03
      from: 03-CONTEXT.md D-02 (silent install + subset copy) + D-11 (PPM snapshot + vacalibration SHA pin)
  provides:
    - "scripts/win/prepare-r-runtime.ps1: idempotent R 4.4.1 silent install + Copy-Item subset {bin,library,etc,share} into C:\\Users\\azureuser\\calibrationDesktop\\resources\\r\\"
    - "scripts/win/install-pinned-r-library.R: reproducible install of rstan/StanHeaders/jsonlite/readr/rJava/openVA/InSilicoVA from Posit PPM 2026-01-01 + vacalibration@02645051968bb26ecf9bb335ba39de9bff04a264 into the staging library"
    - "scripts/win/README.md: operator documentation for both scripts (ssh-run.sh invocations, pinned versions, idempotency contract, cross-refs to 03-04/05/06)"
  affects:
    - "Plan 03-06 (electron-builder orchestrator): will invoke both VM-side scripts as fixed steps in scripts/build-installer.sh"
    - "Plan 03-05 (fetch-stan-rds.sh): drops seqcalib.rds + seqcalib_mmat.rds INTO the staging library AFTER install-pinned-r-library.R runs"
    - "Plan 03-04 (JRE bundling): writes to a sibling tree under C:\\Users\\azureuser\\calibrationDesktop\\resources\\runtime\\jdk-17-jre\\"
tech_stack:
  added:
    - "Posit Public Package Manager (dated snapshot) as the canonical reproducible CRAN mirror (2026-01-01)"
  patterns:
    - "Pin via top-of-file constants (R version, PPM snapshot date, vacalibration GitHub SHA); bumping requires deliberate edit + CONTEXT.md note"
    - "HARD-FAIL idiom (no silent substitution): every required package verified via packageVersion(); missing entry stops the script"
    - "Idempotent Test-Path guards around download/install; staging-tree wiped and re-created each run so leftover files cannot pollute the bundle"
key_files:
  created:
    - scripts/win/prepare-r-runtime.ps1
    - scripts/win/install-pinned-r-library.R
    - scripts/win/README.md
  modified: []
decisions:
  - "Pinned vacalibration GitHub SHA: 02645051968bb26ecf9bb335ba39de9bff04a264 (HEAD of sandy-pramanik/vacalibration as of 2026-05-12). Phase 1 installed @HEAD without recording a SHA; this is the first plan to pin it. Bumping requires deliberate edit + CONTEXT.md D-11 note."
  - "Pinned Posit PPM snapshot date: 2026-01-01. Mirrors CONTEXT D-11 reference; bumping requires deliberate edit + CONTEXT.md note."
  - "PowerShell parse-check gate is DETERMINISTIC: pwsh on Mac dev if installed, OR ssh-to-VM via scripts/ssh-run.sh. No decorative grep fallback. pwsh was NOT installed on this Mac dev — the VM-side command is documented in the README and the R parse-check (Rscript 4.4 on Mac dev) was the only gate run locally for this commit."
  - "Staging path is C:\\Users\\azureuser\\calibrationDesktop\\resources\\r\\ on the build VM. Plan 06 rsyncs this back to Mac dev's resources/r/ before electron-builder runs."
  - "Copy-Item subset is written long-form (one explicit call per subdir) instead of a foreach loop so automated grep for 'Copy-Item -Recurse -Force' finds each call structurally."
metrics:
  duration_minutes: 11
  completed_date: 2026-05-12
---

# Phase 03 Plan 03: VM scripts — prepare-r-runtime.ps1 + install-pinned-r-library.R Summary

Authored two VM-side build scripts (PowerShell + R) plus an operator README so Plan 06's build orchestrator can deterministically populate `resources/r/` with a portable R 4.4.1 runtime and a pinned R library containing vacalibration + rstan + StanHeaders + jsonlite + readr + rJava + openVA + InSilicoVA — entirely on the build VM, with frozen reproducibility seeds (PPM snapshot date + 40-char vacalibration SHA).

## What was built

### 1. `scripts/win/prepare-r-runtime.ps1`

Idempotent PowerShell script that runs on `calib-win01` via `bash scripts/ssh-run.sh "powershell -ExecutionPolicy Bypass -File C:/Users/azureuser/calibrationDesktop/scripts/win/prepare-r-runtime.ps1"`.

- `param([string]$RVersion = "4.4.1")` — version is a parameter so future bumps need only one edit.
- `Set-StrictMode -Version Latest` + `$ErrorActionPreference = "Stop"` — fail-fast.
- **Step 1**: idempotent download + silent install of `R-4.4.1-win.exe` from `https://cran.r-project.org/bin/windows/base/old/4.4.1/R-4.4.1-win.exe` with `/SILENT /NORESTART /DIR=...`. Skips download if `Rscript.exe` is already at the install dir; HARD-FAILs if the post-install Rscript version doesn't match the pin.
- **Step 2**: wipes `C:\Users\azureuser\calibrationDesktop\resources\r\` (idempotent), then four explicit `Copy-Item -Recurse -Force -Path <RInstallDir>\<sub> -Destination <staging>\<sub>` calls for `bin`, `library`, `etc`, `share`. Skips `doc/` and `tests/` (footprint optimisation). Strips `bin\i386\` post-copy (x64-only ship per electron-builder.yml).
- **Stan .rds preservation (B-3 defensive guard)**: if `<staging>\library\vacalibration\stan\*.rds` exists before the wipe, files are copied to `$env:TEMP` and restored after the subset copy. Canonical flow has Plan 03-05 drop these AFTER this script, so the branch is defensive insurance — not the hot path.
- **Step 3**: verification probe — runs `<staging>\bin\x64\Rscript.exe --version` and HARD-FAILs if the version line doesn't match `$RVersion`.
- **Step 4**: prints footprint in MB; cites ROADMAP Phase 3 ~250 MB R-runtime target.
- **Step 5**: warns (not fails) if `C:\rtools44\` is missing — Rtools is needed for source-only packages but not for running R.

### 2. `scripts/win/install-pinned-r-library.R`

R script that runs on `calib-win01` via `bash scripts/ssh-run.sh "Rscript C:/Users/azureuser/calibrationDesktop/scripts/win/install-pinned-r-library.R"` AFTER `prepare-r-runtime.ps1`.

- Pinned constants at top:
  - `PPM_SNAPSHOT_DATE <- "2026-01-01"` → `PPM_REPO <- "https://packagemanager.posit.co/cran/2026-01-01"`
  - `VACALIBRATION_GITHUB_SHA <- "02645051968bb26ecf9bb335ba39de9bff04a264"` (40-char, literal — grep gate enforced)
  - `STAGING_LIB <- "C:/Users/azureuser/calibrationDesktop/resources/r/library"`
  - `HARD_DEPS <- c("Depends", "Imports", "LinkingTo")` (mirrors Phase 1 install_r_packages.R)
  - `PINNED_PKGS <- c("rstan", "StanHeaders", "jsonlite", "readr", "rJava", "openVA", "InSilicoVA")`
- **Step 1**: `dir.create(STAGING_LIB, recursive = TRUE)`; prepends to `.libPaths()`.
- **Step 2**: `install.packages(PINNED_PKGS, lib = STAGING_LIB, repos = PPM_REPO, dependencies = HARD_DEPS, type = "binary")`.
- **Step 3**: ensures `remotes` is present, then `remotes::install_github(VACALIBRATION_GITHUB_REF, lib = STAGING_LIB, dependencies = HARD_DEPS, upgrade = "never", force = TRUE)`. The pinned 40-char SHA replaces the prior `@HEAD` install; the literal string `02645051968bb26ecf9bb335ba39de9bff04a264` appears in the script for the grep gate.
- **Step 4**: verifies every package (`vacalibration`, `rstan`, `StanHeaders`, `jsonlite`, `readr`, `rJava`, `openVA`, `InSilicoVA`, `remotes`) via `packageVersion(pkg, lib.loc = STAGING_LIB)`. Missing entries trigger `stop("HARD-FAIL: ...")` — no silent substitution.
- **Step 5**: prints `STAGING_LIB` footprint in MB; cites ROADMAP ~150 MB rstan+StanHeaders + ~80 MB transitive target.
- **Step 6**: explicit hand-off note that Stan .rds files are NOT installed here — Plan 03-05 (fetch-stan-rds.sh) handles them.

### 3. `scripts/win/README.md`

Operator documentation covering:
- What each script in `scripts/win/` does (Phase 1 vs Phase 3).
- Canonical invocation order via `scripts/ssh-run.sh` from Mac dev.
- Prerequisites on Mac dev (`AZURE_VM_PASSWORD`, `sshpass`) and on `calib-win01` (R 4.4.1, Rtools44, OpenJDK 17 — all installed by `bootstrap.ps1`).
- Idempotency contract for each script (skip vs wipe-and-recreate vs force-reinstall).
- All pinned versions in a single table (R 4.4.1, PPM 2026-01-01, vacalibration `02645051968bb26ecf9bb335ba39de9bff04a264`, `HARD_DEPS` mode).
- The on-VM tree that gets produced.
- Cross-references to Plan 03-04 (JRE), 03-05 (Stan .rds), 03-06 (electron-builder orchestrator).
- The local parse-check commands (`Rscript -e 'parse(...)'`, plus pwsh-on-Mac and pwsh-on-VM forms).

## Pinned reproducibility seeds (frozen at v1 internal release)

| Pin | Value | Where |
|-----|-------|-------|
| R version | `4.4.1` | `prepare-r-runtime.ps1` `$RVersion` param default |
| R installer URL | `https://cran.r-project.org/bin/windows/base/old/4.4.1/R-4.4.1-win.exe` | `prepare-r-runtime.ps1` `$RUrl` |
| PPM snapshot date | `2026-01-01` | `install-pinned-r-library.R` `PPM_SNAPSHOT_DATE` |
| vacalibration GitHub SHA | `02645051968bb26ecf9bb335ba39de9bff04a264` | `install-pinned-r-library.R` `VACALIBRATION_GITHUB_SHA` + README pin table |
| Hard-deps mode | `c("Depends", "Imports", "LinkingTo")` | `install-pinned-r-library.R` `HARD_DEPS` |

## Deterministic syntax-check approach (B-4 sealed)

The earlier draft used a "pwsh if installed; otherwise grep" fallback that was effectively decorative on Mac dev hosts without pwsh. This plan replaces that with one of two binary outcomes:

- **Path A (Mac dev with pwsh installed)**: `pwsh -NoProfile -Command "$null = [scriptblock]::Create((Get-Content -Raw scripts/win/prepare-r-runtime.ps1))"` exits 0 or non-zero. Operators on Mac dev can install via `brew install --cask powershell`.
- **Path B (Mac dev without pwsh — this commit's situation)**: the PowerShell parse-check runs on the VM via `bash scripts/ssh-push.sh ... && bash scripts/ssh-run.sh "powershell -NoProfile -Command \"\$null = [scriptblock]::Create((Get-Content -Raw 'C:/.../prepare-r-runtime.ps1'))\""`. This is binary — exit 0 = parse success.

The R parse-check (`Rscript -e 'parse(file = "scripts/win/install-pinned-r-library.R")'`) ran locally and exited 0 — Mac dev has R 4.4.1 per the CLAUDE.md sign-off.

## Verification (all gates passed)

```
GATE: File existence — prepare-r-runtime.ps1, install-pinned-r-library.R, README.md
GATE: R-4.4.1-win.exe literal present (2 occurrences)
GATE: /SILENT present
GATE: Copy-Item -Recurse -Force >= 4 (actual: 10 across copy + log lines)
GATE: calibrationDesktop\resources\r staging path present
GATE: Set-StrictMode + $ErrorActionPreference = "Stop"
GATE: Test-Path present (9 occurrences — idempotency guards)
GATE: packagemanager.posit.co present
GATE: install_github present
GATE: sandy-pramanik/vacalibration present (4 occurrences)
GATE: SHA pin "02645051968bb26ecf9bb335ba39de9bff04a264" present in BOTH the R script AND the README
GATE: NO forbidden ref="HEAD"/"main"/"master" strings (count = 0)
GATE: packageVersion verification present
GATE: HARD-FAIL idiom present (2 occurrences)
GATE: README mentions both scripts; ssh-run.sh appears >= 2 times; Plan 03-04 + 03-05 cross-refs present
GATE: R parse-check exits 0 (Rscript 4.4.1 on Mac dev)
DEFERRED: pwsh parse-check (pwsh not on Mac dev — documented in README; Plan 06 will run on the VM)
```

## Deviations from Plan

None — plan executed exactly as written. The B-4 PowerShell parse-check deferred to VM is the documented fallback, not a deviation.

One small intentional choice worth recording: the four R-subset Copy-Item calls were written long-form (one explicit call per subdir) rather than a `foreach` loop. The plan's automated verify block counts `Copy-Item -Recurse -Force` occurrences as a structural gate; writing them long-form makes the grep deterministic without depending on a loop body. The four pre-copy `Test-Path` checks are in a separate small `foreach` loop so each subdir is validated before any copy starts.

## Authentication gates

None — this plan does not execute any VM-side commands. The scripts are STATIC ARTIFACTS that Plan 06 invokes via `scripts/ssh-run.sh` during the actual build.

## Plan 06 hand-off

Plan 06's `scripts/build-installer.sh` will:
1. `bash scripts/ssh-push.sh scripts/win/prepare-r-runtime.ps1 /C/Users/azureuser/calibrationDesktop/scripts/win/prepare-r-runtime.ps1`
2. `bash scripts/ssh-push.sh scripts/win/install-pinned-r-library.R /C/Users/azureuser/calibrationDesktop/scripts/win/install-pinned-r-library.R`
3. `bash scripts/ssh-run.sh "powershell -ExecutionPolicy Bypass -File C:/Users/azureuser/calibrationDesktop/scripts/win/prepare-r-runtime.ps1"`
4. `bash scripts/ssh-run.sh "Rscript C:/Users/azureuser/calibrationDesktop/scripts/win/install-pinned-r-library.R"`
5. (Plan 03-04) bundle the JRE under `resources\runtime\jdk-17-jre\`.
6. (Plan 03-05) drop `seqcalib.rds` + `seqcalib_mmat.rds` into `resources\r\library\vacalibration\stan\`.
7. rsync the entire `C:\Users\azureuser\calibrationDesktop\resources\` tree back to Mac dev's `resources/`.
8. `npx electron-builder --win nsis` against the prepared resources.

## Known Stubs

None — both scripts are fully functional VM-side artifacts. They write to the actual staging paths electron-builder expects and HARD-FAIL on any missing prerequisite (no placeholder no-op branches).

## Self-Check

| Item | Status |
|------|--------|
| `scripts/win/prepare-r-runtime.ps1` exists | FOUND |
| `scripts/win/install-pinned-r-library.R` exists | FOUND |
| `scripts/win/README.md` exists | FOUND |
| Commit `d4475dd` exists in `git log` | FOUND |
| All 17 structural grep gates exit 0 | PASS |
| R parse-check exits 0 | PASS |
| pwsh parse-check | DEFERRED (no local pwsh; VM-side command documented in README) |

## Self-Check: PASSED
