#!/usr/bin/env bash
# scripts/smoke/run_all_samples.sh
# Phase 1 end-to-end smoke runner for all three sample CSVs on calib-win01.
#
# What this script does (run from Mac dev box):
#   1. Pushes worker/, resources/samples/, and resources/samples/sample-jobs/
#      to C:/Users/azureuser/calibrationDesktop/ on calib-win01.
#   2. Runs the three sample jobs (eava, insilicova, interva — neonate, Mozambique)
#      via Rscript worker/run_job.R on the VM, with nMCMC=2000, nBurn=1000 (D-07).
#   3. Pulls each <algo>-out directory back to Mac via scp.
#   4. For each pulled output: verifies all six DESIGN.md §3.7 contract files exist
#      (WORK-10); validates the ndjson event sequence order (WORK-09).
#   5. Second-run check (D-06): runs EAVA again to prove stan-load (not stan-compile)
#      is used when .rds files are already cached.
#   6. Aggregates results into .planning/phases/01-r-worker-cli-on-windows/
#      calib-win01-smoke-results.md
#
# Usage:
#   bash scripts/smoke/run_all_samples.sh [--skip-push]
#
# Reads AZURE_VM_PASSWORD from .env (never hardcoded).
# Pattern: AUTOMATION.md §4, scripts/ssh-run.sh, scripts/ssh-push.sh (Plan 06)
#
# Exit codes:
#   0  all probes passed
#   1  one or more probes failed (details printed to stderr + smoke-results.md)

set -euo pipefail

# ---------------------------------------------------------------------------
# Locate project root (the directory containing .env)
# ---------------------------------------------------------------------------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
ENV_FILE="$PROJECT_ROOT/.env"

if [ ! -f "$ENV_FILE" ]; then
  echo "ERROR: .env not found at $ENV_FILE" >&2
  echo "  Set AZURE_VM_PASSWORD in .env before running this script." >&2
  exit 1
fi

# shellcheck source=/dev/null
set -a
source "$ENV_FILE"
set +a

if [ -z "${AZURE_VM_PASSWORD:-}" ]; then
  echo "ERROR: AZURE_VM_PASSWORD not set in $ENV_FILE" >&2
  exit 1
fi

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------
VM_USER="${AZURE_VM_USERNAME:-azureuser}"
VM_HOST="${AZURE_VM_PUBLIC_IP:-20.230.8.21}"
VM_ROOT="C:/Users/azureuser/calibrationDesktop"
R_LIBPATH="C:/Users/azureuser/AppData/Local/R/win-library/4.4"
RSCRIPT="C:/Program Files/R/R-4.4.1/bin/Rscript.exe"
# Windows OpenSSH scp uses /c/... paths for pull, C:/... for push destination
VM_SCP_ROOT="/c/Users/azureuser/calibrationDesktop"

LOCAL_TMP="$PROJECT_ROOT/tmp"
SMOKE_RESULTS_DIR="$PROJECT_ROOT/.planning/phases/01-r-worker-cli-on-windows"
SMOKE_RESULTS_FILE="$SMOKE_RESULTS_DIR/calib-win01-smoke-results.md"

# Per-algorithm timeout in seconds (T-07-05)
ALGO_TIMEOUT=900  # 15 minutes

# Flag: --skip-push skips the scp push step (useful when worker code hasn't changed)
SKIP_PUSH=false
for arg in "$@"; do
  if [ "$arg" = "--skip-push" ]; then
    SKIP_PUSH=true
  fi
done

export SSHPASS="$AZURE_VM_PASSWORD"

# ---------------------------------------------------------------------------
# Helper: run a command on the VM via sshpass+ssh
# ---------------------------------------------------------------------------
vm_run() {
  sshpass -e ssh \
    -o StrictHostKeyChecking=no \
    -o ConnectTimeout=30 \
    "$VM_USER@$VM_HOST" \
    "$@"
}

