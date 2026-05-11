# Phase 1: R Worker CLI on Windows - Context

**Gathered:** 2026-05-11
**Status:** Ready for planning

<domain>
## Phase Boundary

Port the reference R pipeline from `comsa_dashboard/backend/jobs/algorithms/vacalibration.R` into a standalone `Rscript`-invocable worker that:

- Accepts a job JSON + output directory: `Rscript worker/run_job.R --job <job.json> --out <dir>`
- Runs single-algorithm calibration (EAVA / InSilicoVA / InterVA) for one of 2 age groups × 8 country values
- Emits ndjson progress events to stdout for every phase listed in DESIGN.md §3.6.2 (data-prep, cause-mapping, stan-compile, MCMC sampling every 500 iters, post-processing, done)
- Writes the deterministic output contract (DESIGN.md §3.7): `job.json`, `result.json`, `log.ndjson`, `calibration_summary.csv`, `misclass_matrix.csv`, `calibration_plot.pdf`
- Preserves the cause-mapping contract (DESIGN.md §3.5) — `cause1`→`cause`, `Undetermined`→`other`, dummy-row trick for `cause_map()`, display-name preservation, ordering by first occurrence
- Never silently substitutes country / age group / algorithm; stops and reports the parameter combination on missing matrix
- Validates the input CSV by aggregating all errors (no fail-fast); uses the frozen error wording from DESIGN.md §5

Runs end-to-end on Azure Windows VM `calib-win01` for all three bundled sample CSVs in `resources/samples/`. Stan `.rds` models are recompiled on `calib-win01` before any test runs.

**Out of scope for this phase:** Electron, UI, NSIS installer, ensemble mode, job history.

</domain>

<decisions>
## Implementation Decisions

### R Code Layout
- **D-01:** Hybrid layout — `worker/run_job.R` is the CLI entry point; pipeline helpers live in `worker/pipeline/*.R` and are sourced (not a full R package). Rationale: maps 1:1 to the install path `resources/worker/` documented in DESIGN.md §4.4; avoids the `DESCRIPTION`/`NAMESPACE` overhead of an internal package when the entry is `Rscript`, not `library()`. The reference dashboard uses the same flat-file pattern.
- **D-02:** Strip all dashboard infra calls from the ported code — no `add_log()`, `save_job()`, `add_job_file()`, no Plumber, no DB access (DESIGN.md §7). Replace with local file writes + ndjson emit helpers.

### Job JSON Contract (M002↔M003 IPC boundary)
- **D-03:** Nested shape so Phase 2 (Electron) can construct it directly from the New-job form: `{ "input": { "csv_path": ..., "id_column": "ID", "cause_column": "cause" }, "params": { "algorithm": "eava|insilicova|interva", "age_group": "neonate|child", "country": "...", "missmat_type": "prior|fixed", "nMCMC": 5000, "nBurn": 2000, "nThin": 1 }, "output_dir": "..." }`. CLI flags are limited to `--job` and `--out`; everything else lives in `job.json`. Worker echoes the parsed object back into the `job.json` it writes to the output directory.
- **D-04:** Worker normalizes algorithm name to lowercase per DESIGN.md §3.4.1 ("UI labels are uppercase; worker normalizes to lowercase").

### MCMC Progress Reporting
- **D-05:** Use `rstan`'s `refresh` parameter set to 500 and capture/reformat Stan's iteration output into ndjson `progress` events with `phase: "vacalibration"`. Research agent should verify the cleanest interception path (stdout sink, `sample_file`, or hook function). Fallback acceptable: emit only the every-500-iter boundary events without per-chain detail. The contract only requires the user-visible cadence in DESIGN.md §3.6.2, not chain-level fidelity.
- **D-06:** Stan-compile phase emits the exact message wording from DESIGN.md §3.6.2: "Compiling Stan model (first run takes 30-60s)" — but only on first run. Once `.rds` are present and load successfully, the worker skips compilation and emits a `stan-load` progress event instead.

