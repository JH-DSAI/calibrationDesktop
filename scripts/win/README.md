# scripts/win/ - Windows VM build automation

This directory contains PowerShell + R scripts that run on the Azure Windows
build VM (`calib-win01`, see `AUTOMATION.md`) to prepare the bundled R runtime
and pinned R library for the v1 Windows installer.

These scripts are **pure build artifacts** - they do not ship to end users.
Plan 06 (`scripts/build-installer.sh`) invokes them as fixed steps in the
build pipeline before `electron-builder` runs.

## What this directory contains

| File | Phase | Purpose |
|------|-------|---------|
| `bootstrap.ps1` | Phase 1 | Idempotent system-wide install of R 4.4.1, Rtools44, and Microsoft OpenJDK 17 for the build VM. Run once during VM provisioning. |
| `install_r_packages.R` | Phase 1 | System-wide R package install (jsonlite, readr, rstan, vacalibration) into the VM's user library. Used by Phase 1 worker development. |
| `recompile_stan.R` | Phase 1 | Recompiles `seqcalib.rds` + `seqcalib_mmat.rds` from the Stan source in the installed vacalibration package. |
| `prepare-r-runtime.ps1` | **Phase 3 (this plan)** | Silent-install R 4.4.1 into `C:\Program Files\R\R-4.4.1\` (idempotent), then copy the runtime subset `{bin, library, etc, share}` into `C:\Users\azureuser\calibrationDesktop\resources\r\` for electron-builder packaging. |
| `install-pinned-r-library.R` | **Phase 3 (this plan)** | Install pinned R packages (rstan, StanHeaders, jsonlite, readr, rJava, openVA, InSilicoVA) from a Posit PPM dated snapshot, plus vacalibration from a pinned GitHub SHA, into the staging library `C:\Users\azureuser\calibrationDesktop\resources\r\library\`. |

## How to run from Mac dev (via SSH)

All five scripts run on `calib-win01` via the `scripts/ssh-run.sh` wrapper. The wrapper reads `AZURE_VM_PASSWORD` from `.env` (see `AUTOMATION.md` S2.4) so credentials never appear on the command line.

### Phase 3 build-step invocations (the canonical order)

```bash
# Step 1 - Sync this directory to the VM (Plan 06 does this for you; manual form shown)
bash scripts/ssh-push.sh scripts/win/prepare-r-runtime.ps1     /C/Users/azureuser/calibrationDesktop/scripts/win/prepare-r-runtime.ps1
bash scripts/ssh-push.sh scripts/win/install-pinned-r-library.R /C/Users/azureuser/calibrationDesktop/scripts/win/install-pinned-r-library.R

# Step 2 - Prepare the bundled R runtime (silent install + subset copy)
bash scripts/ssh-run.sh "powershell -ExecutionPolicy Bypass -File C:/Users/azureuser/calibrationDesktop/scripts/win/prepare-r-runtime.ps1"

# Step 3 - Install the pinned R library into the staging tree
bash scripts/ssh-run.sh "Rscript C:/Users/azureuser/calibrationDesktop/scripts/win/install-pinned-r-library.R"
```

### Phase 1 VM-provisioning invocations (for reference)

```bash
bash scripts/ssh-run.sh "powershell -ExecutionPolicy Bypass -File C:/Users/azureuser/bootstrap/bootstrap.ps1"
bash scripts/ssh-run.sh "Rscript C:/Users/azureuser/bootstrap/install_r_packages.R"
bash scripts/ssh-run.sh "Rscript C:/Users/azureuser/bootstrap/recompile_stan.R"
```

## Prerequisites

On the Mac dev host:
- `AZURE_VM_PASSWORD` set in `.env` at the project root (see `AUTOMATION.md` S2.4).
- `sshpass` installed (`brew install hudochenkov/sshpass/sshpass`).
- `calib-win01` reachable (`nc -w 5 20.230.8.21 22`).

On `calib-win01` (provisioned once by `bootstrap.ps1`):
- R 4.4.1 silent-installed at `C:\Program Files\R\R-4.4.1\`.
- Rtools44 at `C:\rtools44\` (needed for any source-only package install).
- Microsoft OpenJDK 17 at `C:\Program Files\Microsoft\jdk-17*\` with `JAVA_HOME` set machine-wide.

`prepare-r-runtime.ps1` will install R 4.4.1 itself if missing; it does NOT install Rtools or the JDK and will emit a warning if Rtools is absent.

## Idempotency

| Script | Re-run behaviour |
|--------|------------------|
| `prepare-r-runtime.ps1` | Skips R download if `Rscript.exe` is present at the install dir. Always wipes + recreates `C:\Users\azureuser\calibrationDesktop\resources\r\` so leftover files cannot pollute the bundle. Pre-existing `library\vacalibration\stan\*.rds` files are preserved across the wipe (defensive guard; canonical flow has them dropped AFTER this script). |
| `install-pinned-r-library.R` | `install.packages` skips packages already at the pinned version. `remotes::install_github(..., force=TRUE, upgrade="never")` always re-installs vacalibration but does not refetch its CRAN deps. |

Both scripts are safe to re-run; existing installs are skipped or overwritten in place.

## Pinned versions (v1 internal release seeds)

| Pin | Value | Where pinned |
|-----|-------|-------------|
| R | `4.4.1` | `prepare-r-runtime.ps1` `$RVersion` (param default) |
| R installer URL | `https://cran.r-project.org/bin/windows/base/old/4.4.1/R-4.4.1-win.exe` | `prepare-r-runtime.ps1` (CRAN /old/ archive - stable URL) |
| PPM snapshot date | `2026-01-01` | `install-pinned-r-library.R` `PPM_SNAPSHOT_DATE` |
| vacalibration GitHub SHA | `02645051968bb26ecf9bb335ba39de9bff04a264` | `install-pinned-r-library.R` `VACALIBRATION_GITHUB_SHA` |
| Hard-deps mode | `c("Depends", "Imports", "LinkingTo")` | `install-pinned-r-library.R` `HARD_DEPS` |

