# Phase 4: Ensemble Mode - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-05-13
**Phase:** 04-ensemble-mode
**Areas discussed:** Multi-file upload UX, Ensemble results layout, Per-algorithm matrix display, Ensemble progress event schema
**Mode:** Recommendation-first batch (user feedback: "show defaults upfront, deep-dive only if I want to override")

---

## Area selection turn

Question: "Which Phase 4 gray areas do you want to discuss? (unchecked = accept Claude's default)"

| Option | Selected |
|--------|----------|
| 1. Multi-file upload UX | ✓ |
| 2. Ensemble results layout | (not flagged — accepted default) |
| 3. Per-algorithm matrix display | ✓ |
| 4. Ensemble progress event schema | ✓ |

**User intent:** Wanted to see Claude's recommended default and rationale for each area upfront, then only override items where the default felt wrong. Three were flagged for deeper discussion; one (ensemble results layout) was accepted as recommended without further turns.

---

## 1. Multi-file upload UX

| Option | Description | Selected |
|--------|-------------|----------|
| Dynamic per-algorithm zones (Recommended) | Checking an algorithm adds a labeled `FileDropZone` for it; unchecking removes it. Reuses Phase 2's `FileDropZone` 1:1 via `.map(selectedAlgorithms)`. | ✓ |
| Always-show 3 zones (disabled state) | Three zones always visible; unticked algorithms get a grayed zone. Stable form height, but most ensemble runs use 2/3 so one zone is usually a gray placeholder. | |
| Single zone + drop multiple files | One zone accepts N files; user manually maps each file → algorithm via dropdown. Avoids filename auto-detect (which would violate WORK-11 "no silent fallback") but adds a mapping step. | |

**User's choice:** Dynamic per-algorithm zones.
**Notes:** Aligns with the form's existing reactive validation (UI-02) and the Phase 2 component model. Captured as D-01..03 in CONTEXT.md.

---

## 2. Ensemble results layout (NOT deep-dived — recommended default accepted)

**Recommended default presented:** Compare tab places the overall ensemble CSMF chart as the primary panel at the top, with collapsible "▸ EAVA breakdown / ▸ InSilicoVA breakdown / ▸ InterVA breakdown" accordions below (default collapsed). Matches DESIGN.md §3.8 ("overall ensemble CSMF as the primary result; Collapsible sub-tables for each algorithm").

**Alternatives shown for context but not selected:** Sub-tabs (Overall | EAVA | …) inside Compare; grouped-bars-per-cause single chart.

**User's choice:** Accept the recommended default without further discussion.
**Notes:** Captured as D-04..05 in CONTEXT.md.

---

## 3. Per-algorithm matrix display

| Option | Description | Selected |
|--------|-------------|----------|
| Sub-tabs inside Matrix tab (Recommended) | Matrix tab gets a second-level tab bar (EAVA \| InSilicoVA \| InterVA); one matrix shown at a time at full size. Consistent with parent-tab pattern. | ✓ |
| Dropdown selector | Single dropdown at top of Matrix tab; matrix swaps on selection. More compact but weaker affordance — users may not realize multiple matrices exist. | |
| Stacked collapsible cards | Vertically stacked cards, one per algorithm, accordion behavior. Consistent with Compare tab's accordion, but Matrix tables are tall → heavy scrolling. | |
| Side-by-side small multiples | 2-3 matrices in parallel; allows cross-algorithm comparison but cell labels truncate at small size. | |

**User's choice:** Sub-tabs inside Matrix tab.
**Notes:** Captured as D-06..08 in CONTEXT.md.

---

## 4. Ensemble progress event schema

| Option | Description | Selected |
|--------|-------------|----------|
| Same 6 phases + algorithm field (Recommended) | Worker emits N `cause-mapping` events with an `algorithm` field on each; phase strip stays 6 steps. Renderer log shows "cause-mapping (eava) → cause-mapping (insilicova)…". Doesn't break WORK-09. | ✓ |
| Expand phase enum (cause-mapping-eava etc.) | Phase enum grows with per-algorithm cause-mapping values; strip becomes 6-8 steps dynamically. More explicit but breaks the frozen phase enum from Phase 1. | |
| Aggregate to single event | One `cause-mapping` event covers all algorithms; simplest schema but hides per-algorithm progress and failure attribution. | |

**User's choice:** Same 6 phases + algorithm field.
**Notes:** Captured as D-09..11 in CONTEXT.md.

---

## Claude's Discretion

The user did not surface the following gray areas during discussion. Claude chose defaults grounded in Phase 1-3 prior decisions:

- **JobJson extension shape** (D-12): widen `algorithm` and `csv_path` types instead of introducing a new top-level `ensemble: bool` flag in the JobJson. The worker branches on shape (string vs array).
- **Multi-CSV copy convention** (D-14): `<jobDir>/input_<algorithm>.csv` for ensemble; `<jobDir>/input.csv` unchanged for single mode.
- **Worker code organization** (D-15): new sibling function `run_ensemble_calibration()` next to `run_single_algorithm_calibration()`; the single-mode path is untouched.
- **Output file layout for ensemble** (D-16): per-algorithm `misclass_matrix_<algorithm>.csv` files + `calibration_summary.csv` with `algorithm` column. Aligns with DESIGN.md §3.7.
- **Window title in ensemble** (D-18): `Running ensemble (iter X / Y)`, no algorithm enumeration in the title.
- **Test scope** (D-19): 2-algo (EAVA+InSilicoVA) + 3-algo (all three) smoke on macOS dev AND `calib-win01`. Single-algo regression must still pass.
- **Stan recompile** (D-20): not required — Phase 3's bundled `.rds` files cover the ensemble case (same Stan models).
- **Ensemble sample-job fixtures** (D-13): add `sample-job-ensemble-2.json` + `sample-job-ensemble-3.json` to `resources/samples/sample-jobs/` for worker smoke tests.

## Deferred Ideas

- **Ensemble sample-load button (UI-08 extension)** — proposed as Option 5 during discussion but not selected. Deferred to v2 polished first-launch wizard (DIST-02).
- **Per-algorithm MCMC chains exposed in UI** — out of scope; ensemble is one Stan call.
- **Ensemble vs single comparison view** — defer; users can run two jobs and flip between them in Phase 5 history.
- **Configurable accordion default state** — defer until feedback shows a need; D-04 ships with all-collapsed.
- **Custom ensemble weights** — v2 if the `vacalibration` package supports it.
- **Job history view (JOB-06)** — Phase 5.
- **Settings view (SET-01..03)** — v2.
- **Code-signed installer (DIST-01)** — v2.
- **Polished first-launch wizard (DIST-02)** — v2.
- **Error-message audit (DIST-03)** — cross-cutting post-v1.
