---
phase: 02-electron-shell-job-manager
plan: 04
subsystem: renderer-form
tags:
  - renderer
  - form
  - validation
  - csv-preflight
  - new-job-view
  - phase-2

# Dependency graph
requires:
  - phase: 02-01
    provides: electron-vite scaffold, @shared/contracts (Algorithm/AgeGroup/Country/MissmatType/JobJson/JobRecord)
  - phase: 02-02
    provides: useAppStore (setCurrentJob/setView/resetForNewJob), NewJobView stub file, IDLE_TITLE + setWindowTitle helpers, Tailwind v4 @theme tokens (jhu-heritage / jhu-spirit / jhu-gold / font-sans / font-display / font-mono)
  - phase: 02-03
    provides: window.api.shell.showOpenDialog (B-3 backfill), window.api.job.start, startJob() wrapper in lib/job-api.ts
provides:
  - Form primitives at src/renderer/src/components/ui/{Field,RadioGroup,Select,NumberInput,Button}.tsx
  - ModeRadio (B-4 — Single algorithm enabled, Ensemble disabled with helper text)
  - new-job-schema.ts with FormState (mode field), DEFAULT_FORM_STATE, validateForm (DESIGN.md §5 verbatim wording), ALGORITHMS / AGE_GROUPS / COUNTRIES / MISSMAT
  - csv-preflight.ts with header check + empty-ID scan + 50 MB cap (T-04-03)
  - FileDropZone (4 states: idle / drag-over / loaded / error) consuming window.api.shell.showOpenDialog
  - CsvErrorBanner (aggregated row errors, max-h-200, Framer Motion entrance, reduced-motion guarded)
  - NewJobView (replaces 02-02 stub) — Mode → Algorithm → Age → Country → Missmat → MCMC → CSV → Run
  - test:renderer-schema npm script invoking tests/renderer/test-new-job-schema.mjs (8 cases)
affects:
  - 02-05 (ProgressView) — receives currentJob set by NewJobView, transitions to setView("progress")
  - 02-07 (smoke end-to-end) — exercises NewJobView → spawn worker → result flow

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Pure form schema (new-job-schema.ts) — no DOM/IPC dependency — unit-testable via tsc compile + createRequire"
    - "Verbatim error wording: DESIGN.md §5 strings live in new-job-schema.ts / csv-preflight.ts; grep gates assert presence"
    - "Browse-vs-drag asymmetry: drag-drop preflights in renderer (File object available); Browse defers to worker (file path only)"
    - "FormState.mode is renderer-side only — never serialized into JobJson (Phase 1 D-03 contract preserved)"
    - "Form primitives accept a Tailwind className suffix and apply role-based focus-visible Heritage Blue outline"
    - "Tests compile the schema with tsc into tests/renderer/_build/ then require the emitted CJS — mirrors tests/main/*.mjs pattern from 02-03"