vacalibration is **not on CRAN** - the SHA pin is the only integrity seed for the package. Phase 1's `calib-win01-bootstrap-log.md` installed `@HEAD` without recording a SHA; this is the first plan to pin it. Bumping any of these pins requires a deliberate edit + a brief note in `.planning/phases/03-windows-installer-offline-bundle/03-CONTEXT.md` D-11.

## What gets produced on calib-win01

After both scripts run successfully:

```
C:\Users\azureuser\calibrationDesktop\resources\r\
  bin\
    x64\
      Rscript.exe
      R.exe
      ... (R.dll, Rblas.dll, ...)
  library\
    base\
    stats\
    utils\
    ...
    rstan\
    StanHeaders\
    jsonlite\
    readr\
    rJava\
    openVA\
    InSilicoVA\
    vacalibration\
    ... (transitive deps)
  etc\
    Rprofile.site
    Renviron.site
    repositories
    ...
  share\
    locale\
    ...
```

Plan 06 rsyncs this entire `resources\r\` tree back to the Mac dev's `resources/r/` directory before `electron-builder` runs. The `extraResources` block in `electron-builder.yml` then packages it into the final `.exe`.

## Cross-references

- **Plan 03-04 (JRE bundling)** writes to `C:\Users\azureuser\calibrationDesktop\resources\runtime\jdk-17-jre\` - sibling tree to `resources\r\`.
- **Plan 03-05 (Stan .rds fetch)** writes to `C:\Users\azureuser\calibrationDesktop\resources\r\library\vacalibration\stan\` - drops `seqcalib.rds` + `seqcalib_mmat.rds` AFTER `install-pinned-r-library.R` runs.
- **Plan 03-06 (electron-builder orchestrator)** runs all three (R runtime, JRE, Stan .rds) and invokes `electron-builder` against the prepared `resources/` tree.
- All three subtrees (`resources\r`, `resources\runtime`, `resources\samples`) are picked up by `electron-builder.yml`'s `extraResources` block.

## Local parse-check (before pushing to VM)

Verify the scripts parse correctly without running them:

```bash
# R parse-check (Rscript 4.4 is on Mac dev per CLAUDE.md sign-off)
Rscript -e 'parse(file="scripts/win/install-pinned-r-library.R")'

# PowerShell parse-check - if pwsh is installed on Mac dev:
pwsh -NoProfile -Command '$null = [scriptblock]::Create((Get-Content -Raw scripts/win/prepare-r-runtime.ps1))'

# Otherwise run on the VM:
bash scripts/ssh-push.sh scripts/win/prepare-r-runtime.ps1 /C/Users/azureuser/calibrationDesktop/scripts/win/prepare-r-runtime.ps1
bash scripts/ssh-run.sh "powershell -NoProfile -Command \"\$null = [scriptblock]::Create((Get-Content -Raw 'C:/Users/azureuser/calibrationDesktop/scripts/win/prepare-r-runtime.ps1'))\""
```

Both gates exit 0 on parse success, non-zero on syntax error - no decorative grep fallback.