### Phase 1 Verification Scope
- **D-07:** Both smoke and regression. Smoke = `Rscript worker/run_job.R` against each of `sample_eava_neonate.csv`, `sample_insilicova_neonate.csv`, `sample_interva_neonate.csv` on `calib-win01` producing all six contract files. Regression = compare calibrated CSMF against reference dashboard output within tolerance (success criterion #5 in ROADMAP.md). CI fast settings: `nMCMC=2000`, `nBurn=1000` (DESIGN.md §9).
- **D-08:** Verification runs on `calib-win01` via SSH using the patterns in DESIGN.md §11. Mac dev box is not a valid Phase 1 verification target (Stan `.rds` must be Windows-compiled).

### CLI Argument Parsing
- **D-09:** Use `optparse` (or `commandArgs` + manual parsing — research/plan to choose, both are acceptable). Only two flags: `--job <path>` and `--out <dir>`. No environment variables, no positional args.

### Exit Codes
- **D-10:** `0` success, `1` generic failure. Granular codes deferred to v2 — Phase 2's job manager reads structured error info from `result.json` / `log.ndjson`, not from exit codes.

### Claude's Discretion
The user opted to skip discussion and accept defaults. The decisions above are Claude's chosen defaults for the gray areas surfaced during analysis (R code layout, Job JSON contract, MCMC progress reporting, verification scope, plus CLI parser and exit codes). The user can override any of these by editing this CONTEXT.md before `/gsd-plan-phase 1`, or by raising them during plan review.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Source of truth
- `DESIGN.md` (repo root) — authoritative design contract. Specific sections this phase depends on: §3.4.1 (parameters), §3.5 (cause mapping contract), §3.6 (worker process model + progress events), §3.7 (output contract), §4.3 (Stan recompile), §4.4 (install layout), §5 (error wording — frozen), §7 (module responsibilities), §9 (test strategy), §11 (Windows VM + SSH automation)

### Project planning
- `.planning/PROJECT.md` — project scope, constraints, key decisions
- `.planning/REQUIREMENTS.md` — v1 requirements; this phase covers WORK-01..04, WORK-06..12
- `.planning/ROADMAP.md` §"Phase 1" — goal, requirements, success criteria, out-of-scope

### Reference pipeline (to port)
- `/Users/ericliu/projects5/comsa_dashboard/backend/jobs/algorithms/vacalibration.R` — reference R pipeline; port to a CLI-style worker, strip DB/Plumber dependencies (`add_log()`, `save_job()`, `add_job_file()`, Plumber routes)
- `/Users/ericliu/projects5/comsa_dashboard/tests/test_vacalibration_backend.R` — reference end-to-end tests; regression target

### Upstream packages
- `vacalibration` — https://github.com/sandy-pramanik/vacalibration (pinned version, bundled in private library)
- `rstan` — https://mc-stan.org/rstan/

### Sample data (fixtures)
- `resources/samples/sample_eava_neonate.csv` (1190 records, EAVA, neonate)
- `resources/samples/sample_insilicova_neonate.csv` (1190 records, InSilicoVA, neonate)
- `resources/samples/sample_interva_neonate.csv` (1190 records, InterVA, neonate)

### Infrastructure
- `.env` — Azure VM credentials (`AZURE_VM_*`, `AZURE_SSH_*`)
- `AUTOMATION.md` (repo root) — SSH automation patterns for `calib-win01`
- DESIGN.md §11.2–§11.4 — SSH config, build steps, automation flow

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- **Reference R pipeline** (`comsa_dashboard/backend/jobs/algorithms/vacalibration.R`, ~306 lines): contains the full cause-mapping + `vacalibration()` call sequence. Port preserving §3.5 contract, swap dashboard infra (`add_log`, `save_job`, `add_job_file`) for ndjson + file writes.
- **Reference tests** (`comsa_dashboard/tests/test_vacalibration_backend.R`, ~1193 lines): use as the regression baseline for D-07.
- **Sample CSVs** (`resources/samples/`): already present in this repo — same files as bundled in installer (PKG-01). Phase 1 uses them directly; no need to re-source.

### Established Patterns
- **ndjson over stdout** (DESIGN.md §3.6.1): worker emits one JSON object per line to stdout; Phase 2's job manager parses line-by-line. Worker must `flush.console()` (or equivalent) so the renderer sees streaming progress, not a buffered dump at the end.
- **No silent fallback** (DESIGN.md §5, REQ WORK-11): hard rule across the entire project. Worker stops on missing matrix combination and reports the exact `(algorithm, age_group, country)` triple.
- **Error wording is frozen at the contract layer** (DESIGN.md §5): worker emits the exact wording; Phase 2 UI passes it through verbatim. Do not paraphrase.

### Integration Points
- **Output directory contract**: Phase 2's job manager creates the directory and passes its path via `--out`. The worker owns every file it writes inside that directory. The worker also writes (or copies) `job.json` into the output directory so the run is replayable from disk alone.
- **Bundled R runtime**: in production (Phase 3), the worker runs under the bundled `Rscript.exe` at `resources/r/Rscript.exe`. In Phase 1 it runs under the VM-installed R 4.4+ on `calib-win01`. The worker must not assume any specific `R_HOME`.
- **Stan `.rds` location**: Phase 3 ships precompiled `.rds` inside the private library. Phase 1 produces them on `calib-win01` (DESIGN.md §4.3). The worker must load (not compile) at runtime; if load fails, emit the frozen "The bundled calibration model failed to load…" message and exit non-zero.

</code_context>

<specifics>
## Specific Ideas

- ndjson progress event format is shown verbatim in DESIGN.md §3.6.1 — match field names (`type`, `phase`, `message`, `timestamp`) exactly so Phase 2's parser can be schema-typed without translation.
- `result.json` structure shown in DESIGN.md §3.7 — keys are fixed (`n_records`, `algorithm`, `age_group`, `country`, `ensemble`, `uncalibrated_csmf`, `calibrated_csmf`, `calibrated_ci_lower`, `calibrated_ci_upper`, `per_algorithm`, `misclassification_matrix`, `cause_display_names`, `cause_order`, `files`). For Phase 1 single-algorithm runs, `ensemble = false`, `algorithm` is a length-1 vector, `per_algorithm` is `null` or omitted.
- Error message catalog (DESIGN.md §5) lists 9 frozen messages. The worker must implement each one with the exact wording — including row-by-row aggregation for "Row {n} has an empty ID."

</specifics>

<deferred>
## Deferred Ideas

- **Ensemble mode** → Phase 4 (WORK-05, UI-06). Phase 1 implements single-algorithm only.
- **Granular exit codes** → v2 (per D-10). Phase 1 uses 0/1.
- **Diagnostic export bundle** → v2 SET-02. Phase 1's `log.ndjson` already serves as the diagnostic source.
- **Per-chain MCMC progress detail** → not a v1 requirement (per D-05). The user-visible cadence in DESIGN.md §3.6.2 is sufficient.
- **Code signing of the eventual `.exe`** → v2 DIST-01.
- **Auto-detect of user-installed R** → Phase 3 installer always uses the bundled `Rscript.exe`. The worker itself is R-version-agnostic except for the R 4.4+ floor.

</deferred>

---

*Phase: 1-r-worker-cli-on-windows*
*Context gathered: 2026-05-11*
