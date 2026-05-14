---
phase: 04-ensemble-mode
plan: "01"
subsystem: r-worker
tags: [r, job-schema, ensemble, validation, tdd, frozen-errors]

# Dependency graph
requires:
  - phase: 01-r-worker-cli-on-windows
    provides: "validate_job() Phase 1 single-algorithm shape + cli.R frozen_error registry"
provides:
  - "validate_job() ensemble branch: accepts length-2-or-3 algorithm vector + named-list csv_path"
  - "Two new frozen_error keys: ensemble_needs_two_algos, ensemble_needs_one_file_per_algo"
  - "Normalized ensemble job shape consumed by 04-02 worker pipeline"
  - "Two canonical ensemble sample-job fixtures (2-algorithm and 3-algorithm)"
  - "8-case unit test suite covering ensemble validation + single-algo regression"
affects:
  - 04-02-r-worker-ensemble-pipeline
  - 04-03-ts-contracts-job-manager
  - 04-06-ensemble-e2e-smoke

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Mode detection via algorithm length OR csv_path list shape — whichever signals ensemble intent"
    - "Shared .validate_common_params() helper factored out to avoid duplication between branches"
    - "TDD: RED commit (failing tests) -> GREEN commit (all pass) within same plan"

key-files:
  created:
    - resources/samples/sample-jobs/sample-job-ensemble-2.json
    - resources/samples/sample-jobs/sample-job-ensemble-3.json
    - tests/test_job_schema_ensemble.R
  modified:
    - worker/pipeline/job_schema.R
    - worker/pipeline/cli.R

key-decisions:
  - "is_ensemble detection triggers on EITHER algorithm length >= 2 OR csv_path being a list — covers the case where a user selects only 1 algorithm in ensemble mode (csv_path is still a list) so the ensemble_needs_two_algos guard fires correctly (DESIGN.md §8.2 + D-12)"
  - "Phase 1 single-algorithm path preserved byte-identical: same normalized shape, same validation logic, no behavior change for algorithm=string + csv_path=string inputs"
  - ".validate_common_params() extracted as shared internal helper (age_group, country, missmat_type, nMCMC, nBurn, nThin) — eliminates duplication between single and ensemble branches"
  - "Ensemble normalized shape: params.algorithm sorted alphabetically (sort(unique(tolower(trimws(...)))); csv_path named list names == params.algorithm vector (same order, aligned 1:1)"
  - "Sample fixture CSV paths use Windows VM paths (C:/Users/azureuser/...) — illustrative only; smoke test (04-06) rewrites at runtime. Tests patch to local macOS paths."

patterns-established:
  - "frozen_error() keys named by semantic domain — new keys placed after nthin_lt_1 in the ensemble family"
  - "Ensemble test file patches Windows-path fixtures to local paths before calling validate_job() — the file-exists check requires real paths on the running OS"

requirements-completed:
  - WORK-05

# Metrics
duration: 8min
completed: 2026-05-14
---

# Phase 4 Plan 01: Ensemble Job Schema Summary

**validate_job() extended to accept 2-3-algorithm ensemble JobJson (D-12) with two DESIGN.md §8.2 frozen guard messages, two canonical ensemble fixtures, and an 8-case TDD test suite covering both modes**

## Performance

- **Duration:** ~8 min
- **Started:** 2026-05-14T16:17:44Z
- **Completed:** 2026-05-14T16:25:44Z
- **Tasks:** 2 (Task 1: extend validate_job; Task 2: frozen keys + fixtures + tests — TDD)
- **Files modified:** 5

## Accomplishments

- validate_job() now handles the ensemble JobJson shape: params.algorithm as a sorted lowercase character vector (length 2 or 3); input.csv_path as a named list aligned 1:1 with algorithm. Phase 1 single-algorithm path preserved byte-identical.
- Two new frozen_error keys added to cli.R with verbatim DESIGN.md §8.2 wording: `ensemble_needs_two_algos` ("Ensemble calibration requires at least two algorithms.") and `ensemble_needs_one_file_per_algo` ("Ensemble mode requires one file per algorithm.").
- Two canonical ensemble sample-job fixture files committed: sample-job-ensemble-2.json (eava + insilicova) and sample-job-ensemble-3.json (all three algorithms).
- 8-case unit test suite passes: frozen_error wording, fixture round-trip validation, ensemble guard errors (too-few-algos, missing-file, duplicates), and Phase 1 single-algo regression.

## Task Commits

1. **Task 1: Extend validate_job() ensemble branch** - `e5c07a9` (feat)
2. **Task 2 RED: Failing ensemble tests** - `9606f68` (test)
3. **Task 2 GREEN: Frozen keys + fixtures + passing tests** - `f257368` (feat)

## Files Created/Modified

- `worker/pipeline/job_schema.R` — validate_job() extended with ensemble branch + .validate_common_params() helper
- `worker/pipeline/cli.R` — two new ensemble frozen_error keys added after nthin_lt_1
- `resources/samples/sample-jobs/sample-job-ensemble-2.json` — 2-algorithm ensemble fixture (eava+insilicova, neonate, Mozambique)
- `resources/samples/sample-jobs/sample-job-ensemble-3.json` — 3-algorithm ensemble fixture (all three)
- `tests/test_job_schema_ensemble.R` — 8 assertions: frozen_error wording, fixture ok=TRUE, guard errors, regression

