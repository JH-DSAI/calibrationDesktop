# Phase 4 — UI Review

**Audited:** 2026-05-14
**Baseline:** 04-UI-SPEC.md (inherits 02-UI-SPEC.md)
**Screenshots:** Not captured (no dev server detected on ports 3000, 5173, 8080 — code-only audit)

---

## Pillar Scores

| Pillar | Score | Key Finding |
|--------|-------|-------------|
| 1. Copywriting | 2/4 | Duplicate error message render for algorithm count guard; "Something went wrong" in ErrorBoundary |
| 2. Visuals | 3/4 | Checkbox design uses accent-color (browser-native tint) not the spec's custom chip visual; accordion disabled state unimplemented |
| 3. Color | 3/4 | Five hardcoded hex constants in CompareChart bypass token system; accordion left border also uses inline `#002D72` not token |
| 4. Typography | 2/4 | `text-base` (16px) in LogContainer and `text-[13px]` in ErrorScreen violate the locked 4-size scale |
| 5. Spacing | 2/4 | Compare tab ensemble layout uses `space-y-6` (24px) uniformly — spec requires 16px between chart and table, 24px between table and accordion |
| 6. Experience Design | 3/4 | FileDropZone aria-label hardcoded without algorithm name; accordion missing disabled state for null per_algorithm data |

**Overall: 15/24**

---

## Top 3 Priority Fixes

1. **Duplicate algorithm-count guard message** — When fewer than 2 algorithms are checked, the error string `"Ensemble calibration requires at least two algorithms."` renders twice: once inside the `<fieldset>` children (manual `<p>` at `NewJobView.tsx:477-483`) and again via `Field`'s own error slot (because `error={errors.algorithms}` is passed to `<Field>`). A screen-reader user hears the message twice; sighted users see it twice. Fix: remove the manual `<p>` inside the fieldset (lines 477-483) and rely solely on `Field`'s `error` prop, OR pass `hideLabel={false}` and remove `error` from `<Field>` and keep only the manual render — pick one owner.

2. **Typography scale violation — `text-base` in LogContainer** — `LogContainer.tsx:140` uses `font-display text-base font-semibold` for the "Log" section heading. `text-base` = 16px is not in the four-size contract (12 / 14 / 18 / 24px). The spec's Heading role maps to `text-lg` (18px). Fix: change `text-base` to `text-lg` at `src/renderer/src/components/LogContainer.tsx:140`.

3. **Compare tab ensemble spacing — chart-to-table gap is 24px not 16px** — The ensemble Compare tab wraps all three sections (chart, table, accordion rows) in `div.space-y-6` (`CompareTab.tsx:118`), giving 24px between every adjacent pair. The spec requires 16px (`gap-4`) between the chart section and the CSMF table, and 24px (`gap-6`) between the CSMF table and the first accordion row. Fix: replace `space-y-6` with explicit structural spacing: wrap the chart section and table section together in a `div.space-y-4` inner group, then add `mt-6` to the accordion container below.

---

## Detailed Findings

### Pillar 1: Copywriting (2/4)

**WARNING — Duplicate algorithm-count guard message**

