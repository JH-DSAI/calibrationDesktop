---
phase: 01-r-worker-cli-on-windows
plan: "02"
subsystem: r-worker
tags:
  - r
  - csv
  - validation
  - ndjson
  - phase-1
dependency_graph:
  requires:
    - "DESIGN.md §3.6.1 (ndjson schema)"
    - "DESIGN.md §3.3.2 (CSV validation rules)"
    - "DESIGN.md §5 (frozen error wording)"
    - "DESIGN.md §6 (privacy rules)"
  provides:
    - "worker/pipeline/ndjson.R — ndjson emitter (all Wave 2+ plans use this)"
    - "worker/pipeline/csv_reader.R — CSV reader + validator"
    - "worker/pipeline/cli.R — frozen error catalog (Plan 01 expands with CLI parsing)"
  affects:
    - "01-03 (cause mapper sources ndjson.R and csv_reader.R)"
    - "01-04 (calibration pipeline sources both modules)"
    - "Phase 2 (TypeScript parser schema-typed against the 4-field ndjson contract)"
tech_stack:
  added:
    - "readr::read_csv with col_character() for defensive CSV parsing"
    - "jsonlite::toJSON with auto_unbox=TRUE for scalar JSON serialization"
  patterns:
    - "Dual-sink streaming: writeLines(stdout()) + flush(stdout()) + file connection"
    - "Aggregated error collection: append to character vector, never stop()"
    - "Cwd-independent sourcing: detect worker/pipeline/ from getwd() or --file= arg"
key_files:
  created:
    - worker/pipeline/ndjson.R
    - worker/pipeline/csv_reader.R
    - worker/pipeline/cli.R
    - tests/test_ndjson.R
    - tests/test_csv_reader.R
  modified: []
decisions:
  - "ndjson allowlists kept as single NDJSON_VALID_TYPES / NDJSON_VALID_PHASES vectors — Phase 2's TypeScript discriminated union must match these exact strings"
  - "csv_reader.R detects worker/pipeline/ via getwd() first (works for test invocations from repo root) then --file= fallback (works for direct Rscript invocations)"
  - "cli.R created in Plan 02 worktree with full frozen_error catalog + parse_cli_args + exit_with; Plan 01 worktree also creates cli.R — orchestrator merge will reconcile (both implementations are functionally identical)"
  - "validate_csv_input checks cause1 as fallback only when validate is called standalone without prior read_input_csv normalization"
metrics:
  duration: "~25 minutes"
  completed: "2026-05-11"
  tasks_completed: 2
  tasks_total: 2
  files_created: 5
---

# Phase 1 Plan 02: ndjson Emitter + CSV Reader Summary

**One-liner:** Frozen 4-field ndjson streaming emitter (DESIGN.md §3.6.1) and aggregated CSV validator with `cause1`→`cause` normalization — the two cross-cutting infrastructure modules every Wave 2+ plan depends on.

---

## What Was Built

### ndjson Emitter (`worker/pipeline/ndjson.R`)

The single output channel for streaming R-worker progress to stdout and `log.ndjson`.

**Schema (FROZEN — matches DESIGN.md §3.6.1 byte-for-field):**

```json
{"type":"progress","phase":"data-prep","message":"Reading CSV...","timestamp":"2026-05-08T10:00:00Z"}
```

**Exactly 4 fields per event:**

| Field | Values | Notes |
|-------|--------|-------|
| `type` | `progress`, `done`, `error`, `warn` | Validated at emit time |
| `phase` | `data-prep`, `csv-validation`, `cause-mapping`, `stan-compile`, `stan-load`, `vacalibration`, `post-processing`, `done` | Validated at emit time |
| `message` | Free-form English string | Content-filtering is caller's responsibility (JOB-07) |
| `timestamp` | ISO-8601 UTC with Z suffix | Always UTC, never local time |

**Exported functions:**

| Function | Signature | Purpose |
|----------|-----------|---------|
| `iso8601_now()` | `() → string` | UTC timestamp `YYYY-MM-DDTHH:MM:SSZ` |
| `ndjson_open(log_path)` | `(string\|NULL) → emitter` | Open log file; NULL for stdout-only |
| `ndjson_emit(emitter, type, phase, message)` | side-effect | Write to stdout + file; validates type/phase |
| `ndjson_close(emitter)` | side-effect | Close file connection; safe on NULL-con |

**Key implementation details:**
- `writeLines(line, con=stdout())` + `flush(stdout())` — Phase 2's job manager sees streaming output
- `jsonlite::toJSON(event, auto_unbox=TRUE)` — scalars serialize as strings, not arrays (TypeScript parser compatibility)
- `NDJSON_VALID_TYPES` and `NDJSON_VALID_PHASES` are single source of truth for Phase 2's TypeScript discriminated union
- Emitting invalid type/phase is a loud error (caller bug, not a recoverable condition)

---