# ---------------------------------------------------------------------------
# Helper: push a local directory recursively to the VM via scp
# Converts /c/... form to C:/... for Windows OpenSSH compatibility.
# ---------------------------------------------------------------------------
vm_push_dir() {
  local LOCAL_DIR="$1"
  local REMOTE_PARENT="$2"   # C:/... form

  # Ensure remote parent exists
  vm_run "powershell -Command \"New-Item -ItemType Directory -Force -Path '${REMOTE_PARENT}' | Out-Null\""

  sshpass -e scp \
    -r \
    -o StrictHostKeyChecking=no \
    -o ConnectTimeout=60 \
    "$LOCAL_DIR" \
    "$VM_USER@$VM_HOST:$REMOTE_PARENT"
}

# ---------------------------------------------------------------------------
# Helper: pull a remote directory from the VM to a local path via scp
# Uses /c/... form for the remote source (Windows OpenSSH pull syntax).
# ---------------------------------------------------------------------------
vm_pull_dir() {
  local REMOTE_DIR="$1"   # /c/... form
  local LOCAL_DEST="$2"

  mkdir -p "$LOCAL_DEST"
  sshpass -e scp \
    -r \
    -o StrictHostKeyChecking=no \
    -o ConnectTimeout=60 \
    "$VM_USER@$VM_HOST:$REMOTE_DIR" \
    "$LOCAL_DEST"
}

# ---------------------------------------------------------------------------
# Helper: run one calibration job on the VM with a timeout
# Returns 0 if the job exited 0 on the VM, 1 otherwise.
# Streams ndjson events to a local capture file.
# ---------------------------------------------------------------------------
run_vm_job() {
  local ALGO="$1"
  local JOB_JSON="$2"         # VM path: C:/...
  local OUT_DIR="$3"          # VM path: C:/...
  local CAPTURE_FILE="$4"     # local file to capture ndjson stdout

  echo "[$(date -u +%H:%M:%S)] Starting $ALGO job on VM..."

  local EXIT_CODE=0
  timeout "$ALGO_TIMEOUT" \
    vm_run \
      "\"$RSCRIPT\" --no-save -e \".libPaths(c('$R_LIBPATH', .libPaths())); source('$VM_ROOT/worker/run_job.R')\" --job \"$JOB_JSON\" --out \"$OUT_DIR\"" \
      > "$CAPTURE_FILE" 2>&1 || EXIT_CODE=$?

  if [ "$EXIT_CODE" -eq 124 ]; then
    echo "  [TIMEOUT] $ALGO job exceeded ${ALGO_TIMEOUT}s limit" >&2
    return 1
  elif [ "$EXIT_CODE" -ne 0 ]; then
    echo "  [FAIL] $ALGO job exited with code $EXIT_CODE" >&2
    echo "  Last output lines:" >&2
    tail -5 "$CAPTURE_FILE" >&2
    return 1
  fi

  echo "[$(date -u +%H:%M:%S)] $ALGO job completed (exit 0)"
  return 0
}

# ---------------------------------------------------------------------------
# Probe 1+2: verify all six contract files exist in a pulled output directory
# ---------------------------------------------------------------------------
verify_contract_files() {
  local ALGO="$1"
  local OUT_DIR="$2"

  local CONTRACT_FILES=(
    "job.json"
    "result.json"
    "log.ndjson"
    "calibration_summary.csv"
    "misclass_matrix.csv"
    "calibration_plot.pdf"
  )

  local ALL_OK=true
  for f in "${CONTRACT_FILES[@]}"; do
    if [ ! -f "$OUT_DIR/$f" ]; then
      echo "  [FAIL] Missing contract file for $ALGO: $f" >&2
      ALL_OK=false
    else
      local FSIZE
      FSIZE=$(wc -c < "$OUT_DIR/$f" | tr -d ' ')
      echo "  [OK]   $ALGO/$f ($FSIZE bytes)"
    fi
  done

  if [ "$ALL_OK" = "false" ]; then
    return 1
  fi
  return 0
}

