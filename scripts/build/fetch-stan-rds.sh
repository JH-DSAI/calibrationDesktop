#!/usr/bin/env bash
# fetch-stan-rds.sh — Pull precompiled Stan .rds artifacts from calib-win01.
#
# Plan 03-05 — CONTEXT D-04 / DESIGN.md §4.3.
#
# Fetches `seqcalib.rds` and `seqcalib_mmat.rds` from the calib-win01 build VM
# (where Phase 1's `recompile_stan.R` compiled them against the pinned
# R 4.4.1 / Rtools44 / StanHeaders) into the local repo at:
#   resources/r/library/vacalibration/stan/
#
# This is invoked by Plan 06's `scripts/build-installer.sh` as a fixed step.
# Running it on Mac dev also enables Plan 01's Stan probe to load the real
# .rds files instead of the dev_skipped:true short-circuit.
#
# W-5 preflight: Before any scp, ssh to calib-win01 and `Test-Path` BOTH
# expected .rds source paths. If either is missing, exit 1 with a clear
# English message pointing the operator at Phase 1's `recompile_stan.R`.
# This prevents the silent-fail mode where scp succeeds with zero bytes (or
# fails opaquely) when the source has not been compiled yet.
#
# Idempotent: scp overwrites the destination. Re-running fetches the latest
# .rds from the VM (latest-from-VM wins).
#
# Usage:
#   bash scripts/build/fetch-stan-rds.sh
#   bash scripts/build/fetch-stan-rds.sh --target <dir>
#
#   --target <dir>  Override the destination directory. Defaults to
#                   `resources/r/library/vacalibration/stan/` relative to the
#                   project root. Plan 06's orchestrator may override this
#                   when the staging library lives on the VM not Mac dev.
#
# Reads AZURE_VM_PASSWORD (+ AZURE_VM_USERNAME, AZURE_VM_PUBLIC_IP) from
# `.env` in the project root via `scripts/ssh-run.sh`. Never hardcodes
# credentials. Pattern mirrors `scripts/ssh-push.sh` (AUTOMATION.md §4.1.1).

set -euo pipefail

# -----------------------------------------------------------------------------
# Pinned constants — paths recorded in Phase 1's calib-win01-bootstrap-log.md
# -----------------------------------------------------------------------------

# scp source path (UNIX-style /C/ root — required by Windows OpenSSH scp).
REMOTE_STAN_DIR="/C/Users/azureuser/AppData/Local/R/win-library/4.4/vacalibration/stan"

# PowerShell Test-Path source path (forward-slash Windows form, used inside
# PowerShell single-quotes for the preflight check).
REMOTE_STAN_DIR_PS="C:/Users/azureuser/AppData/Local/R/win-library/4.4/vacalibration/stan"

# Default local destination — INSIDE the bundled vacalibration package's stan/
# subdir, matching the install layout Plan 03 produces (resources/r/library/).
DEFAULT_LOCAL_STAN_DIR="resources/r/library/vacalibration/stan"

# The two precompiled Stan models we ship.
RDS_FILES=("seqcalib.rds" "seqcalib_mmat.rds")

# Size sanity check. Phase 1 recorded:
#   seqcalib.rds       1,568,167 bytes (1.57 MB)
#   seqcalib_mmat.rds  1,504,902 bytes (1.50 MB)
# A truncated transfer (or a stub .rds) would be << 1 MB.
MIN_RDS_BYTES=1000000

# -----------------------------------------------------------------------------
# Locate project root + load .env (so AZURE_VM_* vars are available for scp).
# -----------------------------------------------------------------------------

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
ENV_FILE="$PROJECT_ROOT/.env"

if [ ! -f "$ENV_FILE" ]; then
  echo "ERROR: .env not found at $ENV_FILE" >&2
  echo "  Set AZURE_VM_PASSWORD in .env before running this script." >&2
  exit 1
fi