### CSV Reader + Validator (`worker/pipeline/csv_reader.R`)

**`read_input_csv(csv_path, id_column="ID", cause_column="cause", emitter=NULL)`:**

1. Fails with structured error if file not found (one `stop()` — the only one in this module)
2. Reads all columns as `character` via `readr::read_csv(..., col_types=cols(.default=col_character()))`
3. **WORK-02:** Renames `cause1`→`cause_column` when `cause1` is present AND `cause_column` is absent; emits a `data-prep` progress event on rename
4. Coerces ID column to character (mirrors reference dashboard behavior)
5. Emits aggregate summary: `"Loaded N records with M unique causes"` — NEVER individual row content (JOB-07)

**`validate_csv_input(df, id_column="ID", cause_column="cause", emitter=NULL)`:**

Aggregates ALL errors, returns `list(ok=TRUE)` or `list(ok=FALSE, errors=<char vector>)`. NEVER calls `stop()` in the validation path (WORK-12 / DESIGN.md §3.3.2).

Checks in order:
1. ID column present → `frozen_error("missing_id_column")` if missing
2. Cause column present (either `cause_column` or `cause1`) → `frozen_error("missing_cause_column")` if both absent
3. Empty ID values (NA, empty string, whitespace-only) → `frozen_error("empty_id_row", n=<row>)` per offending row
4. Emits single `csv-validation` phase event: `"Validation complete: N issue(s)"`

---

### Frozen Error Catalog (`worker/pipeline/cli.R`)

`frozen_error(key, ...)` is the single source of truth for DESIGN.md §5 wording.

**Keys owned by Plan 02:**

| Key | Frozen wording (verbatim) |
|-----|--------------------------|
| `missing_id_column` | `"CSV must contain an ID column."` |
| `missing_cause_column` | `"Calibration input must contain a cause or cause1 column."` |
| `empty_id_row` | `"Row {n} has an empty ID."` (n substituted at call time) |

**All keys in the catalog** (Plans 03–07 must call `frozen_error()`, not hardcode):
`missing_id_column`, `missing_cause_column`, `unsupported_cause`, `unsupported_algorithm`, `stan_load_failure`, `r_crash`, `nburn_ge_nmcmc`, `nthin_lt_1`, `empty_id_row`

---

### Privacy Contract

`log.ndjson` MAY contain:
- `csv_path` (file path metadata)
- Phase names, parameter values
- Aggregate counts: "Loaded 1190 records with 15 unique causes"
- Warnings and errors (frozen wording)

`log.ndjson` MUST NOT contain:
- Individual row values (cause names for specific records)
- Complete input rows
- Any per-row content

**Enforced by:** Test `test_csv_reader.R::privacy` greps `log.ndjson` for known cause strings from the EAVA sample (`Pneumonia`, `Sepsis`, `Birth asphyxia`, etc.) and fails if any are found.

---

## Test Coverage

| Test file | Tests | Result |
|-----------|-------|--------|
| `tests/test_ndjson.R` | 15 | All pass |
| `tests/test_csv_reader.R` | 27 | All pass |

**Key test cases:**
- `cause1` rename fires correctly and logs "Normalized..." message
- `cause` passthrough does NOT log normalize message
- Missing ID column: exact frozen wording
- Missing cause column: exact frozen wording
- 3 empty IDs at rows 2, 5, 7: exactly 3 distinct frozen errors (aggregation confirmed)
- Multi-violation: all errors collected in single call
- Real sample `sample_eava_neonate.csv` (1190 records): validates clean
- Real sample `sample_interva_neonate.csv` (1190 records): validates clean
- Privacy: log.ndjson contains no row-specific cause names
- ndjson: 4-key schema fidelity, dual-sink, UTC timestamps, invalid type/phase rejection

---

## Deviations from Plan

### Auto-fixed Issues

None — plan executed exactly as specified.

### Cross-Plan Dependency Note

Plan 02 creates `worker/pipeline/cli.R` to provide `frozen_error()` required by `csv_reader.R`'s tests. Plan 01 (running in parallel in a separate worktree) also creates `worker/pipeline/cli.R` with the same `frozen_error()` catalog plus `parse_cli_args()` and `exit_with()`. The orchestrator merge will reconcile these — both implementations define identical `frozen_error()` behavior (same keys, same DESIGN.md §5 wording, same function signature). The Plan 01 implementation will be authoritative for the final merged state since it was the original specification owner.

---

## Self-Check: PASSED

Files created:
- worker/pipeline/ndjson.R: FOUND
- worker/pipeline/csv_reader.R: FOUND
- worker/pipeline/cli.R: FOUND
- tests/test_ndjson.R: FOUND
- tests/test_csv_reader.R: FOUND

Commits:
- 25c9e74: feat(01-02): ndjson emitter — frozen 4-field schema, dual stdout+file sink
- c8ef488: feat(01-02): CSV reader with cause1->cause norm, aggregated validator, privacy
