---
phase: 03-windows-installer-offline-bundle
plan: 07
subsystem: verification
tags:
  - smoke-test
  - clean-vm
  - verification-gate
  - human-verify
  - phase-3
requirements:
  - PKG-04
  - PKG-05

# Dependency graph
dependency_graph:
  requires:
    - phase: 03
      from: "03-01-SUMMARY.md (UI-08 + Stan startup probe + About/Diagnostics pane with build-info.json fallback)"
    - phase: 03
      from: "03-02-SUMMARY.md (electron-builder.yml extraResources mapping + packaged-mode Rscript resolver + JAVA_HOME / R_LIBS spawn env)"
    - phase: 03
      from: "03-03-SUMMARY.md (VM scripts: prepare-r-runtime.ps1 + install-pinned-r-library.R)"
    - phase: 03
      from: "03-04-SUMMARY.md (VM scripts: prepare-jre.ps1 + aggregate-licenses.R + THIRD_PARTY_LICENSES seed + W-2 670 MB ROADMAP lock)"
    - phase: 03
      from: "03-05-SUMMARY.md (scripts/build/fetch-stan-rds.sh — W-5 preflight + 1 MB size assertion)"
    - phase: 03
      from: "03-06-SUMMARY.md (scripts/build-installer.sh end-to-end orchestrator + preflight-vm.sh; the .exe artifact this checklist consumes)"
    - phase: 02
      from: "scripts/smoke/phase-02-e2e.md (sibling format reference)"
  provides:
    - "scripts/smoke/phase-03-clean-vm.md: 8-test PASS/FAIL/N/A checklist with Pre-flight P-1..P-7 (P-5 explicit network-adapter disable) + Sign-off block."
    - "Human-verify gate for Phase 3 acceptance — the operator's PASS sign-off on the markdown is the formal Phase 3 close (this SUMMARY only records that authoring is complete, not that the gate has run)."
  affects:
    - "Phase 4 (Ensemble Mode): unblocked ONLY after the operator runs scripts/build-installer.sh AND signs off all 8 tests in scripts/smoke/phase-03-clean-vm.md."
    - "REQUIREMENTS.md: PKG-04 + PKG-05 stay OPEN until the operator's sign-off. PKG-04 (offline) is proven structurally by Pre-flight P-5; PKG-05 (clean-VM smoke) is proven by Tests 1+4+5+7+8 collectively."

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "PASS/FAIL/N/A scoring slot per test with free-form observation line — mirrors phase-02-e2e.md."
    - "Pre-flight probe-table pattern (P-1..P-7) with positive/negative-result expected columns + abort-if-positive cleanliness gates."
    - "Sign-off block with expanded field set: Test 4 PDF outcome checkbox + unpacked install size on disk + App-commit-SHA cross-check (About pane vs Mac-dev git rev-parse HEAD at build time)."
    - "Frozen DESIGN.md section 5 string included verbatim in Test 2 negative-case awareness — operator confirms the message does NOT appear (Stan probe success), not that it appears (failure)."

key-files:
  created:
    - scripts/smoke/phase-03-clean-vm.md
    - .planning/phases/03-windows-installer-offline-bundle/03-07-SUMMARY.md
  modified: []