# Security guard: warn if .env is world-readable (T-06-01).
ENV_MODE="$(stat -f '%A' "$ENV_FILE" 2>/dev/null || stat -c '%a' "$ENV_FILE" 2>/dev/null)"
if [ "$ENV_MODE" = "644" ]; then
  echo "WARNING: $ENV_FILE is world-readable (mode 644). Consider: chmod 600 $ENV_FILE" >&2
fi

# shellcheck source=/dev/null
set -a
# shellcheck source=../../.env
source "$ENV_FILE"
set +a

if [ -z "${AZURE_VM_PASSWORD:-}" ]; then
  echo "ERROR: AZURE_VM_PASSWORD is not set in $ENV_FILE" >&2
  exit 1
fi

VM_USER="${AZURE_VM_USERNAME:-azureuser}"
VM_HOST="${AZURE_VM_PUBLIC_IP:-20.230.8.21}"

# -----------------------------------------------------------------------------
# Argument parsing (--target <dir>).
# -----------------------------------------------------------------------------

LOCAL_STAN_DIR="$DEFAULT_LOCAL_STAN_DIR"

while [ $# -gt 0 ]; do
  case "$1" in
    --target)
      if [ $# -lt 2 ]; then
        echo "ERROR: --target requires a directory argument" >&2
        exit 1
      fi
      LOCAL_STAN_DIR="$2"
      shift 2
      ;;
    -h|--help)
      cat <<'USAGE'
Usage: bash scripts/build/fetch-stan-rds.sh [--target <dir>]

Fetches seqcalib.rds + seqcalib_mmat.rds from calib-win01 into the local
resources/r/library/vacalibration/stan/ directory (or the directory passed
via --target).

Preflights via ssh+powershell Test-Path that both .rds files exist on the VM
before any scp. On a missing source file, exits 1 with a pointer to Phase 1's
recompile_stan.R invocation.

Environment: AZURE_VM_PASSWORD (+ optional AZURE_VM_USERNAME, AZURE_VM_PUBLIC_IP)
from .env in the project root.
USAGE
      exit 0
      ;;
    *)
      echo "ERROR: unknown argument: $1" >&2
      echo "  Run with --help for usage." >&2
      exit 1
      ;;
  esac
done

