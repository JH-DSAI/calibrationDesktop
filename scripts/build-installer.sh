#!/usr/bin/env bash
# build-installer.sh — End-to-end Mac→SSH→VM build orchestrator.
#
# Plan 03-06 — CONTEXT D-01 / D-09 / D-18.
#
# Runs on Mac dev. Takes a clean checkout and produces an unsigned NSIS .exe
# installer in `dist/` by orchestrating every Plan 03 artifact in sequence on
# calib-win01 (electron-builder cannot cross-build NSIS reliably from macOS).
#
# B-3 step ordering (CRITICAL — see plan 03-06):
#   The Stan .rds drop runs AFTER prepare-r-runtime.ps1 (which wipes
#   resources/r/) AND install-pinned-r-library.R (which installs vacalibration
#   with an empty stan/ subdir). Running fetch-stan-rds.sh BEFORE the
#   prepare/install pair would result in the wipe deleting the .rds.
#
# Build sequence (12 steps + Step 0):
#   0. Capture commit SHA + ISO timestamp + write build/build-info.json
#   1. Preflight VM (scripts/build/preflight-vm.sh)
#   2. Pre-clean VM staging + push repo to calib-win01:C:/Users/azureuser/calibrationDesktop/
#   3. VM: prepare-r-runtime.ps1 (R 4.4.1 silent install + subset copy)
#   4. VM: install-pinned-r-library.R (vacalibration + transitive deps)
#   5. VM: drop Stan .rds INTO staging library (Copy-Item server-side; B-3 fix)
#   6. VM: prepare-jre.ps1 (Microsoft OpenJDK 17 unpack)
#   7. VM: npm ci
#   8. VM: npm run build (electron-vite)
#   9. VM: aggregate-licenses.R (THIRD_PARTY_LICENSES.md aggregate; runs LAST
#      so it sees the populated R library + node_modules + JRE sidecar)
#  10. VM: npx electron-builder --win nsis (defense-in-depth: VACAL_COMMIT_SHA
#      + VACAL_BUILD_TIMESTAMP env vars set — primary source is build-info.json)
#  11. scp the .exe back to Mac dev's dist/ + size sanity check
#  12. Print final summary banner (artifact path + size + commit + timestamp)
#
# Each step logs to dist/build-${ISO-timestamp}.log via `tee -a`.
# Fail-fast: any non-zero exit aborts the chain.
#
# JOB-07 privacy: AZURE_VM_PASSWORD is loaded by scripts/ssh-run.sh + scripts/
# ssh-push.sh from .env; it is NEVER echoed in this script or in the build log.
# `set -x` is NOT enabled.

set -euo pipefail

# -----------------------------------------------------------------------------
# Setup — anchor cwd at PROJECT_ROOT, mirror all output to dist/build-${ts}.log
# -----------------------------------------------------------------------------

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_ROOT"

mkdir -p dist
TS=$(date -u +%Y%m%dT%H%M%SZ)
LOG="dist/build-${TS}.log"

# Mirror stdout + stderr into the log (tee -a appends so a re-run with the
# same TS keeps history; in practice TS is unique per second).
exec > >(tee -a "$LOG") 2>&1

echo "=== build-installer.sh starting at ${TS} ==="
echo "    Project root: ${PROJECT_ROOT}"
echo "    Build log:    ${LOG}"
echo ""

# -----------------------------------------------------------------------------
# Load .env for AZURE_VM_PASSWORD + host/user defaults (used by scp-back).
# scripts/ssh-run.sh + scripts/ssh-push.sh do their own .env loading; we only
# need the credentials here for the final scp pull in Step 11.
# -----------------------------------------------------------------------------

ENV_FILE="$PROJECT_ROOT/.env"
if [ ! -f "$ENV_FILE" ]; then
  echo "ERROR: .env not found at $ENV_FILE" >&2
  echo "  Set AZURE_VM_PASSWORD in .env before running this build." >&2
  exit 1
fi

# shellcheck source=/dev/null
set -a
# shellcheck source=../.env
source "$ENV_FILE"
set +a

if [ -z "${AZURE_VM_PASSWORD:-}" ]; then
  echo "ERROR: AZURE_VM_PASSWORD is not set in $ENV_FILE" >&2
  exit 1
