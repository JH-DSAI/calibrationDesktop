#!/usr/bin/env bash
# preflight-vm.sh — Pre-build VM state check for calib-win01.
#
# Plan 03-06 — CONTEXT D-01 / specifics line 1.
#
# Probes that calib-win01 has every prerequisite the build-installer.sh pipeline
# needs. Fails fast (exit 1) with a clear English message and a pointer to the
# Phase 1 bootstrap log / `scripts/win/bootstrap.ps1` so the operator can repair
# the VM before re-running.
#
# Probes (in order):
#   1. R 4.4+ installed at the canonical CRAN install path
#   2. Microsoft OpenJDK 17 installed under C:\Program Files\Microsoft\jdk-17*
#   3. Rtools44 (warn-only — Plan 03 install uses type="binary" first)
#   4. vacalibration installed system-wide on the VM (proves Phase 1 install intact)
#   5. Stan .rds files exist on the VM at the AppData library source path
#      (seqcalib.rds + seqcalib_mmat.rds — both required; the build-installer
#      orchestrator Copy-Items them INTO the staging library)
#   6. node + npm + git all on PATH
#
# Each probe prints `[ok] <probe>` on success or `[FAIL] <probe>` + remediation
# pointer on failure. Any FAIL aborts the script (exit 1).
#
# All ssh invocations use `scripts/ssh-run.sh` so credentials (.env →
# AZURE_VM_PASSWORD) are loaded in exactly one place.

set -euo pipefail

# -----------------------------------------------------------------------------
# Locate project root + the ssh-run.sh helper.
# -----------------------------------------------------------------------------

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
ENV_FILE="$PROJECT_ROOT/.env"
SSH_RUN="$PROJECT_ROOT/scripts/ssh-run.sh"

if [ ! -f "$ENV_FILE" ]; then
  echo "ERROR: .env not found at $ENV_FILE" >&2
  echo "  Set AZURE_VM_PASSWORD in .env before running this preflight." >&2
  exit 1
fi

if [ ! -f "$SSH_RUN" ]; then
  echo "ERROR: required helper not found: $SSH_RUN" >&2
  echo "  Phase 1 should have authored scripts/ssh-run.sh — was this script moved?" >&2
  exit 1
fi

# -----------------------------------------------------------------------------
# vm_run helper — wrap scripts/ssh-run.sh so call sites stay tidy.
# Captures stdout (passed back); stderr surfaces to the operator log.
# -----------------------------------------------------------------------------

vm_run() {
  bash "$SSH_RUN" "$1"
}

# -----------------------------------------------------------------------------
# Counters + tracking.
# -----------------------------------------------------------------------------

OK_COUNT=0
FAIL_COUNT=0
WARN_COUNT=0

ok() {
  echo "[ok] $1"
  OK_COUNT=$((OK_COUNT + 1))
}

fail() {
  echo "[FAIL] $1" >&2
  FAIL_COUNT=$((FAIL_COUNT + 1))
}

warn() {
  echo "[warn] $1" >&2
  WARN_COUNT=$((WARN_COUNT + 1))
}

# Print a remediation pointer once at the end if any probe failed.
remediation_pointer() {
  echo "" >&2
  echo "Preflight FAILED — calib-win01 is missing required state." >&2
  echo "  See:  scripts/win/bootstrap.ps1" >&2
  echo "  See:  .planning/phases/01-r-worker-cli-on-windows/calib-win01-bootstrap-log.md" >&2
  echo "  See:  AUTOMATION.md §5 (R / Rtools / Node / Git install) §4.1 (file transfer)" >&2
  echo "" >&2
}

echo "==> preflight-vm.sh — probing calib-win01 prerequisites"
echo ""

# -----------------------------------------------------------------------------
# Probe 1 — R 4.4+ at the canonical install path.
# Rscript --version writes to stderr in some R builds; capture both streams.
# -----------------------------------------------------------------------------

