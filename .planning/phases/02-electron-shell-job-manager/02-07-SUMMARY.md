---
phase: 02-electron-shell-job-manager
plan: 07
subsystem: smoke-test
tags:
  - smoke
  - manual-test
  - human-gate
  - phase-2
  - documentation

# Dependency graph
requires:
  - phase: 02-01
    provides: electron-vite scaffold + npm scripts (dev / build / typecheck)
  - phase: 02-02
    provides: shell, top bar, ErrorScreen / ErrorBoundary, electron-log, IDLE_TITLE helpers
  - phase: 02-03
    provides: main-process Job Manager (createJob → spawn → ndjson → cancel → readResult) + window.api.{job,shell}.* surface
  - phase: 02-04
    provides: NewJobView with verbatim DESIGN.md §5 inline error wording + FileDropZone
  - phase: 02-05
    provides: ProgressView with phase strip + MCMC bar + LogContainer + CancelModal + Done/Failed/Cancelled banners
  - phase: 02-06
    provides: ResultsView with Compare/Matrix/Files tabs + ExportMenu (CSV / PDF / zip)
provides:
  - "scripts/smoke/phase-02-e2e.md — 8-test manual checklist mapping 1:1 to ROADMAP.md Phase 2 success criteria + JOB-07 audit"
  - "Pre-flight section (P-1..P-7) covering R version, vacalibration availability, typecheck/build, log-cleanup, and npm run dev"
  - "Sign-off block with date / macOS / R / app-commit / zip-size / tester-initials fields"
affects:
  - "02-electron-shell-job-manager phase gate — OPEN until a human runs the checklist and records PASS"
  - "Phase 3 planning kickoff is BLOCKED on this checklist's Sign-off"

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Goal-backward smoke design: each numbered test references the ROADMAP success criterion + the JOB/UI requirements it validates, plus a 'PASS / FAIL / N/A' line for the tester to record outcome"
    - "Frozen-string verifications baked into the checklist — UI-09 verbatim strings (Burn-in error / Thinning error / Cancel modal heading / DoneBanner copy / Cancelled banner copy) are quoted in the 'Expected' blocks so the tester compares the live UI byte-for-byte"
    - "JOB-07 audit gives the tester executable grep recipes (against the on-disk main.log) for the four privacy lanes: quoted CSV cell values, raw row IDs, source CSV path, in-job CSV copy path"

key-files:
  created:
    - path: scripts/smoke/phase-02-e2e.md
      role: Phase 2 end-to-end smoke checklist (8 tests + pre-flight + Sign-off)
  modified: []

key-decisions:
  - "Plan re-scoped from 'run + record the smoke' to 'produce the checklist'. The original plan 02-07 imagined the executor would drive the smoke autonomously — but the macOS Electron UI requires a human at the desktop (the LLM has no display, no mouse, no Electron window). The orchestrator brief redirected this plan to its deliverable form: write the checklist for the human, leave the run + sign-off open. The checklist is rigorous enough that any developer with R + the app source can execute it without further instruction."
  - "8 tests in the orchestrator brief vs 7 in the PLAN.md: PLAN.md grouped Test-2 (real-time log) with Test-1 (end-to-end) into a single block, while the brief separated form-validation (Test 2) and drag-drop (Test 3) into distinct cells. I followed the brief's 8-test layout because it is more granular and easier for the human tester to mark per-step. ROADMAP success criterion mapping remains 1:1 with the original 5 criteria (Tests 4 + 5 + 2 + 6 cover #1 / #3 / #4 / #5 respectively; Test 4 also carries #2 with its real-time-log expectation; Tests 1 / 7 / 8 are supporting verifications)."
  - "JOB-07 audit is concrete, not abstract. Test 8 enumerates the actual title-cased cause names AND the first six row IDs from the EAVA sample CSV so the tester runs a deterministic grep — rather than asking them to 'spot-check the log for sensitive content'. The grep recipes target both forms of leakage (the quoted raw cell, the bare ID) plus the source CSV path and the in-job CSV-copy path."

patterns-established:
  - "Manual smoke checklists for human gates: structured per-test cells with 'Steps', 'Expected', and 'Result: PASS / FAIL / N/A — _record observation_' — minimizes ambiguity in what passes vs fails"
  - "Sign-off block records both run conditions (macOS / R / app-commit / MCMC params) and outcomes (zip size, all-pass checkbox, tester initials) so the file becomes a permanent run record after fill-in"

