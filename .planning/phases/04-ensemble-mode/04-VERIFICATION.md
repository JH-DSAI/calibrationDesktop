---
phase: 04-ensemble-mode
verified: 2026-05-14T18:30:00Z
status: human_needed
score: 3/4 must-haves verified
overrides_applied: 0
human_verification:
  - test: "Run the macOS E2E smoke checklist (scripts/smoke/phase-04-ensemble-macos.md)"
    expected: "All 8 tests PASS — end-to-end 2-algo + 3-algo ensemble runs produce correct UI (Compare accordion, Matrix sub-tabs, FilesTab with per-algo CSVs, breadcrumb, window title) and correct on-disk result.json structure. Sign-off block filled."
    why_human: "SC-1 requires 2-algo and 3-algo ensemble runs to complete end-to-end through the live vacalibration(ensemble=TRUE) Stan call. Automated tests use synthetic fixtures; only a live UI smoke run on macOS dev box or calib-win01 exercises the real pipeline end-to-end."
  - test: "Run the calib-win01 worker-CLI smoke checklist (scripts/smoke/phase-04-ensemble-calib-win01.md)"
    expected: "All 6 tests PASS — Rscript worker/run_job.R against sample-job-ensemble-{2,3}.json exits 0; result.json has ensemble=true, per_algorithm and misclassification_matrix with N entries; calibration_summary.csv has algorithm column; misclass_matrix_<algo>.csv files present. Sign-off block filled."
    why_human: "The Windows worker-CLI smoke tests require SSH access to the calib-win01 Azure VM and the real vacalibration/Stan runtime. Cannot be run autonomously."
---

# Phase 4: Ensemble Mode Verification Report

**Phase Goal:** Add ensemble calibration on top of the working single-algorithm path. Multi-file upload across 2-3 algorithms, vacalibration(..., ensemble=TRUE), and a result view that shows overall ensemble CSMF as the primary panel with per-algorithm breakdown.
**Verified:** 2026-05-14T18:30:00Z
**Status:** human_needed
**Re-verification:** No — initial verification

---

## Goal Achievement

### Observable Truths (ROADMAP Success Criteria)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| SC-1 | Two-algorithm and three-algorithm ensemble runs complete end-to-end | ? UNCERTAIN | Code path fully implemented and unit-tested with synthetic fixtures. Live vacalibration(ensemble=TRUE) Stan call is wired (run_ensemble_calibration in calibration.R) but exercised only on calib-win01 (human-gated). Smoke checklists exist but sign-off blocks are blank. |
| SC-2 | result.json contains per-algorithm rows + an ensemble row | ✓ VERIFIED | outputs.R .build_result_object_ensemble() populates `ensemble: true`, `per_algorithm` keyed by algo, top-level CSMF from "ensemble" label slice. tests/test_ensemble_outputs.R 6/6 PASS (live run confirmed). |
| SC-3 | UI shows overall ensemble CSMF as primary chart; per-algorithm breakdown is collapsible | ✓ VERIFIED | CompareTab.tsx renders "Overall Ensemble CSMF" heading + 320px chart + EnsembleAccordionRow per algo (all collapsed by default, CSS max-height transition). ModeRadio disabled=true removed. test:renderer-schema-ensemble 12/12 PASS. |
| SC-4 | Per-algorithm misclassification matrices are accessible from the result view | ✓ VERIFIED | MatrixSubTabs.tsx renders ARIA tablist with layoutId="matrix-subtab-underline", one tab per algo; MatrixTab.tsx branches on result.ensemble to show sub-tabs; buildMatrixRows(result, activeAlgo) reads result.misclassification_matrix[algo]. |

**Score:** 3/4 truths verified (SC-1 requires human smoke gate)

---

### Deferred Items

None — no items are addressed in later milestone phases.

