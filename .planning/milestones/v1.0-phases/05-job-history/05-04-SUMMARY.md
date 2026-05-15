---
phase: 05-job-history
plan: "04"
subsystem: testing
tags:
  - smoke-test
  - human-verify
  - job-history
  - v1-final
  - d10-locked
  - cancelled-marker

dependency_graph:
  requires:
    - 05-01 (history IPC surface, cancelled.marker write, historyRefetch — exercised by Tests 2, 8)
    - 05-02 (HistoryView, FilterChips, EmptyState, StatusBadge, HistoryTable — exercised by Tests 1-3)
    - 05-03 (Reopen/Delete/OpenFolder wiring, D-10 short-circuit, indicator chip — exercised by Tests 4-7, 9)
  provides:
    - scripts/smoke/phase-05-job-history.md — 9-test end-to-end smoke checklist for Phase 5
  affects:
    - milestone lifecycle (v1.0 audit → complete → cleanup — runs after PASS sign-off)

tech-stack:
  added: []
  patterns:
    - "H3 heading depth for individual tests (^### Test N:) — matches phase-02/phase-04 pattern"
    - "Test ↔ criterion mapping table at top of checklist — links each test to ROADMAP/CONTEXT item"
    - "Sign-off block with per-test outcome rows + build provenance (commit SHA + timestamp)"
    - "Verdict section with root-cause hints per failing test — reduces investigation time"

key-files:
  created:
    - scripts/smoke/phase-05-job-history.md
  modified: []

key-decisions:
  - "Test 9 covers D-10 LOCKED running-row Reopen branch separately from Tests 4/5 to give unambiguous coverage of the renderer short-circuit (pre-IPC setView call)"
  - "Test 8 (cancelled-marker) precedes Test 9 (running reopen) so the operator has already exercised the cancel path and knows the marker writes correctly before testing the live-reopen path"
  - "Sign-off block uses PASS/FAIL/OBSERVATION ternary (not binary) to allow cosmetic observations to pass without blocking the milestone gate"
  - "Autonomous: false refers to sign-off execution; checklist authoring itself is fully autonomous and committed here"

requirements-completed: [JOB-06]

duration: ~10 minutes
completed: 2026-05-14
---

# Phase 5 Plan 04: Phase 5 Job History Smoke Checklist Summary

**9-test manual smoke checklist authored and committed — covers all four ROADMAP success criteria, D-02a cancelled-marker integration, and the D-10 LOCKED running-row Reopen renderer short-circuit (Test 9).**

## Performance

- **Duration:** ~10 minutes
- **Started:** 2026-05-14
- **Completed:** 2026-05-14
- **Tasks:** 1 of 2 executed (Task 1: checklist authored; Task 2: human-verify checkpoint — awaiting operator run)
- **Files modified:** 1

## Accomplishments

- `scripts/smoke/phase-05-job-history.md` created with exactly 9 H3 test headings, 492 lines.
- All four D-25(c) Reopen status branches covered: done (Test 4), cancelled (Test 5), failed (Test 5), running (Test 9).
- Sign-off block contains 9 per-test outcome rows plus build provenance fields (commit, timestamp, platform, userData path).
- Test ↔ criterion mapping table links each test to the ROADMAP success criterion or CONTEXT.md decision it validates.
- Pre-flight section includes exact `rm -rf` / `Remove-Item` commands for macOS and Windows to seed the zero-jobs state for Test 1.
- Verdict section includes root-cause hints for all 9 tests to reduce investigation time on failures.

## Task Commits

1. **Task 1: Author scripts/smoke/phase-05-job-history.md** - `cb47893` (docs)
2. **Task 2: Checkpoint — Operator runs the Phase 5 smoke checklist** - AWAITING (human-verify gate)

## Files Created/Modified

- `scripts/smoke/phase-05-job-history.md` — 9-test end-to-end smoke checklist; 492 lines; covers
  all four ROADMAP success criteria + D-02a + D-10 LOCKED

## Decisions Made

- Test 9 is its own dedicated test (not folded into Test 5) because the D-10 running-row branch
  is a renderer-side short-circuit that fires *before* any IPC call — fundamentally different from
  the cancelled/failed branches which go through `window.api.history.reopen`. Keeping it separate
  ensures it cannot accidentally pass by sharing setup with a terminal-state test.
- The checklist does not include any executable scripts — every step that requires an eyeball check
  is explicitly left as a manual observation, consistent with the `phase-02-e2e.md` precedent.
- OBSERVATION is allowed in the Sign-off ternary so cosmetic anomalies (non-blocking rendering
  differences) do not block the milestone gate.

## Deviations from Plan

None — plan executed exactly as written. The checklist was authored per the plan's `<action>`
spec verbatim, all acceptance criteria pass on automated grep verification.

## Checkpoint Status

**Task 2 is a `type="checkpoint:human-verify"` gate.** The checklist has been committed. The
operator must now execute Tests 1–9 on macOS dev and/or `calib-cleanvm` and fill in the Sign-off
block. The checklist sign-off outcome is the ROADMAP-recognized PASS/FAIL signal that either
closes the Phase 5 verification gate (PASS → milestone lifecycle) or triggers gap closure (FAIL →
`/gsd-plan-phase 05 --gaps`).

Test 9 (D-10 LOCKED running-row Reopen) is specifically called out in the plan as the branch added
per plan-checker Warning 4. The operator must start a large-MCMC run (nMCMC=20000) and click
Reopen while it is still running to exercise the renderer short-circuit.

## Threat Surface Scan

No new network endpoints, auth paths, or file access patterns introduced. This plan produces only
a markdown checklist file — no executable code.

T-05-04-01 (repudiation) mitigated: Sign-off block requires per-test outcomes + build commit +
timestamp from the About pane — provenance that is hard to fake without running the app.

T-05-04-02 (information disclosure in Notes) accepted: operator is internal v1 user; the checklist
text includes a JOB-07 reminder not to paste raw CSV row content into Notes.

## Self-Check: PASSED

- `scripts/smoke/phase-05-job-history.md` — exists, 492 lines ✓
- `grep -c '^### Test [1-9]' scripts/smoke/phase-05-job-history.md` → 9 ✓
- `grep -n "Delete this job?" scripts/smoke/phase-05-job-history.md` → line 289 ✓
- `grep -n "cancelled.marker" scripts/smoke/phase-05-job-history.md` → 5 lines ✓
- `grep -n "Viewing past result" scripts/smoke/phase-05-job-history.md` → 2 lines ✓
- `grep -n "Viewing past log" scripts/smoke/phase-05-job-history.md` → 3 lines ✓
- `grep -n "No jobs yet" scripts/smoke/phase-05-job-history.md` → line 102 ✓
- `grep -n "Cancel the job before deleting" scripts/smoke/phase-05-job-history.md` → line 299 ✓
- `grep -nE "Test 9|D-10" | wc -l` → 13 (>= 2) ✓
- `grep -n "NO ReopenIndicatorChip" scripts/smoke/phase-05-job-history.md` → line 402 ✓
- Sign-off block: 9 per-test outcome rows ✓
- Commit: cb47893 ✓
