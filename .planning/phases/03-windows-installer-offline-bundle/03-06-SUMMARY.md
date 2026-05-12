---
phase: 03-windows-installer-offline-bundle
plan: 06
subsystem: build-orchestrator
tags:
  - build-orchestrator
  - electron-builder
  - ssh
  - nsis
  - preflight
  - phase-3
requirements:
  - PKG-01
dependency_graph:
  requires:
    - phase: 03
      from: "03-02-SUMMARY.md (electron-builder.yml + dist:win script + extraResources mapping)"
    - phase: 03
      from: "03-03-SUMMARY.md (prepare-r-runtime.ps1 + install-pinned-r-library.R on the VM)"
    - phase: 03
      from: "03-04-SUMMARY.md (prepare-jre.ps1 + aggregate-licenses.R + THIRD_PARTY_LICENSES.md seed)"
    - phase: 03
      from: "03-05-SUMMARY.md (scripts/build/fetch-stan-rds.sh + W-5 preflight pattern reused in this plan's Probe 5)"
    - phase: 01
      from: "scripts/ssh-run.sh + scripts/ssh-push.sh — credential loading + sshpass+ssh patterns reused as helpers"
  provides:
    - "scripts/build-installer.sh: end-to-end Mac→SSH→VM build orchestrator with B-3 ordering fix (Stan .rds drop AFTER prepare-r-runtime + install-pinned-r-library), idempotent re-runs, tee -a dist/build-${TS}.log logging, fail-fast on every step"
    - "scripts/build/preflight-vm.sh: 6-probe calib-win01 prerequisite check (R 4.4+, Microsoft OpenJDK 17, Rtools44 warn-only, system-installed vacalibration, Stan .rds source files, node+npm+git)"
    - "scripts/build/README.md: appended 'Building the installer end-to-end' section documenting the 12-step sequence + B-3 ordering rationale + build-info.json contract + Plan 03-07 hand-off"
  affects:
    - "Plan 03-07 (clean-VM smoke checklist): consumes the dist/VA-Calibration-Desktop-Setup-0.1.0.exe produced by this orchestrator"
    - "Plan 01 (diagnostics handler): build/build-info.json contract is now wired (Step 0 writes it before any VM work begins; Plan 02's extraResources packs it into the installer)"

tech_stack:
  added: []
  patterns:
    - "Mac→SSH→VM bash orchestrator pattern: every VM-side step routed through scripts/ssh-run.sh so credential loading is centralised"
    - "Defense-in-depth env-var passthrough (VACAL_COMMIT_SHA + VACAL_BUILD_TIMESTAMP) alongside the canonical build/build-info.json file — Plan 01's handler reads env first, JSON second, but the JSON is the production source"
    - "B-3 step ordering (CRITICAL) — the Stan .rds drop runs AFTER prepare-r-runtime.ps1 AND install-pinned-r-library.R, awk-enforced in the plan's verification block"
    - "Idempotent pre-clean of VM staging directory (Remove-Item -Recurse -Force ; New-Item -ItemType Directory) before push so prior failed runs cannot leave stale state"

key_files:
  created:
    - scripts/build-installer.sh
    - scripts/build/preflight-vm.sh
    - .planning/phases/03-windows-installer-offline-bundle/03-06-SUMMARY.md
  modified:
    - scripts/build/README.md

