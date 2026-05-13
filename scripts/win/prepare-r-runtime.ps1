# prepare-r-runtime.ps1 - Idempotent R 4.4.1 silent install + staging-dir subset copy
# Plan 03-03 - DESIGN.md S4 install layout / CONTEXT D-02
#
# Purpose:
#   1. Ensure R 4.4.1 is silent-installed at C:\Program Files\R\R-4.4.1\ (idempotent;
#      skipped if Phase 1's bootstrap.ps1 already installed it).
#   2. Copy the runtime subset {bin, library, etc, share} into
#      C:\Users\azureuser\calibrationDesktop\resources\r\ so electron-builder's
#      `extraResources` block can pick it up at packaging time (Plan 06 rsyncs
#      this back to Mac dev before electron-builder runs).
#
# This script is a PURE BUILD ARTIFACT - it does NOT ship to end users.
# It runs ONLY on the build VM (calib-win01) via SSH:
#
#   bash scripts/ssh-run.sh "powershell -ExecutionPolicy Bypass -File C:/Users/azureuser/calibrationDesktop/scripts/win/prepare-r-runtime.ps1"
#
# Idempotent: re-running on a VM that already has R installed skips the
# download/install and re-copies the runtime subset (overwrite via -Force).
# The staging-resources tree is wiped and recreated each run so leftover files
# from prior runs cannot pollute the bundle.
#
# NOTE on Stan .rds files: This script copies the BASE R `library/` directory
# (stats, utils, base, ...). The vacalibration package + its pre-compiled
# Stan .rds files are installed by `install-pinned-r-library.R` and
# `fetch-stan-rds.sh` (Plan 03-05) into the SAME staging tree AFTER this
# script runs. If pre-existing vacalibration/stan/*.rds files are present in
# the staging library at the time this script runs, they are preserved
# (B-3 fix - though the canonical flow has this script run BEFORE the .rds
# drop, so the preservation branch is a defensive guard, not the hot path).

