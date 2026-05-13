# Phase 4: Ensemble Mode - Context

**Gathered:** 2026-05-13
**Status:** Ready for planning
**Mode:** Smart-discuss — user reviewed 4 gray areas with upfront recommendations; accepted recommended option for all 4.

<domain>
## Phase Boundary

Add ensemble calibration on top of the working single-algorithm path delivered in Phases 1–3. This phase delivers:

1. **WORK-05 (worker)** — Extend `worker/run_job.R` so it can invoke `vacalibration(..., ensemble=TRUE)` with 2-3 algorithm inputs in a single Stan run, producing per-algorithm and overall ensemble results.
2. **UI-06 (renderer)** — Enable the New-job form's Ensemble mode (Phase 2 reserved this as a disabled radio), let the user attach one CSV per selected algorithm, and present an ensemble Results view where the overall ensemble CSMF is the primary panel with per-algorithm breakdowns accessible.

Phase 4 builds on locked Phase 1-3 contracts:
- `ResultJson.algorithm: string[]` and `ResultJson.ensemble: boolean` — array shape already in place; Phase 4 populates length ≥ 2 and `ensemble: true`.
- `ResultJson.per_algorithm` — slot reserved as `null` in Phase 2; Phase 4 populates it.
- `ResultJson.misclassification_matrix: Record<string, MisclassMatrixEntry>` — already keyed by algorithm name; Phase 4 returns 2-3 entries.
- DESIGN.md §3.7 result.json example (lines 290-307) already shows ensemble shape — Phase 4 implements what the contract already declared.
- UI-02 (Phase 2) already validates "ensemble needs ≥2 algorithms; one file per algorithm" — Phase 4 wires those checks to a non-disabled Ensemble mode.

**Out of scope for this phase:**
- Job history view (Phase 5).
- Settings / runtime status view (v2).
- New algorithm support beyond the 3 already in `Algorithm` type.
- Restructuring the worker into a multi-process pool — ensemble is ONE Stan call with multiple inputs, not N parallel single-algorithm runs.

The phase is proven done when:
1. Two- and three-algorithm ensemble runs complete end-to-end on macOS dev AND on `calib-win01` against the bundled samples.
2. `result.json` has `ensemble: true`, `algorithm: ["eava","insilicova","interva"]` (or any 2-of-3 subset), per-algorithm rows, and a populated `per_algorithm` block.
3. Results view shows overall ensemble CSMF as the primary chart; per-algorithm breakdowns are accessible via accordion (Compare tab) and sub-tabs (Matrix tab).
4. Per-algorithm misclassification matrices are reachable from the Matrix tab without leaving the view.
5. The new-job form's Mode radio enables Ensemble; selecting Ensemble surfaces 2-3 per-algorithm drop zones reactively.

</domain>

<decisions>
## Implementation Decisions

### Multi-file upload UX (UI-06 / form schema)

- **D-01 (drop zones):** Dynamic per-algorithm drop zones. When the user is in Ensemble mode and checks an algorithm in the multi-select, a labeled `FileDropZone` for that algorithm appears in the File section (e.g., "EAVA CSV", "InSilicoVA CSV"). Unchecking an algorithm removes its zone from the DOM. The existing Phase 2 `FileDropZone` component is reused 1:1 inside an outer `.map(selectedAlgorithms)`. Rationale: clearest mental model ("I picked these algorithms, I see these zones"); avoids silent fallback (rejects filename auto-detection per WORK-11); doesn't waste form real estate on disabled placeholders.

- **D-02 (form schema extension):** The form's existing `state.csvPath: string | null` becomes `state.csvPaths: Partial<Record<Algorithm, string>>` (a keyed map by lowercased algorithm name). In Single mode the map has exactly one populated key matching the selected algorithm; in Ensemble mode it has 2-3 populated keys matching the multi-select. Run is enabled only when every selected algorithm has a CSV. The Phase 2 inline-error pattern (red message under the field, frozen DESIGN.md §5 wording) extends per-zone.