---

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `worker/pipeline/job_schema.R` | validate_job() ensemble branch + normalized shape | ✓ VERIFIED | Ensemble branch detected on algorithm length >= 2 OR list csv_path. Algorithm vector sorted alphabetically, csv_path names aligned 1:1. Phase 1 byte-identical. |
| `worker/pipeline/cli.R` | Two frozen_error keys: ensemble_needs_two_algos, ensemble_needs_one_file_per_algo | ✓ VERIFIED | Lines 25-26: verbatim DESIGN.md §8.2 wording confirmed. |
| `resources/samples/sample-jobs/sample-job-ensemble-2.json` | 2-algorithm fixture (eava+insilicova) | ✓ VERIFIED | python3 assertion: algorithm==["eava","insilicova"], csv_path keys aligned. |
| `resources/samples/sample-jobs/sample-job-ensemble-3.json` | 3-algorithm fixture (all three) | ✓ VERIFIED | python3 assertion: algorithm==["eava","insilicova","interva"], 3 csv_path keys. |
| `tests/test_job_schema_ensemble.R` | 8-case unit test suite | ✓ VERIFIED | Live run: OK: 8/8 tests passed. |
| `worker/pipeline/calibration.R` | run_ensemble_calibration() sibling function | ✓ VERIFIED | grep -c returns 2+; ensemble=TRUE call confirmed at line 334; run_single_algorithm_calibration untouched. |
| `worker/pipeline/ndjson.R` | Optional algorithm= field on ndjson_emit | ✓ VERIFIED | Signature: ndjson_emit(emitter, type, phase, message, algorithm = NULL). Field absent when NULL. |
| `worker/pipeline/outputs.R` | Ensemble branch in build_result_object + per-algo misclass loop + summary algorithm column | ✓ VERIFIED | grep -c 'ensemble' returns 45; .build_result_object_ensemble() exists; misclass_matrix_ loop present; write_summary_csv ensemble branch confirmed. |
| `worker/run_job.R` | Single-vs-ensemble dispatcher + per-algo CSV loop + ensemble contract guard | ✓ VERIFIED | grep run_ensemble_calibration returns 4; misclass_matrix_ in contract guard; single_mode detection via is.character + length == 1 + is.character(csv_path). |
| `tests/test_ensemble_outputs.R` | 6/6 ensemble output tests | ✓ VERIFIED | Live run: OK: 6/6 tests passed. |
| `src/shared/contracts.ts` | EnsemblePerAlgoEntry + widened JobJson + NdjsonEvent algorithm? + ResultJson.per_algorithm | ✓ VERIFIED | EnsemblePerAlgoEntry interface present. JobInput.csv_path: string | Partial<Record<Algorithm,string>>. JobParams.algorithm: Algorithm | Algorithm[]. ProgressEvent.algorithm?: Algorithm. ErrorEvent.algorithm?: Algorithm. |
| `src/main/jobs/paths.ts` | inputCsvPathForAlgo(jobId, algo) helper | ✓ VERIFIED | grep -c returns 1; exported function present. |
| `src/main/jobs/manager.ts` | createJob ensemble branch + per-algo CSV copy + mode:"ensemble" log | ✓ VERIFIED | grep csvSourcePaths returns 22; ensemble branch copies to input_<algo>.csv; mode:"ensemble" log confirmed; JOB-07: no csv_path values logged. |
| `src/main/jobs/result-reader.ts` | Dynamic file enumeration from result.files | ✓ VERIFIED | CANONICAL_FILES replaced by buildFileList(); driven by parsed.files map; misclass_ keys sorted alphabetically. |
| `tests/main/test-ensemble-manager.mjs` | 7/7 ensemble manager + result-reader tests | ✓ VERIFIED | Live run: OK: 7/7 tests passed. |
| `src/renderer/src/forms/ModeRadio.tsx` | Ensemble option enabled (disabled:true removed) | ✓ VERIFIED | grep disabled:true returns 0; "Available in a future release." absent from live values (appears only in JSDoc comment). |
| `src/renderer/src/forms/new-job-schema.ts` | FormState.csvPaths + algorithms + validateForm ensemble branch | ✓ VERIFIED | csvPaths appears 4+ times; algorithms: Algorithm[] field present; DESIGN.md §8.2 wording at lines 300 and 308. |
| `src/renderer/src/views/NewJobView.tsx` | Ensemble checkbox group + per-algo drop zones + per-zone guards | ✓ VERIFIED | type="checkbox" present; csvPaths 12 references; "Ensemble mode requires one file per algorithm." at line 631; csvSourcePaths forwarded on Run. |
| `src/renderer/src/lib/job-api.ts` | startJob widened to csvSourcePaths: string | Record<Algorithm,string> | ✓ VERIFIED | grep csvSourcePaths returns 2. |
| `tests/renderer/test-new-job-schema-ensemble.mjs` | 12/12 ensemble + regression tests | ✓ VERIFIED | Live run: OK: 12/12 tests passed. |
| `src/renderer/src/views/ResultsView.tsx` | Ensemble breadcrumb: "Ensemble · {algos} · ..." | ✓ VERIFIED | "Ensemble · " at line 213; conditional branch on result.ensemble. |
| `src/renderer/src/views/results/CompareTab.tsx` | Conditional ensemble layout + "Overall Ensemble CSMF" heading + accordion rows | ✓ VERIFIED | "Overall Ensemble CSMF" present; EnsembleAccordionRow imported and rendered (grep -c returns 3). |
| `src/renderer/src/views/results/MatrixTab.tsx` | MatrixSubTabs conditional + "Misclassification matrix — {AlgoDisplay}" heading | ✓ VERIFIED | MatrixSubTabs imported (grep -c returns 3); "Misclassification matrix — " heading present at line 141. |
| `src/renderer/src/views/results/FilesTab.tsx` | FILE_ORDER removed; iterates currentResultFiles | ✓ VERIFIED | grep FILE_ORDER returns 0; currentResultFiles: 6 references. |
| `src/renderer/src/views/ProgressView.tsx` | runningEnsembleTitle wired for ensemble MCMC phase; Array.isArray narrowing | ✓ VERIFIED | runningEnsembleTitle imported and called (2+ references); Array.isArray at lines 100 and 142; isEnsemble computed per-handler. |
| `src/renderer/src/components/EnsembleAccordionRow.tsx` | Accordion with aria-expanded, role="button", CSS transitions | ✓ VERIFIED | Created; role="button", aria-expanded, ChevronRight, useReducedMotion, CSS max-height all present. |
| `src/renderer/src/components/MatrixSubTabs.tsx` | Sub-tabs with role="tablist", layoutId="matrix-subtab-underline", ArrowLeft/Right | ✓ VERIFIED | Created; role="tablist", role="tab", aria-selected, matrix-subtab-underline layoutId, ArrowLeft/ArrowRight handlers all present. |
| `src/renderer/src/components/LogContainer.tsx` | [ALGORITHM] prefix on progress events with algorithm field | ✓ VERIFIED | event.algorithm check at line 71; ALGO_DISPLAY[event.algorithm].toUpperCase() prefix at line 72; CANCEL_LITERAL anchor preserved. |
| `src/renderer/src/lib/results-transform.ts` | buildPerAlgoCompareRows exported + guards | ✓ VERIFIED | Function exists; guard "requires result.ensemble === true" present; per_algorithm[algo] guard present. |
| `src/renderer/src/lib/title.ts` | runningEnsembleTitle exported | ✓ VERIFIED | Function present returning "VA-Calibration Desktop — Running ensemble (iter N / total)". |
| `tests/renderer/test-ensemble-results-transform.mjs` | 6/6 per-algo transform tests | ✓ VERIFIED | Live run: OK: 6/6 tests passed. |
| `scripts/smoke/phase-04-ensemble-macos.md` | 8-test macOS e2e checklist | ✓ VERIFIED (authored) | 8 test headings confirmed; verbatim §8.2 guard messages present; "Running ensemble (iter" present; sign-off block present. NOT YET RUN by operator. |
| `scripts/smoke/phase-04-ensemble-calib-win01.md` | 6-test calib-win01 worker-CLI checklist | ✓ VERIFIED (authored) | 6 test headings confirmed; sample-job-ensemble-{2,3}.json referenced; sign-off block present. NOT YET RUN by operator. |