fi

VM_USER="${AZURE_VM_USERNAME:-azureuser}"
VM_HOST="${AZURE_VM_PUBLIC_IP:-20.230.8.21}"
VM_REPO="/C/Users/azureuser/calibrationDesktop"
VM_REPO_PS="C:/Users/azureuser/calibrationDesktop"

# -----------------------------------------------------------------------------
# STEP 0 — Capture commit SHA + ISO timestamp + write build/build-info.json
# -----------------------------------------------------------------------------
#
# This is the canonical persistence source for Plan 01's shell:get-diagnostics
# handler. Plan 01 reads commitSha + buildTimestamp from build/build-info.json
# at packaged-mode runtime via process.resourcesPath/build/build-info.json.
# Plan 02's electron-builder.yml extraResources entry packs build/build-info.json
# into the installer's resources/build/ directory.
#
# Env vars VACAL_COMMIT_SHA / VACAL_BUILD_TIMESTAMP set in Step 10 are a
# defense-in-depth fallback; the JSON file is the production source.

echo "### STEP 0 — Capture commit SHA + ISO timestamp + write build/build-info.json"

COMMIT_SHA="$(git rev-parse HEAD)"
BUILD_TIMESTAMP="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

mkdir -p build
# Plan 01's shell:get-diagnostics handler reads this file at packaged-mode runtime
# via process.resourcesPath/build/build-info.json. Plan 02's electron-builder.yml
# extraResources entry packs build/build-info.json into the installer.
cat > build/build-info.json <<JSON
{
  "commit": "${COMMIT_SHA}",
  "buildTimestamp": "${BUILD_TIMESTAMP}",
  "builtBy": "scripts/build-installer.sh"
}
JSON

echo "    commit=${COMMIT_SHA:0:12}  timestamp=${BUILD_TIMESTAMP}"
echo "    wrote build/build-info.json (Plan 01 diagnostics + Plan 02 extraResources contract)"
echo ""

# -----------------------------------------------------------------------------
# STEP 1 — Preflight VM
# -----------------------------------------------------------------------------

echo "### STEP 1 — Preflight calib-win01 (scripts/build/preflight-vm.sh)"
bash "$PROJECT_ROOT/scripts/build/preflight-vm.sh"
echo ""

# -----------------------------------------------------------------------------
# STEP 2 — Pre-clean VM staging + push repo
# -----------------------------------------------------------------------------
#
# Pre-clean is required so a previous failed run cannot leave behind stale
# node_modules / dist / out paths that confuse the next pass.
#
# Push strategy (CONTEXT decision Option B): scp -r per top-level entry.
# Rsync is preferred but Windows OpenSSH does not bundle rsync; v2 may
# install rsync on the VM and switch to a single `rsync --delete` call.

echo "### STEP 2 — Pre-clean VM staging + push repo to ${VM_USER}@${VM_HOST}:${VM_REPO_PS}/"

# Pre-clean: remove and recreate the VM staging directory. rc3 regression:
# Remove-Item -Recurse failed when a macOS-rsync shadow file (literally
# named `._.`) survived in the staging tree. The trailing dot in the
# filename triggers Win32 path normalization (Windows strips trailing
# dots), so Remove-Item -LiteralPath can't even SEE the file - it asks
# for `._` and gets ItemNotFound. PowerShell's Get-ChildItem CAN list
# the file (uses raw NTFS APIs), but every deletion path through the
# Win32 layer fails silently. The fix: use cmd.exe's `rmdir /s /q`,
# which uses different APIs that handle the trailing-dot case
# correctly. Verify Test-Path is False before continuing.
# Convert forward-slash path to backslash for cmd.exe.
VM_REPO_CMD="${VM_REPO_PS//\//\\}"
echo "    [2a] Pre-clean: removing ${VM_REPO_PS}/ if present (via cmd rmdir /s /q)"
bash "$PROJECT_ROOT/scripts/ssh-run.sh" \
  "cmd /c \"if exist ${VM_REPO_CMD} rmdir /s /q ${VM_REPO_CMD} & if exist ${VM_REPO_CMD} (echo HARD-FAIL: pre-clean could not delete ${VM_REPO_CMD} 1>&2 & exit 1) else exit 0\""