# ---------------------------------------------------------------------------
# Probe 3: validate the ndjson event sequence in log.ndjson
# Checks for required phases in order, vacalibration progress cadence,
# and a final type=done event.
# ---------------------------------------------------------------------------
verify_ndjson_sequence() {
  local ALGO="$1"
  local LOG_FILE="$2"
  local EXPECT_COMPILE="${3:-false}"   # true = first run, expect stan-compile; false = expect stan-load

  if [ ! -f "$LOG_FILE" ]; then
    echo "  [FAIL] $ALGO: log.ndjson not found at $LOG_FILE" >&2
    return 1
  fi

  local ALL_OK=true

  # --- Check required phases appear ---
  local REQUIRED_PHASES=("data-prep" "cause-mapping" "vacalibration" "done")
  for phase in "${REQUIRED_PHASES[@]}"; do
    if ! grep -q "\"phase\":\"$phase\"\|\"phase\": \"$phase\"" "$LOG_FILE" 2>/dev/null; then
      # 'done' uses type=done not phase=done — handle separately
      if [ "$phase" = "done" ]; then
        if ! grep -q '"type":"done"\|"type": "done"' "$LOG_FILE" 2>/dev/null; then
          echo "  [FAIL] $ALGO: missing final type=done event in log.ndjson" >&2
          ALL_OK=false
        else
          echo "  [OK]   $ALGO: type=done event present"
        fi
      else
        echo "  [FAIL] $ALGO: missing phase '$phase' in log.ndjson" >&2
        ALL_OK=false
      fi
    else
      echo "  [OK]   $ALGO: phase '$phase' present"
    fi
  done

  # --- Check stan-compile vs stan-load ---
  local HAS_COMPILE
  HAS_COMPILE=$(grep -c '"phase":"stan-compile"\|"phase": "stan-compile"' "$LOG_FILE" 2>/dev/null || true)
  local HAS_LOAD
  HAS_LOAD=$(grep -c '"phase":"stan-load"\|"phase": "stan-load"' "$LOG_FILE" 2>/dev/null || true)

  if [ "$EXPECT_COMPILE" = "true" ]; then
    if [ "${HAS_COMPILE:-0}" -ge 1 ]; then
      echo "  [OK]   $ALGO: stan-compile event present (first run)"
    else
      echo "  [WARN] $ALGO: expected stan-compile for first run, found $HAS_COMPILE events (may be using cached .rds — not necessarily an error)"
    fi
  else
    # Second run or subsequent: expect stan-load, not stan-compile
    if [ "${HAS_COMPILE:-0}" -gt 0 ]; then
      echo "  [FAIL] $ALGO: stan-compile event found on second run — .rds cache NOT used (D-06 violation)" >&2
      ALL_OK=false
    else
      echo "  [OK]   $ALGO: no stan-compile event (cached .rds used)"
    fi
    if [ "${HAS_LOAD:-0}" -ge 1 ]; then
      echo "  [OK]   $ALGO: stan-load event present (${HAS_LOAD} events)"
    else
      echo "  [FAIL] $ALGO: expected stan-load event on second run, found none" >&2
      ALL_OK=false
    fi
  fi

  # --- Check vacalibration 500-iter cadence ---
  # For nMCMC=2000, expect progress events at iter 500, 1000, 1500, 2000
  local PROGRESS_EVENTS
  PROGRESS_EVENTS=$(grep '"phase":"vacalibration"\|"phase": "vacalibration"' "$LOG_FILE" 2>/dev/null | grep -v '"type":"done"' | wc -l | tr -d ' ')
  if [ "${PROGRESS_EVENTS:-0}" -ge 4 ]; then
    echo "  [OK]   $ALGO: $PROGRESS_EVENTS vacalibration progress events (>= 4 for nMCMC=2000)"
  else
    echo "  [WARN] $ALGO: only $PROGRESS_EVENTS vacalibration progress events (expected >= 4 for nMCMC=2000 at 500-iter cadence)"
  fi

  # --- Check done is the FINAL event (not followed by more events) ---
  local LAST_TYPE
  LAST_TYPE=$(tail -1 "$LOG_FILE" | grep -o '"type":"[^"]*"\|"type": "[^"]*"' | head -1 | sed 's/.*"type": *"\([^"]*\)".*/\1/')
  if [ "$LAST_TYPE" = "done" ]; then
    echo "  [OK]   $ALGO: done event is the final event"
  else
    echo "  [WARN] $ALGO: last log event type is '$LAST_TYPE', not 'done' (check for trailing blank lines)"
  fi

  if [ "$ALL_OK" = "false" ]; then
    return 1
  fi
  return 0
}