echo "Probe 1: R scripting front-end version 4.4 (R 4.4+ installed)"
# SSH defaults to cmd.exe on Windows. cmd.exe runs a double-quoted exe path
# directly — no PowerShell call operator needed. The previous `&` was
# PowerShell-only syntax and triggered cmd.exe's "& was unexpected" error.
R_VERSION_OUT=$(vm_run '"C:\\Program Files\\R\\R-4.4.1\\bin\\Rscript.exe" --version 2>&1' 2>&1 || true)
if echo "$R_VERSION_OUT" | grep -Eq "version 4\.4|R scripting front-end version 4\.4"; then
  ok "R 4.4+ found (Rscript --version reported 4.4)"
else
  fail "R 4.4 not found at C:\\Program Files\\R\\R-4.4.1\\bin\\Rscript.exe"
  echo "       Rscript output: $(echo "$R_VERSION_OUT" | head -1)" >&2
  echo "       Remediation: re-run scripts/win/bootstrap.ps1 on the VM (installs R 4.4.1)." >&2
fi

# -----------------------------------------------------------------------------
# Probe 2 — Microsoft OpenJDK 17 anywhere under C:\Program Files\Microsoft\jdk-17*.
# Prefer the broader Get-ChildItem probe over a hardcoded version subdir so a
# minor build bump (e.g. 17.0.20+) does not falsely fail.
# -----------------------------------------------------------------------------

echo "Probe 2: Microsoft OpenJDK 17 (jdk-17* under Program Files\\Microsoft)"
# PowerShell: list directories matching jdk-17*; require at least one whose
# bin\java.exe exists. Print the matched path so the operator sees what we found.
JDK_PROBE_CMD="\$dirs = Get-ChildItem -Path 'C:\\Program Files\\Microsoft' -Filter 'jdk-17*' -Directory -ErrorAction SilentlyContinue; foreach (\$d in \$dirs) { \$exe = Join-Path \$d.FullName 'bin\\java.exe'; if (Test-Path \$exe) { Write-Output \$exe; break } }"
JDK_PATH_OUT=$(vm_run "powershell -NoProfile -Command \"$JDK_PROBE_CMD\"" 2>&1 || true)
JDK_PATH=$(echo "$JDK_PATH_OUT" | tr -d '\r' | grep -E '^C:.*jdk-17.*java\.exe$' | head -1 || true)
if [ -n "$JDK_PATH" ]; then
  ok "Microsoft OpenJDK 17 found at: $JDK_PATH"
else
  fail "Microsoft OpenJDK 17 not found under C:\\Program Files\\Microsoft\\jdk-17*"
  echo "       Probe output: $(echo "$JDK_PATH_OUT" | head -3 | tr '\n' ' ')" >&2
  echo "       Remediation: install via scripts/win/prepare-jre.ps1 OR re-run bootstrap.ps1." >&2
fi

# -----------------------------------------------------------------------------
# Probe 3 — Rtools44 (warn-only).
# Plan 03's library install uses type="binary" first; Rtools only matters for
# source-only packages. We warn but do not fail.
# -----------------------------------------------------------------------------

echo "Probe 3: Rtools44 at C:\\rtools44\\usr\\bin\\make.exe (warn-only)"
RTOOLS_OUT=$(vm_run "powershell -NoProfile -Command \"Test-Path 'C:\\rtools44\\usr\\bin\\make.exe'\"" 2>&1 || true)
if echo "$RTOOLS_OUT" | tr -d '\r' | grep -q "True"; then
  ok "Rtools44 found at C:\\rtools44\\usr\\bin\\make.exe"
else
  warn "Rtools44 NOT found — install-pinned-r-library.R may fail for source-only packages."
  echo "       This is a warning, not a hard fail (Plan 03 install uses type=\"binary\" first)." >&2
fi

# -----------------------------------------------------------------------------
# Probe 4 — vacalibration installed system-wide on the VM.
# Validates Phase 1's install intact; this is the source for the Stan .rds.
# -----------------------------------------------------------------------------

echo "Probe 4: vacalibration installed system-wide on the VM (proves Phase 1 intact)"
VACAL_VER_OUT=$(vm_run '"C:\\Program Files\\R\\R-4.4.1\\bin\\Rscript.exe" -e "cat(as.character(packageVersion(\"vacalibration\")))" 2>&1' 2>&1 || true)
VACAL_VER=$(echo "$VACAL_VER_OUT" | tr -d '\r' | grep -Eo '^[0-9]+\.[0-9]+(\.[0-9]+)?$' | head -1 || true)
if [ -n "$VACAL_VER" ]; then
  ok "vacalibration installed system-wide (version $VACAL_VER)"