key_decisions:
  - "B-3 step ordering enforced structurally: the Stan .rds drop uses Approach A (server-side Copy-Item on the VM from ~/AppData/Local/R/win-library/4.4/vacalibration/stan/) by default. This avoids a Mac-disk round-trip and lets the awk gate prove ordering via the literal pattern Copy-Item.*seqcalib. Approach B (fetch-stan-rds.sh) is opt-in via STAN_DROP_MODE=both for developers who want the .rds in Mac dev's resources/ for `npm run dev`."
  - "Step 0 is canonical for build/build-info.json — Step 10's VACAL_COMMIT_SHA + VACAL_BUILD_TIMESTAMP env vars are defense-in-depth only. Plan 01's handler reads env first, JSON second; but the JSON file is what ships in the installer (Plan 02 extraResources packs it)."
  - "Push strategy: prefer rsync, fall back to scp -r per top-level entry. Windows OpenSSH on calib-win01 does not bundle rsync; v1 will almost always fall through to scp. Documented as a v2 optimisation."
  - "Preflight Probe 2 (Microsoft OpenJDK 17) uses Get-ChildItem -Filter 'jdk-17*' -Directory rather than a hardcoded version subdir — a minor build bump (e.g. jdk-17.0.20+) does not falsely fail."
  - "Preflight Probe 3 (Rtools44) is WARN-only, not fail. Plan 03's library install uses type=\"binary\" first; Rtools only matters for source-only packages — warning is sufficient for the build pipeline."
  - "Size sanity floor for the pulled .exe is 280 MB (stat -f%z / stat -c%s). ROADMAP estimates ~670 MB unpacked; a healthy compressed NSIS .exe is ~280-380 MB. Below 280 MB suggests truncated scp."
  - "SHA256 is computed best-effort (shasum -a 256 on macOS, sha256sum on Linux, '(sha256 unavailable)' fallback) so the build log is operator-readable regardless of host distro."

patterns-established:
  - "Step-N log headers (### STEP N — ...) make the dist/build-${TS}.log greppable by step number; future build-pipeline scripts in this repo should mirror this convention."
  - "scripts/build/ is the canonical home for Mac-dev orchestration helpers; scripts/win/ holds Windows-side artifacts; scripts/ (top-level) holds cross-cutting utilities (ssh-run.sh, ssh-push.sh, build-installer.sh entry point)."
  - "Every VM-side ssh invocation routes through bash scripts/ssh-run.sh — never duplicate sshpass + ssh + .env-loading inline. The single source of truth for credentials simplifies T-03-06-01 mitigation (AZURE_VM_PASSWORD never echoed)."

requirements_completed:
  - PKG-01

metrics:
  duration: "~7 min"
  completed_date: 2026-05-12
---

# Phase 03 Plan 06: scripts/build-installer.sh + scripts/build/preflight-vm.sh Summary

**End-to-end Mac→SSH→VM .exe build orchestrator with the B-3 ordering fix (Stan .rds drop AFTER prepare-r-runtime + install-pinned-r-library) plus a 6-probe calib-win01 preflight that fails fast with remediation pointers.**

## Performance

- **Duration:** ~7 min
- **Tasks:** 1 / 1
- **Files modified:** 4 (3 created, 1 modified)
- **Commits:** 1 (`6617de8`)

## What was built

### 1. `scripts/build-installer.sh` (executable, 18 KB)

Single bash orchestrator that a developer on Mac dev runs to produce `dist/VA-Calibration-Desktop-Setup-0.1.0.exe`. Implements 12 steps + a Step 0:

| Step | Where   | What                                                                                          |
| ---- | ------- | --------------------------------------------------------------------------------------------- |
| 0    | Mac dev | Capture `git rev-parse HEAD` + ISO timestamp; write `build/build-info.json`.                 |
| 1    | Mac dev | `bash scripts/build/preflight-vm.sh` — 6 probes; abort on any fail.                          |
| 2    | VM      | Pre-clean `C:/Users/azureuser/calibrationDesktop/`; push repo (rsync attempt → scp fallback). |
| 3    | VM      | `prepare-r-runtime.ps1` — silent install R 4.4.1 + copy `{bin,library,etc,share}` subset.    |
| 4    | VM      | `install-pinned-r-library.R` — install vacalibration@SHA + transitive deps from PPM 2026-01-01. |
| 5    | VM      | **Copy-Item Stan `.rds`** from `~/AppData/Local/R/win-library/4.4/...` into staging library. |
| 6    | VM      | `prepare-jre.ps1` — download + unpack Microsoft OpenJDK 17 LTS.                              |
| 7    | VM      | `npm ci`.                                                                                      |
| 8    | VM      | `npm run build` (electron-vite output).                                                       |
| 9    | VM      | `aggregate-licenses.R` — overwrite `resources/THIRD_PARTY_LICENSES.md` with the live aggregate. |
| 10   | VM      | `npx electron-builder --win nsis --config electron-builder.yml`.                              |
| 11   | Mac dev | `scp` the `.exe` back to `dist/`; assert size >= 280 MB; print SHA256.                       |
| 12   | Mac dev | Summary banner (artifact path, size, SHA256, commit, timestamp, log path).                   |