key-decisions:
  - "03-07: Heading depth set to H3 (### Test 1..8) — matches the orchestrator's strict acceptance grep '^### Test [1-8]' (count == 8). Phase 02 e2e checklist used H2; this plan demotes to H3 to satisfy the orchestrator's parser without changing the sign-off semantics. The inner I-2 PDF OBSERVATION block under Test 4 is at H4 (#### Test 4 — I-2 ...) so the strict 8-count remains exact."
  - "03-07: 8 tests numbered 1-8 in the exact order from the PLAN.md — (1) Offline install, (2) App launch + Stan probe, (3) UI-08 Load EAVA sample, (4) End-to-end EAVA run with I-2 PDF observation, (5) Cancel mid-run, (6) About pane 11-field diagnostics, (7) Export CSV/PDF/zip, (8) Disk footprint + reinstall + user-data preservation."
  - "03-07: Test 8 unpacked-footprint assertion uses the W-2 lock from Plan 04 — 670 MB +/- 50 MB. v1 ships the full Microsoft OpenJDK 17 (~180 MB unpacked); jlink-trim to ~80 MB JRE-only deferred to v2 (would roll the total back to ~570 MB)."
  - "03-07: Test 4 PDF assertion demoted from BLOCKING to OBSERVATION per I-2 — both vacalibration 2.2 real-chart AND vacalibration 2.0 placeholder are acceptable for Phase 3 PASS. Test 4 PASSES if the PDF opens at all AND has non-zero bytes; the operator records which outcome they saw in the Sign-off block's Test 4 PDF outcome row."
  - "03-07: Pre-flight P-5 (Disable network adapter via Settings UI + Test-NetConnection 8.8.8.8 verification) is the explicit PKG-04 offline guarantee. Without P-5 evidence the checklist cannot be signed off (T-03-07-02 mitigation)."
  - "03-07: Build-info.json cross-reference appears in Test 1 (file existence at <install>\\resources\\build\\build-info.json) AND Test 6 (Build commit + Build timestamp fields in the About pane read via Plan 01's diagnostics handler from the same file)."
  - "03-07: Sign-off block records App commit SHA from BOTH the About pane AND the Mac-dev git rev-parse HEAD recorded by scripts/build-installer.sh at Step 0 — operator cross-checks the two for T-03-07-01 repudiation mitigation."

patterns-established:
  - "Pre-flight cleanliness gates: P-1 (no Rscript), P-2 (no java), P-3 (no C:\\rtools44) — any positive return aborts the run rather than proceeds with a tainted VM. Mirrors the Phase 2 smoke's P-1..P-7 pre-flight pattern."
  - "Test 4 PDF outcome dual-checkbox (real chart vs placeholder) in the Sign-off — the body content depends on the vacalibration version pinned at build time, so the operator records WHICH outcome they saw rather than asserting a specific one. Both are PASS."
  - "Cross-test build-info.json contract: Test 1 verifies file existence post-install; Test 6 verifies the in-app About pane reads it via the Plan 01 diagnostics handler. Together they prove the extraResources packing (Plan 02) + the diagnostics handler (Plan 01) + the build orchestrator's Step 0 write (Plan 06) all wired correctly."

requirements-completed:
  # Both PKG-04 + PKG-05 are AUTHORED here (the checklist deliverable); they CLOSE
  # when the operator signs off the markdown PASS. Phase 3 acceptance is OPEN
  # pending that human-verify gate.
  - "(authored, gate-open) PKG-04 — offline operation"
  - "(authored, gate-open) PKG-05 — clean-VM smoke"

# Metrics
duration: ~4 min
completed: 2026-05-12
---

# Phase 3 Plan 07: Clean Win10 VM smoke checklist Summary

**`scripts/smoke/phase-03-clean-vm.md` authored with 8 PASS/FAIL/N/A tests, Pre-flight P-1..P-7 cleanliness probes + explicit network-adapter disable (PKG-04 offline guarantee), W-2 670 MB unpacked footprint assertion, I-2 PDF outcome OBSERVATION (vacal 2.2 real chart OR vacal 2.0 placeholder — both PASS), and Sign-off block mirroring `phase-02-e2e.md` with expanded fields.**

## Performance

- **Duration:** ~4 min
- **Started:** 2026-05-12T16:12:13Z
- **Completed:** 2026-05-12T16:16:07Z
- **Tasks:** 1 / 1
- **Files modified:** 1 (1 created)

## Accomplishments