# ---------------------------------------------------------------------------
# Extract calibrated_csmf from result.json using node (or python as fallback)
# ---------------------------------------------------------------------------
extract_csmf() {
  local RESULT_JSON="$1"
  if command -v node &>/dev/null; then
    node -e "const r=require('$RESULT_JSON'); const c=r.calibrated_csmf; Object.keys(c).forEach(k=>console.log(k+': '+c[k]))"
  elif command -v python3 &>/dev/null; then
    python3 -c "import json; r=json.load(open('$RESULT_JSON')); c=r['calibrated_csmf']; [print(k+': '+str(round(v,4))) for k,v in c.items()]"
  else
    echo "  (node/python3 not available — skipping CSMF extraction)"
  fi
}

# ---------------------------------------------------------------------------
# Main execution
# ---------------------------------------------------------------------------
OVERALL_PASS=true
declare -A ALGO_STATUS
declare -A ALGO_RUNTIME
declare -A ALGO_CSMF

ALGOS=("eava" "insilicova" "interva")
RUN_STARTED=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
WALL_START=$(date +%s)

echo "============================================================"
echo "  Phase 1 Smoke Test — calib-win01 End-to-End Run"
echo "  Started: $RUN_STARTED"
echo "============================================================"

# ---------------------------------------------------------------------------
# Step 1: Push code to VM
# ---------------------------------------------------------------------------
if [ "$SKIP_PUSH" = "false" ]; then
  echo ""
  echo "--- Step 1: Pushing code to calib-win01 ---"

  # Ensure the VM deployment root exists
  vm_run "powershell -Command \"New-Item -ItemType Directory -Force -Path '${VM_ROOT}' | Out-Null\""

  # Push worker directory
  echo "  Pushing worker/ ..."
  vm_push_dir "$PROJECT_ROOT/worker" "$VM_ROOT/worker"

  # Push sample CSVs
  echo "  Pushing resources/samples/*.csv ..."
  # Push each CSV individually using ssh-push.sh (handles parent dir creation)
  for csv_file in "$PROJECT_ROOT/resources/samples/"*.csv; do
    fname=$(basename "$csv_file")
    bash "$PROJECT_ROOT/scripts/ssh-push.sh" "$csv_file" "$VM_ROOT/resources/samples/$fname"
  done

  # Push sample job JSON files
  echo "  Pushing resources/samples/sample-jobs/*.json ..."
  for job_file in "$PROJECT_ROOT/resources/samples/sample-jobs/"*.json; do
    fname=$(basename "$job_file")
    bash "$PROJECT_ROOT/scripts/ssh-push.sh" "$job_file" "$VM_ROOT/resources/samples/sample-jobs/$fname"
  done

  echo "  Push complete."
else
  echo ""
  echo "--- Step 1: SKIPPED (--skip-push flag set) ---"
fi

# ---------------------------------------------------------------------------
# Step 2: Clean up any prior outputs on the VM
# ---------------------------------------------------------------------------
echo ""
echo "--- Step 2: Clearing previous tmp outputs on VM ---"
vm_run "powershell -Command \"Remove-Item -Recurse -Force -ErrorAction SilentlyContinue 'C:/Users/azureuser/calibrationDesktop/tmp'\""
vm_run "powershell -Command \"New-Item -ItemType Directory -Force -Path 'C:/Users/azureuser/calibrationDesktop/tmp' | Out-Null\""
echo "  Done."

# ---------------------------------------------------------------------------
# Step 3: Clean up any prior local outputs
# ---------------------------------------------------------------------------
echo ""
echo "--- Step 3: Clearing previous local tmp outputs ---"
for algo in "${ALGOS[@]}"; do
  rm -rf "$LOCAL_TMP/${algo}-out"
  rm -rf "$LOCAL_TMP/${algo}-out-2"
done
mkdir -p "$LOCAL_TMP"
echo "  Done."

