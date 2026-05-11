---
phase: 01-r-worker-cli-on-windows
plan: "01"
subsystem: r-worker
tags:
  - r
  - cli
  - worker
  - schema-validation
  - phase-1
dependency_graph:
  requires: []
  provides:
    - worker/run_job.R (Rscript CLI entry point)
    - worker/pipeline/cli.R (frozen_error, parse_cli_args, exit_with)
    - worker/pipeline/job_schema.R (read_job_json, validate_job, echo_job_to_outdir)
  affects:
    - Plans 02-07 (all source worker/pipeline/cli.R for frozen_error)
    - Phase 2 Electron job manager (consumes job.json D-03 shape)
tech_stack:
  added:
    - base R commandArgs (CLI parsing, no optparse dependency)
    - jsonlite::fromJSON / toJSON (job.json I/O)
  patterns:
    - cwd-independent helper sourcing via --file= argv parsing
    - frozen error lookup table (single source of truth for DESIGN.md §5 wording)
    - aggregate-all-errors validation (DESIGN.md §3.3.2 contract)
key_files:
  created:
    - worker/run_job.R
    - worker/pipeline/cli.R
    - worker/pipeline/job_schema.R
    - tests/test_cli.R
  modified:
    - .gitignore (added tmp/, *.rds, .Rhistory, .RData)
decisions:
  - "Use base commandArgs for CLI parsing (no optparse) to keep the private library minimal"
  - "Frozen error map lives in cli.R as a named list; all other plans call frozen_error() rather than inline strings"
  - "validate_job() aggregates all errors in a single pass and returns them as a character vector — never fail-fast"
  - "algorithm normalization (tolower/trimws) happens inside validate_job so the upstream caller never needs to know about case"
  - "echo_job_to_outdir uses auto_unbox=TRUE so scalars are not wrapped in arrays — Phase 2 TypeScript parser depends on this"
metrics:
  duration: "~15 minutes"
  completed: "2026-05-11T16:23:10Z"
  tasks_completed: 2
  files_created: 5
  tests_passing: 33
---

# Phase 01 Plan 01: R Worker CLI Skeleton Summary

**One-liner:** Rscript entry point with cwd-independent helper sourcing, base-R CLI parsing (--job/--out only), frozen DESIGN.md §5 error lookup table, and nested job.json validator that aggregates all errors with D-04 algorithm normalization.

## What Was Built

### CLI Surface

```
Rscript worker/run_job.R --job <path/to/job.json> --out <output/dir>
```

- Only `--job` and `--out` accepted (D-09). Unknown flags and positional args → exit 1.
- Exit code 0 on success; exit code 1 on any failure (D-10).
- All helpers sourced via `--file=` argv path resolution — fully cwd-independent (D-01).

### Nested job.json Schema (D-03)

```json
{
  "input": {
    "csv_path": "/abs/path/to/sample.csv",
    "id_column": "ID",
    "cause_column": "cause"
  },
  "params": {
    "algorithm": "eava|insilicova|interva",
    "age_group": "neonate|child",
    "country": "Bangladesh|Ethiopia|Kenya|Mali|Mozambique|Sierra Leone|South Africa|other",
    "missmat_type": "prior|fixed",
    "nMCMC": 5000,
    "nBurn": 2000,
    "nThin": 1
  },
  "output_dir": "/abs/path/to/output"
}
```

Field notes:
- `csv_path`: required; file must exist on disk at validation time
- `id_column`: optional; default "ID"
- `cause_column`: optional; default "cause"
- `algorithm`: required; normalized to lowercase per D-04 (`tolower(trimws(.))`)
- `age_group`, `country`: required; validated against allowlists
- `missmat_type`: optional; default "prior"
- `nMCMC`: optional; default 5000; positive integer
- `nBurn`: optional; default 2000; must satisfy nBurn < nMCMC (WORK-07)
- `nThin`: optional; default 1; must be >= 1 (WORK-07)
- `output_dir`: required; non-empty string

Fields with defaults are filled in by `validate_job()` if absent; the normalized job
(with all defaults applied and algorithm lowercased) is written to `<out_dir>/job.json`.