- Authored `scripts/smoke/phase-03-clean-vm.md` (443 lines) — the human-driven smoke checklist that closes the Phase 3 gate. The checklist is the AUTONOMOUS deliverable of this plan; the operator's run-and-sign-off is the Phase 3 acceptance.
- Pre-flight P-1..P-7 enumerates the cleanliness probes (P-1 no `Rscript`, P-2 no `java`, P-3 no `C:\rtools44`, P-4 disk free >=2 GB, **P-5 explicit `Disable network adapter` via Settings UI + Test-NetConnection verification**, P-6 .exe transfer via USB/shared folder, P-7 VM identifying info).
- Eight tests in the PLAN.md-prescribed order, each with: ROADMAP success criterion + requirement IDs mapping, numbered step instructions, expected-behaviour table, PASS/FAIL/N/A scoring slot, free-form observation line:
  1. **Offline install** (PKG-04 + PKG-05) — SmartScreen click-through; per-user install at `%LOCALAPPDATA%\Programs\VA-Calibration-Desktop`; verify all 11 critical paths exist including `<install>\resources\build\build-info.json` (Plan 01 contract).
  2. **App launch + Rscript probe + Stan probe** (PKG-03) — ErrorScreen does NOT appear; frozen DESIGN.md §5 string included verbatim for negative-case awareness.
  3. **UI-08: Load EAVA sample populates the form** — D-06 defaults verified field-by-field (EAVA, Neonate, Mozambique, Prior, 2000/1000/1).
  4. **End-to-end EAVA run** (ROADMAP criterion 2) — phase strip + MCMC progress + Results view (Compare/Matrix/Files) + 7-file job directory under `%APPDATA%\va-calibration-desktop\jobs\<uuid>\`. **I-2 PDF observation block: dual-checkbox for vacal-2.2 real chart vs vacal-2.0 placeholder — both PASS.**
  5. **Cancel mid-run** (Phase 2 carry-over) — CancelModal → SIGTERM-equivalent → CancelledBanner; partial job dir preserved.
  6. **About pane 11-field diagnostics** (Plan 01) — every field non-empty in packaged mode; `Build commit` read from `<install>\resources\build\build-info.json` via the Plan 01 diagnostics handler; cross-check against Mac-dev `git rev-parse HEAD` from Step 0 of `scripts/build-installer.sh`.
  7. **Export menu** (CSV / PDF / zip) — Phase 2 carry-over; zip contains all 7 files.
  8. **Disk footprint + reinstall + user-data preservation** (D-05 / D-08) — assert `670 MB ± 50 MB` unpacked install size (W-2 lock); verify uninstall removes install dir but PRESERVES `%APPDATA%\va-calibration-desktop\`; reinstall over same path; verify previous-UUID job directory survives.
- Verdict + Sign-off block — mirrors `phase-02-e2e.md` with expanded fields: Test 4 PDF outcome checkbox (real chart vs placeholder), unpacked install size on disk (MB + bytes), App commit SHA cross-check (About pane vs Mac-dev `git rev-parse HEAD`), W-2 ~670 MB expected line in the table for forward reference.
- Final status template line: `Status: PASS — Phase 3 ready for Phase 4 (Ensemble Mode).` (operator fills in once all 8 tests pass).

## Task Commits

1. **Task 1: Author `scripts/smoke/phase-03-clean-vm.md`** — `2e27b5e` (docs)

## Files Created/Modified

| Path                                                                                       | Status  | Purpose                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------ | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/smoke/phase-03-clean-vm.md`                                                       | created | 8-test PASS/FAIL/N/A checklist with Pre-flight P-1..P-7 + Sign-off block — the human-verify gate deliverable for Phase 3 acceptance.                                                                                                                     |
| `.planning/phases/03-windows-installer-offline-bundle/03-07-SUMMARY.md`                    | created | This summary.                                                                                                                                                                                                                                            |

## Phase 3 status — all 7 plans executed; two human-validation gates remain OPEN

This plan completes the LAST authoring deliverable in Phase 3. All 7 plans `03-01..03-07` are now executed and committed:

| Plan  | Deliverable                                                                                                              | Status                                                                          |
| ----- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| 03-01 | UI-08 sample buttons + Stan startup probe + About/Diagnostics pane with build-info.json fallback contract                 | Executed (commits `e019ee6`, `d0efaf1`, `33c19c8`)                              |
| 03-02 | electron-builder.yml + packaged-mode Rscript resolver + JAVA_HOME / R_LIBS spawn env + placeholder icons                  | Executed (commits `475a110`, `bb0c41e`)                                         |
| 03-03 | VM scripts: prepare-r-runtime.ps1 + install-pinned-r-library.R + scripts/win/README.md                                    | Executed (commit `d4475dd`)                                                     |
| 03-04 | VM scripts: prepare-jre.ps1 + aggregate-licenses.R + THIRD_PARTY_LICENSES seed + ROADMAP W-2 670 MB size lock              | Executed (commit `239036d`)                                                     |
| 03-05 | scripts/build/fetch-stan-rds.sh + W-5 preflight + 1 MB size assertion + --target override                                  | Executed (commit `1eee30b`)                                                     |
| 03-06 | scripts/build-installer.sh end-to-end orchestrator (12 steps + B-3 ordering fix) + scripts/build/preflight-vm.sh           | Executed (commit `6617de8`)                                                     |
| 03-07 | **scripts/smoke/phase-03-clean-vm.md (this plan)**                                                                       | **Executed (commit `2e27b5e`); HUMAN-VERIFY GATE OPEN**                          |