bash "$PROJECT_ROOT/scripts/ssh-run.sh" \
  "powershell -NoProfile -Command \"New-Item -ItemType Directory -Force -Path '${VM_REPO_PS}' | Out-Null; exit 0\""

# Push strategy: prefer rsync (faster diff over the wire) and fall back to
# `scp -r` per top-level entry if rsync isn't available locally or fails.
# rsync NOTE (v1): Windows OpenSSH on calib-win01 does not bundle rsync. Most
# attempts will fall through to the scp path below. The rsync branch remains
# for v2 (after Phase-N installs rsync on the VM).
SCP_FALLBACK=0
echo "    [2b] Push repo (excluding node_modules, dist, out, .git, resources/r/library, resources/runtime)"
if command -v rsync >/dev/null 2>&1; then
  echo "         Attempting rsync push (v2 path — will fall back to scp if VM has no rsync)..."
  # CR-01: use `sshpass -e` (env-var form) instead of `-p "$PWD"` to keep the
  # VM password out of the local `ps auxww` / `/proc/<pid>/cmdline` listing.
  # SSHPASS env var is read by sshpass directly and never appears in argv.
  export SSHPASS="$AZURE_VM_PASSWORD"
  # CR-02: explicitly exclude .env (contains AZURE_VM_PASSWORD), .planning,
  # .claude, and tmp from the rsync push. The .env file would otherwise
  # land on the VM at C:/Users/azureuser/calibrationDesktop/.env and
  # persist across the build (no later step removes it).
  if ! rsync -avz --delete \
      --exclude=node_modules \
      --exclude=dist \
      --exclude=out \
      --exclude=.git \
      --exclude=.env \
      --exclude=.planning \
      --exclude=.claude \
      --exclude=tmp \
      --exclude=resources/r/library \
      --exclude=resources/runtime \
      -e "sshpass -e ssh -o StrictHostKeyChecking=no" \
      ./ "${VM_USER}@${VM_HOST}:${VM_REPO}/" 2>&1; then
    echo "         rsync failed (likely no rsync on VM); falling back to scp -r per top-level entry."
    SCP_FALLBACK=1
  fi
else
  SCP_FALLBACK=1
fi

if [ "$SCP_FALLBACK" = "1" ]; then
  # Per-entry scp opens one TCP connection per top-level dir/file — 15+ rapid
  # connections trip the VM sshd's MaxStartups limit and abort the build with
  # "Connection reset by peer". Pipe a single tar stream over one ssh session
  # instead. Windows 10+ OpenSSH ships with bsdtar at C:\Windows\System32\tar.exe
  # so the remote side decompresses natively without needing Cygwin/MSYS.
  echo "         Using tar | ssh 'tar -xf -' (single connection)..."
  export SSHPASS="$AZURE_VM_PASSWORD"
  tar \
    --exclude=./node_modules \
    --exclude=./dist \
    --exclude=./out \
    --exclude=./.git \
    --exclude=./.env \
    --exclude=./.planning \
    --exclude=./.claude \
    --exclude=./tmp \
    --exclude=./resources/r/library \
    --exclude=./resources/runtime \
    -cf - . \
    | sshpass -e ssh \
        -o StrictHostKeyChecking=no \
        -o ConnectTimeout=30 \
        "${VM_USER}@${VM_HOST}" \
        "tar -xf - -C ${VM_REPO_PS}"
fi

# CR-02 defense-in-depth: even after excluding .env from rsync, run a
# best-effort `Remove-Item` on the VM to scrub any .env left over from a
# previous build (e.g., before this fix landed) or a future regression in
# the rsync filter. -ErrorAction SilentlyContinue so the build does not
# abort when .env is already absent (the common case).
echo "    [2c] Defense-in-depth: Remove-Item ${VM_REPO_PS}/.env (SilentlyContinue)"
bash "$PROJECT_ROOT/scripts/ssh-run.sh" \
  "powershell -NoProfile -Command \"if (Test-Path '${VM_REPO_PS}/.env') { Remove-Item -Force '${VM_REPO_PS}/.env' }; exit 0\""
echo ""