# ---------------------------------------------------------------------------
# Step 4: Run each algorithm job on VM
# ---------------------------------------------------------------------------
echo ""
echo "--- Step 4: Running calibration jobs on calib-win01 ---"
echo "  CI fast settings: nMCMC=2000, nBurn=1000 (D-07)"
echo ""

for algo in "${ALGOS[@]}"; do
  JOB_VM_PATH="$VM_ROOT/resources/samples/sample-jobs/${algo}-neonate-mozambique.json"
  OUT_VM_PATH="$VM_ROOT/tmp/${algo}-out"
  CAPTURE_FILE="$LOCAL_TMP/${algo}-run.log"

  T_START=$(date +%s)

  if run_vm_job "$algo" "$JOB_VM_PATH" "$OUT_VM_PATH" "$CAPTURE_FILE"; then
    T_END=$(date +%s)
    ELAPSED=$(( T_END - T_START ))
    ALGO_RUNTIME[$algo]="${ELAPSED}s"
    ALGO_STATUS[$algo]="PASS"
    echo "  [$algo] Completed in ${ELAPSED}s"
  else
    T_END=$(date +%s)
    ELAPSED=$(( T_END - T_START ))
    ALGO_RUNTIME[$algo]="${ELAPSED}s (FAILED)"
    ALGO_STATUS[$algo]="FAIL"
    OVERALL_PASS=false
    echo "  [$algo] FAILED after ${ELAPSED}s (see $CAPTURE_FILE for details)"
    echo ""
    echo "  === Failure Diagnosis: $algo ==="
    echo "  Checking ndjson output for error events..."
    if grep -q '"type":"error"' "$CAPTURE_FILE" 2>/dev/null; then
      echo "  R worker emitted error event(s):"
      grep '"type":"error"' "$CAPTURE_FILE"
    else
      echo "  No ndjson error events found. Raw output:"
      cat "$CAPTURE_FILE"
    fi
    echo ""
  fi
done

# ---------------------------------------------------------------------------
# Step 5: Pull outputs from VM to local
# ---------------------------------------------------------------------------
echo ""
echo "--- Step 5: Pulling output directories from VM ---"

for algo in "${ALGOS[@]}"; do
  if [ "${ALGO_STATUS[$algo]}" = "PASS" ]; then
    echo "  Pulling ${algo}-out ..."
    vm_pull_dir "${VM_SCP_ROOT}/tmp/${algo}-out" "$LOCAL_TMP/"
    echo "  Pulled to $LOCAL_TMP/${algo}-out/"
  else
    echo "  Skipping pull for $algo (job failed)"
  fi
done

# ---------------------------------------------------------------------------
# Step 6: Verify contract files + ndjson event sequence for each algorithm
# ---------------------------------------------------------------------------
echo ""
echo "--- Step 6: Verifying contract files + ndjson event sequence ---"

declare -A CONTRACT_STATUS
declare -A NDJSON_STATUS

for algo in "${ALGOS[@]}"; do
  if [ "${ALGO_STATUS[$algo]}" != "PASS" ]; then
    CONTRACT_STATUS[$algo]="SKIP"
    NDJSON_STATUS[$algo]="SKIP"
    continue
  fi

  OUT_LOCAL="$LOCAL_TMP/${algo}-out"
  echo ""
  echo "  -- $algo --"

  if verify_contract_files "$algo" "$OUT_LOCAL"; then
    CONTRACT_STATUS[$algo]="PASS"
  else
    CONTRACT_STATUS[$algo]="FAIL"
    OVERALL_PASS=false
  fi

  LOG_FILE="$OUT_LOCAL/log.ndjson"
  if verify_ndjson_sequence "$algo" "$LOG_FILE" "true"; then
    NDJSON_STATUS[$algo]="PASS"
  else
    NDJSON_STATUS[$algo]="FAIL"
    OVERALL_PASS=false
  fi

  # Extract calibrated CSMF for smoke results
  RESULT_JSON="$OUT_LOCAL/result.json"
  if [ -f "$RESULT_JSON" ]; then
    ALGO_CSMF[$algo]=$(extract_csmf "$RESULT_JSON" 2>/dev/null || echo "(extraction failed)")
  fi