`src/renderer/src/views/NewJobView.tsx:453` passes `error={errors.algorithms}` to `<Field>`, which renders the error string in `Field`'s own error slot (via `Field.tsx`). Simultaneously, `NewJobView.tsx:477-483` manually renders the identical `errors.algorithms` string inside the `<fieldset>` that is the `Field`'s child. The `Field` component renders: `[label] → [children (fieldset + manual p)] → [error div]`. The result is the guard message appearing at lines 479-481 (inside fieldset) AND after the fieldset (from Field's error div). Confirmed duplication from code structure.

**WARNING — Generic ErrorBoundary copy**

`src/renderer/src/components/ErrorBoundary.tsx:55-58`: renders "Something went wrong." / "Please restart the app." This copy is not in the UI-SPEC Copywriting Contract. For an academic research tool, users benefit from knowing whether the crash is in a data view or the form. The Phase 2 spec's frozen error catalog (DESIGN.md §5) does not include an ErrorBoundary catch-all — this was left as generic placeholder copy and never refined.

**PASS items:**

- Ensemble guard message verbatim: "Ensemble calibration requires at least two algorithms." at `new-job-schema.ts:299` — matches DESIGN.md §8.2 exactly.
- Per-zone guard message verbatim: "Ensemble mode requires one file per algorithm." at `NewJobView.tsx:631` — matches DESIGN.md §8.2 exactly.
- Breadcrumb format: `Ensemble · {Algo1} + {Algo2} · {AgeGroup} · {Country} · {N} records` — implemented correctly at `ResultsView.tsx:209-222`.
- Section heading: "Overall Ensemble CSMF" at `CompareTab.tsx:122` — matches spec.
- Accordion row labels: "EAVA breakdown" / "InSilicoVA breakdown" / "InterVA breakdown" — correct via `{displayName} breakdown` interpolation at `EnsembleAccordionRow.tsx:169`.
- Matrix heading: "Misclassification matrix — {AlgoDisplayName}" at `MatrixTab.tsx:145` — correct.
- Label pluralization: "Algorithms" (ensemble) vs "Algorithm" (single) — correct at `NewJobView.tsx:442/453`.
- Window title: `runningEnsembleTitle` at `title.ts` produces `VA-Calibration Desktop — Running ensemble (iter N / total)` — matches D-18.
- Log prefix format: `[EAVA] ...` at `LogContainer.tsx:71-73` — matches D-09.
- Mode labels: "Single algorithm" / "Ensemble" — correct at `ModeRadio.tsx:40-42`.
- "Input CSV" / "Input Files" section labels — correct and case-normalized via `uppercase` CSS class.

---

### Pillar 2: Visuals (3/4)

**WARNING — Checkbox visual does not match spec chip design**

`NewJobView.tsx:465-469` renders the algorithm checkbox group using `<input type="checkbox" className="h-4 w-4 accent-jhu-heritage" />`. The `accent-color` CSS property produces the browser's native checkbox with a tinted accent — typically a colored checkmark on a white square. The spec (`04-UI-SPEC.md §Algorithm field — Ensemble mode / §Component Interaction States`) requires a custom chip: Heritage Blue @ 6% alpha background (`#F2F5FA`), 1px jhu-spirit border, and a 12px Heritage Blue `Check` Lucide icon. The native `accent-color` approach does not produce this visual. The PhaseStep component (`PhaseStep.tsx:54-58`) correctly implements the custom chip style using `bg-[#F2F5FA]` + `border-[1.5px] border-jhu-spirit` + icon — the checkbox group should mirror this pattern. This is a notable visual deviation but does not break task completion.

**WARNING — Accordion disabled state absent**

The spec (`04-UI-SPEC.md §Empty / Loading States — Results view`) states that if `result.per_algorithm` data is missing for a defensive guard case, accordion rows should render as disabled: gray-100 bg, gray-400 text, `cursor: not-allowed`, `aria-disabled="true"`. The `EnsembleAccordionRow` component (CR-04 fix) catches the throw from `buildPerAlgoCompareRows` and renders an empty chart/table — but does not apply disabled visual styling or `aria-disabled`. The row remains clickable and fully styled as if functional, showing an empty chart instead of communicating the broken state to the user.

**PASS items:**

- Accordion layout: 48px header (`h-12`), white bg, gray-200 border, chevron rotates on expand via CSS — correctly implemented at `EnsembleAccordionRow.tsx:137-147/161`.
- Framer Motion sub-tab underline: `layoutId="matrix-subtab-underline"` distinct from parent `"results-tab-underline"` — correct at `MatrixSubTabs.tsx:123`.
- Visual hierarchy: 320px primary chart vs 200px sub-chart per-algo — correct at `CompareChart.tsx:44/CompareTab.tsx:125/EnsembleAccordionRow.tsx:180`.
- Accordion panel left border: 3px Heritage Blue @ 30% alpha — present at `EnsembleAccordionRow.tsx:177`.
- Campus Gold horizontal rule in FilesTab — present at `FilesTab.tsx:79`, correctly the second gold use per view.

---

### Pillar 3: Color (3/4)

**WARNING — CompareChart uses 5 hardcoded hex constants**

`src/renderer/src/components/CompareChart.tsx:46-50` declares five module-level constants:

```
const HERITAGE_BLUE = "#002D72";
const SPIRIT_BLUE = "#68ACE5";
const GRAY_400 = "#9CA3AF";
const GRAY_200 = "#E5E7EB";
const GRAY_600 = "#4B5563";
```

These bypass the `@theme` token system. Recharts accepts `fill` as a string and cannot consume CSS custom properties directly, so there is an engineering reason for this — but the values are not linked to the token definitions. A future token change (e.g., adjusting Heritage Blue for accessibility) would require updating both `global.css` and these constants. The chart fills Heritage Blue correctly per spec (quota slot 4/8) but the coupling is fragile.

**WARNING — Accordion left border uses inline hex not token**

`EnsembleAccordionRow.tsx:177`: `borderLeft: "3px solid color-mix(in srgb, #002D72 30%, white)"` uses a raw hex inline style. Should reference the token via `color-mix(in srgb, var(--color-jhu-heritage) 30%, white)` to stay synchronized with the design token.

**PASS items:**

- 60/30/10 split maintained: gray-50 app bg, white surfaces, Heritage Blue on 7 declared elements — no new accent overuse detected.
- jhu-gold: used exactly twice per view (TopBar title + FilesTab rule) — quota maintained.
- jhu-spirit: used for ErrorBar (95% CI), consistent with Phase 2 quota.
- Accent Heritage Blue usage counted: Run button, View Results, phase step circle, selected tab underline, matrix sub-tab underline, focus rings, primary Calibrated bars, CompareChart tooltip header — within the revised 7-element quota.
- No accent on decorative elements or structural chrome beyond quota.

---

### Pillar 4: Typography (2/4)

**BLOCKER — `text-base` at `LogContainer.tsx:140` violates 4-size scale**

The "Log" section heading uses `font-display text-base font-semibold`. `text-base` = 16px. The spec declares exactly four sizes: 12px (`text-xs`), 14px (`text-sm`), 18px (`text-lg`), 24px (`text-2xl`). 16px is not in the contract. Per the spec, section headings use the Heading role: `font-display text-lg font-semibold leading-snug`. Fix: `text-base` → `text-lg`.

**WARNING — `text-[13px]` at `ErrorScreen.tsx:63` violates 4-size scale**

`src/renderer/src/components/ErrorScreen.tsx:63` uses `font-mono text-[13px]` for the stack-trace display. 13px is an arbitrary value outside the declared scale. The nearest Body role size is 14px (`text-sm`). Fix: `text-[13px]` → `text-sm`.

**PASS items:**

- All other font sizes found via grep: `text-xs`, `text-sm`, `text-lg` — within the 4-size contract.
- Font weights: only `font-normal` (400) and `font-semibold` (600) found across all files — exactly the 2-weight contract.
- Font families: `font-display` (Source Serif 4) for headings, `font-sans` (Inter) for body/labels, `font-mono` for numerics — all correct.
- Monospace applied to: numeric CSMF table cells, CI ranges, log timestamps, matrix table cells — consistent with spec.
- Per-algorithm accordion table uses same font sizes as primary Compare table — correct.

---

### Pillar 5: Spacing (2/4)

**WARNING — Ensemble Compare tab: uniform `space-y-6` misses spec's mixed-gap requirement**

`CompareTab.tsx:118`: `<div className="space-y-6">` wraps three children: (1) chart panel section, (2) CSMF table section, (3) accordion div. This gives 24px between all pairs. The spec (`04-UI-SPEC.md §Compare tab — Ensemble mode layout`) specifies:

- Spacing between chart container and table: **16px** (`gap-4`)
- Spacing between table and first accordion row: **24px** (`gap-6`)

The current implementation gives 24px for both gaps. The chart-to-table gap is 8px too large — visually the chart and table appear as disconnected sections rather than a chart-with-data-table pair.

Fix: restructure to use a `div.space-y-4` inner wrapper around the chart section and table section, then separate the accordion block with `mt-6`.

**WARNING — Arbitrary `min-w-[160px]` on inline CTA button**

`ResultsView.tsx:127` uses `min-w-[160px]` on the "Start new job" button in the Cancelled state. This is an arbitrary value not in the spacing scale. Phase 2's `Button.tsx` already defines `size="md"` as `h-9 px-4 text-sm min-w-[160px]` — the same arbitrary value. The Button component encapsulates this, but the inline implementation duplicates the arbitrary value outside the component boundary.

**PASS items:**

- Accordion header: `h-12` (48px) — matches spec's 48px accordion row height exception.
- Accordion panel padding: `p-6` (24px) — matches spec `p-6`.
- Gap between accordion sub-chart and per-algo table: `space-y-4` inside `EnsembleAccordionRow.tsx:179` gives 16px — matches spec's 16px requirement.
- Sub-tab height: `h-10` (40px) in MatrixSubTabs — matches spec.
- Zone gap between per-algorithm drop zones: `gap-4` (16px) at `NewJobView.tsx:595` — matches spec.
- Gap between sections in ensemble drop zone block: `gap-2` per zone — acceptable.
- Standard spacing scale values (`p-4`, `p-6`, `p-8`, `p-12`, `gap-4`, `gap-6`) are used consistently elsewhere.

---

### Pillar 6: Experience Design (3/4)

**WARNING — FileDropZone aria-label missing algorithm name for ensemble zones**

`FileDropZone.tsx:207` has a hardcoded `aria-label="Upload CSV file. Press Enter or drag a file here."` with no configurable prop. The spec (`04-UI-SPEC.md §Per-algorithm drop zones`) requires per-zone labels:

- `"Upload EAVA CSV file. Press Enter or drag a file here."`
- `"Upload InSilicoVA CSV file. Press Enter or drag a file here."`
- `"Upload InterVA CSV file. Press Enter or drag a file here."`

When multiple zones are on screen, a screen reader user navigating by tab hears three identical "Upload CSV file" labels with no way to distinguish which algorithm each zone is for. This breaks screen-reader usability in ensemble mode.

Fix: add an optional `ariaLabel` prop to `FileDropZoneProps` and thread it through the component. In `NewJobView.tsx`, pass `ariaLabel={\`Upload ${ALGO_DISPLAY[algo]} CSV file. Press Enter or drag a file here.\`}` for each zone.

**WARNING — Accordion disabled state not implemented for defensive guard case**

As noted in Pillar 2: when `per_algorithm` data is missing (CR-04 fix catches the throw), the accordion row renders with a blank chart rather than the spec's disabled visual (gray-100 bg, gray-400 text, `cursor: not-allowed`, `aria-disabled="true"`). A researcher seeing an expanded but empty chart has no visual cue that the data is unavailable vs still loading.

**PASS items:**

- Loading states: multiple loading states implemented (`Loading results…`, `Loading files…`, `Waiting for worker output…`) — adequate coverage.
- Error boundaries: `ErrorBoundary.tsx` wraps the app; `EnsembleAccordionRow` has a try/catch to prevent render tree crashes (CR-04).
- Empty states: "No results yet. Run a calibration to see results here." / "No job in progress." — correctly implemented.
- Disabled Run button: correctly disabled until all ensemble validation passes (validated by `validateForm`).
- Accordion keyboard: Enter/Space toggle at `EnsembleAccordionRow.tsx:115-119` — correct.
- Matrix sub-tab keyboard: ArrowLeft/ArrowRight/Home/End at `MatrixSubTabs.tsx:54-78` — correct.
- Reduced-motion: chevron and accordion panel transitions use `transition: none` under `useReducedMotion()` at `EnsembleAccordionRow.tsx:143-147`. Sub-tab underline snaps position under reduced motion at `MatrixSubTabs.tsx:112-116`.
- `aria-live="polite"` on per-zone guard message — present at `NewJobView.tsx:630`.
- `aria-expanded` on accordion header — correct at `EnsembleAccordionRow.tsx:156`.
- `role="tablist"` / `role="tab"` / `aria-selected` on MatrixSubTabs — correctly implemented.
- Per-zone CSV preflight and error banner per algorithm — correctly independent per zone.

---

## Files Audited

- `src/renderer/src/forms/ModeRadio.tsx`
- `src/renderer/src/forms/new-job-schema.ts`
- `src/renderer/src/forms/csv-preflight.tsx` (referenced; not read — no Phase 4 changes)
- `src/renderer/src/views/NewJobView.tsx`
- `src/renderer/src/views/ResultsView.tsx`
- `src/renderer/src/views/ProgressView.tsx` (partial — ensemble routing confirmed)
- `src/renderer/src/views/results/CompareTab.tsx`
- `src/renderer/src/views/results/MatrixTab.tsx`
- `src/renderer/src/views/results/FilesTab.tsx`
- `src/renderer/src/components/EnsembleAccordionRow.tsx`
- `src/renderer/src/components/MatrixSubTabs.tsx`
- `src/renderer/src/components/LogContainer.tsx`
- `src/renderer/src/components/CompareChart.tsx`
- `src/renderer/src/components/FileDropZone.tsx`
- `src/renderer/src/components/ErrorBoundary.tsx` (flagged)
- `src/renderer/src/components/ErrorScreen.tsx` (flagged)
- `src/renderer/src/components/ui/Field.tsx`
- `src/renderer/src/lib/results-transform.ts`
- `src/renderer/src/lib/algo-display.ts`
- `src/renderer/src/lib/title.ts` (partial)
- `src/renderer/src/styles/global.css`
- `.planning/phases/04-ensemble-mode/04-UI-SPEC.md`
- `.planning/phases/04-ensemble-mode/04-CONTEXT.md`
- `.planning/phases/04-ensemble-mode/04-REVIEW-FIX.md`
- `.planning/phases/02-electron-shell-job-manager/02-UI-SPEC.md` (partial)