# -----------------------------------------------------------------------------
# STEP 3 — VM: prepare R runtime (silent install + subset copy)
# -----------------------------------------------------------------------------
#
# B-3 ordering note: this step WIPES C:/Users/azureuser/calibrationDesktop/
# resources/r/ before populating. Any Stan .rds dropped before this step would
# be deleted. The Stan .rds drop is sequenced AFTER this and after
# install-pinned-r-library.R (which creates the empty stan/ subdir).

echo "### STEP 3 — VM: prepare-r-runtime.ps1 (R 4.4.1 silent install + subset copy)"
bash "$PROJECT_ROOT/scripts/ssh-run.sh" \
  "powershell -ExecutionPolicy Bypass -File ${VM_REPO_PS}/scripts/win/prepare-r-runtime.ps1"
echo ""

# -----------------------------------------------------------------------------
# STEP 4 — VM: install pinned R library (vacalibration + transitive deps)
# -----------------------------------------------------------------------------
#
# After this step, ${VM_REPO_PS}/resources/r/library/vacalibration/stan/ exists
# as an empty subdirectory of the freshly-installed package (the PPM/GitHub
# install does not ship the compiled .rds).

echo "### STEP 4 — VM: install-pinned-r-library.R (vacalibration + transitive deps)"
bash "$PROJECT_ROOT/scripts/ssh-run.sh" \
  "\"C:\\Program Files\\R\\R-4.4.1\\bin\\Rscript.exe\" ${VM_REPO_PS}/scripts/win/install-pinned-r-library.R"
echo ""

# rc4 regression gate (defense in depth): even though prepare-r-runtime.ps1
# now hard-fails on missing base packages, assert one more time from the
# orchestrator's side. install-pinned-r-library.R's .libPaths()
# restriction trick + install.packages writes into STAGING_LIB; nothing in
# that script should wipe base/, but the rc3 failure showed that a
# prepare-r-runtime.ps1 run could be silently partial under leftover-state
# conditions. If THAT happens, base.rdb is the canonical missing file —
# without it Rscript dies at startup. Catch it here before electron-builder
# bakes a broken bundle into the .exe.
echo "    [4-verify] Assert R base.rdb exists on VM (rc4 regression gate)"
bash "$PROJECT_ROOT/scripts/ssh-run.sh" \
  "powershell -NoProfile -Command \"if (-not (Test-Path '${VM_REPO_PS}/resources/r/library/base/R/base.rdb')) { Write-Error 'HARD-FAIL: ${VM_REPO_PS}/resources/r/library/base/R/base.rdb missing - Rscript will die at startup with unable to open the base package. Aborting (rc4 gate).'; exit 1 }; exit 0\""
echo ""

# -----------------------------------------------------------------------------
# STEP 5 — Drop Stan .rds INTO the VM staging library (B-3 fix)
# -----------------------------------------------------------------------------
#
# B-3 fix: this step runs AFTER prepare-r-runtime.ps1 and install-pinned-r-
# library.R so the staging library at ${VM_REPO_PS}/resources/r/library/
# vacalibration/stan/ exists and is non-empty before the .rds are placed.
# Running fetch-stan-rds.sh BEFORE the prepare/install pair would result in
# the wipe deleting the .rds.
#
# Approach A (default): server-side Copy-Item from the VM's system-installed
# vacalibration library at ~/AppData/Local/R/win-library/4.4/vacalibration/stan/.
# Avoids a Mac-disk round-trip and never requires the .rds to live in the
# source-controlled-but-gitignored Mac-dev resources/ tree.
#
# Approach B (Mac-dev round-trip via fetch-stan-rds.sh) is supported as a
# fallback path: it ALSO populates Mac dev's local resources/ so `npm run dev`
# can light up Plan 01's Stan probe against real .rds. To enable, set
# `STAN_DROP_MODE=both` in the environment. Default is `vm-only`.

echo "### STEP 5 — Drop Stan .rds into VM staging library (B-3: after prepare + install)"

STAN_SOURCE_DIR_PS="C:/Users/azureuser/AppData/Local/R/win-library/4.4/vacalibration/stan"
STAN_TARGET_DIR_PS="${VM_REPO_PS}/resources/r/library/vacalibration/stan"

# Ensure the target directory exists (install-pinned-r-library.R creates it
# as part of the vacalibration package, but a defensive New-Item is cheap).
bash "$PROJECT_ROOT/scripts/ssh-run.sh" \
  "powershell -NoProfile -Command \"New-Item -ItemType Directory -Force -Path '${STAN_TARGET_DIR_PS}' | Out-Null\""

