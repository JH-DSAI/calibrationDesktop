---
phase: 04-ensemble-mode
plan: "05"
subsystem: renderer-ui
tags: [ensemble, results-view, progress-view, components, transforms, tests]
dependency_graph:
  requires:
    - "04-03"   # widened contracts (Algorithm | Algorithm[], ProgressEvent.algorithm)
  provides:
    - ensemble-compare-tab
    - ensemble-matrix-tab
    - ensemble-files-tab
    - ensemble-breadcrumb
    - ensemble-accordion-row
    - matrix-sub-tabs
    - running-ensemble-title
    - log-container-algo-prefix
    - buildPerAlgoCompareRows
  affects:
    - src/renderer/src/views/ResultsView.tsx
    - src/renderer/src/views/results/CompareTab.tsx
    - src/renderer/src/views/results/MatrixTab.tsx
    - src/renderer/src/views/results/FilesTab.tsx
    - src/renderer/src/views/ProgressView.tsx
    - src/renderer/src/components/EnsembleAccordionRow.tsx
    - src/renderer/src/components/MatrixSubTabs.tsx
    - src/renderer/src/components/LogContainer.tsx
    - src/renderer/src/components/CompareChart.tsx
    - src/renderer/src/lib/results-transform.ts
    - src/renderer/src/lib/title.ts
    - src/renderer/src/lib/algo-display.ts
tech_stack:
  added:
    - lib/algo-display.ts   # shared ALGO_DISPLAY map; extracted from 4 per-file duplicates
  patterns:
    - CSS max-height + transform for accordion (no Framer Motion on collapse/chevron)
    - Framer Motion layoutId="matrix-subtab-underline" for sub-tab underline (distinct from parent)
    - buildPerAlgoCompareRows guards on ensemble + per_algorithm presence before reading
key_files:
  created:
    - src/renderer/src/components/EnsembleAccordionRow.tsx
    - src/renderer/src/components/MatrixSubTabs.tsx
    - src/renderer/src/lib/algo-display.ts
    - tests/renderer/test-ensemble-results-transform.mjs
  modified:
    - src/renderer/src/lib/results-transform.ts
    - src/renderer/src/lib/title.ts
    - src/renderer/src/views/ResultsView.tsx
    - src/renderer/src/views/ProgressView.tsx
    - src/renderer/src/views/results/CompareTab.tsx
    - src/renderer/src/views/results/MatrixTab.tsx
    - src/renderer/src/views/results/FilesTab.tsx
    - src/renderer/src/components/LogContainer.tsx
    - src/renderer/src/components/CompareChart.tsx
    - tests/renderer/test-results-transform.mjs   # contracts stub updated (Phase 2 regression fix)
    - package.json   # registered test:ensemble-results-transform script
decisions:
  - "Extracted ALGO_DISPLAY to lib/algo-display.ts rather than duplicating a 4th copy; imported in CompareTab, MatrixTab, MatrixSubTabs, LogContainer"
  - "EnsembleAccordionRow uses CSS max-height (not Framer Motion) for panel expand/collapse per UI-SPEC motion contract; chevron rotation is CSS transform only"
  - "MatrixSubTabs uses layoutId='matrix-subtab-underline' (distinct from parent 'results-tab-underline') so two animation contexts do not collide"
  - "FilesTab now iterates currentResultFiles in canonical order from store (04-03 result-reader already maintains order for both single and ensemble); FILE_ORDER hardcoded list removed"
  - "ProgressView displayAlgo narrows to first algo's display name when Array.isArray; title call-site routes to runningEnsembleTitle for ensemble, formatRunningTitle for single"
  - "Phase 2 test-results-transform.mjs contracts stub updated to include Algorithm + EnsemblePerAlgoEntry (required after results-transform.ts imported Algorithm from @shared/contracts)"
metrics:
  duration_minutes: 40
  completed: "2026-05-14T17:10:00Z"
  tasks_completed: 4
  files_changed: 15
---

# Phase 4 Plan 05: Ensemble Results View + Progress View Consumers Summary

One-liner: Ensemble Compare/Matrix/Files/breadcrumb views wired from result.json per_algorithm data, with accordion (CSS), sub-tab (Framer Motion layoutId), runningEnsembleTitle, and [ALGORITHM] log prefix.

