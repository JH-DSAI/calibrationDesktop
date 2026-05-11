#!/usr/bin/env bash
# ssh-push.sh — Push a file from Mac dev to calib-win01 via sshpass+scp
# Usage: bash scripts/ssh-push.sh <local-path> <remote-path>
#   <remote-path> uses the OpenSSH forward-slash form: /c/Users/azureuser/...
# Reads AZURE_VM_PASSWORD from .env in the project root (never hardcodes credentials).
# Pattern: AUTOMATION.md §4.1.1 + §2.4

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

# shellcheck source=/dev/null
set -a
# shellcheck source=../.env
source "$ENV_FILE"
set +a

if [ -z "${AZURE_VM_PASSWORD:-}" ]; then
  echo "ERROR: AZURE_VM_PASSWORD is not set in $ENV_FILE" >&2
  exit 1
fi

if [ $# -ne 2 ]; then
  echo "Usage: bash scripts/ssh-push.sh <local-path> <remote-path>" >&2
  echo "  Example: bash scripts/ssh-push.sh scripts/win/bootstrap.ps1 /c/Users/azureuser/bootstrap/bootstrap.ps1" >&2
  exit 1
fi

LOCAL_PATH="$1"
REMOTE_PATH="$2"

VM_USER="${AZURE_VM_USERNAME:-azureuser}"
VM_HOST="${AZURE_VM_PUBLIC_IP:-20.230.8.21}"

if [ ! -f "$LOCAL_PATH" ]; then
  echo "ERROR: local file not found: $LOCAL_PATH" >&2
  exit 1
fi

# Ensure the remote directory exists before copying
REMOTE_DIR="$(dirname "$REMOTE_PATH")"

export SSHPASS="$AZURE_VM_PASSWORD"
sshpass -e ssh \
  -o StrictHostKeyChecking=no \
  -o ConnectTimeout=30 \
  "$VM_USER@$VM_HOST" \
  "mkdir -p '$REMOTE_DIR'"

sshpass -e scp \
  -o StrictHostKeyChecking=no \
  -o ConnectTimeout=30 \
  "$LOCAL_PATH" \
  "$VM_USER@$VM_HOST:$REMOTE_PATH"

echo "Pushed $LOCAL_PATH -> $VM_USER@$VM_HOST:$REMOTE_PATH"