for rds in seqcalib.rds seqcalib_mmat.rds; do
  echo "    Copy-Item ${STAN_SOURCE_DIR_PS}/${rds} -> ${STAN_TARGET_DIR_PS}/${rds}"
  bash "$PROJECT_ROOT/scripts/ssh-run.sh" \
    "powershell -NoProfile -Command \"Copy-Item -Path '${STAN_SOURCE_DIR_PS}/${rds}' -Destination '${STAN_TARGET_DIR_PS}/${rds}' -Force\""
done

# Verify post-drop on the VM.
for rds in seqcalib.rds seqcalib_mmat.rds; do
  VERIFY_OUT=$(bash "$PROJECT_ROOT/scripts/ssh-run.sh" \
    "powershell -NoProfile -Command \"Test-Path '${STAN_TARGET_DIR_PS}/${rds}'\"" 2>&1 || true)
  if echo "$VERIFY_OUT" | tr -d '\r' | grep -q "True"; then
    echo "    [ok] ${rds} present at ${STAN_TARGET_DIR_PS}/${rds}"
  else
    echo "ERROR: Stan .rds drop failed for ${rds}" >&2
    echo "       Verify VM source paths and library install order." >&2
    echo "       Source: ${STAN_SOURCE_DIR_PS}/${rds}" >&2
    echo "       Target: ${STAN_TARGET_DIR_PS}/${rds}" >&2
    exit 1
  fi
done

# Optional: ALSO populate Mac dev local resources/ for npm run dev convenience.
# Disabled by default; opt in via STAN_DROP_MODE=both.
#
# IN-02: explicit case guard so a typo like STAN_DROP_MODE=Both does not
# silently default to vm-only with no warning. Recognised values are
# `vm-only` (default) and `both`; anything else emits a stderr warning.
case "${STAN_DROP_MODE:-vm-only}" in
  vm-only)
    ;;
  both)
    echo "    [STAN_DROP_MODE=both] Also pulling Stan .rds back to Mac dev via fetch-stan-rds.sh"
    bash "$PROJECT_ROOT/scripts/build/fetch-stan-rds.sh"
    ;;
  *)
    echo "WARN: STAN_DROP_MODE='${STAN_DROP_MODE}' not recognised (expected vm-only|both); defaulting to vm-only." >&2
    ;;
esac
echo ""

# -----------------------------------------------------------------------------
# STEP 6 — VM: prepare JRE (Microsoft OpenJDK 17 download + unpack)
# -----------------------------------------------------------------------------

echo "### STEP 6 — VM: prepare-jre.ps1 (Microsoft OpenJDK 17 download + unpack)"
bash "$PROJECT_ROOT/scripts/ssh-run.sh" \
  "powershell -ExecutionPolicy Bypass -File ${VM_REPO_PS}/scripts/win/prepare-jre.ps1"
echo ""

# -----------------------------------------------------------------------------
# STEP 7 — VM: npm ci (clean install of npm deps)
# -----------------------------------------------------------------------------
#
# `npm ci` requires package-lock.json to match package.json; it deletes
# node_modules first to guarantee a clean tree. Idempotent across re-runs.

echo "### STEP 7 — VM: npm ci"
bash "$PROJECT_ROOT/scripts/ssh-run.sh" \
  "powershell -NoProfile -Command \"Set-Location '${VM_REPO_PS}'; npm ci\""
echo ""

# -----------------------------------------------------------------------------
# STEP 8 — VM: npm run build (electron-vite output)
# -----------------------------------------------------------------------------

echo "### STEP 8 — VM: npm run build (electron-vite)"
bash "$PROJECT_ROOT/scripts/ssh-run.sh" \
  "powershell -NoProfile -Command \"Set-Location '${VM_REPO_PS}'; npm run build\""
echo ""

# -----------------------------------------------------------------------------
# STEP 9 — VM: aggregate licenses (overwrites seed THIRD_PARTY_LICENSES.md)
# -----------------------------------------------------------------------------
#
# Runs LAST so it sees the populated R staging library (Step 4) + node_modules
# (Step 7) + JRE license sidecar (Step 6). Overwrites the committed seed at
# resources/THIRD_PARTY_LICENSES.md with the comprehensive aggregate.