## Tasks Completed

| Task | Commit | Files |
|------|--------|-------|
| 1: results-transform + EnsembleAccordionRow + CompareTab | 7b93074 | results-transform.ts, algo-display.ts, CompareChart.tsx, EnsembleAccordionRow.tsx, CompareTab.tsx |
| 2a: runningEnsembleTitle + ProgressView narrow + LogContainer prefix | 7f27224 | title.ts, ProgressView.tsx, LogContainer.tsx |
| 2b: MatrixSubTabs + Matrix/Files/ResultsView breadcrumb | 20daba2 | MatrixSubTabs.tsx, MatrixTab.tsx, FilesTab.tsx, ResultsView.tsx |
| 3: ensemble-results-transform test suite (6/6) | 4934501 | test-ensemble-results-transform.mjs, test-results-transform.mjs, package.json |

## New Component Contracts

### EnsembleAccordionRow

```typescript
interface EnsembleAccordionRowProps {
  algo: Algorithm;
  displayName: string;  // "EAVA" | "InSilicoVA" | "InterVA"
}
```

- ARIA: `role="button"`, `aria-expanded={open}`, `aria-controls={panelId}`
- Keyboard: Enter/Space toggle; focus-visible ring
- Animation: CSS only — `transform: rotate(90deg)` on chevron (200ms ease-out); `maxHeight: 0 ↔ 600px` (250ms ease-out)
- Reduced motion: `transition: "none"` on both
- Panel left border: `3px solid color-mix(in srgb, #002D72 30%, white)`
- Sub-chart: `<CompareChart height={200} />` + `<CsmfTable />` (extracted shared subcomponent)
- Default: all collapsed (D-04)

### MatrixSubTabs

```typescript
interface MatrixSubTabsProps {
  algos: Algorithm[];  // already alphabetical
  activeId: Algorithm;
  onChange: (id: Algorithm) => void;
}
```

- ARIA: `role="tablist"` container, `role="tab"` per button, `aria-selected`, `aria-controls=matrix-subtab-panel-{algo}`
- Animation: Framer Motion `layoutId="matrix-subtab-underline"` (distinct from parent `"results-tab-underline"`)
- Keyboard: ArrowLeft/ArrowRight cycle; Home/End jump to first/last
- Reduced motion: plain `<span>` underline (no layoutId)

## buildPerAlgoCompareRows Signature

```typescript
export function buildPerAlgoCompareRows(
  result: ResultJson,
  algo: Algorithm,
): CompareRow[]
```

Guards:
- Throws `"buildPerAlgoCompareRows requires result.ensemble === true"` if `!result.ensemble`
- Throws `"No per_algorithm entry for algorithm '${algo}' in result.json"` if `per_algorithm?.[algo]` is missing

Ordering: `result.cause_order` first; extra keys from `entry.calibrated_csmf` appended at end (same first-occurrence rule as `buildCompareRows`).

## Conditional Render Structure

**CompareTab:**
- `if (!result.ensemble)` → single branch: heading "Uncalibrated vs Calibrated CSMF" + 320px chart + table (Phase 2 byte-identical)
- Ensemble branch: "Overall Ensemble CSMF" section + 320px chart + overall table + per-algo accordion rows

**MatrixTab:**
- `if (!result.ensemble)` → single branch: "Misclassification matrix" heading + single MatrixTable (Phase 2 byte-identical)
- Ensemble branch: MatrixSubTabs + tabpanel section with "Misclassification matrix — {AlgoDisplay}" heading + MatrixTable + shared Open PDF button (D-08)

**FilesTab:**
- Iterates `currentResultFiles` from store in canonical order for both modes (FILE_ORDER const removed)

## Breadcrumb Formatter

```typescript
// Single mode (Phase 2):
`${displayAlgo(algoKey)} · ${displayAge(age)} · ${country} · ${n} records`

// Ensemble mode (D-18):
`Ensemble · ${algos.map(displayAlgo).join(" + ")} · ${displayAge(age)} · ${country} · ${n} records`
```

## Title Helper Signature + Wiring

```typescript
export function runningEnsembleTitle({ iter, total }: { iter: number; total: number }): string
// Returns: "VA-Calibration Desktop — Running ensemble (iter N / total)"
```