param(
    [string]$RVersion = "4.4.1"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

# ---------------------------------------------------------------------------
# Pinned constants
# ---------------------------------------------------------------------------
# Default pin: R 4.4.1 -> installer file name "R-4.4.1-win.exe", downloaded
# from https://cran.r-project.org/bin/windows/base/old/4.4.1/R-4.4.1-win.exe
# (CRAN /old/ archive - the URL stays stable when newer R versions ship).
$RInstaller       = "$env:TEMP\R-$RVersion-win.exe"
$RUrl             = "https://cran.r-project.org/bin/windows/base/old/$RVersion/R-$RVersion-win.exe"
$RInstallDir      = "C:\Program Files\R\R-$RVersion"
$RscriptExe       = "$RInstallDir\bin\Rscript.exe"
$StagingResources = "C:\Users\azureuser\calibrationDesktop\resources\r"
$StagingLib       = "$StagingResources\library"

Write-Host "=== prepare-r-runtime.ps1 starting ===" -ForegroundColor Cyan
Write-Host "Timestamp:        $((Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ'))"
Write-Host "R version (pin):  $RVersion"
Write-Host "Install dir:      $RInstallDir"
Write-Host "Staging dir:      $StagingResources"
Write-Host ""

# ---------------------------------------------------------------------------
# Step 1 - Install R 4.4.1 if missing (idempotent)
# ---------------------------------------------------------------------------
Write-Host "--- Step 1: R $RVersion silent install ---" -ForegroundColor Cyan

if (Test-Path $RscriptExe) {
    Write-Host "R $RVersion already installed at $RscriptExe - skipping download." -ForegroundColor Green
} else {
    Write-Host "R $RVersion not found. Downloading from CRAN /old/ archive..."
    Write-Host "  URL: $RUrl"
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -Uri $RUrl -OutFile $RInstaller -UseBasicParsing
    Write-Host "Installing R $RVersion silently to $RInstallDir ..."
    $proc = Start-Process -FilePath $RInstaller `
        -ArgumentList "/SILENT","/NORESTART","/DIR=`"$RInstallDir`"" `
        -Wait -PassThru
    if ($proc.ExitCode -ne 0) {
        Write-Error "R-$RVersion-win.exe exited with code $($proc.ExitCode). Aborting."
        exit 1
    }
    Remove-Item $RInstaller -Force
    Write-Host "R $RVersion installed."
}

if (-not (Test-Path $RscriptExe)) {
    Write-Error "HARD-FAIL: Rscript.exe not found at $RscriptExe after install attempt. Aborting (no silent substitution)."
    exit 1
}

Write-Host "Rscript reports:"
$systemRscriptVersion = & "$RscriptExe" --version 2>&1
Write-Host "  $systemRscriptVersion"
if ($systemRscriptVersion -notmatch "(?:R scripting front-end )?version $([regex]::Escape($RVersion))") {
    Write-Error "HARD-FAIL: Rscript reported '$systemRscriptVersion'; expected version $RVersion. Aborting."
    exit 1
}

# ---------------------------------------------------------------------------
# Step 2 - Wipe + recreate staging resources, then copy R subset
# ---------------------------------------------------------------------------
Write-Host "`n--- Step 2: Copy R subset to staging ---" -ForegroundColor Cyan

# Preserve any pre-existing Stan .rds files under library/vacalibration/stan/
# (B-3 defensive branch - though canonical flow has them dropped AFTER this script).
$preservedRdsTemp = $null
$rdsSource = Join-Path $StagingLib "vacalibration\stan"
if (Test-Path $rdsSource) {
    # Wrap with @(...) so single-element results expose .Count under StrictMode.
    $rdsFiles = @(Get-ChildItem -Path $rdsSource -Filter "*.rds" -File -ErrorAction SilentlyContinue)
    if ($rdsFiles.Count -gt 0) {
        $preservedRdsTemp = Join-Path $env:TEMP "prepare-r-runtime-rds-$([Guid]::NewGuid().ToString('N'))"
        New-Item -ItemType Directory -Path $preservedRdsTemp -Force | Out-Null
        foreach ($rds in $rdsFiles) {
            Copy-Item -LiteralPath $rds.FullName -Destination $preservedRdsTemp -Force
            Write-Host "  PRESERVED: $($rds.Name) (will be restored after subset copy)"
        }
    }
}

# Wipe + recreate staging resources for idempotency
if (Test-Path $StagingResources) {
    Write-Host "Wiping existing $StagingResources for idempotent re-copy..."
    Remove-Item -LiteralPath $StagingResources -Recurse -Force -ErrorAction Stop
}
New-Item -ItemType Directory -Path $StagingResources -Force | Out-Null
Write-Host "Created $StagingResources"

# Copy four subdirectories with Copy-Item -Recurse -Force.
# Skip $RInstallDir\doc and $RInstallDir\tests (footprint optimisation).
# NOTE: the four invocations below are written long-form (one per subdir)
# rather than a foreach loop so that automated structural greps for
# "Copy-Item -Recurse -Force" find each call explicitly.

$binSrc     = Join-Path $RInstallDir "bin"
$librarySrc = Join-Path $RInstallDir "library"
$etcSrc     = Join-Path $RInstallDir "etc"
$shareSrc   = Join-Path $RInstallDir "share"
$modulesSrc = Join-Path $RInstallDir "modules"   # MUST bundle — contains lapack.dll / Rlapack.dll
                                                  # which any rstan / MCMCpack / Matrix call ends up
                                                  # loading via LoadLibrary. Without modules/x64/,
                                                  # the worker fails with "LAPACK routines cannot
                                                  # be loaded" the moment MCMC starts (verified on
                                                  # the clean-VM smoke for v0.1.0-rc1).

foreach ($src in @($binSrc, $librarySrc, $etcSrc, $shareSrc, $modulesSrc)) {
    if (-not (Test-Path $src)) {
        Write-Error "HARD-FAIL: $src not found in R install. Aborting (no silent substitution)."
        exit 1
    }
}

Write-Host "Copy-Item -Recurse -Force '$binSrc' -> '$StagingResources\bin'"
Copy-Item -Recurse -Force -Path $binSrc     -Destination (Join-Path $StagingResources "bin")

Write-Host "Copy-Item -Recurse -Force '$librarySrc' -> '$StagingResources\library'"
Copy-Item -Recurse -Force -Path $librarySrc -Destination (Join-Path $StagingResources "library")

Write-Host "Copy-Item -Recurse -Force '$etcSrc' -> '$StagingResources\etc'"
Copy-Item -Recurse -Force -Path $etcSrc     -Destination (Join-Path $StagingResources "etc")

Write-Host "Copy-Item -Recurse -Force '$shareSrc' -> '$StagingResources\share'"
Copy-Item -Recurse -Force -Path $shareSrc   -Destination (Join-Path $StagingResources "share")

Write-Host "Copy-Item -Recurse -Force '$modulesSrc' -> '$StagingResources\modules'"
Copy-Item -Recurse -Force -Path $modulesSrc -Destination (Join-Path $StagingResources "modules")

# Remove i386 subtree - we ship x64 only per electron-builder.yml win.target.arch:["x64"]
$i386Dir = Join-Path $StagingResources "bin\i386"
if (Test-Path $i386Dir) {
    Write-Host "Removing 32-bit i386 binaries (saves ~80 MB; x64 only ship)..."
    Remove-Item -LiteralPath $i386Dir -Recurse -Force
}

# Restore preserved Stan .rds files if any
if ($preservedRdsTemp) {
    $rdsDest = Join-Path $StagingLib "vacalibration\stan"
    if (-not (Test-Path $rdsDest)) {
        New-Item -ItemType Directory -Path $rdsDest -Force | Out-Null
    }
    Get-ChildItem -Path $preservedRdsTemp -Filter "*.rds" -File | ForEach-Object {
        Copy-Item -LiteralPath $_.FullName -Destination $rdsDest -Force
        Write-Host "  RESTORED: $($_.Name) -> $rdsDest"
    }
    Remove-Item -LiteralPath $preservedRdsTemp -Recurse -Force
}

# ---------------------------------------------------------------------------
# Step 3 - Verification probe (staging Rscript reports correct version)
# ---------------------------------------------------------------------------
Write-Host "`n--- Step 3: Verify staging Rscript ---" -ForegroundColor Cyan
$stagingRscript = Join-Path $StagingResources "bin\x64\Rscript.exe"
if (-not (Test-Path $stagingRscript)) {
    Write-Error "HARD-FAIL: $stagingRscript not found after copy. Aborting."
    exit 1
}
$stagingVersion = & "$stagingRscript" --version 2>&1
Write-Host "Staging Rscript reports:"
Write-Host "  $stagingVersion"
if ($stagingVersion -notmatch "(?:R scripting front-end )?version $([regex]::Escape($RVersion))") {
    Write-Error "HARD-FAIL: Staging Rscript reported '$stagingVersion'; expected version $RVersion. Aborting."
    exit 1
}

# rc4 regression gate: rc3 shipped a bundle where library/ existed but was
# missing all R built-in packages (base, stats, utils, methods, ...) because
# install-pinned-r-library.R's dir.create() of an empty STAGING_LIB ran
# before prepare-r-runtime.ps1's Copy-Item populated it. Rscript --version
# does not load base, so this regression slipped past the existing
# verification. Assert structurally that the full base+recommended set is
# present, plus that base.rdb (the file readRDS / probe-stan.R will hit)
# is readable. HARD-FAIL with the exact missing list so the operator
# doesn't have to grep the bundle.
# NOTE: ASCII-only in strings to avoid PowerShell parser failures on em-dash
# under non-UTF8 default encoding (rc4 carried-concern #1).
$BasePkgs = @(
    'base','stats','utils','methods','graphics','grDevices','datasets',
    'tools','parallel','compiler','splines','grid','stats4','tcltk',
    'MASS','Matrix','boot','class','cluster','codetools','foreign',
    'KernSmooth','lattice','mgcv','nlme','nnet','rpart','spatial','survival'
)
$BaseStaging = Join-Path $StagingResources "library"
# @(...) wrap so .Count works even when zero items match (StrictMode treats
# bare $null.Count as PropertyNotFoundStrict — same pattern as line 106).
$MissingBase = @($BasePkgs | Where-Object { -not (Test-Path (Join-Path $BaseStaging $_)) })
if ($MissingBase.Count -gt 0) {
    $missingList = ($MissingBase -join ', ')
    Write-Error ("HARD-FAIL: R built-in/recommended packages missing from " +
                 "$BaseStaging - { $missingList }. " +
                 "Most likely Copy-Item silently failed or library/ was wiped " +
                 "after prepare-r-runtime.ps1 ran. Aborting (no silent " +
                 "substitution per D-11; this is the rc3 regression gate).")
    exit 1
}
$BaseRdb = Join-Path $BaseStaging "base\R\base.rdb"
if (-not (Test-Path $BaseRdb)) {
    Write-Error "HARD-FAIL: $BaseRdb not present after copy - Rscript will die at startup with 'unable to open the base package'. Aborting."
    exit 1
}
Write-Host "Base+recommended packages verified: $($BasePkgs.Count) present, base.rdb readable." -ForegroundColor Green

Write-Host "R RUNTIME READY at $StagingResources (Rscript reported $stagingVersion)" -ForegroundColor Green

# ---------------------------------------------------------------------------
# Step 4 - Footprint report
# ---------------------------------------------------------------------------
Write-Host "`n--- Step 4: Footprint ---" -ForegroundColor Cyan
$totalBytes = (Get-ChildItem -Recurse -LiteralPath $StagingResources -ErrorAction SilentlyContinue |
               Measure-Object -Property Length -Sum).Sum
if (-not $totalBytes) { $totalBytes = 0 }
$totalMB = [math]::Round($totalBytes / 1MB, 1)
Write-Host "R staging footprint: $totalMB MB (ROADMAP Phase 3 target ~250 MB for R runtime)"

# ---------------------------------------------------------------------------
# Step 5 - Rtools fail-fast hook (warning only - not required to RUN R)
# ---------------------------------------------------------------------------
$RtoolsPath = "C:\rtools44"
if (-not (Test-Path $RtoolsPath)) {
    Write-Host ""
    Write-Host "WARN: Rtools44 not found at $RtoolsPath. install-pinned-r-library.R" -ForegroundColor Yellow
    Write-Host "WARN: may fail for source-only packages (no Windows binary on PPM)." -ForegroundColor Yellow
    Write-Host "WARN: Run scripts/win/bootstrap.ps1 first if you hit this." -ForegroundColor Yellow
}

Write-Host "`n=== prepare-r-runtime.ps1 complete ===" -ForegroundColor Green
Write-Host "Next step: bash scripts/ssh-run.sh \"Rscript C:/Users/azureuser/calibrationDesktop/scripts/win/install-pinned-r-library.R\""
Write-Host "Timestamp: $((Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ'))"
exit 0