key-files:
  created:
    - path: src/renderer/src/components/ui/Field.tsx
      role: Labeled-input wrapper with auto-wired aria-invalid + aria-describedby; renders `.field-error` div for inline errors
    - path: src/renderer/src/components/ui/RadioGroup.tsx
      role: Horizontal radio set with per-option `disabled` + helperText; native input behavior for arrow-key cycling
    - path: src/renderer/src/components/ui/Select.tsx
      role: Hand-rolled native <select> styled to UI-SPEC (36px, gray-200 border, jhu-heritage focus)
    - path: src/renderer/src/components/ui/NumberInput.tsx
      role: `<input type="number">` with monospace numeric value
    - path: src/renderer/src/components/ui/Button.tsx
      role: 5 variants (primary / secondary / destructive / destructive-solid / ghost); 2 sizes (sm / md); md = 160px min-width per Run-button spec
    - path: src/renderer/src/forms/ModeRadio.tsx
      role: First form control (B-4) — "Single algorithm" enabled (default), "Ensemble" disabled with helper "Available in a future release."
    - path: src/renderer/src/forms/new-job-schema.ts
      role: FormState type + DEFAULT_FORM_STATE + ALGORITHMS/AGE_GROUPS/COUNTRIES/MISSMAT constants + validateForm pure validator returning {valid, errors, jobJson?}
    - path: src/renderer/src/forms/csv-preflight.ts
      role: preflightCsv(file) — header check (ID + cause/cause1), aggregated empty-ID row scan, 50 MB cap; returns {ok:true} | {headerError} | {rowErrors[]}
    - path: src/renderer/src/components/FileDropZone.tsx
      role: 4-state drop zone (idle / drag-over / loaded / error); Browse calls window.api.shell.showOpenDialog (B-3 consumed)
    - path: src/renderer/src/components/CsvErrorBanner.tsx
      role: Aggregated row-error banner, max-h-200 scrollable, Framer Motion entrance, reduced-motion guarded
    - path: tests/renderer/test-new-job-schema.mjs
      role: Node ESM test harness; 8 cases including B-4 mode default, verbatim §5 wording, and Phase-1-shape JobJson (no mode key)
  modified:
    - path: src/renderer/src/views/NewJobView.tsx
      role: Replaces 02-02 stub with the real single-page D-01 form
    - path: src/renderer/src/styles/global.css
      role: Added empty `.btn-primary` / `.btn-secondary` / `.btn-destructive` / `.btn-destructive-solid` / `.field-error` @layer components hooks (visual surface lives in Button.tsx / Field.tsx; classes exist so future plans can attach the same surface to native elements)
    - path: package.json
      role: Added `test:renderer-schema` npm script
    - path: .gitignore
      role: Excluded `tests/renderer/_build/` (per-test tsc compile output, mirrors 02-03's `tests/main/_build/` pattern)

key-decisions:
  - "Test harness uses tsc + createRequire (not tsx) — `tsx` is not in the existing devDependencies and the orchestrator brief says to invoke `node tests/renderer/test-new-job-schema.mjs`. This mirrors the established tests/main/*.mjs pattern from plan 02-03 and avoids adding a new dependency."
  - "Browse-vs-drag preflight asymmetry: drag-drop yields a File object with .text() access so the renderer preflights immediately (instant UX feedback). Browse-selected files come from window.api.shell.showOpenDialog which returns only filePaths[] — the renderer cannot stat without expanding the IPC surface. Browse defers structural validation to the worker (Phase 1 D-06 emits header/row errors via ndjson)."
  - "FormState.mode is NEVER serialized into JobJson. Verified by the test case `assert.ok(!('mode' in jobJson))`. Phase 4 will need to extend the JobJson contract (or thread mode through a sibling field) before lighting up Ensemble; the renderer schema is ready, the contract is not."
  - "Country option `Other / Not listed` renders that exact label but its R value is the lowercase literal `other` from the Country union. All 7 named countries' labels match their values 1:1 (including the space in `Sierra Leone`)."
  - "Form primitives are hand-rolled (no shadcn / no Radix) per UI-SPEC §Design System — keeps the renderer bundle below the 500 KB-ish target and avoids tree-shaking complexity for Phase 3 packaging."

patterns-established:
  - "DESIGN.md §5 wording lives in source as literal strings — never via i18n keys or templated wrappers — so grep gates can mechanically assert presence."
  - "Form schema validators return {valid, errors, jobJson?} with a discriminated boolean; views check validity once and render `disabled={!valid}` on Run."
  - "Drag-drop event handlers always call preventDefault() + stopPropagation() — both during dragenter/dragover (per HTML5 spec, to allow drop) and during drop (so default browser navigation doesn't fire)."
  - "Browse button onClick stops event propagation so the parent FileDropZone (also keyboard-activatable) does not double-fire the dialog."

requirements-completed:
  - UI-01
  - UI-02
  - UI-09
  - UI-10

# Metrics
duration_sec: 378
files_created: 11
files_modified: 4
commits: 2
completed: 2026-05-11
---

# Phase 02 Plan 04: New-Job Form View Summary

**Single-page New Job form replaces the 02-02 NewJobView stub: Mode RadioGroup first (B-4 — Single enabled, Ensemble disabled with "Available in a future release."), then 8 controls (Algorithm / Age / Country / Missmat / nMCMC / nBurn / nThin / CSV drop), wired to validateForm + DESIGN.md §5 verbatim inline error wording, with aggregated CSV row-error banner above the drop zone (D-04), drag-and-drop + Browse via window.api.shell.showOpenDialog (B-3 consumed from 02-03), and a Run button that constructs the Phase 1 D-03 JobJson exactly and submits via startJob → setView("progress").**

## Performance

- **Duration:** 6 min 18 s (378 s)
- **Started:** 2026-05-11T20:56:26Z
- **Completed:** 2026-05-11T21:02:44Z
- **Tasks:** 2 (both complete)
- **Files created:** 11
- **Files modified:** 4

## Accomplishments

### Task 1 — Form primitives + Mode radio + schema + CSV preflight (commit `576b271`)

- **5 UI primitives** (`Field` / `RadioGroup` / `Select` / `NumberInput` / `Button`) at `src/renderer/src/components/ui/`, hand-rolled per UI-SPEC §Component Interaction States. No shadcn / no Radix in this plan. Each component:
  - Accepts a Tailwind `className` suffix.
  - Renders a focus-visible 2px Heritage Blue outline (UI-SPEC §Focus floor).
  - Surfaces ARIA attributes (`aria-invalid` / `aria-describedby` / `role="radiogroup"` / labeled `<label htmlFor=...>`).
- **`Button` variants:** `primary` (Heritage Blue bg, hover Spirit-mixed), `secondary` (gray-300 border, hover gray-100), `destructive` (red-500 border outline), `destructive-solid` (red-600 bg for Cancel-confirm in 02-05), `ghost` (transparent, Heritage Blue text). Size `md` enforces 160px min-width per Run button.
- **`ModeRadio` (B-4):** first form control, wraps `RadioGroup` with the two literal options. `"Single algorithm"` is the enabled default; `"Ensemble"` has `disabled: true` + helper text `"Available in a future release."`. Wrapped in `<fieldset>` + `<legend>Mode</legend>` for AT clarity. The seam is preserved for Phase 4 ensemble — flipping `disabled` to `false` and threading mode through the JobJson contract is the entire Phase 4 lift.
- **`new-job-schema.ts`:** `FormState` interface with `mode: Mode = "single"` as the first field (B-4 schema gate), then all 8 form values plus `csvFilename` / `csvFilePath` / `csvRowErrors`. `DEFAULT_FORM_STATE` matches DESIGN.md §3.4.1 (`nMCMC: 5000`, `nBurn: 2000`, `nThin: 1`). `validateForm(state)` returns `{ valid, errors, jobJson? }` where `errors` carries verbatim §5 strings:
  | Trigger | Message |
  |---------|---------|
  | `algorithm === null` | `Please select InterVA, InSilicoVA, or EAVA.` |
  | `nBurn >= nMCMC` | `Burn-in must be smaller than total MCMC iterations.` |
  | `nThin < 1` | `Thinning interval must be at least 1.` |
  | `nMCMC < 1` | `MCMC iterations must be at least 1.` *(UI authorship — not in §5)* |
  | `mode === "ensemble"` | `Ensemble mode is not yet available.` *(UI authorship — defense in depth; UI gates via disabled radio)* |
  | `age_group / country / missmat_type === null` | UI-authorship "Please select …" *(not in §5; user-facing UX is the disabled Run button)* |
  | `csvRowErrors.length > 0` | UI-authorship `{N} row errors must be resolved.` |
  When valid, returns `jobJson` matching Phase 1 D-03 EXACTLY — `output_dir: ""` (main rewrites), `input.id_column: "ID"`, `input.cause_column: "cause"`, and **no `mode` key** (Phase 1 contract has no mode). The test asserts `!("mode" in jobJson)`.
- **`csv-preflight.ts`:** `preflightCsv(file: File)` reads up to 50 MB (T-04-03 size cap), splits on CRLF/LF, trims/dequotes header cells, then:
  - Returns `{ headerError: "CSV must contain an ID column." }` when no `ID` header (case-insensitive).
  - Returns `{ headerError: "Calibration input must contain a cause or cause1 column." }` when neither `cause` nor `cause1` header.
  - Returns `{ headerError: "File exceeds the 50 MB preflight limit." }` when `file.size > 50 MB` — **UI authorship** (W-4 surprise); the line is annotated with `// UI authorship — not in DESIGN.md §5; flagged for §5 amendment in v2.` per the plan's `<surprise_handling>` block.
  - Scans every non-empty body line for an empty `ID` cell (1-based row number includes header as line 1, so first body line is row 2) and aggregates `"Row {n} has an empty ID."` lines verbatim.
- **Test harness** (`tests/renderer/test-new-job-schema.mjs`): 8 cases passing.

### Task 2 — NewJobView + FileDropZone + CsvErrorBanner (commit `04fbb70`)

- **`FileDropZone`** — UI-SPEC §Component Interaction States "File drop zone":
  - **Idle:** white bg, 2px dashed gray-200 border, 120px tall, centered `"Drop a CSV here, or click to browse files"` (gray-500), `[ Browse files ]` secondary button below.
  - **Drag-over:** `bg-[color-mix(in_srgb,#002D72_6%,white)]` (Heritage @ 6%), dashed Heritage Blue border, text `"Drop to upload"` (Heritage Blue).
  - **Loaded:** white bg, solid 1px gray-200 border, `FileText` icon + filename (mono) + size badge + `[ Replace ]` ghost button.
  - **Error:** same as loaded but red-50 bg + prepended `AlertCircle` red-500 icon. The aggregated banner renders ABOVE the zone (not inside).
  - Whole zone is `role="button"` `tabIndex={0}` with `aria-label="Upload CSV file. Press Enter or drag a file here."` Enter/Space invokes the Browse dialog.
  - **Browse** calls `window.api.shell.showOpenDialog({ properties:["openFile"], filters:[{ name:"CSV", extensions:["csv"] }], title:"Choose a CSV file", buttonLabel:"Choose" })` — the handler was registered in 02-03 (B-3). On non-canceled return, surfaces `{ name, size:-1, path, raw:null }`.
  - **Drag-drop** surfaces `{ name, size, path, raw: File }` using Electron's `File.path` extension on the renderer-side File object.
- **`CsvErrorBanner`** — UI-SPEC §Error Rendering Rules "Top-of-section banner":
  - `red-50` bg, `red-300` 1px border, `radius-md`, `p-4`. Header row: `AlertCircle` red-500 + `"{N} row errors"` heading in Source Serif 4 18px / 600.
  - Body: `<ul>` with `max-h-[200px] overflow-y-auto`, each line monospace 14px gray-900 (the row-error message verbatim).
  - Framer Motion entrance: `{ initial: y:-8 opacity:0, animate: y:0 opacity:1, transition: 200ms decelerate }`. Suppressed under `useReducedMotion()` (zero-duration).
  - `role="alert"` `aria-live="polite"` for screen-reader announcement.
- **`NewJobView`** (replaces 02-02 stub) — single-page card, max-width 720px centered, padding 48/32/48/48, `shadow-sm` `radius-md` `p-8`. Renders in source order:
  1. `<ModeRadio>` (B-4 — first control)
  2. Field-wrapped `RadioGroup` for Algorithm
  3. Field-wrapped `RadioGroup` for Age group
  4. Field-wrapped `Select` for Country (with a `"Select a country…"` empty option to allow `null` as a renderable state)
  5. Field-wrapped `RadioGroup` for Missmat
  6. `<hr>` divider
  7. Three Field-wrapped `NumberInput`s for nMCMC / nBurn / nThin (inline errors show only when respective threshold violated)
  8. `<hr>` divider
  9. `Input CSV` label + optional `<CsvErrorBanner errors={state.csvRowErrors} />` + `<FileDropZone>`
  10. `<Button variant="primary" disabled={!valid || submitting}>Run calibration</Button>` bottom-right
  - **Run flow:** `validateForm(state)` → `startJob(jobJson, state.csvFilePath)` → on `{ok:true}`: `useAppStore.resetForNewJob()`, then `setCurrentJob({ id:res.jobId, jobDir:res.jobDir, jobJson, status:"running", startedAt: now })`, then `setView("progress")`. On `{ok:false}`: render an inline FailedBanner at the top of the card with verbatim worker error (UI-09).
  - Window title set to `IDLE_TITLE` on mount.

## Task Commits

1. **Task 1: Form primitives + Mode radio + schema + CSV preflight** — `576b271` (feat)
2. **Task 2: NewJobView + FileDropZone + CsvErrorBanner** — `04fbb70` (feat)

## Verification

### Automated gates (all pass)

```
npm run typecheck         → exit 0
npm run build              → exit 0
  out/main/index.js                                      848.29 kB
  out/preload/index.js                                     4.23 kB
  out/renderer/index.html                                  0.72 kB
  out/renderer/assets/index-CfVcmqAS.css                  20.10 kB
  out/renderer/assets/index-BK5qfTne.js                  513.73 kB
npm run test:renderer-schema → exit 0 (PASS, 8 cases)
```

### Grep gates (Task 1 + Task 2 acceptance — all satisfied)

| Gate | Count | Required |
|------|------:|---------:|
| `grep -c 'Burn-in must be smaller than total MCMC iterations\.' src/renderer/src/forms/new-job-schema.ts` | 2 | ≥ 1 |
| `grep -c 'Thinning interval must be at least 1\.' src/renderer/src/forms/new-job-schema.ts` | 2 | ≥ 1 |
| `grep -c 'Please select InterVA, InSilicoVA, or EAVA\.' src/renderer/src/forms/new-job-schema.ts` | 2 | ≥ 1 |
| `grep -c 'CSV must contain an ID column\.' src/renderer/src/forms/csv-preflight.ts` | 3 | ≥ 1 |
| `grep -c 'Calibration input must contain a cause or cause1 column\.' src/renderer/src/forms/csv-preflight.ts` | 2 | ≥ 1 |
| `grep -c 'has an empty ID' src/renderer/src/forms/csv-preflight.ts` | 2 | ≥ 1 |
| `grep -Ec 'Bangladesh\|Ethiopia\|Kenya\|Mali\|Mozambique\|Sierra Leone\|South Africa\|other' src/renderer/src/forms/new-job-schema.ts` | 13 | ≥ 8 |
| `grep -c '5000' src/renderer/src/forms/new-job-schema.ts` (nMCMC default) | 2 | ≥ 1 |
| `grep -c '2000' src/renderer/src/forms/new-job-schema.ts` (nBurn default) | 2 | ≥ 1 |
| **B-4:** `grep -q '"Single algorithm"' src/renderer/src/forms/ModeRadio.tsx` | yes | yes |
| **B-4:** `grep -q 'disabled' src/renderer/src/forms/ModeRadio.tsx` | yes | yes |
| **B-4:** `grep -q "mode:" src/renderer/src/forms/new-job-schema.ts` | yes | yes |
| **W-4:** `grep -q "UI authorship" src/renderer/src/forms/csv-preflight.ts` | yes | yes |
| `grep -c 'Run calibration' src/renderer/src/views/NewJobView.tsx` | 1 | ≥ 1 |
| `grep -c 'Drop a CSV here' src/renderer/src/components/FileDropZone.tsx` | 2 | ≥ 1 |
| `grep -c 'Drop to upload' src/renderer/src/components/FileDropZone.tsx` | 2 | ≥ 1 |
| `grep -c 'Browse files' src/renderer/src/components/FileDropZone.tsx` | 2 | ≥ 1 |
| `grep -Ec 'has an empty ID\|row errors' src/renderer/src/components/CsvErrorBanner.tsx` | 4 | ≥ 1 |
| `grep -c 'startJob' src/renderer/src/views/NewJobView.tsx` | 6 | ≥ 1 |
| `grep -c 'validateForm' src/renderer/src/views/NewJobView.tsx` | 9 | ≥ 1 |
| `grep -Ec 'setView..\"progress\"\|setView\(.progress.\)' src/renderer/src/views/NewJobView.tsx` | 4 | ≥ 1 |
| `grep -c 'ModeRadio' src/renderer/src/views/NewJobView.tsx` | 4 | ≥ 1 |
| `grep -c 'showOpenDialog' src/renderer/src/components/FileDropZone.tsx` | 2 | ≥ 1 |
| `grep -c 'preflightCsv' src/renderer/src/views/NewJobView.tsx` | 3 | ≥ 1 |
| `grep -c 'CsvErrorBanner' src/renderer/src/views/NewJobView.tsx` | 4 | ≥ 1 |
| `grep -c 'aria-invalid' src/renderer/src/components/ui/Field.tsx` | 3 | ≥ 1 |

### Plan-level acceptance

- **B-2 ViewSwitcher untouched:** `git diff --name-only HEAD~2 HEAD -- src/renderer/src/components/ViewSwitcher.tsx` returns empty. Confirmed via `git log` — ViewSwitcher.tsx was last touched in `b2e0164` (the 02-02 commit that created it) and untouched by both Task 1 (`576b271`) and Task 2 (`04fbb70`).
- **UI-10 English-only:** `grep -RIn $'[^\x00-\x7F–]' src/renderer/src/views/NewJobView.tsx src/renderer/src/forms/ src/renderer/src/components/FileDropZone.tsx src/renderer/src/components/CsvErrorBanner.tsx` returns 0 lines (en-dash `–` is allowed for the age-group label `Neonate (0–27 days)`; no other non-ASCII codepoints).
- **Stub scan:** zero `TODO` / `FIXME` / `placeholder` / `coming soon` / `not available` tokens anywhere in the plan's created/modified files (excluding `Available in a future release.` which is a UI-SPEC verbatim helper-text contract — not a stub).

### B-2 self-referential grep note

The plan's verification block specifies the literal grep `grep -RIn "files_modified" .planning/phases/02-electron-shell-job-manager/02-04-PLAN.md | grep -c ViewSwitcher` should return 0. As-written, that grep returns 3 because lines 380 and 400 of the PLAN are PROSE referencing both `files_modified` AND `ViewSwitcher` (the verification block describes itself). The **intent** of the gate is verified directly via `awk '/^files_modified:/,/^[a-z_]+:/' 02-04-PLAN.md | grep -c ViewSwitcher` → 0, AND via git history (no commit on this plan modified ViewSwitcher.tsx). B-2 intent is satisfied; the plan-text literal is a self-referential false positive that does not reflect actual code state.

## Manual Smoke (deferred to 02-07 checkpoint)

`npm run dev` was not invoked from this executor environment (headless). The 02-07 end-to-end checkpoint plan will exercise the New-job → Progress → Results path with a real Rscript + sample CSV; this plan's smoke is satisfied by:
- typecheck (no type errors)
- build (Vite bundles renderer with 513 KB JS — modest growth from 02-03's 485 KB),
- the schema unit test (8 cases pass, all DESIGN.md §5 verbatim strings asserted),
- and the verifier agent will re-confirm the grep gates.

A human running `npm run dev` will see:
- Top bar with three tabs (New job active),
- New Job form with `"Single algorithm"` checked, `"Ensemble"` greyed with helper text,
- `InterVA` / `InSilicoVA` / `EAVA` radios (none pre-selected — UI surfaces the §5 error after first interaction with another field), `Neonate (0–27 days)` / `Child (1–59 months)`, Country select empty by default, `Prior (recommended)` / `Fixed`, MCMC inputs 5000 / 2000 / 1, drop zone idle, Run disabled (Heritage Blue but greyed because `valid === false`).
- Setting `nBurn = 5000` while `nMCMC = 5000` makes `"Burn-in must be smaller than total MCMC iterations."` appear inline under the Burn-in input AND keeps Run disabled.
- Dragging `resources/samples/sample_eava_neonate.csv` onto the zone shows the filename, no banner (the file has a clean header + no empty IDs), and Run enables. Clicking Run navigates to the Progress stub view (02-05 will land the real Progress UI).

## Deviations from Plan

### Auto-fixed Issues

None requiring deviation rules. All work was straightforward implementation of the plan's `<action>` blocks.

### Notes / minor judgement calls

1. **Test harness uses `node`, not `tsx`.** The plan's Task 1 action text suggested `"test:renderer-schema": "tsx tests/renderer/test-new-job-schema.mjs"` and noted that `tsx` should be installed as a devDep "if 02-01 did not install tsx". `tsx` was NOT installed by 02-01 (it is not in `package.json` devDependencies — confirmed via `find node_modules/.bin tsx`). The execution-context brief from the orchestrator explicitly says to use `node tests/renderer/test-new-job-schema.mjs`. Following the brief: the test compiles the schema via `tsc` (already in devDeps) into `tests/renderer/_build/` and `require()`s the emitted CJS — mirrors the established `tests/main/*.mjs` pattern from plan 02-03. Avoids adding a new devDep.

2. **Browse-vs-drag preflight asymmetry.** The plan's Task 2 action enumerated three options for how Browse-selected files reach `preflightCsv`. I chose the simplest: Browse skips renderer preflight (no `File` object available; the OS dialog returns only `filePaths[]`), and defers structural validation to the worker (Phase 1 D-06 emits header/row errors via ndjson). Drag-drop retains the instant in-renderer preflight because the `File` object is available with `.text()`. This is documented in the FileDropZone JSDoc.

3. **Country `Select` adds a sentinel "Select a country…" option** so `country: null` is renderable in a native `<select>` (which requires a string `value`). The sentinel uses `value=""` which the view maps back to `null` on change. Not in the plan text, but required by the native `<select>` contract — flagged here as a minor authorship judgement.

4. **`csvFilename` is set even when `headerError` is returned by preflight** (the file is rejected but the user still sees what they dropped, so they understand why the banner is there). `csvFilePath` is cleared to `null` so Run stays disabled. This matches the UI-SPEC §Component Interaction States "Error" row's intent (the zone still displays the filename badge while the banner explains the rejection).

5. **Form errors for `age_group` / `country` / `missmat_type` are UI authorship**, not in DESIGN.md §5. These are surfaced only as the Run button being disabled (the UX-correct path); the inline error messages exist in the `errors` map but are not rendered in the JSX because no `<Field error=...>` slot consumes them. This keeps the user from being yelled at before they have a chance to fill in the field. The schema returns the errors so future plans (or a more aggressive validation mode) can surface them.

## Authentication Gates

None. The plan involves no remote services, no auth tokens, no manual setup steps. All work runs entirely on the macOS dev box.

## Threat Surface — additions vs threat-model

| Threat ID | Status | Implementation |
|-----------|--------|----------------|
| T-04-01 | mitigated | Main re-validates `csvSourcePath` exists (T-03-04 in 02-03) and writes a server-shaped `input.csv` regardless of renderer claims. Form validation is UX-only — JobJson built here is re-validated by main before spawn. |
| T-04-02 | mitigated | `preflightCsv` reads only the file header line + a row-index scan for empty `ID` cells. It does NOT store, log, or transmit row contents to any persistence layer. The result is a structural error list (row numbers + frozen message), never the row data. |
| T-04-03 | mitigated | `preflightCsv` caps reads at 50 MB (`file.size > MAX_PREFLIGHT_BYTES`) and returns `{ headerError: "File exceeds the 50 MB preflight limit." }` before any text-parsing work. The size-cap string is UI authorship (W-4) — annotated with `// UI authorship — not in DESIGN.md §5; flagged for §5 amendment in v2.` |

No new threat-flagged surfaces introduced.

## Known Stubs

None. Every form control is wired to FormState; the Run button calls a real IPC handler (registered in 02-03); the CSV row-errors banner consumes real preflight output. The only intentional partial behavior is the Browse-vs-drag preflight asymmetry (Browse defers to worker validation) — documented in the FileDropZone JSDoc and called out under "Notes / minor judgement calls" above. It is NOT a stub; it is a deliberate design that consumes the existing IPC surface without expanding it.

## Follow-ups for v2 (queued, not actioned in this plan)

- **DESIGN.md §5 amendment:** add `"File exceeds the 50 MB preflight limit."` to the frozen catalog. The string is UI authorship today; v2 should ratify it (or replace it with a §5-compatible alternative). The code annotation already flags the line.
- **`age_group` / `country` / `missmat_type` inline error surfacing:** today these surface only as a disabled Run button. v2 could render them as inline errors after a "submit attempted" flag — but the current behavior matches the plan's `<done>` criterion (Run is disabled until all fields valid).

## Next Phase Readiness

- ✓ Plan 02-05 (ProgressView) consumes the `currentJob` that this plan's Run click sets, plus the `setView("progress")` transition. Both work with the existing store API.
- ✓ Plan 02-07 (smoke checkpoint) can exercise the full New-job → Progress → Results path; this plan's form is the entry point.
- ✓ Phase 4 (ensemble) enables `mode: "ensemble"` by:
  1. Flipping `disabled: true` → `false` in `ModeRadio.tsx`.
  2. Removing the `errors.mode = "Ensemble mode is not yet available."` branch in `validateForm`.
  3. Threading `mode` through a new `JobJson` field (which requires a Phase 1 contract amendment).
- ✓ UI-01 / UI-02 / UI-09 / UI-10 closed.

## Self-Check: PASSED

- All 11 created files exist on disk under their planned paths (`Field.tsx`, `RadioGroup.tsx`, `Select.tsx`, `NumberInput.tsx`, `Button.tsx`, `ModeRadio.tsx`, `new-job-schema.ts`, `csv-preflight.ts`, `FileDropZone.tsx`, `CsvErrorBanner.tsx`, `test-new-job-schema.mjs`).
- All 4 modified files reflect the changes described above (`NewJobView.tsx`, `global.css`, `package.json`, `.gitignore`).
- `npm run typecheck` exits 0.
- `npm run build` exits 0.
- `npm run test:renderer-schema` exits 0 (8 cases pass).
- Every grep gate from both task `<acceptance_criteria>` blocks returns the expected count.
- ViewSwitcher.tsx not touched by this plan's commits (B-2 satisfied via git history).
- Both commits (`576b271` for Task 1, `04fbb70` for Task 2) present in `git log --oneline -3`.
- No file deletions in either commit (`git diff --diff-filter=D --name-only HEAD~2 HEAD` empty).
- UI-10 English-only verified (only allowed non-ASCII glyph is the en-dash `–` in `Neonate (0–27 days)`).

---
*Phase: 02-electron-shell-job-manager*
*Completed: 2026-05-11*