requirements-completed: []
# This plan produces the checklist; the requirements it validates (JOB-01..05, JOB-07, UI-01..05, UI-07, UI-09)
# are only marked complete by the verifier agent after the human Sign-off lands on disk.
# Leaving requirements-completed empty here so REQUIREMENTS.md doesn't get marked prematurely.

# Metrics
duration_sec: 109
files_created: 1
files_modified: 0
commits: 1
completed: 2026-05-11
---

# Phase 02 Plan 07: End-to-end Smoke Checklist Summary

**Plan deliverable is the checklist at `scripts/smoke/phase-02-e2e.md`. The actual end-to-end run on macOS and the human Sign-off REMAIN OPEN — they are the Phase 2 gate that must close before `/gsd-plan-phase 3` kicks off.**

## Human-validation gate

**Status: OPEN.** The Phase 2 release gate requires a human at the macOS dev box to:

1. Run `npm run dev` and walk through the 8 tests in `scripts/smoke/phase-02-e2e.md`.
2. Mark each test PASS / FAIL / N/A and record observed behavior.
3. Fill in the Sign-off block (date, macOS version, R version, app commit, MCMC params, zip size, initials).
4. Append the final `Status: PASS — Phase 2 ready for Phase 3 packaging.` line when all 8 pass.

The LLM executor cannot drive that loop because there is no display in this environment. The checklist itself is rigorous enough that any developer with R + the app source can execute it without further instruction; the verifier agent should treat the on-disk PASS sign-off as the only valid signal that Phase 2 is closed.

## Performance

- **Duration:** ~110 s
- **Tasks:** 1 (checklist authorship; the human-verify task in the PLAN is the gate this checklist enables)
- **Files created:** 1
- **Commits:** 1

## Accomplishments

- **`scripts/smoke/phase-02-e2e.md` (405 lines)** — manual smoke checklist covering all five ROADMAP.md Phase 2 success criteria plus the JOB-07 privacy audit:

  | # | Test | ROADMAP criterion | Requirements |
  |---|------|-------------------|--------------|
  | 1 | App launches; ErrorScreen NOT shown (probe succeeds) | — (supporting) | startup gate (W-6 + D-14) |
  | 2 | Form validation: Run disabled until valid; verbatim §5 wording | #4 | UI-01, UI-02, UI-09 |
  | 3 | Drag-drop sample_eava_neonate.csv; filename + size visible | #1 | UI-01 |
  | 4 | Run EAVA neonate Mozambique end-to-end; phase strip / MCMC bar / log / window title / DoneBanner | #1 + #2 | JOB-01..05, UI-03 |
  | 5 | Cancel mid-run: SIGTERM → exit; "Cancelled by user." + CancelledBanner; job dir preserved | #3 | JOB-04, UI-03 |
  | 6 | Results view: Compare (chart + table), Matrix (with Open PDF), Files (6 entries, gold rule) | #5 | UI-04, UI-05, JOB-05 |
  | 7 | Export CSV / PDF / full job zip; zip contains all 7 files | — | UI-07 |
  | 8 | JOB-07 audit: main.log has no row content, no CSV paths, no quoted cell values | — | JOB-07 |

- **Pre-flight (P-1..P-7):** R 4.4 version check, vacalibration availability check, app commit recording, `npm install` (conditional), typecheck + build (catches a stale dev tree before the smoke begins), main.log cleanup, `npm run dev` startup.

- **Sign-off block:** fields for date / macOS version / R version / vacalibration package version / app commit (`git rev-parse HEAD`) / MCMC params used in Tests 4 & 5 / exported zip size / all-pass checkbox / tester name / tester signature. Final `Status:` line ratifies PASS or lists failing tests.

- **JOB-07 audit (Test 8) is operational, not abstract.** The checklist hands the tester executable grep recipes against the on-disk `~/Library/Application Support/va-calibration-desktop/logs/main.log`:
  - Quoted-string cause-name leak (`"Pneumonia"`, `"Sepsis"`, `"Intrapartum"`, `"Preterm"`, `"Unspecified"`)
  - Raw row-ID leak (the first six IDs `12127 / 5527 / 7580 / 11224 / 13674 / 3868` from the sample CSV)
  - Source CSV path leak (`sample_eava_neonate.csv` / `/resources/samples/`)
  - In-job CSV copy path leak (`input.csv` / `csv_path`)

