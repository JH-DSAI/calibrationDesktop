# bootstrap.ps1 - Idempotent R 4.4.1 + Rtools44 installer for calib-win01
# Run: powershell -ExecutionPolicy Bypass -File C:\Users\azureuser\bootstrap\bootstrap.ps1
# DESIGN.md S4.1, S4.2 / AUTOMATION.md S5.2
# Idempotent: detects existing installs and skips re-download.

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

Write-Host "=== calib-win01 bootstrap.ps1 starting ===" -ForegroundColor Cyan
Write-Host "Timestamp: $((Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ'))"

# ---------------------------------------------------------------------------
# 1. Detect and install R 4.4.1
# ---------------------------------------------------------------------------
$RVersion = "4.4.1"
$RInstallPath = "C:\Program Files\R\R-$RVersion"
$RscriptExe = "$RInstallPath\bin\Rscript.exe"

Write-Host "`n--- R $RVersion ---"
if (Test-Path $RscriptExe) {
    Write-Host "R $RVersion already installed at $RscriptExe - skipping download."
} else {
    Write-Host "R $RVersion not found. Downloading..."
    $RInstaller = "$env:TEMP\R-$RVersion-win.exe"
    $RUrl = "https://cloud.r-project.org/bin/windows/base/R-$RVersion-win.exe"
    Write-Host "Downloading $RUrl ..."
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -Uri $RUrl -OutFile $RInstaller -UseBasicParsing
    Write-Host "Installing R $RVersion silently..."
    $proc = Start-Process -FilePath $RInstaller `
        -ArgumentList "/SILENT /NORESTART" `
        -Wait -PassThru
    if ($proc.ExitCode -ne 0) {
        Write-Error "R installer exited with code $($proc.ExitCode)"
        exit 1
    }
    Remove-Item $RInstaller -Force
    Write-Host "R $RVersion installed."
}

# Verify Rscript is on PATH (add to PATH for this session if needed)
$rBinDir = "$RInstallPath\bin"
if (-not ($env:PATH -split ";" | Where-Object { $_ -eq $rBinDir })) {
    $env:PATH = "$rBinDir;$env:PATH"
}

Write-Host "Rscript version:"
& "$RscriptExe" --version

# ---------------------------------------------------------------------------
# 2. Detect and install Rtools44
# ---------------------------------------------------------------------------
$RtoolsPath = "C:\rtools44"
$RtoolsMakePath = "$RtoolsPath\usr\bin\make.exe"
$GccPath = "$RtoolsPath\x86_64-w64-mingw32.static.posix\bin\gcc.exe"

Write-Host "`n--- Rtools44 ---"
if ((Test-Path $RtoolsMakePath) -or (Test-Path $GccPath)) {
    Write-Host "Rtools44 already installed at $RtoolsPath - skipping download."
} else {
    Write-Host "Rtools44 not found. Downloading..."
    $RtoolsInstaller = "$env:TEMP\rtools44.exe"
    $RtoolsUrl = "https://cran.r-project.org/bin/windows/Rtools/rtools44/files/rtools44.exe"
    Write-Host "Downloading $RtoolsUrl ..."
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -Uri $RtoolsUrl -OutFile $RtoolsInstaller -UseBasicParsing
    Write-Host "Installing Rtools44 silently..."
    $proc = Start-Process -FilePath $RtoolsInstaller `
        -ArgumentList "/SILENT /NORESTART" `
        -Wait -PassThru
    if ($proc.ExitCode -ne 0) {
        Write-Error "Rtools44 installer exited with code $($proc.ExitCode)"
        exit 1
    }
    Remove-Item $RtoolsInstaller -Force
    Write-Host "Rtools44 installed."
}

# Print Rtools-bundled gcc version if available
Write-Host "Rtools gcc check:"
$gccCandidates = @(
    "$RtoolsPath\x86_64-w64-mingw32.static.posix\bin\gcc.exe",
    "$RtoolsPath\mingw64\bin\gcc.exe",
    "$RtoolsPath\usr\bin\gcc.exe"
)
$gccFound = $false
foreach ($gcc in $gccCandidates) {
    if (Test-Path $gcc) {
        Write-Host "  Found gcc at: $gcc"
        & $gcc --version 2>&1 | Select-Object -First 1
        $gccFound = $true
        break
    }
}
if (-not $gccFound) {
    Write-Host "  gcc not found in standard Rtools44 paths (may be in a different subdir)"
}

# ---------------------------------------------------------------------------
# 3. Verify PATH-available Rscript + R_HOME
# ---------------------------------------------------------------------------
Write-Host "`n--- Verification ---"
Write-Host "Rscript path: $(& where.exe Rscript 2>&1 | Select-Object -First 1)"
Write-Host "R_HOME: $(& "$RscriptExe" -e 'cat(R.home(),"\n")')"

# ---------------------------------------------------------------------------
# 4. Configure Makevars for Rtools (ensures rstan compilation works)
# ---------------------------------------------------------------------------
$MakevarsDirUser = "$env:USERPROFILE\.R"
$MakevarsPath = "$MakevarsDirUser\Makevars.win"
if (-not (Test-Path $MakevarsPath)) {
    Write-Host "`n--- Creating Makevars.win for Rtools toolchain ---"
    if (-not (Test-Path $MakevarsDirUser)) {
        New-Item -ItemType Directory -Path $MakevarsDirUser | Out-Null
    }
    # Point to Rtools44 toolchain
    Set-Content -Path $MakevarsPath -Value "BINPREF=C:/rtools44/x86_64-w64-mingw32.static.posix/bin/"
    Write-Host "Created $MakevarsPath"
} else {
    Write-Host "`n$MakevarsPath already exists - skipping."
}

# ---------------------------------------------------------------------------
# 5. Create user R library if it doesn't exist
# ---------------------------------------------------------------------------
$userLibPath = "C:\Users\azureuser\Documents\R\win-library\4.4"
if (-not (Test-Path $userLibPath)) {
    Write-Host "`n--- Creating user R library at $userLibPath ---"
    New-Item -ItemType Directory -Path $userLibPath -Force | Out-Null
    Write-Host "Created $userLibPath"
} else {
    Write-Host "`nUser R library already exists: $userLibPath"
}

Write-Host "`n=== bootstrap.ps1 complete ===" -ForegroundColor Green
Write-Host "R $RVersion and Rtools44 are present and verified."
Write-Host "Timestamp: $((Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ'))"
exit 0