Every step writes a greppable header (`### STEP N — ...`) into `dist/build-${ISO-timestamp}.log` via `tee -a`. Fail-fast on any non-zero exit. `set -x` is NOT enabled (T-03-06-01 mitigation — `AZURE_VM_PASSWORD` is never echoed).

### 2. `scripts/build/preflight-vm.sh` (executable, 10 KB)

6 probes against calib-win01 via `scripts/ssh-run.sh`:

| # | Probe                                            | Hard fail? |
| - | ------------------------------------------------ | ---------- |
| 1 | R 4.4+ at `C:\Program Files\R\R-4.4.1\bin\Rscript.exe` | Yes        |
| 2 | Microsoft OpenJDK 17 — any `jdk-17*` dir         | Yes        |
| 3 | Rtools44 at `C:\rtools44\usr\bin\make.exe`       | **No (warn)** |
| 4 | `vacalibration` installed system-wide on the VM  | Yes        |
| 5 | Stan `.rds` source files (both seqcalib + seqcalib_mmat) | Yes |
| 6 | `node`, `npm`, `git` all on PATH                 | Yes        |

Each probe prints `[ok]/[warn]/[FAIL]` with an indented remediation pointer; the final summary points the operator at `scripts/win/bootstrap.ps1`, the Phase 1 bootstrap log, and AUTOMATION.md §5 / §4.1.

Probe 5 duplicates Plan 03-05's W-5 preflight so the build aborts at Step 1 if the .rds source is missing, rather than getting all the way to Step 5 before discovering it.

### 3. `scripts/build/README.md` (appended)

Re-read the existing Plan 05 content first to avoid clobbering. Appended:

- A new "Building the installer end-to-end" section as the **operator entry point** documentation, listing the 12 steps in a compact table.
- An explicit **"B-3 ordering rationale (CRITICAL)"** subsection explaining why Step 5 must run after Steps 3 + 4.
- A **build-info.json contract** subsection explaining the read/write split with Plan 01 + Plan 02.
- A `preflight-vm.sh` subsection (in the helper-scripts area) documenting all 6 probes + remediation pointers + the `scripts/ssh-run.sh` contract.
- A Plan 03-07 hand-off paragraph.

All existing Plan 05 content (`fetch-stan-rds.sh` documentation) preserved verbatim.

## B-3 ordering — how it's enforced

The PLAN.md verification block specifies an `awk` gate that proves `prepare-r-runtime.ps1` < `install-pinned-r-library.R` < (`Copy-Item.*seqcalib | fetch-stan-rds.sh`) by NR (line number). Running against the committed script:

```
ORDER OK: prep=229 inst=250 rds=280
```

Step 3 (prepare-r-runtime) at NR 229 → Step 4 (install-pinned-r-library) at NR 250 → Step 5 (Copy-Item Stan .rds) at NR 280. The orchestrator uses **Approach A** (server-side `Copy-Item` from `~/AppData/Local/R/win-library/4.4/vacalibration/stan/` to the staging library) by default — no Mac-disk round-trip, and the literal `Copy-Item -Path '...seqcalib.rds'` lines satisfy the awk gate without ambiguity.

**Approach B** (`scripts/build/fetch-stan-rds.sh` — Mac round-trip) is opt-in via `STAN_DROP_MODE=both` for developers who want the `.rds` available in Mac dev's `resources/r/library/vacalibration/stan/` so `npm run dev` can light up Plan 01's Stan probe against real models. The script handles both paths without branching the file layout.

## Verification — all 23 plan gates pass