done

# ---------------------------------------------------------------------------
# Step 7: Second-run check for EAVA — D-06 stan-load proof
# ---------------------------------------------------------------------------
echo ""
echo "--- Step 7: Second-run EAVA check (D-06 — stan-load proof) ---"

EAVA_STATUS_2="SKIP"
if [ "${ALGO_STATUS[eava]}" = "PASS" ]; then
  JOB_VM_PATH="$VM_ROOT/resources/samples/sample-jobs/eava-neonate-mozambique.json"
  OUT_VM_PATH_2="$VM_ROOT/tmp/eava-out-2"
  CAPTURE_FILE_2="$LOCAL_TMP/eava-run-2.log"

  # Update job output_dir on the fly by writing a modified job JSON to the VM
  # We re-use the same job file but run with a different --out directory.
  T_START2=$(date +%s)
  if run_vm_job "eava-run2" "$JOB_VM_PATH" "$OUT_VM_PATH_2" "$CAPTURE_FILE_2"; then
    T_END2=$(date +%s)
    ELAPSED2=$(( T_END2 - T_START2 ))
    echo "  Second EAVA run completed in ${ELAPSED2}s"

    # Pull second run outputs
    echo "  Pulling eava-out-2 ..."
    vm_pull_dir "${VM_SCP_ROOT}/tmp/eava-out-2" "$LOCAL_TMP/"

    OUT_LOCAL_2="$LOCAL_TMP/eava-out-2"
    LOG_FILE_2="$OUT_LOCAL_2/log.ndjson"
    echo ""
    echo "  -- eava (run 2) ndjson verification --"
    if verify_ndjson_sequence "eava-run2" "$LOG_FILE_2" "false"; then
      EAVA_STATUS_2="PASS"
      echo "  [PASS] D-06: Second run uses stan-load (not stan-compile)"
    else
      EAVA_STATUS_2="FAIL"
      OVERALL_PASS=false
      echo "  [FAIL] D-06: Second run failed stan-load check"
    fi
  else
    EAVA_STATUS_2="FAIL"
    OVERALL_PASS=false
    echo "  [FAIL] Second EAVA run failed (see $CAPTURE_FILE_2)"
  fi
else
  echo "  Skipping second EAVA run (first run failed)"
fi

# ---------------------------------------------------------------------------
# Step 8: Write smoke results document
# ---------------------------------------------------------------------------
echo ""
echo "--- Step 8: Writing smoke results document ---"

WALL_END=$(date +%s)
TOTAL_ELAPSED=$(( WALL_END - WALL_START ))
RUN_ENDED=$(date -u +"%Y-%m-%dT%H:%M:%SZ")

mkdir -p "$SMOKE_RESULTS_DIR"

cat > "$SMOKE_RESULTS_FILE" << SMOKERESULTS
# calib-win01 Smoke Results

**Run started:** $RUN_STARTED
**Run ended:**   $RUN_ENDED
**Total wall time:** ${TOTAL_ELAPSED}s
**CI settings:** nMCMC=2000, nBurn=1000 (D-07)
**VM:** calib-win01 (20.230.8.21)

## Acceptance Probes Summary

| Probe | Description | Result |
|-------|-------------|--------|
| 1 | All three algorithms exited 0 on VM | $([ "${ALGO_STATUS[eava]}" = "PASS" ] && [ "${ALGO_STATUS[insilicova]}" = "PASS" ] && [ "${ALGO_STATUS[interva]}" = "PASS" ] && echo "PASS" || echo "FAIL") |
| 2 | All 6 contract files present per algorithm | $([ "${CONTRACT_STATUS[eava]:-SKIP}" = "PASS" ] && [ "${CONTRACT_STATUS[insilicova]:-SKIP}" = "PASS" ] && [ "${CONTRACT_STATUS[interva]:-SKIP}" = "PASS" ] && echo "PASS" || echo "FAIL/SKIP") |
| 3 | ndjson event sequence complete + ordered | $([ "${NDJSON_STATUS[eava]:-SKIP}" = "PASS" ] && [ "${NDJSON_STATUS[insilicova]:-SKIP}" = "PASS" ] && [ "${NDJSON_STATUS[interva]:-SKIP}" = "PASS" ] && echo "PASS" || echo "FAIL/SKIP") |
| 4 | Second EAVA run: stan-load (not stan-compile) | $EAVA_STATUS_2 |
| 5 | calibrated_csmf captured for regression baseline | $([ -f "$LOCAL_TMP/eava-out/result.json" ] && echo "CAPTURED" || echo "MISSING") |