---

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| worker/pipeline/job_schema.R::validate_job | worker/pipeline/cli.R::frozen_error | ensemble_needs_two_algos / ensemble_needs_one_file_per_algo | ✓ WIRED | Both keys called in ensemble branch; lookup table has both entries with verbatim §8.2 wording. |
| worker/run_job.R | worker/pipeline/calibration.R::run_ensemble_calibration | dispatcher branch on !single_mode | ✓ WIRED | grep returns 4 hits in run_job.R; called in else branch after single_mode detection. |
| worker/pipeline/calibration.R::run_ensemble_calibration | vacalibration::vacalibration | ensemble=TRUE in vacalib_args | ✓ WIRED | "ensemble = TRUE" confirmed at line 334. |
| worker/pipeline/outputs.R::build_result_object | result.json | ensemble=TRUE + per_algorithm + misclassification_matrix | ✓ WIRED | .build_result_object_ensemble() branch; per_algorithm populated with N entries. |
| worker/pipeline/outputs.R::write_misclass_csv | misclass_matrix_<algo>.csv | loop over names(misclassification_matrix) when length > 1 | ✓ WIRED | "misclass_matrix_" pattern confirmed; 6/6 test PASS for per-algo file output. |
| src/main/jobs/manager.ts::createJob | src/main/jobs/paths.ts::inputCsvPathForAlgo | ensemble branch loops algorithms | ✓ WIRED | inputCsvPathForAlgo: 1 in paths.ts, 3 in manager.ts; 7/7 test PASS. |
| src/main/jobs/manager.ts (IPC handler) | src/shared/contracts.ts::JobJson | csvSourcePaths: string | Record<Algorithm,string> | ✓ WIRED | csvSourcePaths referenced 22 times in manager.ts. |
| src/main/jobs/result-reader.ts | result.files map | buildFileList() iterates parsed.files | ✓ WIRED | result.files referenced 10 times in result-reader.ts; misclass_ keys sorted. |
| src/renderer/src/views/results/CompareTab.tsx | src/renderer/src/components/EnsembleAccordionRow.tsx | result.algorithm.map(algo => <EnsembleAccordionRow/>) when result.ensemble | ✓ WIRED | EnsembleAccordionRow imported; 3 references in CompareTab.tsx. |
| src/renderer/src/views/results/MatrixTab.tsx | src/renderer/src/components/MatrixSubTabs.tsx | rendered when result.ensemble === true | ✓ WIRED | MatrixSubTabs imported; 3 references in MatrixTab.tsx. |
| src/renderer/src/components/EnsembleAccordionRow.tsx | src/renderer/src/lib/results-transform.ts::buildPerAlgoCompareRows | called with result + algo | ✓ WIRED | buildPerAlgoCompareRows imported and called at line 124. |
| src/renderer/src/views/ProgressView.tsx | src/renderer/src/lib/title.ts::runningEnsembleTitle | vacalibration MCMC handler when isEnsemble | ✓ WIRED | runningEnsembleTitle called at line 151; isEnsemble=Array.isArray() at line 142. |
| src/renderer/src/components/LogContainer.tsx | [ALGORITHM] prefix | event.algorithm field on ProgressEvent (D-09) | ✓ WIRED | formatMessageWithAlgoPrefix() at line 71-74; ALGO_DISPLAY imported from algo-display.ts. |

