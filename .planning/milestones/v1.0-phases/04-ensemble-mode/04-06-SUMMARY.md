---
phase: 04-ensemble-mode
plan: "06"
subsystem: smoke-checklists
tags: [smoke, ensemble, macos, calib-win01, manual-verification, e2e]

# Dependency graph
requires:
  - phase: 04-ensemble-mode
    plan: "01"
    provides: "ensemble sample-job fixtures (sample-job-ensemble-{2,3}.json)"
  - phase: 04-ensemble-mode
    plan: "02"
    provides: "ensemble result.json output contract (DESIGN.md §3.7)"
  - phase: 04-ensemble-mode
    plan: "04"
    provides: "ensemble form UI surfaces (NewJobView accordion, mode toggle)"
  - phase: 04-ensemble-mode
    plan: "05"
    provides: "ensemble Results view surfaces (Compare accordion, Matrix sub-tabs)"
provides:
  - "macOS dev E2E smoke checklist (8 tests, WORK-05 + UI-06 verification gate)"
  - "calib-win01 worker-CLI smoke checklist (6 tests, WORK-05 verification gate)"
  - "Human sign-off gate closing Phase 4 (ensemble mode) before Phase 5 planning"
affects:
  - 04-ensemble-mode (phase gate)

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Smoke checklist authoring: H3 test headings, Goal/Steps/Expected/Result rows, Sign-off block"
    - "Verbatim DESIGN.md §8.2 guard messages embedded in both checklists"
    - "Phase 3 clean-VM pattern extended: P-* pre-flight blocks, OPEN ITEMS section, PASS/FAIL sign-off table"

key-files:
  created:
    - scripts/smoke/phase-04-ensemble-macos.md
    - scripts/smoke/phase-04-ensemble-calib-win01.md
  modified: []

key-decisions:
  - "macOS checklist authored as authoring task (autonomous=false refers to human checklist execution, not authoring)"
  - "Both checklists embed DESIGN.md §8.2 verbatim guard messages to catch future paraphrase regressions"
  - "Stan compile EXTENDED RUNTIME documented as non-blocking in calib-win01 checklist (CONTEXT.md D-20)"

metrics:
  duration: "< 30 minutes (authoring only)"
  completed: "2026-05-14T17:23:42Z"
  tasks_completed: 2
  tasks_total: 2
  files_created: 2
  files_modified: 0
---

# Phase 4 Plan 06: Ensemble Smoke Checklists Summary

**One-liner:** Two human-operated smoke checklists — 8-test macOS E2E UI + 6-test calib-win01 worker-CLI — that close WORK-05 + UI-06 against all four Phase 4 ROADMAP success criteria.

---

## What Was Built

### Task 1 — `scripts/smoke/phase-04-ensemble-macos.md` (commit f23e490)

An 8-test macOS end-to-end smoke checklist run by a developer on the macOS dev box using
`npm run dev` (Electron UI). Covers:

| Test | What it verifies |
|------|-----------------|
| Test 1 | Phase 1 EAVA single-algo regression — proves single-mode router branch unchanged |
| Test 2 | Ensemble form Mode toggle: Ensemble radio enabled, checkbox group, reactive drop zones, SampleLoadRow hidden |
| Test 3 | Ensemble form invalid-state guards: verbatim DESIGN.md §8.2 messages block Run button |
| Test 4 | 2-algorithm ensemble run (EAVA + InSilicoVA) end-to-end: progress, breadcrumb, Compare accordion, Matrix sub-tabs, Files tab (7 files) |
| Test 5 | 3-algorithm ensemble run (all three) end-to-end: 3 accordion rows, 3 sub-tabs, Files tab (8 files) |
| Test 6 | Cancel in ensemble mode: worker PID terminates, CancelledBanner renders |
| Test 7 | result.json on-disk inspection: `ensemble: true`, algorithm array, per_algorithm keys, misclassification_matrix keys, files keys (DESIGN.md §3.7 contract) |
| Test 8 | Export full job (.zip): 8 output files + 3 input_<algo>.csv copies; calibration_summary.csv has `algorithm` column with ensemble + per-algo rows |

**Acceptance criteria verified:**
- `grep -cE '^### Test [1-8]' scripts/smoke/phase-04-ensemble-macos.md` = 8
- `grep -F 'Ensemble calibration requires at least two algorithms.' ...` matches (Test 3)
- `grep -F 'Ensemble mode requires one file per algorithm.' ...` matches (Test 3)
- `grep -F 'Running ensemble (iter' ...` matches (Test 4 window title assertion)
- `grep -F 'misclass_matrix_eava.csv' ...` matches (Test 4 file enumeration)
- `grep -c 'Sign-off' ...` = 1

