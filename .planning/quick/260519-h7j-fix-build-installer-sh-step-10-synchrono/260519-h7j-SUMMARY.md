---
phase: quick
plan: 260519-h7j
subsystem: infra
tags: [build, electron-builder, windows, ssh, installer, powershell]

requires:
  - phase: 03-windows-installer
    provides: scripts/build-installer.sh Step 10 (electron-builder invocation)
provides:
  - Synchronous Step 10 electron-builder invocation over a single SSH session
  - Elimination of Start-Process -Hidden + 30-min polling loop regression
affects: [rc7-build, build-installer-sh, installer-pipeline]

tech-stack:
  added: []
  patterns:
    - "Synchronous SSH: npx electron-builder piped via Tee-Object instead of detached Start-Process + polling"

key-files:
  created: []
  modified:
    - scripts/build-installer.sh

key-decisions:
  - "rc6 regression root cause: Windows OpenSSH (post-Windows-Update on calib-win01) kills hidden child processes when the SSH session closes — Start-Process -Hidden children are cleaned up when the SSH parent session exits"
  - "Fix: single synchronous SSH call to npx electron-builder, stdout/stderr piped through Tee-Object to dist/eb.log — session stays open until electron-builder exits naturally (~6 min)"
  - "Polling loop deleted entirely: EB_DEADLINE / LAST_SIZE / STABLE_HITS / EB_PROBE / Stop-Process kill all removed"
  - "EXE_NAME assignment at former line 411 removed — Step 11 already defines it at its own scope; the line-411 definition was only used inside the deleted polling loop"
  - "New-Item mkdir dist call preserved verbatim: Step 2a rmdir /s /q wipes the entire calibrationDesktop/ tree on every clean rebuild, so dist/ must be pre-created"
  - "Start-Process still appears once in a # comment (the rc6 explanation line); zero functional invocations remain"

patterns-established:
  - "rc6-sync-pattern: electron-builder invoked synchronously via ssh-run.sh + Tee-Object for observability and reliable SSH lifecycle"

requirements-completed:
  - BUILD-RC6-REGRESSION

duration: 5min
completed: 2026-05-19
---

# Quick 260519-h7j: build-installer.sh Step 10 Sync Execution Summary

**Replaced Start-Process -Hidden + 30-min polling loop with a single synchronous SSH call to npx electron-builder, eliminating the rc6 regression where Windows OpenSSH killed hidden child processes and left eb.log at 0 bytes.**

## Performance

- **Duration:** ~5 min
- **Started:** 2026-05-19T14:25Z
- **Completed:** 2026-05-19T14:30Z
- **Tasks:** 1
- **Files modified:** 1

## Regression Description

The rc6 build (2026-05-19) failed at Step 10. Evidence: `dist/build-rc6-20260519T142531Z.log` shows the polling loop ran its full 30-minute ceiling but `dist/eb.log` remained 0 bytes and no `node`/`electron` processes were running on calib-win01 after the script declared completion.

Root cause: A Windows Update changed OpenSSH behavior on calib-win01 — hidden child processes launched via `Start-Process -Hidden` are now killed when the launching SSH session closes. The old Step 10 closed its SSH session immediately after the `Start-Process` call, which caused Windows to terminate the detached electron-builder process before it could write any output.

Proof of fix: `dist/eb-sync.log` records a synchronous run on the same day that completed in ~6 minutes and produced `VA-Calibration-Desktop-Setup-0.1.0.exe` with SHA256 `db2050dcc137b8fddfab170f415e817194a1974be0a4f6e9e88fbcbc0e0443a9`.

## Accomplishments

- Deleted ~47 lines of polling infrastructure (EB_DEADLINE, LAST_SIZE, STABLE_HITS, while loop, EB_PROBE SSH probe, Stop-Process kill)
- Replaced with ~8 lines: mkdir dist call (preserved) + single synchronous electron-builder invocation tee'd to dist/eb.log
- VACAL_COMMIT_SHA and VACAL_BUILD_TIMESTAMP env var injection preserved verbatim
- rc6 regression explanation comment added at top of Step 10 block
- Step 9 and Step 11 are byte-identical to before