---

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
|----------|--------------|--------|-------------------|--------|
| EnsembleAccordionRow.tsx | rows (CompareRow[]) | buildPerAlgoCompareRows(result, algo) → result.per_algorithm[algo] from store | Yes — reads from store.result populated by result-reader.ts reading result.json | ✓ FLOWING |
| CompareTab.tsx (ensemble branch) | buildCompareRows(result) | result from useAppStore; result.json populated by outputs.R .build_result_object_ensemble() | Yes — outputs.R test fixture confirms correct population | ✓ FLOWING |
| MatrixTab.tsx | buildMatrixRows(result, activeAlgo) | result.misclassification_matrix[activeAlgo] from store | Yes — per-algo matrix sliced from 3D Mmat array in outputs.R | ✓ FLOWING |
| FilesTab.tsx | currentResultFiles | useAppStore(s => s.currentResultFiles) — built by result-reader.ts::buildFileList() from result.files | Yes — 7/7 manager tests confirm canonical file order for ensemble | ✓ FLOWING |

---

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| R ensemble job schema tests | Rscript tests/test_job_schema_ensemble.R | OK: 8/8 tests passed. | ✓ PASS |
| R ensemble output construction | Rscript tests/test_ensemble_outputs.R | OK: 6/6 tests passed. | ✓ PASS |
| TS ensemble manager + result-reader | npm run test:ensemble-manager | OK: 7/7 tests passed. | ✓ PASS |
| Renderer schema ensemble validation | npm run test:renderer-schema-ensemble | OK: 12/12 tests passed. | ✓ PASS |
| Renderer results-transform ensemble | npm run test:ensemble-results-transform | OK: 6/6 tests passed. | ✓ PASS |
| TypeScript type check (entire workspace) | npx tsc --noEmit -p tsconfig.json | Exit 0 (no output) | ✓ PASS |
| Phase 2 regression — renderer schema | npm run test:renderer-schema | PASS test-new-job-schema | ✓ PASS |
| Phase 2 regression — results-transform | npm run test:results-transform | PASS test-results-transform | ✓ PASS |
| Live vacalibration(ensemble=TRUE) run | Rscript worker/run_job.R against sample-job-ensemble-{2,3}.json | Requires calib-win01 VM | ? SKIP (human gate) |

---

### Probe Execution

No probes discovered under `scripts/*/tests/probe-*.sh` for Phase 4. The verification gate for SC-1 is the human-operated smoke checklists.

---

### Requirements Coverage