### Task 2 — `scripts/smoke/phase-04-ensemble-calib-win01.md` (commit 2435508)

A 6-test Windows worker-CLI smoke checklist run on the `calib-win01` Azure VM using `Rscript`
directly (no Electron UI). Covers:

| Test | What it verifies |
|------|-----------------|
| Test 1 | Phase 1 EAVA single-algo regression on Windows: exit 0, 6 contract files, `result.json` ensemble=false |
| Test 2 | 2-algo ensemble run (sample-job-ensemble-2.json): exit 0, 7 files, result.json ensemble=true + algorithm/per_algorithm/misclass_matrix length 2 |
| Test 3 | 3-algo ensemble run (sample-job-ensemble-3.json): exit 0, 8 files including misclass_matrix_interva.csv, result.json length 3 across all key arrays |
| Test 4 | ndjson log inspection: per-algo cause-mapping events (algorithm field set to eava/insilicova/interva), zero MCMC events with algorithm field (single MCMC trail per D-10), terminal done event |
| Test 5 | Missing-matrix guard (no silent fallback): exit 1 for Bangladesh country, no result.json written, error event with algorithm field in log.ndjson |
| Test 6 | calibration_summary.csv row structure: algorithm column present, ensemble rows first then per-algo alphabetical, total rows = (3+1) × N_causes |

**Acceptance criteria verified:**
- `grep -cE '^### Test [1-6]' scripts/smoke/phase-04-ensemble-calib-win01.md` = 6
- `grep -F 'sample-job-ensemble-2.json' ...` matches (Test 2)
- `grep -F 'sample-job-ensemble-3.json' ...` matches (Test 3)
- `grep -F 'misclass_matrix_interva.csv' ...` matches (Test 3)
- `grep -c 'Sign-off' ...` = 1

---

## ROADMAP Phase 4 Success Criteria Coverage

| ROADMAP criterion | macOS test | calib-win01 test |
|-------------------|-----------|-----------------|
| 1. 2-algo + 3-algo runs complete end-to-end | Tests 4 + 5 | Tests 2 + 3 |
| 2. result.json has ensemble=true, algorithm array, per_algorithm, populated fields | Test 7 | Tests 2 + 3 |
| 3. Results view shows overall ensemble CSMF + accordion + per-algo matrix sub-tabs | Tests 4 + 5 | N/A (worker-CLI only) |
| 4. Per-algo misclassification matrices reachable from Matrix tab | Tests 4 + 5 | Tests 2 + 3 (file verified) |

All four ROADMAP success criteria are covered between the two checklists.

---

## Deviations from Plan

None — plan executed exactly as written. Both checklists were authored autonomously following the plan's detailed task actions. The two tasks had `type="checkpoint:human-verify"` referring to the human operator running the checklists (not the authoring), which was confirmed as fully autonomous per the objective.

---

## Known Stubs

None. Both checklists are complete verification instruments — no placeholder text, no TODO items,
no hardcoded empty values. Sign-off fields are intentionally blank (to be filled by the human
operator at run time).

---

## Threat Flags

No new network endpoints, auth paths, or schema changes introduced. These are documentation-only
files. Per the plan's threat model (T-04-06-01), the sign-off block is committed to git as a
repudiation artifact — this is the intended behavior.

---

## Self-Check: PASSED

| Item | Status |
|------|--------|
| `scripts/smoke/phase-04-ensemble-macos.md` exists | FOUND |
| `scripts/smoke/phase-04-ensemble-calib-win01.md` exists | FOUND |
| Commit f23e490 (macOS checklist) | FOUND |
| Commit 2435508 (calib-win01 checklist) | FOUND |
| Test count (macOS) = 8 | PASS |
| Test count (calib-win01) = 6 | PASS |
| Both verbatim guard messages in macOS checklist | PASS |
| sample-job-ensemble-{2,3}.json referenced in calib-win01 checklist | PASS |
| Sign-off block in both files | PASS |

---

## Phase 4 Sign-off Statement

Phase 4 (WORK-05 + UI-06) can be declared shipped when both checklists are run against the same
commit with all tests PASS and the sign-off blocks filled. The authoring commit pairing is:

- `f23e490` — macOS E2E smoke checklist
- `2435508` — calib-win01 worker-CLI smoke checklist

Phase 5 (Job History) planning MAY begin once both checklists return PASS on macOS dev + calib-win01.