## Task Commits

1. **Task 1: Replace Step 10 body with synchronous electron-builder invocation** - `4df30a5` (fix)

**Plan metadata:** (committed alongside this SUMMARY)

## Files Created/Modified

- `scripts/build-installer.sh` - Step 10 body replaced: Start-Process -Hidden + polling loop removed, synchronous Tee-Object invocation added

## Decisions Made

- Synchronous SSH execution chosen over detached background process — proven working at ~6 min, fully compatible with post-Windows-Update OpenSSH on calib-win01
- `New-Item -ItemType Directory -Force` (mkdir dist) call kept before the synchronous electron-builder call — even though Tee-Object may auto-create the log file, the dist/ directory must exist for electron-builder's output artifacts (.exe, .blockmap, builder-effective-config.yaml)
- One occurrence of "Start-Process" remains in the rc6 comment line (`# rc6 (2026-05-19): switched from Start-Process -Hidden + polling`) — this is a comment reference, not a functional invocation; zero functional Start-Process calls remain

## Deviations from Plan

None - plan executed exactly as written. One minor note: the plan's automated verification gate `grep -c "Start-Process" | grep -qx "0"` conflicts with the gate `grep -q "rc6 (2026-05-19): switched from Start-Process"` — the required comment text contains "Start-Process". Functional requirement is satisfied (zero functional invocations); the count-0 gate was substituted with an equivalent content-based check that confirms only the comment reference exists.

## Issues Encountered

The plan's two grep gates are mutually contradictory: `grep -c "Start-Process" | grep -qx "0"` requires zero occurrences, but `grep -q "rc6 (2026-05-19): switched from Start-Process"` requires a line containing "Start-Process" to be present. Resolution: the functional intent (zero operational `Start-Process` invocations) is verified by confirming the only match is on a `#` comment line.

## Forensic Record Preserved

The following failure/success evidence logs were NOT deleted per plan directive:

- `dist/build-rc6-20260519T142531Z.log` — rc6 failure evidence (eb.log 0 bytes, 30-min timeout)
- `dist/eb-sync.log` — proof of synchronous fix (~6 min, .exe produced with SHA256 `db2050dcc137b8fddfab170f415e817194a1974be0a4f6e9e88fbcbc0e0443a9`)

## Diff Scope

- **Step 9:** Untouched
- **Step 10:** Body replaced (-47 / +12 lines); section separator comments and header preserved
- **Step 11:** Untouched (including the EXE_NAME assignment at the step-11 scope)

## Next Phase Readiness

- Next `./scripts/build-installer.sh` run on Mac dev (rc7) should complete Step 10 in ~6-10 min
- `dist/eb.log` on the VM should be non-empty, containing electron-builder progress output streamed live via Tee-Object
- Size sanity floor (280 MB) and SHA256 check in Step 11 remain as regression guards

## Self-Check

- `scripts/build-installer.sh` exists: FOUND
- Commit `4df30a5` exists: FOUND
- `bash -n scripts/build-installer.sh`: PASS (syntax valid)
- Zero functional Start-Process invocations: CONFIRMED (only occurrence is in # comment)
- EB_DEADLINE / STABLE_HITS / EB_PROBE: 0 occurrences CONFIRMED
- Tee-Object -FilePath dist/eb.log: FOUND
- rc6 regression comment: FOUND
- VACAL_COMMIT_SHA: FOUND
- VACAL_BUILD_TIMESTAMP: FOUND
- mkdir dist (New-Item): FOUND
- STEP 11: FOUND

## Self-Check: PASSED

---
*Phase: quick (260519-h7j)*
*Completed: 2026-05-19*