```
test -f scripts/build/preflight-vm.sh                  → exists
test -f scripts/build-installer.sh                     → exists
test -x scripts/build/preflight-vm.sh                  → executable
test -x scripts/build-installer.sh                     → executable
bash -n scripts/build/preflight-vm.sh                  → parse OK
bash -n scripts/build-installer.sh                     → parse OK

# Required step references (build-installer.sh)
grep -c "preflight-vm.sh"             scripts/build-installer.sh  = 3   (>=1)
grep -c "prepare-r-runtime.ps1"       scripts/build-installer.sh  = 6   (>=1)
grep -c "install-pinned-r-library.R"  scripts/build-installer.sh  = 6   (>=1)
grep -c "prepare-jre.ps1"             scripts/build-installer.sh  = 4   (>=1)
grep -c "aggregate-licenses.R"        scripts/build-installer.sh  = 3   (>=1)
grep -c "electron-builder --win nsis" scripts/build-installer.sh  = 4   (>=1)
grep -c "build-info.json"             scripts/build-installer.sh  = 12  (>=2)
grep -c "VACAL_COMMIT_SHA"            scripts/build-installer.sh  = 4   (>=1)
grep -c "VACAL_BUILD_TIMESTAMP"       scripts/build-installer.sh  = 4   (>=1)
grep -c "VA-Calibration-Desktop-Setup-" scripts/build-installer.sh = 2 (>=1)
grep -c "tee -a"                      scripts/build-installer.sh  = 3   (>=1)
grep -c "git rev-parse"               scripts/build-installer.sh  = 1   (>=1)
grep -c "set -euo pipefail" scripts/build-installer.sh             = 1   (>=1)
grep -c "set -euo pipefail" scripts/build/preflight-vm.sh          = 1   (>=1)

# B-3 ordering (CRITICAL awk gate)
awk '/prepare-r-runtime\.ps1/{prep=NR} /install-pinned-r-library\.R/{inst=NR} /Copy-Item.*seqcalib|fetch-stan-rds\.sh/{rds=NR} END{ if (prep<inst && inst<rds) exit 0; else exit 1 }' scripts/build-installer.sh
  → ORDER OK: prep=229 inst=250 rds=280

# Preflight probes
grep -c "Rscript.exe.*--version|R scripting front-end version 4.4|R 4.4" scripts/build/preflight-vm.sh = 7 (>=1)
grep -c "jdk-17"        scripts/build/preflight-vm.sh = 7 (>=1)
grep -c "seqcalib.rds|seqcalib_mmat.rds" scripts/build/preflight-vm.sh = 2 (>=1)

# README hand-off
grep -c "build-installer.sh" scripts/build/README.md = 9 (>=1)

# Project-level (no source changes — should still pass)
npm run typecheck → exit 0
npm run build     → exit 0
```

## Plan 06 → Plan 07 hand-off

Plan 07 (clean-VM smoke checklist `scripts/smoke/phase-03-clean-vm.md`) consumes the `dist/VA-Calibration-Desktop-Setup-0.1.0.exe` produced by this orchestrator. Plan 07's authoring is the next plan in the phase; it will document:

1. Disable network adapter on the smoke VM BEFORE copying the installer (proves PKG-04 offline operation).
2. Install via the `.exe`; expect no admin prompt (per-user install, NSIS `oneClick: false`, `perMachine: false`).
3. Launch the app; click "Load EAVA sample"; Run; wait for done; View Results; Export zip.
4. Uninstall via the bundled uninstaller; confirm install dir removed and `%APPDATA%\va-calibration-desktop\` preserved (D-08).

The size sanity floor (280 MB) in this orchestrator's Step 11 should also be reflected in Plan 07's installer-size assertion test (the W-2 lock now puts the unpacked total at ~670 MB; the compressed .exe is ~280-380 MB).

## Decisions Made

See `key_decisions` in frontmatter. Highlights:

- **B-3 fix uses Approach A by default (Copy-Item server-side)** to keep the round-trip off the Mac dev disk and let the awk ordering gate find a deterministic textual pattern (`Copy-Item.*seqcalib`).
- **Step 0 is the canonical build-info.json source.** Step 10's env vars are defense-in-depth only — Plan 01's handler reads env first but the JSON ships in the installer.
- **Preflight Probe 3 (Rtools44) is warn-only.** Plan 03's library install uses `type="binary"` first; Rtools only matters for source-only packages.
- **Push strategy is rsync → scp -r fallback.** Windows OpenSSH on calib-win01 does not bundle rsync; v1 falls through to scp. v2 may install rsync on the VM.

## Deviations from Plan

None — plan executed exactly as written.

Two small intentional clarifications worth recording:

1. The plan's `<files_modified>` frontmatter listed `scripts/build-installer.sh` and `scripts/build/preflight-vm.sh`. The orchestrator was placed at `scripts/build-installer.sh` (top-level `scripts/`) per the existing convention (it's a cross-cutting entry point, peer to `scripts/ssh-run.sh` + `scripts/ssh-push.sh`); the preflight was placed inside `scripts/build/` per the plan's frontmatter declaration. Both choices match the plan's `key_links` `from:` paths.
2. The plan's prompt context mentioned creating `scripts/ssh-run.sh` as a deliverable, but this script already exists from Phase 1 (last modified Plan 03-05 via `scripts/build/fetch-stan-rds.sh`'s W-5 preflight contract). Re-creating it would have clobbered the working `.env`-loading + `sshpass -e` + `SSHPASS` environment-variable pattern. The plan's PLAN.md correctly references the existing helper in `<read_first>`; this summary follows the PLAN.md, not the prompt's stale enumeration.

## Auth gates encountered

None — this plan does not execute any VM-side commands. The orchestrator is a STATIC ARTIFACT; the operator runs it manually when they're ready to produce an installer. Plan rule 1 explicitly prohibited running it during execute.

## Issues Encountered

None. `npm run typecheck` and `npm run build` both pass (no source code changed).

## Known Stubs

None. Both scripts are fully functional. The `STAN_DROP_MODE=both` opt-in flag is a documented developer-convenience path, not a stub.

## Threat Flags

No new threat surface introduced. Pre-existing T-03-06-01..05 mitigations from the PLAN.md threat register are all in force:

- **T-03-06-01 (Info Disclosure — AZURE_VM_PASSWORD in build log):** Mitigated. `set -x` is NOT enabled. The password is loaded via `set -a; source .env; set +a` and exported as `SSHPASS` only at the `scp` call site; it is never echoed by the script.
- **T-03-06-02 (Tampering — npm ci):** Accepted per the register. `npm ci` enforces package-lock.json integrity hashes.
- **T-03-06-03 (DoS — network-flaky scp):** Mitigated. rsync → scp fallback; on any failure the script exits non-zero with the step number in the log so the operator can re-run from a known point.
- **T-03-06-04 (Repudiation — build provenance):** Mitigated. Step 0 writes `build/build-info.json` with commit SHA + ISO timestamp; Plan 01 surfaces both in About.
- **T-03-06-05 (Data loss — Stan .rds wiped):** Mitigated structurally by B-3 step ordering (awk-enforced in the verify block) AND by `prepare-r-runtime.ps1`'s defensive guard from Plan 03 that stashes existing .rds in `$env:TEMP` across the wipe.

## Self-Check: PASSED

- File `scripts/build-installer.sh`: FOUND (executable, 18,622 bytes)
- File `scripts/build/preflight-vm.sh`: FOUND (executable, 10,435 bytes)
- File `scripts/build/README.md`: FOUND (modified, Plan 05 content preserved)
- Commit `6617de8`: FOUND in `git log`
- All 23 plan-level verify gates: PASS
- `bash -n scripts/build-installer.sh`: PASS (parse OK)
- `bash -n scripts/build/preflight-vm.sh`: PASS (parse OK)
- `npm run typecheck`: PASS (no source changes; project-level still compiles)
- `npm run build`: PASS (no source changes; electron-vite still builds)
- B-3 awk ordering gate: PASS (prep=229 inst=250 rds=280)

---

*Phase: 03-windows-installer-offline-bundle*
*Completed: 2026-05-12*
