# prepare-jre.ps1 - Idempotent Microsoft OpenJDK 17 LTS bundle for the v1 installer
# Plan 03-04 - DESIGN.md S4 install layout / CONTEXT D-03 / W-2 (full JDK locked for v1)
#
# Purpose:
#   1. Download Microsoft OpenJDK 17 LTS for Windows x64 from aka.ms (Microsoft
#      ships JDK, not a JRE-only build for 17 - we redistribute the full JDK).
#   2. Unpack into C:\Users\azureuser\calibrationDesktop\resources\runtime\jdk-17-jre\
#      so electron-builder's `extraResources` block picks it up. The directory
#      name "jdk-17-jre" is kept per CONTEXT.md D-03 even though we ship the
#      full JDK in v1 (the runtime image is what end-users see; rJava only
#      needs JAVA_HOME + bin/java.exe + the runtime image).
#   3. Verify the staged java.exe reports version 17.x.
#   4. Copy the upstream LICENSE file to a sibling location so
#      `aggregate-licenses.R` can include the GPLv2 + Classpath Exception body
#      in `resources/THIRD_PARTY_LICENSES.md` without re-walking the JRE tree.
#
# W-2 lock (v1 internal release): ship the FULL Microsoft OpenJDK 17 (~180 MB
# unpacked). jlink-trim to a ~80 MB JRE-only image is preserved as a $UseJlink
# toggle (default $false) for v2 external release. ROADMAP Phase 3 estimated
# total installer size is ~670 MB with the full JDK (was ~570 MB when JRE-only
# was assumed).
#
# This script is a PURE BUILD ARTIFACT - it does NOT ship to end users.
# It runs ONLY on the build VM (calib-win01) via SSH:
#
#   bash scripts/ssh-run.sh "powershell -ExecutionPolicy Bypass -File C:/Users/azureuser/calibrationDesktop/scripts/win/prepare-jre.ps1"
#
# Idempotent: re-running on a VM that already has the JRE staged (java.exe
# present at the staging path) skips download + unpack and only re-verifies.
# The download URL (aka.ms) redirects to a signed Microsoft CDN endpoint;
# integrity for v1 internal release relies on Microsoft's distribution.

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

# ---------------------------------------------------------------------------
# Pinned constants
# ---------------------------------------------------------------------------

# v1 default: ship the full Microsoft OpenJDK 17 (~180 MB unpacked).
# v2 external release: flip to $true to invoke jlink during build for a
# ~80 MB JRE-only image. The jlink trim path is intentionally NOT implemented
# in this v1 script; flipping $true today would short-circuit to a NOT
# IMPLEMENTED stop. The toggle is preserved as forward-compat scaffolding so
# v2 can flip the literal without restructuring the script. NOTE for v2:
# setting $UseJlink = $true rolls the ROADMAP Phase 3 size estimate back from
# ~670 MB to ~570 MB.
$UseJlink = $false

# Microsoft OpenJDK 17 LTS distribution URL. aka.ms redirect points at the
# stable Microsoft CDN endpoint for "microsoft-jdk-17-windows-x64.zip".
# Microsoft does NOT publish a JRE-only download for 17; we redistribute the
# full JDK and let rJava resolve JAVA_HOME against it.
$JdkUrl  = "https://aka.ms/download-jdk/microsoft-jdk-17-windows-x64.zip"
$JdkZip  = "$env:TEMP\microsoft-jdk-17-windows-x64.zip"

$Staging = "C:\Users\azureuser\calibrationDesktop\resources\runtime"
$JreDir  = "$Staging\jdk-17-jre"
$JavaExe = "$JreDir\bin\java.exe"

# License sidecar - aggregate-licenses.R reads this path so it does not have
# to know the internal JDK directory layout (varies between MS JDK builds).
$LicenseSidecar = "$Staging\jdk-17-jre-LICENSE.txt"

Write-Host "=== prepare-jre.ps1 starting ===" -ForegroundColor Cyan
Write-Host "Timestamp:        $((Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ'))"
Write-Host "JDK URL:          $JdkUrl"
Write-Host "Staging dir:      $Staging"
Write-Host "JRE dir:          $JreDir"
Write-Host "java.exe path:    $JavaExe"
Write-Host "UseJlink (v2):    $UseJlink"
Write-Host ""