echo "### STEP 9 — VM: aggregate-licenses.R (overwrites resources/THIRD_PARTY_LICENSES.md)"
bash "$PROJECT_ROOT/scripts/ssh-run.sh" \
  "\"C:\\Program Files\\R\\R-4.4.1\\bin\\Rscript.exe\" ${VM_REPO_PS}/scripts/win/aggregate-licenses.R"
echo ""

# -----------------------------------------------------------------------------
# STEP 10 — VM: electron-builder --win nsis
# -----------------------------------------------------------------------------
#
# build/build-info.json is already in place (Step 0 wrote it, Step 2 pushed it).
# Plan 02's electron-builder.yml extraResources entry packs it into the installer.
# Plan 01's shell:get-diagnostics handler reads it at packaged-mode runtime.
#
# VACAL_COMMIT_SHA + VACAL_BUILD_TIMESTAMP env vars are a defense-in-depth
# fallback only — Plan 01's handler reads env first, JSON second.

echo "### STEP 10 — VM: electron-builder --win nsis (NSIS installer compose)"
# `npx electron-builder` writes the .exe + blockmap, then often fails to exit
# cleanly (something keeps stdout open under PowerShell-over-ssh). The naive
# ssh-run.sh then blocks forever. Workaround: launch electron-builder as a
# detached background process on the VM, then poll dist/ for the .exe AND
# its .blockmap (electron-builder writes the blockmap LAST), declare success
# when both are stable for 20 s, and forcibly kill the node tree.
EXE_NAME="VA-Calibration-Desktop-Setup-0.1.0.exe"
# Ensure dist/ exists on the VM before electron-builder runs. The cmd.exe
# redirect below writes eb.log to ${VM_REPO_PS}/dist/, but dist/ is in the
# rsync/tar push exclusion list AND the rc4 Step 2a hardening (cmd rmdir
# /s /q) wipes the whole calibrationDesktop/ tree on the VM. So after a
# clean rebuild, dist/ does not exist when this Start-Process runs. cmd.exe
# tries to open the redirect target, fails (parent dir missing), and exits
# before npx can even invoke electron-builder. The polling loop then spins
# for 30 min waiting for an .exe that will never appear. Fix: explicitly
# mkdir dist before the Start-Process.
bash "$PROJECT_ROOT/scripts/ssh-run.sh" \
  "powershell -NoProfile -Command \"New-Item -ItemType Directory -Force -Path '${VM_REPO_PS}/dist' | Out-Null\""
bash "$PROJECT_ROOT/scripts/ssh-run.sh" "powershell -NoProfile -Command \"\$env:VACAL_COMMIT_SHA='${COMMIT_SHA}'; \$env:VACAL_BUILD_TIMESTAMP='${BUILD_TIMESTAMP}'; Start-Process -FilePath 'cmd.exe' -ArgumentList '/c','cd /d ${VM_REPO_PS} && npx electron-builder --win nsis --config electron-builder.yml > ${VM_REPO_PS}\\dist\\eb.log 2>&1' -WindowStyle Hidden\""
echo "    Launched electron-builder in background; polling for ${EXE_NAME}..."

# Poll loop: exit when blockmap exists AND .exe size is stable across two checks.
EB_DEADLINE=$(($(date +%s) + 1800))   # 30 min hard ceiling
LAST_SIZE=0
STABLE_HITS=0
while [ $(date +%s) -lt $EB_DEADLINE ]; do
  sleep 20
  EB_PROBE=$(bash "$PROJECT_ROOT/scripts/ssh-run.sh" "powershell -NoProfile -Command \"\$f = Get-Item '${VM_REPO_PS}/dist/${EXE_NAME}' -EA SilentlyContinue; \$b = Get-Item '${VM_REPO_PS}/dist/${EXE_NAME}.blockmap' -EA SilentlyContinue; if (\$f -and \$b) { Write-Output ('SIZE=' + \$f.Length) } else { Write-Output 'WAITING' }\"" 2>&1 | tr -d '\r')
  case "$EB_PROBE" in
    SIZE=*)
      CUR_SIZE=${EB_PROBE#SIZE=}
      if [ "$CUR_SIZE" -gt 0 ] && [ "$CUR_SIZE" = "$LAST_SIZE" ]; then
        STABLE_HITS=$((STABLE_HITS + 1))
        if [ "$STABLE_HITS" -ge 2 ]; then
          echo "    .exe stable at ${CUR_SIZE} bytes; killing residual node processes..."
          bash "$PROJECT_ROOT/scripts/ssh-run.sh" "powershell -NoProfile -Command \"Get-Process node -EA SilentlyContinue | Stop-Process -Force -EA SilentlyContinue\"" >/dev/null 2>&1 || true
          break
        fi
      else
        STABLE_HITS=0
      fi
      LAST_SIZE="$CUR_SIZE"
      echo "    [$(date +%H:%M:%S)] .exe size = ${CUR_SIZE} bytes"
      ;;
    WAITING)
      echo "    [$(date +%H:%M:%S)] electron-builder still composing..."
      ;;
  esac