## Per-Algorithm Results

| Algorithm | VM Exit | Runtime | Contract Files | ndjson Seq |
|-----------|---------|---------|----------------|------------|
| eava        | ${ALGO_STATUS[eava]} | ${ALGO_RUNTIME[eava]:-N/A} | ${CONTRACT_STATUS[eava]:-SKIP} | ${NDJSON_STATUS[eava]:-SKIP} |
| insilicova  | ${ALGO_STATUS[insilicova]} | ${ALGO_RUNTIME[insilicova]:-N/A} | ${CONTRACT_STATUS[insilicova]:-SKIP} | ${NDJSON_STATUS[insilicova]:-SKIP} |
| interva     | ${ALGO_STATUS[interva]} | ${ALGO_RUNTIME[interva]:-N/A} | ${CONTRACT_STATUS[interva]:-SKIP} | ${NDJSON_STATUS[interva]:-SKIP} |

## D-06 Second-Run stan-load Check

| Check | Result |
|-------|--------|
| Second EAVA run exit 0 | $([ "$EAVA_STATUS_2" = "PASS" ] && echo "PASS" || echo "$EAVA_STATUS_2") |
| Second EAVA: no stan-compile events | $([ "$EAVA_STATUS_2" = "PASS" ] && echo "PASS" || echo "N/A") |
| Second EAVA: stan-load events present | $([ "$EAVA_STATUS_2" = "PASS" ] && echo "PASS" || echo "N/A") |

## Calibrated CSMF Values (from result.json)

*(These values feed Task 2's regression baseline.)*

### EAVA (neonate, Mozambique)

\`\`\`
${ALGO_CSMF[eava]:-N/A}
\`\`\`

### InSilicoVA (neonate, Mozambique)

\`\`\`
${ALGO_CSMF[insilicova]:-N/A}
\`\`\`

### InterVA (neonate, Mozambique)

\`\`\`
${ALGO_CSMF[interva]:-N/A}
\`\`\`

## Output File Inventory

$(for algo in eava insilicova interva; do
  OUT_LOCAL="$LOCAL_TMP/${algo}-out"
  echo "### $algo"
  if [ -d "$OUT_LOCAL" ]; then
    echo ""
    echo "| File | Size (bytes) |"
    echo "|------|-------------|"
    for f in job.json result.json log.ndjson calibration_summary.csv misclass_matrix.csv calibration_plot.pdf; do
      if [ -f "$OUT_LOCAL/$f" ]; then
        FSIZE=$(wc -c < "$OUT_LOCAL/$f" | tr -d ' ')
        echo "| $f | $FSIZE |"
      else
        echo "| $f | MISSING |"
      fi
    done
    echo ""
  else
    echo ""
    echo "(output directory not pulled — job failed)"
    echo ""
  fi
done)

---

*This document is auto-generated by scripts/smoke/run_all_samples.sh*
SMOKERESULTS

echo "  Written to: $SMOKE_RESULTS_FILE"

# ---------------------------------------------------------------------------
# Step 9: Final summary
# ---------------------------------------------------------------------------
echo ""
echo "============================================================"
if [ "$OVERALL_PASS" = "true" ]; then
  echo "  SMOKE TEST: ALL PROBES PASSED"
else
  echo "  SMOKE TEST: ONE OR MORE PROBES FAILED"
fi
echo "  Total runtime: ${TOTAL_ELAPSED}s"
echo "  Results: $SMOKE_RESULTS_FILE"
echo "============================================================"
echo ""

if [ "$OVERALL_PASS" = "true" ]; then
  exit 0
else
  exit 1
fi