| Requirement | Source Plans | Description | Status | Evidence |
|-------------|-------------|-------------|--------|----------|
| WORK-05 | 04-01, 04-02, 04-03, 04-06 | Worker runs ensemble calibration via vacalibration(..., ensemble=TRUE) for 2-3 algorithms and exposes per-algorithm + overall results | ? NEEDS HUMAN | Code path fully wired (run_ensemble_calibration, outputs.R ensemble branch, dispatcher); automated tests with synthetic fixtures: 6/6 PASS. Live Stan call requires calib-win01 smoke. |
| UI-06 | 04-03, 04-04, 04-05, 04-06 | Ensemble results view shows overall ensemble CSMF as the primary panel and a per-algorithm breakdown | ✓ SATISFIED (code-level) | CompareTab ensemble branch renders "Overall Ensemble CSMF" + EnsembleAccordionRow; MatrixTab renders MatrixSubTabs; breadcrumb shows "Ensemble · ..."; 12/12 + 6/6 renderer tests PASS. Live UI confirmation human-gated. |

---

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| — | — | — | — | No anti-patterns found. No TBD/FIXME/XXX markers in any Phase 4 modified files. No empty implementations. No hardcoded empty data flowing to rendering. |

All Phase 4 implementation files are free of debt markers. Sign-off fields in smoke checklists are intentionally blank (filled by human operator at run time per plan design).

---

### Human Verification Required

#### 1. macOS E2E Smoke — 2-algo + 3-algo ensemble end-to-end

**Test:** Run `scripts/smoke/phase-04-ensemble-macos.md` on macOS dev box with `npm run dev`. Execute Tests 1-8. Fill sign-off block.

**Expected:**
- Tests 4 + 5: 2-algo and 3-algo ensemble runs complete; result.json has ensemble=true; Compare tab shows "Overall Ensemble CSMF" + accordion rows (collapsed); Matrix tab shows sub-tabs; FilesTab shows 7/8 files with per-algo misclass CSVs in alphabetical order; breadcrumb reads "Ensemble · EAVA + InSilicoVA..."; window title shows "VA-Calibration Desktop — Running ensemble (iter N / 2000)"; log shows [EAVA] / [INSILICOVA] prefixes on cause-mapping events.
- Test 7: On-disk result.json has correct structure (ensemble=true, per_algorithm with N keys, misclassification_matrix with N keys, files map with N misclass_<algo> keys).
- All 8 tests PASS; sign-off block filled.

**Why human:** Live vacalibration(ensemble=TRUE) Stan call, actual Electron UI rendering, and file-system output cannot be verified without running the app on a physical machine.

#### 2. calib-win01 Worker-CLI Smoke — Windows ensemble pipeline

**Test:** SSH to calib-win01. Run `scripts/smoke/phase-04-ensemble-calib-win01.md`. Execute Tests 1-6 using Rscript directly against the ensemble fixtures. Fill sign-off block.

**Expected:**
- Test 2: `Rscript worker/run_job.R --job resources/samples/sample-jobs/sample-job-ensemble-2.json --out tmp/smoke-04-ens-2/` exits 0; 7 output files present; jq .ensemble returns true; jq .per_algorithm | length returns 2.
- Test 3: Same for 3-algo; 8 files; misclass_matrix_interva.csv present.
- Test 4: log.ndjson has per-algo cause-mapping events with algorithm field; zero vacalibration events with algorithm field (single MCMC bar).
- Test 5: Missing-matrix guard fires correctly (exit 1, no result.json written).
- Test 6: calibration_summary.csv has algorithm column; ensemble rows first.
- All 6 tests PASS; sign-off block filled.

**Why human:** Requires SSH access to the Azure calib-win01 VM, Windows R runtime, and the live vacalibration/Stan ensemble computation.

---

### Gaps Summary

No gaps found in the code-level implementation. All automated tests pass (8+6+7+12+6 = 39 assertions across R and JavaScript test suites). TypeScript compiles clean across the entire workspace. Phase 2 regression suites pass.

SC-1 (end-to-end ensemble runs) is marked UNCERTAIN only because the live vacalibration(ensemble=TRUE) Stan call has not been exercised on the actual hardware — this is by design (plan 04-06 is `autonomous: false`, explicitly human-gated). All code-level prerequisites for SC-1 are VERIFIED.

Status is `human_needed` because the smoke checklists (the designed verification gate for SC-1 / WORK-05 live execution) have blank sign-off blocks. Once both checklists pass, phase may be declared shipped.

---

_Verified: 2026-05-14T18:30:00Z_
_Verifier: Claude (gsd-verifier)_