ProgressView wiring (vacalibration handler):
- `Array.isArray(currentJob.jobJson.params.algorithm)` → `runningEnsembleTitle({iter, total})`
- scalar algorithm → `formatRunningTitle(displayAlgo, iter, total)` (Phase 2 byte-identical)

## LogContainer Prefix Formatter

```typescript
function formatMessageWithAlgoPrefix(event: NdjsonEvent): string {
  if (event.type === "progress" && event.algorithm) {
    const upper = ALGO_DISPLAY[event.algorithm].toUpperCase();
    return "[" + upper + "] " + event.message;
  }
  return event.message;
}
```

Triggers: `event.type === "progress"` AND `event.algorithm` is set (D-09: data-prep, cause-mapping events in ensemble mode). Produces `[EAVA]`, `[INSILICOVA]`, `[INTERVA]`. No color differentiation (UI-SPEC). Single-mode events (no algorithm field) unchanged.

## 6/6 Test Snapshot

```
[PASS] Test 1: buildCompareRows regression (single-mode, cause_order, values)
[PASS] Test 2: buildPerAlgoCompareRows(eava) sources from per_algorithm.eava
[PASS] Test 3: buildPerAlgoCompareRows(insilicova) differs from eava
[PASS] Test 4: cause_order respected; extra calibrated_csmf keys appended
[PASS] Test 5: Guard throws when result.ensemble !== true
[PASS] Test 6: Guard throws for missing per_algorithm entry with algo name + 'per_algorithm'
OK: 6/6 tests passed.
```

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Phase 2 test-results-transform.mjs contracts stub broke after Algorithm import added**
- **Found during:** Task 3 (running `npm run test:results-transform` as part of regression check)
- **Issue:** `results-transform.ts` now imports `Algorithm` from `@shared/contracts`; the Phase 2 test's hand-written contracts stub only had `AgeGroup`, `MisclassMatrixEntry`, and `ResultJson` — causing `tsc` to fail with "has no exported member 'Algorithm'"
- **Fix:** Added `Algorithm` type + `EnsemblePerAlgoEntry` interface to the Phase 2 test's contracts stub; also widened `per_algorithm: null` to `null | Record<Algorithm, EnsemblePerAlgoEntry>` to match the real contract
- **Files modified:** `tests/renderer/test-results-transform.mjs`
- **Commit:** 4934501

### Notes

- The existing `ProgressView.tsx` already had the `Array.isArray` narrow for `displayAlgo` (returning `"ensemble"` literal) from a prior 04-03 wave. Task 2a replaced the literal with the first algorithm's display name and added the `runningEnsembleTitle` import + call-site wiring as planned.
- `displayAlgo` useMemo now correctly falls back to `ALGO_DISPLAY[algo[0]]` (with null guard for `noUncheckedIndexedAccess`) instead of the literal "ensemble" string — the title call-site is what uses the ensemble formatter, not the displayAlgo slot.

## Threat Flags

None — all new surfaces are within the existing trust model (renderer reads from result.json produced by the trusted worker; no new network endpoints or auth paths introduced).

## Known Stubs

None — all accordion rows, sub-tabs, breadcrumbs, log prefixes, and title formatters wire directly to the live `result.json` and `currentResultFiles` data.

## Self-Check: PASSED

Files created/exist:
- `src/renderer/src/components/EnsembleAccordionRow.tsx` — FOUND
- `src/renderer/src/components/MatrixSubTabs.tsx` — FOUND
- `src/renderer/src/lib/algo-display.ts` — FOUND
- `tests/renderer/test-ensemble-results-transform.mjs` — FOUND

Commits exist:
- 7b93074 feat(04-05): extend results-transform + EnsembleAccordionRow + ensemble CompareTab
- 7f27224 feat(04-05): wire ensemble Progress-view consumers
- 20daba2 feat(04-05): MatrixSubTabs + ensemble Matrix/Files/Results-breadcrumb
- 4934501 test(04-05): add ensemble results-transform test suite (6/6 pass)

Final checks:
- `npx tsc --noEmit -p tsconfig.json` — exits 0
- `npm run test:results-transform` — PASS
- `npm run test:ensemble-results-transform` — OK: 6/6 tests passed.