- **D-03 (per-algorithm CSV preflight):** Each dropped CSV runs through the same `window.api.shell.readCsvHead` preflight as Single mode (the existing Phase 2 path). If any one fails the aggregated-error contract (DESIGN.md §3.3.2 / §5), that algorithm's drop zone shows the red banner; the form keeps the other zones intact so the user can replace just the failing file.

### Ensemble Results view layout (UI-06 / Results)

- **D-04 (Compare tab — accordion default):** The Results view's existing `Compare` tab gets restructured for ensemble: top of tab is the **overall ensemble CSMF bar chart** (the primary panel, full width, with 95% CI error bars — same Recharts component already shipped in Phase 2, no new chart library). Below it: three (or two, depending on selection) **accordion rows** labeled "▸ EAVA breakdown", "▸ InSilicoVA breakdown", "▸ InterVA breakdown", default **collapsed**. Each expands to reveal that algorithm's uncalibrated-vs-calibrated CSMF table (the existing Phase 2 table component) and a smaller bar chart. Rationale: directly matches DESIGN.md §3.8 ("Overall ensemble CSMF as the primary result; Collapsible sub-tables for each algorithm"); preserves Phase 2's three-tab Compare/Matrix/Files top-level structure (no churn).

- **D-05 (single-mode rendering unchanged):** When `ResultJson.ensemble === false`, the Compare tab renders exactly as Phase 2 ships today (single chart + single table, no accordion). The accordion shell is conditionally rendered only on `ensemble === true`. No regression to single-algorithm UX.

### Per-algorithm misclassification matrix display (UI-06 / Matrix tab)

- **D-06 (matrix sub-tabs):** The Matrix tab adds a second-level tab bar inside it: `EAVA | InSilicoVA | InterVA` (only the tabs for selected algorithms are rendered). One matrix is shown at full size at a time. Rationale: matrix cell labels stay readable (small-multiples truncates them); consistent with Phase 2's parent-tab pattern (zero new affordance to learn); dropdown rejected because the affordance is too weak — users may not realize multiple matrices exist.

- **D-07 (single-mode unchanged):** When `ResultJson.ensemble === false`, the Matrix tab renders one matrix without sub-tabs (current Phase 2 behavior). Sub-tabs are conditionally rendered only on `ensemble === true`.

- **D-08 (PDF + export):** `calibration_plot.pdf` and the existing "Open PDF" affordance behave per Phase 2 D-17. For ensemble the PDF is whatever `vacalibration()` produces with `ensemble=TRUE` — a single file. Per-algorithm misclassification matrix CSVs follow the existing DESIGN.md §3.7 naming `misclass_matrix_<algorithm>.csv` (already supported by the contract); the Files tab lists all of them.

### Ensemble progress event schema (WORK-09 / ndjson)

- **D-09 (phase enum unchanged, algorithm field added):** The 6-phase enum from Phase 1 (`data-prep`, `cause-mapping`, `stan-compile`, `vacalibration`, `post-processing`, `done`) is **not** extended. The phase strip in Progress view stays at six steps in both modes. Cause-mapping fires **N times** in ensemble mode (once per input CSV); each ndjson `progress` event for cause-mapping carries an `algorithm: "eava"` (or `"insilicova"` / `"interva"`) field so the renderer can render "cause-mapping (eava) → cause-mapping (insilicova) → cause-mapping (interva)" in the scrolling log. The phase-strip "cause-mapping" pill highlights for the duration of the entire batch.

- **D-10 (MCMC is one bar):** `vacalibration(..., ensemble=TRUE)` is a **single integrated Stan call**, not N independent calls. The MCMC progress bar (Phase 2 D-06) stays as a single determinate bar with one iteration counter ("iter 2500 / 5000"). The bar fills off the every-500-iter `refresh` events emitted by Stan; the algorithm field is **not** populated on `phase: "vacalibration"` events (only on cause-mapping events) — there is no per-algorithm MCMC.

- **D-11 (data-prep events):** Same pattern as cause-mapping — the worker emits one `data-prep` event per algorithm with an `algorithm` field; the phase-strip pill highlights for the batch duration. CSV validation aggregation (DESIGN.md §3.3.2) runs per-file: if any file has row errors, the worker emits an error event with that algorithm's frozen message and stops before reaching cause-mapping. The aggregated-error contract is preserved per-file (no fail-fast within a file); failure on file 1 stops files 2/3 from being preflighted (no point continuing).

