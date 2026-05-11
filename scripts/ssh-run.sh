#!/usr/bin/env bash
# ssh-run.sh — Run a command on calib-win01 via sshpass+ssh
# Usage: bash scripts/ssh-run.sh "<windows-command>"
# Reads AZURE_VM_PASSWORD from .env in the project root (never hardcodes credentials).
# Pattern: AUTOMATION.md §2.4

set -euo pipefail

# Locate the project root by finding .env (walk up from script location)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
ENV_FILE="$PROJECT_ROOT/.env"

if [ ! -f "$ENV_FILE" ]; then
  echo "ERROR: .env not found at $ENV_FILE" >&2
  echo "  Set AZURE_VM_PASSWORD in .env before running this script." >&2
  exit 1
fi

# Security guard: warn if .env is world-readable (T-06-01)
if [ "$(stat -f '%A' "$ENV_FILE" 2>/dev/null || stat -c '%a' "$ENV_FILE" 2>/dev/null)" = "644" ]; then
  echo "WARNING: $ENV_FILE is world-readable (mode 644). Consider: chmod 600 $ENV_FILE" >&2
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

if [ $# -eq 0 ]; then
  echo "Usage: bash scripts/ssh-run.sh \"<command>\"" >&2
  exit 1
fi

# Use SSHPASS env var form (-e flag) to avoid password in process list
export SSHPASS="$AZURE_VM_PASSWORD"
exec sshpass -e ssh \
  -o StrictHostKeyChecking=no \
  -o ConnectTimeout=30 \
  "$VM_USER@$VM_HOST" \
  "$@"