## Ensemble Normalized-Shape Contract (consumed by 04-02 Task 1)

When validate_job() returns ok=TRUE for ensemble mode:

```r
list(
  input = list(
    csv_path     = <named list; names == params$algorithm; same alphabetical order>,
    id_column    = <chr1, default "ID">,
    cause_column = <chr1, default "cause">
  ),
  params = list(
    algorithm    = <character vector, sorted alphabetically, lowercased, de-duped, length 2 or 3>,
    age_group    = <chr1>,
    country      = <chr1>,
    missmat_type = <chr1>,
    nMCMC        = <int1>,
    nBurn        = <int1>,
    nThin        = <int1>
  ),
  output_dir = <chr1>
)
```

## New Frozen Error Keys

| Key | Wording (verbatim DESIGN.md §8.2) |
|-----|-----------------------------------|
| `ensemble_needs_two_algos` | `"Ensemble calibration requires at least two algorithms."` |
| `ensemble_needs_one_file_per_algo` | `"Ensemble mode requires one file per algorithm."` |

## Fixture File Paths

- `resources/samples/sample-jobs/sample-job-ensemble-2.json` — eava + insilicova
- `resources/samples/sample-jobs/sample-job-ensemble-3.json` — eava + insilicova + interva

## Test Command and Sample Output

```
Rscript tests/test_job_schema_ensemble.R
```

```
[PASS] frozen_error(ensemble_needs_two_algos) returns verbatim DESIGN.md §8.2 wording
[PASS] frozen_error(ensemble_needs_one_file_per_algo) returns verbatim DESIGN.md §8.2 wording
[PASS] validate_job(sample-job-ensemble-2.json) ok=TRUE; algorithm sorted alphabetically; csv_path names aligned
[PASS] validate_job(sample-job-ensemble-3.json) ok=TRUE; all three algorithms aligned 1:1
[PASS] ensemble job with 1 algorithm returns ok=FALSE with ensemble_needs_two_algos message
[PASS] ensemble job with missing csv_path entry returns ok=FALSE with ensemble_needs_one_file_per_algo message
[PASS] ensemble job with duplicate algorithms returns ok=FALSE with duplicates message
[PASS] single-algorithm Phase 1 shape preserved: ok=TRUE, algorithm length==1, csv_path is character

--------------------------------------------------
OK: 8/8 tests passed.
```

## Decisions Made

- **is_ensemble detection uses dual signal**: algorithm length >= 2 OR csv_path is a list. The D-12 doc says "algorithm length is authoritative" but the plan's Test 5 requires that a 1-algorithm job whose csv_path is already a list triggers the `ensemble_needs_two_algos` guard. The dual-signal detection covers both the normal case (user picks 2+ algorithms; algorithm length drives detection) and the edge case (user somehow submits 1 algorithm in ensemble context; list csv_path drives detection). This does not regress single-mode: a string csv_path + string algorithm always routes to single-mode.

- **Alphabetical sort for both `params$algorithm` and `input$csv_path` names**: ensures downstream code (04-02) can rely on deterministic ordering when iterating the algorithm-to-csv-path map.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Extended is_ensemble detection to also trigger on csv_path list shape**

- **Found during:** Task 2 RED phase (Test 5 behavior)
- **Issue:** Plan's Test 5 specifies a job with `params.algorithm = c("eava")` (length 1) + list csv_path must return `ok=FALSE` with the `ensemble_needs_two_algos` message. With detection based only on algorithm length >= 2, a length-1 algorithm always routes to single-mode and the ensemble guard is unreachable. Test 5 was failing.
- **Fix:** Updated is_ensemble detection in job_schema.R to `(algorithm length >= 2) OR (csv_path is a list)`. When csv_path is a list (ensemble-mode indicator), the job enters the ensemble branch regardless of algorithm length, where the length < 2 guard fires with the verbatim message.
- **Files modified:** worker/pipeline/job_schema.R (is_ensemble line)
- **Verification:** Test 5 passes; Tests 7+8 (duplicate + single regression) also pass — no regression introduced.
- **Committed in:** f257368 (Task 2 GREEN commit)

---

**Total deviations:** 1 auto-fixed (Rule 1 — Bug)
**Impact on plan:** Necessary for Test 5 contract compliance and correct user-facing guard behavior. The D-12 dual-signal detection is more robust than algorithm-length-only detection.

## Issues Encountered

- None beyond the is_ensemble detection deviation above.

## Known Stubs

None — validate_job() is fully wired. Fixture CSV paths use Windows VM paths (illustrative); this is intentional per D-13 (smoke test 04-06 rewrites at runtime).

## Threat Surface Scan

No new network endpoints, auth paths, file access patterns, or schema changes introduced. The ensemble branch validates csv_path list values via `file.exists()` (T-04-01-02: csv_path strings appear in error messages — accepted per threat register, same behavior as Phase 1 single-mode). T-04-01-01 (allowlist check per-algorithm) and T-04-01-03 (length cap at 3) implemented as specified.

## Next Phase Readiness

- validate_job() ensemble contract is the foundation for 04-02 (worker ensemble pipeline) and 04-03 (TypeScript job manager).
- Both fixture files are ready for 04-06 smoke test consumption.
- No blockers.

---
*Phase: 04-ensemble-mode*
*Completed: 2026-05-14*