### Claude's Discretion

The user discussed 3 gray areas (D-01..03, D-06..07, D-09..11) and accepted the recommended default for the 4th (D-04..05). The decisions below were not raised in discussion and are Claude's chosen defaults for downstream planning. The user can override any by editing this CONTEXT.md before `/gsd-plan-phase 4`, or by raising them during plan review.

- **D-12 (JobJson extension):** `JobParams.algorithm: Algorithm` becomes `JobParams.algorithm: Algorithm | Algorithm[]`. A length-1 array is also accepted but the form writes a string in Single mode (no migration churn). `JobInput.csv_path: string` becomes `JobInput.csv_path: string | Record<Algorithm, string>` keyed by lowercased algorithm name (matches the form's `state.csvPaths` from D-02). The worker normalizes both shapes in `worker/pipeline/job_schema.R` — string in `algorithm` and `csv_path` triggers single-algorithm mode; arrays / records trigger ensemble mode. Rationale: the simplest forward-compatible shape; keeps `resources/samples/sample-jobs/*.json` Phase 1 fixtures still valid as canonical single-mode examples; ensemble samples will get their own fixture files.

- **D-13 (ensemble sample-job fixtures):** Add 1-2 new fixture files under `resources/samples/sample-jobs/`: `sample-job-ensemble-2.json` (EAVA + InSilicoVA) and `sample-job-ensemble-3.json` (all three). Used by Phase 4 worker smoke tests and as documentation of the ensemble JobJson shape. No UI sample-load button extension in Phase 4 (UI-08 extension was Option 5 from discussion and was not raised by the user; the v2 first-launch wizard polish remains deferred — see deferred section).

- **D-14 (multi-CSV copy-to-job-dir):** The Phase 2 D-13 pattern (main process copies user's CSV to `<jobDir>/input.csv`) extends to multiple files: each user CSV is copied to `<jobDir>/input_<algorithm>.csv` (e.g., `input_eava.csv`, `input_insilicova.csv`). The worker reads the in-job paths from `job.json` after the form-side copy. Single mode keeps writing `input.csv` (no rename, no regression). Rationale: keeps a run self-contained on disk for replay/diagnostics (Phase 2 D-13 rationale extends naturally); algorithm-suffixed names are self-documenting.

- **D-15 (worker pipeline reuse):** `worker/pipeline/calibration.R` gets a sibling `run_ensemble_calibration(job, csv_dfs, emitter)` that mirrors `run_single_algorithm_calibration` but: (a) takes a named list of data frames (one per algorithm), (b) runs cause-mapping N times via the same `worker/pipeline/cause_mapping.R` helpers (looped), (c) calls `vacalibration(va_data = <named list of broad matrices>, ensemble = TRUE, ...)` once, (d) returns a pipeline_result with `ensemble = TRUE` and per-algorithm fields populated. `run_job.R`'s top-level switch picks single vs ensemble based on the normalized `job$params$algorithm` shape (string vs array). The single-algorithm path is **not modified** — net-new code path, no regression risk to Phase 1.

- **D-16 (output file layout for ensemble):** Per DESIGN.md §3.7, ensemble mode writes per-algorithm misclassification matrix CSVs (`misclass_matrix_eava.csv`, `misclass_matrix_insilicova.csv`, `misclass_matrix_interva.csv`) instead of a single `misclass_matrix.csv`. `calibration_summary.csv` gets an `algorithm` column with one row per (cause × algorithm) plus an `algorithm = "ensemble"` row series for the overall calibrated values. `result.json.files` is the source of truth for the renderer — the Files tab and exports use `files` keys to discover artifacts (no hardcoded filenames in the renderer). Aligns with existing Phase 1 contract.

- **D-17 (UI-02 enforcement in Ensemble mode):** The form's existing DESIGN.md §8.2 invalid-state guards extend: (a) "Ensemble calibration requires at least two algorithms" — Run button disabled with inline frozen message until ≥2 algorithms are checked; (b) "Ensemble mode requires one file per algorithm" — Run disabled with per-zone inline error until every selected algorithm has a CSV. Both messages use DESIGN.md §5 wording verbatim (no UI paraphrasing). Already enforced by UI-02 (checked) in Phase 2's checked items — Phase 4 simply un-disables the Ensemble radio.

- **D-18 (window-title progress update):** Phase 2 D-19's window-title pattern (`VA-Calibration Desktop — Running EAVA (iter 2500 / 5000)`) extends to ensemble. In ensemble mode the title reads `VA-Calibration Desktop — Running ensemble (iter 2500 / 5000)` during MCMC; the algorithm names are intentionally NOT enumerated in the title because 3 algorithm names plus iter count exceeds reasonable title length on Windows taskbar tooltips.

- **D-19 (testing scope):** End-to-end Phase 4 smoke = 2-algorithm ensemble (EAVA + InSilicoVA) AND 3-algorithm ensemble (all three) on macOS dev AND `calib-win01`, using the bundled `sample_*_neonate.csv` fixtures. Regression on Phase 1 single-algorithm path (one EAVA run) must still pass — proves the single-mode router branch wasn't broken. CI fast settings (`nMCMC=2000`, `nBurn=1000`) from Phase 1 D-07 apply.

- **D-20 (no Stan recompile required):** The Stan `.rds` files bundled in Phase 3 (`seqcalib.rds`, `seqcalib_mmat.rds`, compiled on `calib-win01`) already serve the ensemble case — `vacalibration(..., ensemble=TRUE)` reuses the same compiled models. No Phase 4 build-VM work needed; the installer ships the same `.rds` files. Confirms ensemble is additive on top of Phase 3's packaging.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Source of truth

- `DESIGN.md` (repo root) — authoritative design contract:
  - §3.2 Mode 2 (lines 132-145) — ensemble input + processing contract; the `vacalibration(..., ensemble=TRUE)` API
  - §3.4.1 — algorithm / age_group / country values (unchanged from Phase 1)
  - §3.6.1–§3.6.2 — worker process model + the 6-phase ndjson event contract (Phase 4 reuses, doesn't extend)
  - §3.7 (lines 280-307) — output contract; **the `result.json` example IS the ensemble shape** (`ensemble: true`, `algorithm: ["interva","insilicova"]`, `per_algorithm: {}`, `misclassification_matrix: {}`)
  - §3.8 (lines 311-336) — Result Display Module; the "Ensemble mode special view" sub-section (lines 332-336) is the source for D-04 (accordion below overall chart)
  - §5 — frozen error catalog (unchanged; ensemble adds no new error codes)
  - §8.2 (lines 486-494) — Invalid State Prevention — ensemble-specific rules ("ensemble requires ≥2 algorithms; one file per algorithm")
  - §9 (lines 533-540) — Test Strategy "Ensemble calibration" row + the R test script example (lines 559-580)
  - §10 — risks (no new ensemble-specific risks)

### Project planning

- `.planning/PROJECT.md` — project scope; Milestone 2 line item for ensemble
- `.planning/REQUIREMENTS.md` — WORK-05 (line 17), UI-06 (line 33); the only two requirements this phase delivers
- `.planning/ROADMAP.md` §"Phase 4: Ensemble Mode" (lines 172-186) — goal, requirements, success criteria, out-of-scope

### Phase 1 hand-off (single-algorithm worker — Phase 4 extends, doesn't modify)

- `.planning/phases/01-r-worker-cli-on-windows/01-CONTEXT.md` — Phase 1 decisions; specifically:
  - **D-03** — JobJson nested shape Phase 4 extends with `algorithm: Algorithm | Algorithm[]` and `csv_path: string | Record<Algorithm,string>` (D-12)
  - **D-04** — lowercase algorithm normalization — applies per-algorithm in the ensemble array
  - **D-05/D-06** — ndjson MCMC cadence + Stan compile/load events — single Stan call in ensemble mode means single MCMC progress bar (D-10)
  - **D-07** — smoke + regression scope; Phase 4 adds 2-algo + 3-algo smoke (D-19)
  - **D-10** — exit codes 0/1; ensemble follows the same convention
- `worker/run_job.R` — top-level entry; gets the single-vs-ensemble branch (D-15)
- `worker/pipeline/calibration.R` — single-algo orchestrator; sibling `run_ensemble_calibration` lives here (D-15)
- `worker/pipeline/job_schema.R` — `parse_job` validates and normalizes; Phase 4 extends to accept array+record shapes (D-12)
- `worker/pipeline/cause_mapping.R` — reused per-algorithm in the ensemble loop (D-15)
- `worker/pipeline/outputs.R` — header comment already notes ensemble case (2D vs 3D arrays — line 41); Phase 4 implements the 3D branch
- `resources/samples/sample-jobs/*.json` — canonical single-mode JobJson; Phase 4 adds `sample-job-ensemble-2.json` + `sample-job-ensemble-3.json` (D-13)

### Phase 2 hand-off (Electron shell — Phase 4 extends form + Results)

- `.planning/phases/02-electron-shell-job-manager/02-CONTEXT.md` — Phase 2 decisions; specifically:
  - **D-02** — invalid-state prevention via disabled Run + inline frozen messages — extends to per-zone (D-17)
  - **D-03** — drag-and-drop zone + Browse fallback — the `FileDropZone` Phase 4 reuses N times (D-01)
  - **D-04** — aggregated CSV error banner — extends per-zone (D-03)
  - **D-05/D-06** — progress view phase strip + MCMC bar — Phase 4 keeps the 6-step strip (D-09) and single MCMC bar (D-10)
  - **D-13** — main copies CSV to `<jobDir>/input.csv` — extends to `input_<algorithm>.csv` (D-14)
  - **D-16** — Compare/Matrix/Files tabbed Results view — Phase 4 adds accordion (Compare) + sub-tabs (Matrix) without restructuring (D-04, D-06)
  - **D-19** — window title pattern — extends to "Running ensemble" (D-18)
- `src/shared/contracts.ts` — already declares `ResultJson.algorithm: string[]`, `ensemble: boolean`, `per_algorithm: null`, `misclassification_matrix: Record<string, MisclassMatrixEntry>` — Phase 4 just populates the ensemble case; `JobInput.csv_path` and `JobParams.algorithm` are widened per D-12 (controlled, breaking change to the type only — JSON shapes that worked in Phase 2 continue to work)
- `src/renderer/src/views/NewJobView.tsx` (lines 4-6, 221-222) — Phase 2 form with `ModeRadio` (Single enabled, Ensemble disabled). Phase 4 enables Ensemble and adds the per-algorithm zone block (D-01, D-02)
- `src/renderer/src/views/ResultsView.tsx` — Compare/Matrix/Files tabs; Phase 4 conditionally renders accordion + sub-tabs on `ensemble === true` (D-04..07)
- `src/main/jobs/manager.ts` — job-directory creation + CSV copy; extended per D-14
- `src/main/jobs/spawn.ts` — Rscript spawn; unchanged for Phase 4 (worker still runs as a single process)

### Phase 3 hand-off (installer — Phase 4 has no installer impact)

- `.planning/phases/03-windows-installer-offline-bundle/03-CONTEXT.md` — Phase 3 decisions; specifically:
  - **D-04** — bundled Stan `.rds` files — reused for ensemble (D-20)
  - **D-06** — "Load sample" buttons set mode to "single" — Phase 4 does NOT add an ensemble sample-load button (deferred to v2 polish per D-13)

### Reference pipeline

- `/Users/ericliu/projects5/comsa_dashboard/backend/jobs/algorithms/vacalibration.R` — reference R pipeline (already ported in Phase 1); contains the ensemble branch (`ensemble = TRUE` with named list input) that Phase 4 mirrors in `run_ensemble_calibration`
- `/Users/ericliu/projects5/comsa_dashboard/tests/test_vacalibration_backend.R` — reference end-to-end tests including ensemble cases

### Upstream packages

- `vacalibration` — https://github.com/sandy-pramanik/vacalibration (Pinned version bundled in Phase 3 private library; `ensemble=TRUE` API is documented at `?vacalibration::vacalibration`)
- Recharts — https://recharts.org/ (Already in Phase 2; reuse `BarChart + ErrorBar` for the per-algorithm breakdown sub-charts)

### Sample data (test fixtures, already in repo)

- `resources/samples/sample_eava_neonate.csv`
- `resources/samples/sample_insilicova_neonate.csv`
- `resources/samples/sample_interva_neonate.csv`

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets

- **Phase 1 R worker pipeline** (`worker/pipeline/`): every helper is reusable.
  - `cause_mapping.R` — called N times in the ensemble loop (D-15); the existing function takes one data frame + one algorithm name and returns a broad matrix. Loop wraps it.
  - `missing_matrix.R` — same misclassification-matrix lookup; per-algorithm in ensemble mode (the lookup is keyed by algorithm × age × country triple).
  - `outputs.R` — header comment line 41 already anticipates the 3D ensemble array case ("Handles both 2D (single-algorithm) and 3D (ensemble) arrays"). Phase 4 implements the 3D branch in `normalize_misclass_matrix()`.
  - `stan_progress.R`, `ndjson.R` — ndjson emitter unchanged; new `algorithm` field on cause-mapping events (D-09) is a plain key on the JSON object.
  - `cli.R` `frozen_error` registry — ensemble-needs-≥2-algos and one-file-per-algo messages are already in DESIGN.md §5 and §8.2; if not yet in the registry, Phase 4 adds keys (no new wording — copy from DESIGN.md).

- **Phase 2 `FileDropZone` component**: drop-and-Browse zone with filename display + Replace affordance. Phase 4 renders it N times in a `.map(selectedAlgorithms)` with a per-zone label.

- **Phase 2 Recharts `BarChart` + `ErrorBar`**: already wired for uncalibrated-vs-calibrated CSMF with 95% CI. The ensemble Compare tab uses the same component for both the overall chart and each accordion sub-chart (size variants only — no new chart library).

- **Phase 2 Zustand store** (`src/renderer/src/store/`): `currentJob`, `currentResult`, `progressEvents` slots already exist. Phase 4 adds nothing — the existing `currentResult: ResultJson | null` carries ensemble data through the same store.

### Established Patterns

- **Frozen error wording** (DESIGN.md §5 / Phase 1+2): no UI paraphrasing. Phase 4 follows; per-zone inline errors and ensemble-specific guard messages use §5 / §8.2 wording verbatim.
- **No silent fallback** (WORK-11 / Phase 1+2): no auto-detection of algorithm from filename (rejected in D-01); no auto-substitution if a misclassification matrix is missing for any algorithm × age × country triple in the selected set — worker stops and reports the failing triple.
- **English only** (UI-10): all new strings inlined in TSX; no i18n.
- **Single Stan call in ensemble** (`vacalibration` package API): one MCMC progress bar, not N (D-10).
- **ndjson `algorithm` field on cause-mapping events** (new for Phase 4 but a natural extension): downstream agents must NOT extend the phase enum (D-09). Algorithm is a sibling key on the event object.

### Integration Points

- **Worker entry switch** (`worker/run_job.R`): after `parse_job` normalizes the JobJson, the top-level dispatcher branches on `is.character(job$params$algorithm) && length(job$params$algorithm) == 1` → single-algo path (Phase 1 untouched), else → ensemble path (D-15). The single-mode path is byte-identical to Phase 1.
- **Form mode toggle** (`NewJobView.tsx` `ModeRadio`): un-disable the Ensemble option. Conditional render in the File section: Single → existing `FileDropZone`; Ensemble → `selectedAlgorithms.map(...)`.
- **Job manager CSV copy** (`src/main/jobs/manager.ts`): for ensemble, copy each entry of `csvPaths` map to `<jobDir>/input_<algo>.csv`. For single, keep writing `<jobDir>/input.csv` (no regression). Build the `JobJson.input.csv_path` field as either a string (single) or a record (ensemble) accordingly.
- **Results view conditional render**: `if (result.ensemble)` switches the Compare tab to accordion layout and the Matrix tab to sub-tabs. The Files tab is unchanged in shape — it lists whatever `result.files` declares (Phase 4 just produces more entries via `misclass_matrix_<algorithm>.csv`).
- **`result.json` round-trip**: Phase 4's worker-written `result.json` is what the Results view reads back (per Phase 2 D-12 — no runtime schema validation; the contract is closed). The renderer narrows on `result.ensemble` to choose the layout.

</code_context>

<specifics>
## Specific Ideas

- **Drop zone labels** should match the UI label casing from DESIGN.md §3.4.1 ("EAVA", "InSilicoVA", "InterVA") and append " CSV" — e.g., `EAVA CSV` / `InSilicoVA CSV` / `InterVA CSV`. The Algorithm type in `contracts.ts` is lowercase but the form's display string uses the canonical mixed-case from DESIGN.md.

- **Accordion default state**: all collapsed on Results-view entry. Rationale: the "primary result" is the overall ensemble; per-algorithm is reference detail. Users who want per-algo expand it. Matches DESIGN.md §3.8 "collapsible" intent.

- **Sub-tab default selection** (Matrix tab): the first selected algorithm alphabetically (eava before insilicova before interva). Deterministic, doesn't require remembering selection order.

- **`calibration_summary.csv` ensemble rows**: rows are ordered (cause × algorithm), with algorithm sort = ensemble first (overall), then per-algorithm alphabetical. So the file reads like a small table where row 1..k are the ensemble values for k causes, rows k+1..2k are EAVA, etc. Makes it easy to load in Excel/R and `filter(algorithm == "ensemble")`.

- **Phase strip "cause-mapping" pill in ensemble mode**: pill text stays "Cause Mapping" (no enumeration of algorithms in the pill). The scrolling log below shows the per-algorithm detail. Avoids the strip text wrapping or truncating with three algorithm names.

- **Window title in ensemble MCMC**: `VA-Calibration Desktop — Running ensemble (iter 2500 / 5000)` (D-18). Not "Running EAVA+InSilicoVA+InterVA" — too long for Windows taskbar tooltip; "ensemble" is the right level of abstraction.

- **`result.json.per_algorithm` structure** (suggested for the planner — not locked here):
  ```json
  "per_algorithm": {
    "eava":       { "uncalibrated_csmf": {...}, "calibrated_csmf": {...}, "calibrated_ci_lower": {...}, "calibrated_ci_upper": {...} },
    "insilicova": { ... },
    "interva":    { ... }
  }
  ```
  Mirrors the top-level CSMF fields but keyed by algorithm. Renderer reads from here for accordion sub-charts. (Confirm against `vacalibration` package output during research / planning.)

</specifics>

<deferred>
## Deferred Ideas

- **Ensemble sample-load button (UI-08 extension)** — proposed as Option 5 in discussion; user did not raise it. A "Load 3-algorithm ensemble sample" button on the New-job form would auto-fill three CSVs + multi-select. **Deferred to v2** as part of the polished first-launch wizard (DIST-02) — Phase 4 keeps the form clean.
- **Per-algorithm MCMC chains exposed** — not in Phase 4. `vacalibration(..., ensemble=TRUE)` is one Stan call; chain-level fidelity is upstream and not part of the user-visible contract.
- **Ensemble vs single comparison view** — running the same data as single AND ensemble side-by-side. Out of scope; users can run two jobs and use Phase 5's job history (when shipped) to flip between.
- **Configurable accordion default state (open/closed)** — users may want per-algo expanded by default. Defer to feedback; D-04 ships with all-collapsed.
- **Custom ensemble weights** — `vacalibration` may support weighting algorithms; if so, that's a v2 feature, not Phase 4.
- **Job history view (JOB-06)** — Phase 5.
- **Settings view (SET-01..03)** — v2.
- **Code-signed installer (DIST-01)** — v2.
- **Polished first-launch wizard (DIST-02)** — v2 (sample-load button extension lives here).
- **Error-message audit (DIST-03)** — cross-cutting post-v1.

</deferred>

---

*Phase: 04-ensemble-mode*
*Context gathered: 2026-05-13*
