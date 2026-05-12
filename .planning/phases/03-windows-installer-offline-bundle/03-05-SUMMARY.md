---
phase: 03-windows-installer-offline-bundle
plan: "05"
subsystem: infra
tags:
  - stan
  - rds
  - scp
  - build-pipeline
  - calib-win01
  - phase-3
  - sshpass

# Dependency graph
requires:
  - phase: 01-r-worker-cli-on-windows
    provides: "Stan .rds compiled on calib-win01 at C:/Users/azureuser/AppData/Local/R/win-library/4.4/vacalibration/stan/ (seqcalib.rds 1,568,167 B + seqcalib_mmat.rds 1,504,902 B)"
  - phase: 01-r-worker-cli-on-windows
    provides: "scripts/ssh-run.sh + scripts/ssh-push.sh — credential loading + sshpass+ssh pattern for calib-win01 access"
provides:
  - "scripts/build/fetch-stan-rds.sh — bash helper that scp's both Stan .rds from calib-win01 with a W-5 Test-Path preflight + size assertion"
  - "scripts/build/README.md — operator documentation for scripts/build/ and the W-5 preflight contract"
  - ".gitignore patterns excluding resources/r/library/** and resources/runtime/** (build artifacts fetched fresh each build)"
affects:
  - "Plan 03-06 (build-installer orchestrator) — invokes fetch-stan-rds.sh as a fixed step before electron-builder"
  - "Plan 01-* startup Stan probe (PKG-03) — once .rds are fetched locally, the probe loads real models instead of dev_skipped:true"

# Tech tracking
tech-stack:
  added: []  # no new libs/deps; pure shell + existing sshpass tooling
  patterns:
    - "build-time artifact pull from VM via sshpass+scp (Mac dev <- calib-win01), mirroring scripts/ssh-push.sh's structure"
    - "W-5 preflight pattern: ssh+powershell Test-Path BEFORE any scp to surface missing-source-on-VM with a clear English error instead of opaque scp failure"

key-files:
  created:
    - scripts/build/fetch-stan-rds.sh
    - scripts/build/README.md
  modified:
    - .gitignore

key-decisions:
  - "Use the existing scripts/ssh-run.sh helper for the W-5 preflight (no credential-loading duplication)"
  - "Size sanity floor at 1 MB (MIN_RDS_BYTES=1000000); Phase 1 recorded 1.57 MB + 1.50 MB — truncated transfers fall well below this"
  - "Add --target <dir> CLI flag so Plan 06's orchestrator can override the destination when the staging library lives on the VM rather than Mac dev"
  - "Gitignore the full resources/r/library/** + resources/runtime/** subtrees rather than only *.rds — entire R library + JRE are build artifacts, not source"

patterns-established:
  - "scripts/build/ directory is for build-orchestration bash helpers that run on Mac dev (distinct from scripts/win/ which holds Windows-side PowerShell + R scripts)"
  - "Two-stage Windows fetch helper: (1) preflight via ssh-run.sh + PowerShell Test-Path, (2) sshpass -e scp with size assertion"

requirements-completed:
  - PKG-02

# Metrics
duration: 2min
completed: 2026-05-12
---

# Phase 3 Plan 05: fetch-stan-rds.sh Summary

**scp helper that pulls precompiled Stan `.rds` artifacts from calib-win01 into `resources/r/library/vacalibration/stan/`, gated by a W-5 `Test-Path` preflight and a 1 MB size sanity check.**

## Performance

- **Duration:** ~2 min
- **Started:** 2026-05-12T15:54:58Z
- **Completed:** 2026-05-12T15:56:51Z
- **Tasks:** 1 / 1
- **Files modified:** 3 (2 created, 1 modified)

## Accomplishments