### Frozen Error Keys (all other plans MUST call frozen_error())

| Key | Exact DESIGN.md §5 wording |
|-----|----------------------------|
| `missing_id_column` | "CSV must contain an ID column." |
| `missing_cause_column` | "Calibration input must contain a cause or cause1 column." |
| `unsupported_cause` | "Some causes could not be mapped to a supported broad category." |
| `unsupported_algorithm` | "Please select InterVA, InSilicoVA, or EAVA." |
| `stan_load_failure` | "The bundled calibration model failed to load. Please reinstall or run diagnostics." |
| `r_crash` | "The R worker stopped before producing results. Export diagnostics for details." |
| `nburn_ge_nmcmc` | "Burn-in must be smaller than total MCMC iterations." |
| `nthin_lt_1` | "Thinning interval must be at least 1." |
| `empty_id_row` | "Row {n} has an empty ID." (pass `n=<row number>` for substitution) |

### cwd-Independent Helper Sourcing Pattern

```r
# Parse the script's own path from --file= in commandArgs(trailingOnly=FALSE)
argv_full  <- commandArgs(trailingOnly = FALSE)
script_idx <- grep("--file=", argv_full)
script_path <- sub("--file=", "", argv_full[[script_idx[[1L]]]])
script_dir  <- dirname(normalizePath(script_path, mustWork = FALSE))
pipeline_dir <- file.path(script_dir, "pipeline")
source(file.path(pipeline_dir, "cli.R"))  # pipeline/cli.R
```

All downstream plans that add new `worker/pipeline/*.R` files MUST follow this same
pattern — never use `setwd()` or `getwd()` in the entry point.

## Commits

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | CLI skeleton, frozen error map, exit-code helper | 947ca3d | worker/run_job.R, worker/pipeline/cli.R, .gitignore |
| 2 | job.json reader, validator, MCMC validation, tests | 5d87d15 | worker/pipeline/job_schema.R, tests/test_cli.R, worker/pipeline/cli.R (fix gsub) |

## Test Results

`Rscript tests/test_cli.R` — **33/33 passed**, exit 0.

Covers: frozen wording exact match, CLI flag parsing, D-04 algorithm normalization, single-violation cases (unsupported algorithm, nBurn >= nMCMC, nThin < 1), multi-violation aggregation (3 errors in one pass), round-trip write/read via echo_job_to_outdir.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed gsub with fixed=TRUE for {n} substitution in frozen_error()**
- **Found during:** Task 2 test run (test [4] FAIL)
- **Issue:** `gsub("\\{n\\}", ...)` with `fixed=TRUE` searched for literal backslash-brace pattern instead of `{n}`. The R string `"\\{n\\}"` = regex `\{n\}` which with `fixed=TRUE` never matches the literal `{n}`.
- **Fix:** Changed to `gsub("{n}", ...)` with `fixed=TRUE` — correct literal string match.
- **Files modified:** worker/pipeline/cli.R
- **Commit:** 5d87d15 (included in Task 2 commit)

## Known Stubs

None. This plan's scope is schema validation and CLI plumbing only; no data processing or calibration logic. The `run_job.R` currently calls `echo_job_to_outdir` and exits 0 — calibration is added in Plan 04 as designed.

## Threat Surface Scan

No new network endpoints, auth paths, or trust-boundary changes beyond what the plan's threat model documents. The `validate_job()` function applies the T-01-01 and T-01-02 allowlist mitigations for algorithm, age_group, country, and missmat_type. The T-01-03 privacy constraint (log path not row content) is satisfied — `read_job_json` does not log or emit any CSV row data.

## Self-Check: PASSED

| Check | Result |
|-------|--------|
| worker/run_job.R | FOUND |
| worker/pipeline/cli.R | FOUND |
| worker/pipeline/job_schema.R | FOUND |
| tests/test_cli.R | FOUND |
| .gitignore (with R entries) | FOUND |
| commit 947ca3d | FOUND |
| commit 5d87d15 | FOUND |
| Rscript tests/test_cli.R exit 0 | PASS (33/33) |