if ($UseJlink) {
    Write-Error "HARD-FAIL: \$UseJlink = \$true is a v2 external-release option. The jlink-trim path is NOT implemented in this v1 script. Set \$UseJlink = \$false or implement the jlink branch first."
    exit 1
}

# ---------------------------------------------------------------------------
# Step 1 - Idempotency: skip download if java.exe already staged
# ---------------------------------------------------------------------------
Write-Host "--- Step 1: Idempotency check ---" -ForegroundColor Cyan

if (Test-Path $JavaExe) {
    Write-Host "JRE already staged at $JavaExe - skipping download." -ForegroundColor Green
    $skipDownload = $true
} else {
    Write-Host "java.exe not found at $JavaExe - will download + unpack."
    $skipDownload = $false
}

# ---------------------------------------------------------------------------
# Step 2 - Download Microsoft OpenJDK 17 ZIP
# ---------------------------------------------------------------------------
if (-not $skipDownload) {
    Write-Host "`n--- Step 2: Download Microsoft OpenJDK 17 ---" -ForegroundColor Cyan
    Write-Host "  URL: $JdkUrl"
    Write-Host "  Dest: $JdkZip"

    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        Invoke-WebRequest -Uri $JdkUrl -OutFile $JdkZip -UseBasicParsing
    } catch {
        Write-Error "HARD-FAIL: Download of $JdkUrl failed: $($_.Exception.Message). Aborting (no silent substitution)."
        exit 1
    }

    if (-not (Test-Path $JdkZip)) {
        Write-Error "HARD-FAIL: Download reported success but $JdkZip does not exist. Aborting."
        exit 1
    }

    $zipBytes = (Get-Item $JdkZip).Length
    $zipMB    = [math]::Round($zipBytes / 1MB, 1)
    Write-Host "Download complete: $JdkZip ($zipMB MB)"
}

# ---------------------------------------------------------------------------
# Step 3 - Unpack the ZIP, locate the inner jdk-17.x.y.z+w dir, move to $JreDir
# ---------------------------------------------------------------------------
if (-not $skipDownload) {
    Write-Host "`n--- Step 3: Unpack to staging ---" -ForegroundColor Cyan

    if (-not (Test-Path $Staging)) {
        New-Item -ItemType Directory -Path $Staging -Force | Out-Null
        Write-Host "Created $Staging"
    }

    # If a partial / stale $JreDir exists, remove it before unpack.
    if (Test-Path $JreDir) {
        Write-Host "Removing pre-existing (incomplete) $JreDir before unpack..."
        Remove-Item -LiteralPath $JreDir -Recurse -Force
    }

    $TempExtract = Join-Path $env:TEMP ("jdk-extract-" + [Guid]::NewGuid().ToString("N"))
    New-Item -ItemType Directory -Path $TempExtract -Force | Out-Null
    Write-Host "Temp extract dir: $TempExtract"

    Write-Host "Expand-Archive '$JdkZip' -> '$TempExtract'"
    Expand-Archive -Path $JdkZip -DestinationPath $TempExtract -Force

    # Microsoft's ZIP contains a single top-level directory like
    # `jdk-17.0.13+11`. Find it via Get-ChildItem -Directory.
    # Wrap with @(...) so $innerDirs is always an array — Get-ChildItem
    # returns a bare object (no .Count) when exactly one match exists, and
    # Set-StrictMode rejects ".Count" on non-arrays.
    $innerDirs = @(Get-ChildItem -Path $TempExtract -Directory)
    if ($innerDirs.Count -lt 1) {
        Write-Error "HARD-FAIL: No top-level directory found inside $JdkZip after Expand-Archive. Aborting."
        exit 1
    }
    $innerDir = $innerDirs[0]
    Write-Host "Inner JDK dir: $($innerDir.FullName) -> $JreDir"

    Move-Item -LiteralPath $innerDir.FullName -Destination $JreDir -Force

    # Cleanup
    Remove-Item -LiteralPath $JdkZip      -Force      -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $TempExtract -Recurse -Force -ErrorAction SilentlyContinue
    Write-Host "Cleaned up $JdkZip and $TempExtract"
}