# Resolve LOCAL_STAN_DIR to an absolute path. Relative paths are anchored at
# PROJECT_ROOT so the script works when invoked from any cwd.
case "$LOCAL_STAN_DIR" in
  /*) ABS_LOCAL_STAN_DIR="$LOCAL_STAN_DIR" ;;
  *)  ABS_LOCAL_STAN_DIR="$PROJECT_ROOT/$LOCAL_STAN_DIR" ;;
esac

# -----------------------------------------------------------------------------
# W-5 preflight: assert both .rds files exist on calib-win01 BEFORE any scp.
# Uses scripts/ssh-run.sh so credential loading is not duplicated.
# -----------------------------------------------------------------------------

SSH_RUN="$PROJECT_ROOT/scripts/ssh-run.sh"
if [ ! -x "$SSH_RUN" ] && [ ! -f "$SSH_RUN" ]; then
  echo "ERROR: required helper not found: $SSH_RUN" >&2
  echo "  Phase 1 should have authored scripts/ssh-run.sh — was this script moved?" >&2
  exit 1
fi

echo "==> W-5 preflight — confirming Stan .rds source files exist on calib-win01"
for f in "${RDS_FILES[@]}"; do
  echo "    Test-Path: ${REMOTE_STAN_DIR_PS}/${f}"
  # ssh-run.sh inherits AZURE_VM_PASSWORD from .env; pass the PowerShell one-liner.
  # Test-Path prints `True` or `False` on stdout; grep -q for "True" succeeds only
  # when the source file is present.
  if ! bash "$SSH_RUN" "powershell -NoProfile -Command \"Test-Path '${REMOTE_STAN_DIR_PS}/${f}'\"" 2>/dev/null | grep -q "True"; then
    echo "" >&2
    echo "ERROR: ${f} not found on calib-win01 at ${REMOTE_STAN_DIR_PS}/${f}" >&2
    echo "" >&2
    echo "  The Stan models have not been recompiled on the build VM yet." >&2
    echo "  Phase 1's recompile_stan.R must run on calib-win01 before this build" >&2
    echo "  can proceed. See AUTOMATION.md §4.1 and Phase 1's bootstrap log." >&2
    echo "" >&2
    echo "  To fix, run on Mac dev:" >&2
    echo "    bash scripts/ssh-push.sh scripts/win/recompile_stan.R \\" >&2
    echo "         C:/Users/azureuser/bootstrap/recompile_stan.R" >&2
    echo "    bash scripts/ssh-run.sh \"& 'C:/Program Files/R/R-4.4.1/bin/Rscript.exe' \\" >&2
    echo "         --no-save -e \\\".libPaths(c('C:/Users/azureuser/AppData/Local/R/win-library/4.4', .libPaths())); source('C:/Users/azureuser/bootstrap/recompile_stan.R')\\\"\"" >&2
    echo "" >&2
    exit 1
  fi
done
echo "    Preflight OK — both .rds files present on calib-win01."
echo ""

# -----------------------------------------------------------------------------
# Fetch — scp each .rds from VM to local, then size-check.
# -----------------------------------------------------------------------------

mkdir -p "$ABS_LOCAL_STAN_DIR"

echo "==> Fetching Stan .rds from ${VM_USER}@${VM_HOST}"
echo "    Source: ${REMOTE_STAN_DIR}"
echo "    Target: ${ABS_LOCAL_STAN_DIR}"
echo ""

export SSHPASS="$AZURE_VM_PASSWORD"
for f in "${RDS_FILES[@]}"; do
  echo "    scp ${f} ..."
  sshpass -e scp \
    -o StrictHostKeyChecking=no \
    -o ConnectTimeout=30 \
    "${VM_USER}@${VM_HOST}:${REMOTE_STAN_DIR}/${f}" \
    "${ABS_LOCAL_STAN_DIR}/${f}"

  # Size assertion — macOS uses `stat -f%z`, Linux uses `stat -c%s`.
  size=$(stat -f%z "${ABS_LOCAL_STAN_DIR}/${f}" 2>/dev/null || stat -c%s "${ABS_LOCAL_STAN_DIR}/${f}")
  if [ "$size" -lt "$MIN_RDS_BYTES" ]; then
    echo "" >&2
    echo "ERROR: ${f} size ${size} bytes is below ${MIN_RDS_BYTES} minimum." >&2
    echo "  Phase 1 recorded ~1.5 MB for both .rds files. Transfer likely truncated." >&2
    echo "  Re-run this script, or check calib-win01 disk space + network." >&2
    exit 1
  fi

  # mtime (best-effort, macOS + Linux both support %Sm via stat -f / %y via stat -c)
  mtime=$(stat -f '%Sm' "${ABS_LOCAL_STAN_DIR}/${f}" 2>/dev/null || stat -c '%y' "${ABS_LOCAL_STAN_DIR}/${f}")
  echo "      OK: ${f} (${size} bytes, mtime=${mtime})"
done

# -----------------------------------------------------------------------------
# Final summary so Plan 06's pipeline log records byte counts + mtimes.
# -----------------------------------------------------------------------------

echo ""
echo "==> STAN BUNDLE READY"
for f in "${RDS_FILES[@]}"; do
  size=$(stat -f%z "${ABS_LOCAL_STAN_DIR}/${f}" 2>/dev/null || stat -c%s "${ABS_LOCAL_STAN_DIR}/${f}")
  mtime=$(stat -f '%Sm' "${ABS_LOCAL_STAN_DIR}/${f}" 2>/dev/null || stat -c '%y' "${ABS_LOCAL_STAN_DIR}/${f}")
  echo "    ${ABS_LOCAL_STAN_DIR}/${f}"
  echo "      size=${size} bytes  mtime=${mtime}"
done
echo ""