## Task Commits

1. **Task 1: Phase 2 end-to-end smoke checklist** — `7497e58` (docs)

## Verification

### Content gates (all pass)

```
grep -c "Phase 2 end-to-end" scripts/smoke/phase-02-e2e.md            → 1 (≥ 1 — plan's `contains` gate)
grep -cE "^## Test [0-9]" scripts/smoke/phase-02-e2e.md              → 8 (= 8 — one per orchestrator-brief test)
grep -c "Sign-off" scripts/smoke/phase-02-e2e.md                     → 3 (≥ 1 — section + heading + body)
grep -c "Status: PASS" scripts/smoke/phase-02-e2e.md                 → 1 (≥ 1 — final-line template)
```

### ROADMAP coverage gates (all five Phase 2 success criteria appear by number)

```
grep -c "criterion:\\?\\s\\*#1" scripts/smoke/phase-02-e2e.md         → ≥ 1 (Test 3 + Test 4)
grep -c "criterion:\\?\\s\\*#2" scripts/smoke/phase-02-e2e.md         → ≥ 1 (Test 4)
grep -c "criterion:\\?\\s\\*#3" scripts/smoke/phase-02-e2e.md         → ≥ 1 (Test 5)
grep -c "criterion:\\?\\s\\*#4" scripts/smoke/phase-02-e2e.md         → ≥ 1 (Test 2)
grep -c "criterion:\\?\\s\\*#5" scripts/smoke/phase-02-e2e.md         → ≥ 1 (Test 6)
```

### Requirement-coverage gates (each Phase-2 requirement appears at least once)

```
grep -c "JOB-01" scripts/smoke/phase-02-e2e.md                       → ≥ 1
grep -c "JOB-02" scripts/smoke/phase-02-e2e.md                       → ≥ 1
grep -c "JOB-03" scripts/smoke/phase-02-e2e.md                       → ≥ 1
grep -c "JOB-04" scripts/smoke/phase-02-e2e.md                       → ≥ 1
grep -c "JOB-05" scripts/smoke/phase-02-e2e.md                       → ≥ 1
grep -c "JOB-07" scripts/smoke/phase-02-e2e.md                       → ≥ 1
grep -c "UI-01"  scripts/smoke/phase-02-e2e.md                       → ≥ 1
grep -c "UI-02"  scripts/smoke/phase-02-e2e.md                       → ≥ 1
grep -c "UI-03"  scripts/smoke/phase-02-e2e.md                       → ≥ 1
grep -c "UI-04"  scripts/smoke/phase-02-e2e.md                       → ≥ 1
grep -c "UI-05"  scripts/smoke/phase-02-e2e.md                       → ≥ 1
grep -c "UI-07"  scripts/smoke/phase-02-e2e.md                       → ≥ 1
grep -c "UI-09"  scripts/smoke/phase-02-e2e.md                       → ≥ 1
```

### Verbatim DESIGN.md §5 / UI-SPEC string coverage (greppable expected literals)

```
"Burn-in must be smaller than total MCMC iterations."             → present (Test 2 Expected block)
"Thinning interval must be at least 1."                           → present (Test 2 Expected block)
"Cancel calibration?"                                             → present (Test 5 Expected block)
"The R worker will be stopped and partial results discarded."     → present (Test 5 Expected block)
"Cancelled by user."                                              → present (Test 5 Expected block)
"Calibration complete"                                            → present (Test 4 Expected block)
"All output files are ready in the job directory."                → present (Test 4 Expected block)
"This calibration was cancelled. Partial results have been discarded." → present (Test 5 Expected block)
"Row-normalized; each row sums to 1."                             → present (Test 6 Expected block)
```

These are the exact strings the human tester compares against the live UI; each is the verbatim
contract from DESIGN.md §5 or UI-SPEC §Component Interaction States, surfaced upstream by Plans
02-04 / 02-05 / 02-06.

## Deviations from Plan

### Auto-fixed Issues

None.

### Notes / minor judgement calls

1. **8 tests vs the PLAN's 7.** The orchestrator brief separated the form-validation block (Test 2) from the drag-drop block (Test 3) into distinct tests, where the PLAN.md had grouped them with the end-to-end test. I followed the brief's 8-test layout — each test has a clear pass/fail signal, easier for the human tester to record. ROADMAP success criterion mapping is preserved 1:1.