# ---------------------------------------------------------------------------
# Step 4 - Verify staged java.exe -version reports 17.x
# ---------------------------------------------------------------------------
Write-Host "`n--- Step 4: Verify staged java.exe -version ---" -ForegroundColor Cyan

if (-not (Test-Path $JavaExe)) {
    Write-Error "HARD-FAIL: $JavaExe not found after unpack. Aborting (no silent substitution)."
    exit 1
}

# `java -version` writes to stderr by convention; merge both streams.
# `$ErrorActionPreference = 'Stop'` (set at top of script) treats any
# stderr line from a native command as a terminating error — including
# benign info lines like the openjdk banner. Drop to Continue around
# this call so the version-string capture below succeeds.
$prevEAP = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
$javaVersionOutput = & "$JavaExe" -version 2>&1 | Out-String
$ErrorActionPreference = $prevEAP
Write-Host "java -version output:"
Write-Host $javaVersionOutput

if ($LASTEXITCODE -ne 0) {
    Write-Error "HARD-FAIL: $JavaExe -version exited with $LASTEXITCODE. Aborting."
    exit 1
}

if ($javaVersionOutput -notmatch 'openjdk version "17\.') {
    Write-Error "HARD-FAIL: java reported a version that does not start with 17.x. Got: $javaVersionOutput"
    exit 1
}

Write-Host "JRE READY at $JreDir (java reported 17.x)" -ForegroundColor Green

# ---------------------------------------------------------------------------
# Step 5 - Footprint report
# ---------------------------------------------------------------------------
Write-Host "`n--- Step 5: Footprint ---" -ForegroundColor Cyan
$totalBytes = (Get-ChildItem -Recurse -LiteralPath $JreDir -ErrorAction SilentlyContinue |
               Measure-Object -Property Length -Sum).Sum
if (-not $totalBytes) { $totalBytes = 0 }
$totalMB = [math]::Round($totalBytes / 1MB, 1)
Write-Host "JRE staging footprint: $totalMB MB (W-2 expectation: ~180 MB full JDK; ROADMAP Phase 3 total ~670 MB)"

# ---------------------------------------------------------------------------
# Step 6 - License sidecar copy (GPLv2 + Classpath Exception)
# ---------------------------------------------------------------------------
Write-Host "`n--- Step 6: License sidecar copy ---" -ForegroundColor Cyan

# Microsoft JDK builds vary: legal\LICENSE is the standard layout, but a
# minority of builds use a plain LICENSE at the root. NOTICE is always
# present and at least carries the upstream attribution.
$licenseCandidates = @(
    (Join-Path $JreDir "legal\LICENSE"),
    (Join-Path $JreDir "LICENSE"),
    (Join-Path $JreDir "NOTICE")
)

$licenseFound = $false
foreach ($candidate in $licenseCandidates) {
    if (Test-Path $candidate) {
        Copy-Item -LiteralPath $candidate -Destination $LicenseSidecar -Force
        Write-Host "Copied $candidate -> $LicenseSidecar"
        $licenseFound = $true
        break
    }
}

if (-not $licenseFound) {
    Write-Host "WARN: no LICENSE/NOTICE found in $JreDir. Staging a stub - verify before release." -ForegroundColor Yellow
    $stub = @"
LICENSE file was expected at $JreDir\legal\LICENSE; fallback used. Verify before release.

Microsoft OpenJDK 17 LTS is distributed under the GNU General Public License,
version 2, with the Classpath Exception. The upstream license text is at:

  https://github.com/microsoft/openjdk/blob/main/LICENSE
"@
    Set-Content -LiteralPath $LicenseSidecar -Value $stub -Encoding UTF8
}

Write-Host "`n=== prepare-jre.ps1 complete ===" -ForegroundColor Green
Write-Host "Next step: bash scripts/ssh-run.sh \"Rscript C:/Users/azureuser/calibrationDesktop/scripts/win/aggregate-licenses.R\""
Write-Host "Timestamp: $((Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ'))"
exit 0
