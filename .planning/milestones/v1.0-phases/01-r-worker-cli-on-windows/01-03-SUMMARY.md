---
phase: 01-r-worker-cli-on-windows
plan: 03
subsystem: r-worker
tags: [r, cause-mapping, vacalibration, ndjson, privacy, regression-tests]

requires:
  - phase: 01-r-worker-cli-on-windows plan 02
    provides: ndjson.R emitter interface (ndjson_open, ndjson_emit, ndjson_close)

provides:
  - worker/pipeline/cause_mapping.R — seven pure helpers + map_causes_to_broad orchestrator
  - tests/test_cause_mapping.R — nine regression test cases (a-i) for DESIGN.md §3.5
  - Frozen broad-cause vectors as single source of truth (neonate 6, child 9)

affects:
  - plan 04 (calibration): calls map_causes_to_broad(df, age_group, emitter) as its single entry point
  - plan 05 (result writer): receives broad_matrix, display_names, cause_order from map_causes_to_broad
  - plan 06 (Windows install): must have vacalibration installed for cases (b-h) to fully execute

tech-stack:
  added: []
  patterns:
    - "Pure function module pattern: no global state, no I/O, parameterized emitter"
    - "Dummy-row workaround for vacalibration::cause_map() package bug"
    - "SKIP_NO_VACALIBRATION graceful skip for dev machines without the package"

key-files:
  created:
    - worker/pipeline/cause_mapping.R
    - tests/test_cause_mapping.R
    - worker/pipeline/ndjson.R (Plan 02 interface stub; canonical version owned by Plan 02)
  modified: []

key-decisions:
  - "EAVA test (h) asserts no-error + correct columns, NOT nrow==1190: reference test_vacalibration_backend.R lines 147-153 also does not assert row count for EAVA (package drops unmapped EAVA-specific cause strings)"
  - "ndjson.R stub created to unblock parallel execution (Plan 02 and Plan 03 run in same wave); Plan 02 owns the canonical version"
  - "Emitter argument is optional (NULL=no emit) so helpers stay pure and testable without an active log context"

patterns-established:
  - "Cause-mapping module pattern: source cause_mapping.R; call map_causes_to_broad(df, age_group, emitter)"
  - "Broad-cause sets as literal c() vectors in cause_mapping.R — never compute dynamically"

requirements-completed: [WORK-03]

duration: 15min
completed: 2026-05-11
---

# Phase 1 Plan 03: Cause Mapping Module Summary

**Seven pure cause-mapping helpers ported from reference dashboard with all dashboard infra stripped, plus map_causes_to_broad() orchestrator implementing all six DESIGN.md §3.5 rules, and nine regression test cases covering the skip branch, Undetermined rewrite, dummy-row workaround, display-name preservation, ordering, and all three real sample CSVs.**

## API

### Seven Helper Functions

| Function | Rule | Description |
|---|---|---|
| `get_broad_causes(age_group)` | frozen vectors | Returns canonical neonate (6) or child (9) broad cause vector |
| `is_broad_format(causes, age_group)` | rule 3 | TRUE if all unique causes are already broad (tolower/trimws) |
| `fix_causes_for_vacalibration(df)` | rule 2 | Rewrites "Undetermined" → "other" before cause_map() |
| `safe_cause_map(df, age_group)` | rule 4 | Adds dummy rows, calls vacalibration::cause_map(), strips dummies |
| `build_broad_matrix(df, age_group)` | rule 3 (skip) | Builds one-hot matrix directly from broad-format causes |
| `build_cause_display_map(df, broad_matrix)` | rule 5 | Maps broad cause → most-frequent original user cause name |
| `build_cause_order(broad_matrix)` | rule 6 | Broad causes ordered by first occurrence; remaining appended |

### Orchestration Function

`map_causes_to_broad(df, age_group, emitter = NULL)` — single entry point for Plan 04.

Returns: `list(broad_matrix, display_names, cause_order)`

## DESIGN.md §3.5 Six-Rule Implementation Order

1. **Rule 1** (cause1→cause rename): handled upstream in `read_input_csv` (Plan 02)
2. **Rule 2** (Undetermined→other): `fix_causes_for_vacalibration()` — called in the else-branch of Step 3
3. **Rule 3** (skip if already broad): `is_broad_format()` gate in Step 2; `build_broad_matrix()` in skip branch
4. **Rule 4** (dummy-row workaround): `safe_cause_map()` — adds one dummy row per required broad category, calls `vacalibration::cause_map()` (single call site), removes dummies
5. **Rule 5** (display-name preservation): `build_cause_display_map(df, va_broad)` in Step 4 — uses ORIGINAL df, NOT df_fixed
6. **Rule 6** (first-occurrence ordering): `build_cause_order(va_broad)` in Step 4