else
  fail "vacalibration is NOT installed system-wide on the VM"
  echo "       Probe output: $(echo "$VACAL_VER_OUT" | head -3 | tr '\n' ' ')" >&2
  echo "       Remediation: install via scripts/win/install_r_packages.R or recompile_stan.R." >&2
fi

# -----------------------------------------------------------------------------
# Probe 5 — Stan .rds files exist on the VM source path.
# Mirrors Plan 05's W-5 preflight; duplicated here for early failure in the
# build-installer pipeline (so the operator never gets past Step 1 if missing).
# -----------------------------------------------------------------------------

STAN_DIR="C:\\Users\\azureuser\\AppData\\Local\\R\\win-library\\4.4\\vacalibration\\stan"

for rds in seqcalib.rds seqcalib_mmat.rds; do
  echo "Probe 5: Stan .rds — ${rds}"
  RDS_OUT=$(vm_run "powershell -NoProfile -Command \"Test-Path '${STAN_DIR//\\/\\\\}\\\\${rds}'\"" 2>&1 || true)
  if echo "$RDS_OUT" | tr -d '\r' | grep -q "True"; then
    ok "${rds} present at ${STAN_DIR}\\${rds}"
  else
    fail "${rds} NOT found at ${STAN_DIR}\\${rds}"
    echo "       Stan models have not been compiled on the VM yet." >&2
    echo "       Remediation: run Phase 1's scripts/win/recompile_stan.R on calib-win01:" >&2
    echo "         bash scripts/ssh-push.sh scripts/win/recompile_stan.R \\" >&2
    echo "              C:/Users/azureuser/bootstrap/recompile_stan.R" >&2
    echo "         bash scripts/ssh-run.sh \"& 'C:/Program Files/R/R-4.4.1/bin/Rscript.exe' \\" >&2
    echo "              --no-save -e \\\".libPaths(c('C:/Users/azureuser/AppData/Local/R/win-library/4.4', .libPaths())); source('C:/Users/azureuser/bootstrap/recompile_stan.R')\\\"\"" >&2
  fi
done

# -----------------------------------------------------------------------------
# Probe 6 — Node + npm + git available.
# Sequential && in the remote command means all three must succeed.
# -----------------------------------------------------------------------------

echo "Probe 6: node + npm + git on PATH"
NODE_OUT=$(vm_run "node --version && npm --version && git --version" 2>&1 || true)
NODE_OUT_CLEAN=$(echo "$NODE_OUT" | tr -d '\r')
NODE_VER=$(echo "$NODE_OUT_CLEAN" | grep -E '^v[0-9]+' | head -1 || true)
NPM_VER=$(echo "$NODE_OUT_CLEAN" | grep -E '^[0-9]+\.[0-9]+\.[0-9]+$' | head -1 || true)
GIT_VER=$(echo "$NODE_OUT_CLEAN" | grep -E '^git version' | head -1 || true)
if [ -n "$NODE_VER" ] && [ -n "$NPM_VER" ] && [ -n "$GIT_VER" ]; then
  ok "node=$NODE_VER npm=$NPM_VER $GIT_VER"
else
  fail "node + npm + git probe failed (one or more missing)"
  echo "       Probe output: $NODE_OUT_CLEAN" >&2
  echo "       Remediation: run scripts/win/bootstrap.ps1 (installs Node 22 + Git)." >&2
fi

# -----------------------------------------------------------------------------
# Summary.
# -----------------------------------------------------------------------------

echo ""
if [ "$FAIL_COUNT" -gt 0 ]; then
  echo "==> Preflight FAILED: ${OK_COUNT} ok, ${FAIL_COUNT} fail, ${WARN_COUNT} warn"
  remediation_pointer
  exit 1
fi

if [ "$WARN_COUNT" -gt 0 ]; then
  echo "==> Preflight PASSED with warnings: ${OK_COUNT} ok, ${WARN_COUNT} warn"
  echo "    (warnings do not block the build but may surface mid-pipeline.)"
  exit 0
fi

echo "==> Preflight PASSED — all probes succeeded (${OK_COUNT} ok)"
exit 0