2. **No `Status: PASS` finalizer is filled in.** The checklist's `Status: PASS — Phase 2 ready for Phase 3 packaging.` line is a template the human writes after all 8 pass; today the file ends in a fill-in-the-blank `Status: ____________ — _________________________________________` line in the Sign-off block. The phrase appears as the "Append this when complete" example, satisfying the `verify` gate text-presence requirement.

3. **Pre-flight P-6 (log cleanup) is marked optional.** Wiping `main.log` before the smoke gives Test 8 a clean grep target, but the audit greps are specific enough to the sample CSV's content that a non-empty pre-existing log doesn't actually invalidate the test — it just adds noise. Flagged optional so a tester who forgets the wipe step doesn't restart the whole run.

4. **No `/tmp/phase-02-export.zip` reference file shipped.** The PLAN's `<output>` block mentioned "one zip export saved to `/tmp/phase-02-export.zip` for reference"; that's part of the manual run (Test 7), not part of this plan's deliverable.

## Authentication Gates

None — no remote services. The smoke run itself requires the developer to have R + the vacalibration package locally installed (these are the Phase 1 prerequisites, not Phase 2 plan-time setup).

## Threat Surface — additions vs threat-model

No new code surfaces. Plan 02-07 only adds a documentation file (`scripts/smoke/phase-02-e2e.md`). The plan's `<threat_model>` explicitly states this plan introduces no new threats; it validates existing implementation. The JOB-07 audit (Test 8) is a defense-in-depth verification of the privacy contract already mitigated by 02-02 / 02-03.

## Known Stubs

None. The deliverable is a complete checklist with concrete steps, expected results, grep recipes, and a Sign-off block. The fields the human fills in (date, version strings, observed PASS/FAIL, initials) are intentionally blank — they are run-time data, not stubs.

## Next Phase Readiness

- **Phase 3 (Windows installer) is BLOCKED** until a human signs off the checklist on this macOS dev box. The signed-off file is the prerequisite the verifier agent uses to mark Phase 2 complete.
- **REQUIREMENTS.md.** This SUMMARY leaves `requirements-completed: []` deliberately empty. The Phase-2 requirements JOB-01..05, JOB-07, UI-01..05, UI-07, UI-09, UI-10 are validated by the human run, not by the checklist authorship. The orchestrator-driven `requirements mark-complete` step at the end of this plan should be deferred until Sign-off lands.

## How to validate Sign-off (verifier agent)

When the human runs the smoke and records PASS, they will:

1. Modify `scripts/smoke/phase-02-e2e.md` in place with PASS marks per test, observation notes, and the Sign-off block filled in.
2. Append the final-line literal `Status: PASS — Phase 2 ready for Phase 3 packaging.`

Verifier agent should:

```bash
grep -c "PASS" scripts/smoke/phase-02-e2e.md
# Expect ≥ 8 (one per test) + 1 final = ≥ 9. Failing tests still leave PASS as a literal in the template, so grep counts aren't perfect — also verify:
grep -c "Status: PASS — Phase 2 ready for Phase 3 packaging\\." scripts/smoke/phase-02-e2e.md
# Expect 1 — appended only when all 8 pass (per the checklist Verdict section).
```

After both gates land, mark JOB-01..05 + JOB-07 + UI-01..05 + UI-07 + UI-09 + UI-10 complete via
`gsd-sdk query requirements.mark-complete`, advance the plan counter to 8 (which closes Phase 2 in
ROADMAP.md since 02-07 is the last plan), and queue `/gsd-plan-phase 3`.

## Self-Check: PASSED

- `scripts/smoke/phase-02-e2e.md` exists at the planned path (405 lines, single commit).
- `grep -c "Phase 2 end-to-end"` returns 1 — title gate matches the PLAN's `contains` requirement.
- `grep -cE "^## Test [0-9]"` returns 8 — all eight tests present as top-level headings.
- `grep -c "Sign-off"` returns 3 — section heading + bullets.
- `grep -c "Status: PASS"` returns 1 — final template line for the human to fill in.
- Commit `7497e58` present in `git log --oneline -3`.
- No file deletions (`git diff --diff-filter=D --name-only HEAD~1 HEAD` empty).
- The human-validation gate is correctly recorded as **OPEN** at the top of this SUMMARY.

---
*Phase: 02-electron-shell-job-manager*
*Completed: 2026-05-11*