- Build-time helper `scripts/build/fetch-stan-rds.sh` authored: scp's `seqcalib.rds` + `seqcalib_mmat.rds` from `calib-win01:C:/Users/azureuser/AppData/Local/R/win-library/4.4/vacalibration/stan/` into `resources/r/library/vacalibration/stan/` on Mac dev, with `--target <dir>` override for Plan 06's orchestrator use case.
- W-5 preflight gate: before any `scp`, the script invokes `scripts/ssh-run.sh` to run `powershell -NoProfile -Command "Test-Path '...'"` against both expected source paths. If either is missing it exits 1 with an English error pointing the operator at Phase 1's `recompile_stan.R` — no silent zero-byte fail.
- Size assertion `MIN_RDS_BYTES=1000000` catches truncated transfers (Phase 1 recorded ~1.5 MB per file).
- `scripts/build/README.md` documents the script + W-5 preflight + `scripts/ssh-run.sh` contract + the `--target` override flag.
- `.gitignore` updated with `resources/r/library/**` and `resources/runtime/**` (build artifacts, fetched fresh each build per D-04).

## Task Commits

1. **Task 1: fetch-stan-rds.sh + scripts/build/README.md + .gitignore** — `1eee30b` (feat)

## Files Created/Modified

- `scripts/build/fetch-stan-rds.sh` (new, executable, 200 LOC) — the scp helper with W-5 preflight, size assertion, `--target` flag, and `STAN BUNDLE READY` summary block.
- `scripts/build/README.md` (new) — operator docs for the `scripts/build/` dir; describes purpose, source/destination paths, W-5 preflight, size assertion, idempotency, `scripts/ssh-run.sh` contract, env vars, and links to AUTOMATION.md §4.1.1 + Phase 1 bootstrap log.
- `.gitignore` (modified) — added `resources/r/library/**` and `resources/runtime/**` patterns under a "Phase 3 build artifacts" comment block.

## Source / Destination Paths (locked)

| Side    | Path                                                                                          |
| ------- | --------------------------------------------------------------------------------------------- |
| VM      | `C:/Users/azureuser/AppData/Local/R/win-library/4.4/vacalibration/stan/seqcalib.rds`          |
| VM      | `C:/Users/azureuser/AppData/Local/R/win-library/4.4/vacalibration/stan/seqcalib_mmat.rds`     |
| Mac dev | `resources/r/library/vacalibration/stan/seqcalib.rds`                                         |
| Mac dev | `resources/r/library/vacalibration/stan/seqcalib_mmat.rds`                                    |

The destination layout is INSIDE the bundled `vacalibration` package's `stan/` subdir so electron-builder picks them up via `extraResources` and Plan 01's packaged-mode startup probe loads from `process.resourcesPath/r/library/vacalibration/stan/`.

## W-5 Preflight Behavior

For each of `seqcalib.rds`, `seqcalib_mmat.rds`:

1. Invoke `bash scripts/ssh-run.sh "powershell -NoProfile -Command \"Test-Path '<remote-path>'\""`.
2. Grep stdout for `True`.
3. On failure, emit a multi-line English error pointing at Phase 1's `recompile_stan.R` invocation (with the exact `bash scripts/ssh-push.sh ... && bash scripts/ssh-run.sh ...` commands the operator should run) and exit 1.

This prevents the silent-fail mode where `scp` succeeds with zero bytes — or fails opaquely — when the source has not yet been compiled.

## Size Assertion

Each `.rds` is checked with `stat -f%z` (macOS) / `stat -c%s` (Linux fallback) immediately after `scp` completes. If the size is below `MIN_RDS_BYTES=1000000` (1 MB), the script exits 1 with a "transfer likely truncated" message. Phase 1 recorded `seqcalib.rds = 1,568,167 bytes` and `seqcalib_mmat.rds = 1,504,902 bytes`, so a real fetch will comfortably clear the floor.

## Plan 06 Hand-off

Plan 06's `scripts/build-installer.sh` will invoke `bash scripts/build/fetch-stan-rds.sh` as a fixed step in the build pipeline, sandwiched between:

1. `prepare-r-runtime.ps1` on calib-win01 — populates `resources/r/library/` (vacalibration/stan/ exists but empty because PPM install doesn't ship Stan `.rds`).
2. `install-pinned-r-library.R` — fills the library with vacalibration + transitive deps; still no `.rds` in stan/.
3. **`fetch-stan-rds.sh` (this plan)** — preflights + scp's the two `.rds` into the local Mac-dev `resources/r/library/vacalibration/stan/`.
4. Plan 06 `rsync`'s `resources/` from Mac to calib-win01 with the `.rds` INCLUDED; electron-builder picks them up via `extraResources`.

An alternative orchestration considered in Plan 06 — drop the `.rds` directly into the VM staging lib via `--target` so `prepare-r-runtime.ps1`'s wipe does not delete them — is supported by this script's `--target` flag without modification.

## Decisions Made

- **Reuse `scripts/ssh-run.sh` for the preflight.** The helper already loads `.env`, exports `SSHPASS`, and execs `ssh` against calib-win01. Duplicating that logic in the fetch script would have meant two places to keep in sync when credentials/host change.
- **1 MB size floor.** Halfway-conservative below the Phase-1-recorded sizes (1.50 / 1.57 MB). Catches truncated transfers and stub `.rds` placeholders; tight enough that a real fetch always passes.
- **`--target <dir>` override.** Plan 06 may want to pull `.rds` directly into a staging library on the VM (rather than Mac dev → rsync). One CLI flag covers both flows without script branching.
- **Gitignore the entire `resources/r/library/**` and `resources/runtime/**` subtrees.** Per D-02 + D-03, the bundled R 4.4 library and the bundled Microsoft OpenJDK 17 JRE are both build artifacts — not source. Narrower patterns (e.g., `resources/r/library/vacalibration/stan/*.rds`) would let stray build-time files leak into commits.

## Deviations from Plan

None — plan executed exactly as written. The plan was explicit about file layout, constants, preflight shape, size assertion, error message wording, and `.gitignore` patterns, and no auto-fixes were required.

## Issues Encountered

None.

## Verification

All plan-prescribed verification commands pass:

```
test -f scripts/build/fetch-stan-rds.sh   # exists
test -f scripts/build/README.md           # exists
test -x scripts/build/fetch-stan-rds.sh   # executable
bash -n scripts/build/fetch-stan-rds.sh   # parse OK (exit 0)

grep -c seqcalib.rds        scripts/build/fetch-stan-rds.sh  = 4   (>=1 required)
grep -c seqcalib_mmat.rds   scripts/build/fetch-stan-rds.sh  = 4   (>=1 required)
grep -c vacalibration/stan  scripts/build/fetch-stan-rds.sh  = 6   (>=2 required: remote + local)
grep -c "set -euo pipefail" scripts/build/fetch-stan-rds.sh  = 1   (>=1 required)
grep -c AZURE_VM_PASSWORD   scripts/build/fetch-stan-rds.sh  = 7   (>=1 required)
grep -c MIN_RDS_BYTES       scripts/build/fetch-stan-rds.sh  = 3   (>=1 required)
grep -c sshpass             scripts/build/fetch-stan-rds.sh  = 1   (>=1 required)
grep -c Test-Path           scripts/build/fetch-stan-rds.sh  = 6   (>=1 required)
grep -c ssh-run.sh          scripts/build/fetch-stan-rds.sh  = 6   (>=1 required)
grep -c recompile_stan.R    scripts/build/fetch-stan-rds.sh  = 7   (>=1 required)

grep -c "resources/r/library" .gitignore           = 2   (>=1 required)
grep -c "resources/runtime"   .gitignore           = 2   (>=1 required)
grep -c "fetch-stan-rds"      scripts/build/README.md = 5 (>=1 required)
```

The actual VM `scp` was NOT exercised in this plan (execution rule 1: requires VM SSH access; Plan 06's orchestrator runs the fetch in the build pipeline).

## Next Phase Readiness

- `fetch-stan-rds.sh` is ready for Plan 06 to wire into `scripts/build-installer.sh`.
- Plan 01's startup Stan probe can now be exercised end-to-end on Mac dev by running `bash scripts/build/fetch-stan-rds.sh` once — the probe will load the real `.rds` instead of the `dev_skipped:true` short-circuit.
- The `scripts/ssh-run.sh` helper referenced by this script is the existing Phase 1 utility — no new contract required from downstream.
- `.gitignore` exclusions cover both the R library subtree (this plan + Plan 03) and the JRE subtree (Plan 04 / D-03), so build-artifact leakage is prevented upfront.

## Self-Check: PASSED

- scripts/build/fetch-stan-rds.sh — FOUND
- scripts/build/README.md — FOUND
- .gitignore (modified) — FOUND
- commit 1eee30b — FOUND

---
*Phase: 03-windows-installer-offline-bundle*
*Completed: 2026-05-12*