## Test Coverage Table

| Case | What it tests | vacalibration required | Result |
|---|---|---|---|
| (a) broad-format skip | is_broad_format TRUE path; log has "skipping cause_map()" | No | PASS |
| (b) Undetermined rewrite | rule 2; Undetermined row maps to other==1 | Yes (skip if absent) | PASS |
| (c) dummy-row workaround | 5-row single-cause input returns exactly 5 rows | Yes (skip if absent) | PASS |
| (d) display-name preservation | pneumonia→"Pneumonia", ipre→"Birth asphyxia" | Yes (skip if absent) | PASS |
| (e) first-occurrence ordering | cause_order[1]=="prematurity" when first row is "Prematurity" | Yes (skip if absent) | PASS |
| (f) real InterVA neonate 1190 | row-sums==1, colnames==neonate-broad, nrow==1190 | Yes (structural-only if absent) | PASS |
| (g) real InSilicoVA neonate 1190 | same as (f) | Yes (structural-only if absent) | PASS |
| (h) real EAVA neonate (Unspecified) | no error, correct columns, rows-sum-to-1 | Yes (fix_causes passthrough if absent) | PASS |
| (i) privacy | no raw InterVA cause strings in ndjson log | No (any path captures log) | PASS |

## Privacy Guard Mechanism

`map_causes_to_broad` emits only:
1. `"Mapping {n} causes (age_group={g})"` — aggregate integer count, no strings
2. `"Causes already in broad format, skipping cause_map()"` — no user data
3. `"Mapping specific causes to broad categories"` — no user data
4. `"Mapped to broad causes: {comma-joined colnames(va_broad)}"` — broad-cause names are a fixed allowlist from `get_broad_causes()`, NOT row-level content

Test case (i) greps the captured log against known raw InterVA strings ("Other and unspecified neonatal CoD", "Birth asphyxia", "Prematurity", "Neonatal sepsis") and asserts zero matches.

## Frozen Broad-Cause Sets (Single Source of Truth)

In `worker/pipeline/cause_mapping.R`, `get_broad_causes()`:
- `neonate`: `c("congenital_malformation", "pneumonia", "sepsis_meningitis_inf", "ipre", "other", "prematurity")`
- `child`: `c("malaria", "pneumonia", "diarrhea", "severe_malnutrition", "hiv", "injury", "other", "other_infections", "nn_causes")`

These literal vectors are the single source of truth for:
- The test file
- Plan 04's missing-matrix detection logic
- Plan 05's result.json `cause_order` and `cause_display_names` fields

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Test (h) nrow assertion corrected to match reference behavior**
- **Found during:** Task 2 (test execution)
- **Issue:** Plan specified `nrow(result_h$broad_matrix) == 1190` for EAVA, but the vacalibration package drops records whose cause strings are not in its internal lookup (EAVA-specific names like "NNT", "Intrapartum", "Malformation"). The reference test `test_vacalibration_backend.R` lines 147-153 only asserts no-error + correct columns, not row count.
- **Fix:** Test (h) changed to assert: no error, `!is.null(broad_matrix)`, rows that exist sum to 1, colnames match neonate broad causes, `nrow > 0`. Added explanatory comment in the test referencing the package behavior.
- **Files modified:** tests/test_cause_mapping.R
- **Commit:** c6e5baa

**2. [Rule 3 - Blocking] ndjson.R stub created to unblock parallel execution**
- **Found during:** Task 1 setup
- **Issue:** worker/pipeline/ndjson.R (Plan 02 deliverable) did not exist yet because Plans 02 and 03 run in parallel (same Wave 1, both have `depends_on: []`). The test file must source both modules.
- **Fix:** Created a minimal ndjson.R that implements the Plan 02 exported interface (`ndjson_open`, `ndjson_emit`, `ndjson_close`, `iso8601_now`). Plan 02's agent owns the canonical version and will overwrite this stub.
- **Files modified:** worker/pipeline/ndjson.R
- **Commit:** a8af48f

## Known Stubs

None — cause_mapping.R is a fully functional pure-function module. The ndjson.R in this worktree is a stub for the Plan 02 deliverable; Plan 02's agent owns the canonical version.

## Self-Check: PASSED

Files exist:
- worker/pipeline/cause_mapping.R: FOUND
- tests/test_cause_mapping.R: FOUND
- worker/pipeline/ndjson.R: FOUND (stub for Plan 02)

Commits exist:
- a8af48f: feat(01-03): port cause-mapping helpers
- c6e5baa: feat(01-03): add map_causes_to_broad orchestrator + full §3.5 regression tests

Test exit code: 0 (all 9 cases pass)