done
echo ""

# -----------------------------------------------------------------------------
# STEP 11 — Pull the .exe back to Mac dev's dist/
# -----------------------------------------------------------------------------
#
# Per Plan 02's electron-builder.yml: artifactName template
# `${productName}-Setup-${version}.${ext}`, productName "VA-Calibration Desktop",
# version 0.1.0 (CONTEXT D-18). Final artifact: VA-Calibration-Desktop-Setup-0.1.0.exe.
#
# Size sanity floor: 280 MB. ROADMAP estimates ~670 MB unpacked; the NSIS
# compressed .exe will be ~280-380 MB. Anything < 280 MB suggests truncation.

EXE_NAME="VA-Calibration-Desktop-Setup-0.1.0.exe"
echo "### STEP 11 — scp ${EXE_NAME} back to Mac dev's dist/"

export SSHPASS="$AZURE_VM_PASSWORD"
sshpass -e scp \
  -o StrictHostKeyChecking=no \
  -o ConnectTimeout=30 \
  "${VM_USER}@${VM_HOST}:${VM_REPO}/dist/${EXE_NAME}" \
  "${PROJECT_ROOT}/dist/${EXE_NAME}"

# Size sanity — macOS uses `stat -f%z`, Linux fallback uses `stat -c%s`.
size=$(stat -f%z "${PROJECT_ROOT}/dist/${EXE_NAME}" 2>/dev/null || stat -c%s "${PROJECT_ROOT}/dist/${EXE_NAME}")
if [ "$size" -lt 280000000 ]; then
  echo "" >&2
  echo "FAIL: ${EXE_NAME} size ${size} bytes (<280 MB) — suspiciously small." >&2
  echo "      Check ${LOG} for build errors. ROADMAP estimates ~670 MB unpacked;" >&2
  echo "      a healthy compressed NSIS .exe is ~280-380 MB." >&2
  exit 1
fi
SIZE_MB=$(( size / 1024 / 1024 ))

# SHA256 (best-effort — shasum on macOS, sha256sum on Linux)
SHA256_HEX=$(shasum -a 256 "${PROJECT_ROOT}/dist/${EXE_NAME}" 2>/dev/null | awk '{print $1}' || \
             sha256sum "${PROJECT_ROOT}/dist/${EXE_NAME}" 2>/dev/null | awk '{print $1}' || \
             echo "(sha256 unavailable)")
echo "    Pulled: dist/${EXE_NAME}"
echo "    Size:   ${SIZE_MB} MB (${size} bytes)"
echo "    SHA256: ${SHA256_HEX}"
echo ""

# -----------------------------------------------------------------------------
# STEP 12 — Final summary banner
# -----------------------------------------------------------------------------

echo ""
echo "=== BUILD COMPLETE ==="
echo "Artifact:  dist/${EXE_NAME}"
echo "Size:      ${SIZE_MB} MB"
echo "SHA256:    ${SHA256_HEX}"
echo "Commit:    ${COMMIT_SHA}"
echo "Built at:  ${BUILD_TIMESTAMP}"
echo "Build log: ${LOG}"
echo ""
echo "Next step: validate on a clean Windows 10 VM per scripts/smoke/phase-03-clean-vm.md"
echo "           (Plan 03-07 will author the smoke checklist if not yet present)."
echo ""