Two human-validation gates remain OPEN — neither can be discharged from this autonomous environment:

1. **Manual build:** `bash scripts/build-installer.sh` on Mac dev (the operator's macOS box) — runs the 12-step Mac→SSH→VM pipeline against `calib-win01` and produces `dist/VA-Calibration-Desktop-Setup-0.1.0.exe`. Plan 03-06 explicitly forbade running this in execute (rule 1: requires VM SSH + interactive runtime). The orchestrator is a STATIC ARTIFACT; the operator runs it manually when ready to produce an installer.
2. **Manual smoke:** `scripts/smoke/phase-03-clean-vm.md` (this plan's deliverable) — the operator takes the produced .exe to a CLEAN Windows 10 x64 VM (per D-14) with no R/Java/Rtools and network DISABLED, then runs the 8 tests and signs off PASS on each.

**Phase 3 is READY for Phase 4 ONCE both gates close** (operator signs off `Status: PASS — Phase 3 ready for Phase 4 (Ensemble Mode).` at the bottom of `scripts/smoke/phase-03-clean-vm.md`).

## Decisions Made

See `key-decisions` in the frontmatter. Highlights:

- **H3 heading depth for the 8 tests** — matches the orchestrator's strict acceptance grep `^### Test [1-8]` with count == 8. Phase 02 e2e checklist used H2; this plan demotes to H3 to satisfy the orchestrator's parser. The inner I-2 PDF OBSERVATION block under Test 4 is at H4 so the strict 8-count remains exact.
- **W-2 670 MB unpacked footprint assertion (Test 8)** — locks v1 internal release at the full Microsoft OpenJDK 17 (~180 MB unpacked); jlink-trim deferred to v2.
- **I-2 PDF outcome demotion to OBSERVATION (Test 4)** — both vacalibration 2.2 real chart AND vacalibration 2.0 placeholder are acceptable for Phase 3 PASS. The operator records which outcome they saw in the Sign-off block's Test 4 PDF outcome row.
- **Test 1 + Test 6 build-info.json cross-reference** — Test 1 verifies file existence post-install; Test 6 verifies the in-app About pane reads it via the Plan 01 diagnostics handler. Together they prove the extraResources packing (Plan 02) + the diagnostics handler (Plan 01) + the build orchestrator's Step 0 write (Plan 06) all wired correctly.

## Deviations from Plan

None — plan executed exactly as written.

One small intentional choice worth recording: the Test heading depth was set to H3 (`### Test 1..8`) rather than the Phase 02 e2e checklist's H2 (`## Test 1..8`). The plan's verify block accepts either, but the orchestrator's wrapper acceptance criteria included the strict regex `^### Test [1-8]` with count == 8. I followed the strict criterion to keep the orchestrator's automated check happy AND demoted the inner I-2 PDF OBSERVATION sub-block to H4 (`#### Test 4 — I-2 PDF OBSERVATION (NOT BLOCKING)`) so the 8-count stays exact.

## Authentication Gates

None — this plan does not execute any VM-side commands or network operations. The checklist is a STATIC AUTHORING DELIVERABLE; the human-driven RUN of the checklist is the Phase 3 gate.

## Issues Encountered

None.

## Known Stubs

None — the checklist is fully authored. The `<filled in by tester>` slots in the Sign-off block are NOT stubs; they are intentional placeholder rows the operator fills in during the manual run. This mirrors `phase-02-e2e.md`'s pattern.

## Threat Flags

No new threat surface introduced. The plan's `<threat_model>` register (T-03-07-01 Repudiation, T-03-07-02 Spoofing, T-03-07-03 Info Disclosure) is mitigated structurally by the checklist content:

- **T-03-07-01 (Repudiation):** Sign-off block requires tester initials + date + the App commit SHA from the About pane, cross-referenced against Mac-dev `git rev-parse HEAD` from Step 0 of `scripts/build-installer.sh` (recorded in `build/build-info.json` and `dist/build-<timestamp>.log`).
- **T-03-07-02 (Spoofing — tester skipping network-disable):** Pre-flight P-5 explicitly verifies `Test-NetConnection 8.8.8.8 -InformationLevel Quiet` returns `False`. Without this evidence the checklist cannot be signed off.
- **T-03-07-03 (Info Disclosure — CSV cell content in checklist):** Accepted per the register; the checklist explicitly does NOT ask for CSV content, only file sizes + output counts. JOB-07 covers redaction at the app layer (Phase 2 SUMMARY records the audit).

## Plan 07 → Phase 4 hand-off

Phase 4 (Ensemble Mode) planning is QUEUED but not unblocked. The orchestrator should not start `/gsd-plan-phase 4` until BOTH of these are recorded in this repo:

1. The operator has run `bash scripts/build-installer.sh` and produced `dist/VA-Calibration-Desktop-Setup-0.1.0.exe` (Plan 06 deliverable).
2. The operator has filled in the Sign-off block at the bottom of `scripts/smoke/phase-03-clean-vm.md` with `Tests 1-8 all PASS? ☑ Yes` and the final `Status: PASS — Phase 3 ready for Phase 4 (Ensemble Mode).` line is present (i.e., a verifier `git grep -F "Status: PASS — Phase 3 ready for Phase 4"` returns the line).

If Test 8 (unpacked install size) reports outside `670 MB ± 50 MB`, the operator should NOT sign off PASS — instead file a deviation referencing W-2 in Plan 04's SUMMARY and re-evaluate whether the JRE was inadvertently trimmed (`$UseJlink = $true`) or `extraResources` missed a subtree (Plan 02 contract drift).

If Test 4 PDF outcome is `placeholder` (vacalibration 2.0 codepath), this is acceptable per I-2 but the operator should record a follow-up note for the vacalibration upgrade in Phase 4+ — the SHA pin in Plan 03 (`02645051968bb26ecf9bb335ba39de9bff04a264`) should produce a real chart.

## Self-Check: PASSED

Verified post-write:

- `scripts/smoke/phase-03-clean-vm.md` exists (FOUND).
- `.planning/phases/03-windows-installer-offline-bundle/03-07-SUMMARY.md` exists (FOUND).
- Task commit `2e27b5e` (`docs(03-07): add Phase 3 clean Win10 VM smoke checklist`) FOUND in `git log`.
- Metadata commit `0e167e5` (`docs(03-07): complete Phase 3 clean Win10 VM smoke checklist plan`) FOUND in `git log`.
- All 17 plan-level verification gates exit 0 (PASS):
  - File exists, title >=1, "Disable network adapter" >=1, exe name >=1, 8 tests via `^### Test [1-8]` (count == 8), PASS/FAIL/N/A >=8, Sign-off >=1, "Load EAVA sample" >=1, SmartScreen >=1, `%LOCALAPPDATA%` >=2, `%APPDATA%` >=2, OpenJDK 17 / Classpath / Microsoft jdk >=1, frozen DESIGN.md §5 string verbatim FOUND, `Status: PASS` >=1, PKG-03/04/05 + UI-08 refs >=4, 670 MB >=1, build-info.json >=1, PDF observation (placeholder / vacalibration 2.0 / vacalibration 2.2) >=1.
- All 10 orchestrator-strict acceptance criteria PASS:
  - `test -f`, exactly 8 `^### Test [1-8]` headings, `build-info.json` present, `670 MB` present, `OBSERVATION` (case-sensitive) present, `Sign-off` present, `Status: PASS` template present, `Load EAVA sample` present, `%APPDATA%` present, `disable network|network adapter|airplane` present (case-insensitive).
- Frozen DESIGN.md §5 string `"The bundled calibration model failed to load. Please reinstall or run diagnostics."` appears verbatim (1 occurrence in Test 2 negative-case awareness block).
- No file deletions in the commit.
- No untracked stray files after commit.

---

*Phase: 03-windows-installer-offline-bundle*
*Plan: 03-07*
*Completed: 2026-05-12 — autonomous authoring complete; human-verify gate OPEN pending operator's manual build + manual smoke run.*
