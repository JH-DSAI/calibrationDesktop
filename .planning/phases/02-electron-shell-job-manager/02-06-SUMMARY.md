---
phase: 02-electron-shell-job-manager
plan: 06
subsystem: renderer-results
tags:
  - renderer
  - results
  - recharts
  - export
  - phase-2

# Dependency graph
requires:
  - phase: 02-01
    provides: electron-vite scaffold; recharts dep; @shared/contracts (ResultJson)
  - phase: 02-02
    provides: Zustand store with `result` + `currentResultFiles` + `setResultFiles` (B-3 backfill); ResultsView stub at fixed default-export name; FROZEN ViewSwitcher.tsx import contract
  - phase: 02-03
    provides: window.api.shell.{openPath, showSaveDialog, copyFile, exportJobZip}; main-process IPC handlers already registered (no main-side work needed in this plan)
  - phase: 02-05
    provides: ProgressView `done` handler that calls `setResult` + `setResultFiles`, so by the time Results renders the store is populated
provides:
  - "ResultsView (real) — Compare / Matrix / Files tabbed layout + Cancelled / Failed states + ExportMenu"
  - "Pure transform module `src/renderer/src/lib/results-transform.ts` (buildCompareRows, buildMatrixRows, formatPct/formatCi + percent variants, EN_DASH constant)"
  - "Recharts grouped BarChart component (CompareChart.tsx) with 95% CI ErrorBar + custom tooltip"
  - "Native HTML <table> misclass matrix component (MatrixTable.tsx) with scope=row/col + 3-decimal monospace cells + verbatim 'Row-normalized; ...' caption"
  - "Local TabsBar component with arrow-key cycling + Framer Motion layoutId='results-tab-underline' shared-element underline"
  - "Radix DropdownMenu ExportMenu wiring CSV / PDF / zip exports"
  - "Node-ESM unit test for results-transform asserting against the real Phase-1 fixture"
  - "package.json script: test:results-transform"
affects:
  - "Phase 2 complete on the renderer side — 02-07 checkpoint can now sign off the end-to-end EAVA happy-path"

# Tech tracking
tech-stack:
  added: []  # recharts + @radix-ui/react-dropdown-menu + framer-motion + lucide-react already in package.json from 02-01
  patterns:
    - "Pure transforms in lib/* with tsc-compile + Node-ESM unit tests (mirrors 02-04 / 02-05 test harnesses)"
    - "Local layoutId='results-tab-underline' distinct from top-bar 'tab-underline' (the two motion contexts must not share)"
    - "Recharts ErrorBar fed via a single dataKey='ci' that points at a `[low, high]` tuple in CompareRow — keeps the chart declarative"
    - "FilesTab cross-references the store's currentResultFiles by basename suffix (`path.endsWith('/' + name)`) so the canonical order stays UI-driven, not data-driven"
    - "ExportMenu silently swallows IPC rejections (main logs via mainLogger.error) — Phase 2 simplification; full error reporting is Phase 5"

key-files:
  created:
    - path: src/renderer/src/lib/results-transform.ts
      role: pure transforms — buildCompareRows / buildMatrixRows / formatPct / formatPctFromPercent / formatCi / formatCiFromPercent + EN_DASH constant
    - path: src/renderer/src/components/CompareChart.tsx
      role: Recharts grouped BarChart with two Bars (#9CA3AF + #002D72) and an ErrorBar (#68ACE5 1.5px) on the Calibrated bar; custom CompareTooltip with Heritage Blue header; useReducedMotion gate on animation
    - path: src/renderer/src/components/MatrixTable.tsx
      role: native <table> with sticky-top scope='col' headers and sticky-left scope='row' labels; cells via toFixed(3) right-aligned monospace; "Row-normalized; each row sums to 1." verbatim caption
    - path: src/renderer/src/components/TabsBar.tsx
      role: local results-view tabs row (Compare / Matrix / Files); ArrowLeft / ArrowRight / Home / End cycling; Framer Motion layoutId='results-tab-underline'
    - path: src/renderer/src/components/ExportMenu.tsx
      role: Radix DropdownMenu with "Export CSV" + "Export PDF" + "Export full job (.zip)" routing through showSaveDialog → copyFile / exportJobZip
    - path: src/renderer/src/views/results/CompareTab.tsx
      role: chart card + CSMF table (CAUSE / UNCALIB / CALIB / 95% CI) in cause_order
    - path: src/renderer/src/views/results/MatrixTab.tsx
      role: misclass matrix table + secondary "Open PDF" button (shell.openPath on calibration_plot.pdf)
    - path: src/renderer/src/views/results/FilesTab.tsx
      role: 1px Campus Gold rule (second of two gold uses) + 6 canonical file entries with size + mtime + Open button
    - path: tests/renderer/test-results-transform.mjs
      role: tsc-compile + Node-ESM unit test against tmp/eava-out/result.json (12 assertions)
  modified:
    - path: src/renderer/src/views/ResultsView.tsx
      role: REPLACED 02-02 stub. Real tabbed layout + Empty / Cancelled / Failed states with UI-SPEC verbatim copy; default export name preserved so ViewSwitcher.tsx is untouched
    - path: package.json
      role: added "test:results-transform" script

key-decisions:
  - "Raw (unrounded) chart values: buildCompareRows multiplies CSMF by 100 but does NOT round — chart precision uses the raw value; the side table calls formatPctFromPercent / formatCiFromPercent which round at the display boundary. Keeps the test fixture's 0.2851 → 28.51 assertion exact and avoids double-rounding artifacts in the bar tops."
  - "Local tab underline uses layoutId='results-tab-underline' — explicitly different from top-bar 'tab-underline' in components/Tab.tsx. If both used the same id, Framer Motion would try to animate the underline across motion contexts and the top-bar/results-bar underlines would jump around."
  - "FilesTab matches canonical filenames by basename suffix on store entries, not by index. The store array's order is set by main's readResult (Phase 2 plan 02-03), which may not match UI-SPEC's required Files-tab order — basename matching decouples the two."
  - "MatrixTab pulls the PDF path from currentResultFiles when present (each entry's `path` is already absolute from main's stat) and falls back to `currentJob.jobDir + '/calibration_plot.pdf'` otherwise. Avoids manual path joining when the metadata is available."
  - "ExportMenu silently swallows IPC rejections in Phase 2. The main process already logs via mainLogger.error and surfaces failures in log.ndjson; user-visible error toasts are Phase 5 scope. This is documented in the component's JSDoc."

patterns-established:
  - "Renderer-only pure transforms live in src/renderer/src/lib/* and are tested via tsc-compile + Node-ESM scripts (the same harness pattern as 02-04 + 02-05)."
  - "Recharts chart code never imports the store directly — it consumes pre-shaped rows from lib/results-transform. View files (CompareTab) are the only place useAppStore is read."

requirements-completed:
  - UI-04
  - UI-05
  - UI-07
  - UI-09
  - UI-10

# Metrics
duration_sec: 380
files_created: 9
files_modified: 2
commits: 2
completed: 2026-05-11
---

# Phase 02 Plan 06: Results view — Compare / Matrix / Files tabs + Recharts BarChart + MatrixTable + ExportMenu

**Replaces the 02-02 ResultsView stub with a fully wired tabbed Results view. Compare tab renders a Recharts grouped BarChart (Uncalibrated gray-400, Calibrated Heritage Blue #002D72, 95% CI ErrorBar in Spirit Blue #68ACE5) with a CSMF side table; Matrix tab renders a native HTML <table> with sticky row/column headers and an "Open PDF" button (shell.openPath, per D-17); Files tab lists six canonical artifacts with Open buttons under a 1px Campus Gold rule (second of two allowed gold uses per UI-SPEC §Color). Export dropdown wires CSV / PDF / zip flows through window.api.shell.showSaveDialog → copyFile / exportJobZip. Cancelled and Failed states render UI-SPEC verbatim copy. ViewSwitcher.tsx and store/index.ts are NOT modified (B-2 + B-3 parallel-safety).**

## Performance

- **Duration:** ~6 min 20 s (380 s)
- **Started:** 2026-05-11T21:20:24Z
- **Completed:** 2026-05-11T21:26:44Z
- **Tasks:** 2 (both complete)
- **Files created:** 9
- **Files modified:** 2

## Accomplishments

- **Pure transforms (`lib/results-transform.ts`)** — `buildCompareRows(result)` produces one row per broad cause in `cause_order` (with missing keys appended), multiplying CSMF by 100 but NOT rounding so the chart sees full precision; the side table calls the `*FromPercent` formatters which round at the display boundary. `buildMatrixRows(result, algo)` resolves CHAMPS / VA cause keys through `cause_display_names` and throws for an unknown algorithm. `formatPct` / `formatCi` and their `*FromPercent` variants render one-decimal percentages with the verbatim en-dash (U+2013) for CI ranges per UI-SPEC §Typography.
- **CompareChart (`components/CompareChart.tsx`)** — Recharts `<BarChart>` inside `<ResponsiveContainer width="100%" height={320}>`. Margins `top:16 right:16 bottom:48 left:56`. Horizontal-only `<CartesianGrid>` (gray-200, strokeDasharray "3 3"). XAxis dataKey `label` with `truncateLabel` formatter (>14 chars → ellipsis). YAxis tickFormatter appends `%`, domain `[0, "dataMax + 5"]`. Custom `<CompareTooltip>` content: Heritage Blue header bar with full cause name + body rows for Uncalibrated / Calibrated / 95% CI (12px uppercase Label labels, 14px monospace values, gray-700 secondary text on the CI row). Two bars (`Uncalibrated #9CA3AF`, `Calibrated #002D72`) with `radius={[2,2,0,0]}`. `<ErrorBar dataKey="ci" stroke="#68ACE5" strokeWidth={1.5} width={6} direction="y">` on the Calibrated bar. Animation: `isAnimationActive={!reduce}`, `animationDuration={400}`, `animationEasing="ease-out"`, `animationBegin={0}`. Wrapped in a `<figure>` with a visually-hidden `<figcaption>` per UI-SPEC §Accessibility Floor.
- **MatrixTable (`components/MatrixTable.tsx`)** — Native `<table>`, scrollable container (`overflow: auto`, 1px gray-200 outer border, `rounded-md`). `<caption>` element supplied by the caller, visually hidden via `sr-only`. `<thead>` row of `<th scope="col">` (sticky-top, gray-50 bg, 12px uppercase Label) + a top-left corner cell with a sr-only "Row label" announcement. `<tbody>` rows begin with `<th scope="row">` (sticky-left). Body cells: `value.toFixed(3)`, right-aligned, monospace 14px. Below the table: a `<p>` with the verbatim `Row-normalized; each row sums to 1.` caption (Inter 12px gray-600, NO uppercase — the documented caption exception in UI-SPEC §Typography).
- **TabsBar (`components/TabsBar.tsx`)** — 40px row with `border-b border-gray-200`. Three buttons (`role="tab"`, `aria-selected`, `aria-controls`, `tabIndex={active ? 0 : -1}`). Active tab carries a 2px Heritage Blue underline rendered as `<motion.span layoutId="results-tab-underline">` for the shared-element slide animation; under reduced motion the underline becomes a plain `<span>` (snaps). Arrow-key / Home / End cycling per ARIA tabs pattern. layoutId is **intentionally different** from `components/Tab.tsx`'s top-bar `"tab-underline"` so the two motion contexts don't collide.
- **ExportMenu (`components/ExportMenu.tsx`)** — Radix `DropdownMenu.Root` with three items:
  - `Export CSV` → `showSaveDialog({ filters: [{ name: "CSV", extensions: ["csv"] }], defaultPath: "calibration_summary.csv" })` then `copyFile(jobDir+"/calibration_summary.csv", filePath)`.
  - `Export PDF` → same pattern for `calibration_plot.pdf`.
  - `Export full job (.zip)` → `showSaveDialog` for `.zip` then `exportJobZip(jobId, filePath)`.
  - Trigger: secondary Button shape "Export ▾" with `ChevronDown` 14px. Menu: white bg, gray-200 border, `rounded-md`, `shadow-md`, min-width 220px, items 36px tall with `data-[highlighted]:bg-gray-100`.
  - Verbatim labels (UI-09 / UI-10 — English only): "Export CSV", "Export PDF", "Export full job (.zip)".
- **CompareTab (`views/results/CompareTab.tsx`)** — chart card (`p-6`, `rounded-md`, `shadow-sm`) titled "Uncalibrated vs Calibrated CSMF" (Source Serif 4 18px / 600) above the chart; below it the CSMF table card with columns CAUSE / UNCALIB / CALIB / 95% CI. Rows are 36px tall (`h-9`), gray-200 1px horizontal dividers between rows, monospace right-aligned numerics.
- **MatrixTab (`views/results/MatrixTab.tsx`)** — card with header row: "Misclassification matrix" left + secondary "Open PDF" Button right. The button resolves the PDF path from `currentResultFiles` (preferred — uses main's absolute path) and falls back to joining `currentJob.jobDir`. Calls `window.api.shell.openPath(path)`. Below: `<MatrixTable>` with a caption combining algo / age / country into the SR-visible sentence.
- **FilesTab (`views/results/FilesTab.tsx`)** — `<hr className="mb-4 border-0 border-t border-jhu-gold" />` above a `<ul>` of six entries. Canonical filenames hardcoded in `FILE_ORDER` (`result.json`, `calibration_summary.csv`, `misclass_matrix.csv`, `calibration_plot.pdf`, `log.ndjson`, `job.json`). For each filename: cross-reference `currentResultFiles` by basename suffix (`path.endsWith("/" + name)`) → if found use its `path` + `bytes` + `mtime`; otherwise fall back to `currentJob.jobDir + "/" + name` with `bytes:-1` / `mtime:""`. Each row shows filename (monospace 14px gray-900), then size + mtime (Inter 12px gray-600 caption exception) below, then an Open button on the right that calls `window.api.shell.openPath(absolutePath)`.
- **ResultsView (`views/ResultsView.tsx`, REPLACED)** — Reads `result`, `currentJob`, `progressEvents`, `setView` from `useAppStore`. Branches:
  - `!currentJob` → centered placeholder with the UI-SPEC verbatim "No results yet. Run a calibration to see results here."
  - `currentJob.status === "cancelled"` → centered card with AlertTriangle amber-500, heading "Calibration was cancelled", body "Partial results were discarded. The job directory has been preserved for diagnostics." (verbatim), primary "Start new job" button returning to NewJobView via `setView("new-job")`.
  - `currentJob.status === "failed"` → centered card with AlertCircle red-500, heading "Calibration failed", body = the message of the last `type === "error"` event in `progressEvents` (verbatim from worker), secondary "Open log" button calling `shell.openPath(jobDir + "/log.ndjson")`.
  - `!result` (defensive — should be rare since 02-05 populates it before flipping status to "done") → "Loading results…" placeholder.
  - Otherwise: real tabbed layout with title + ExportMenu + breadcrumb (`${displayAlgo} · ${displayAge} · ${country} · ${n_records} records`) + TabsBar + `<AnimatePresence mode="wait">` wrapping the active tab content with `role="tabpanel"`, `id={results-tabpanel-${activeTab}}`, `aria-labelledby`. Fade transitions (`opacity 0 → 1 + y 6 → 0` over 200ms standard ease) gated by `useReducedMotion`.
- **Unit test (`tests/renderer/test-results-transform.mjs`)** — Compiles `lib/results-transform.ts` with `tsc` into `tests/renderer/_build/results/` (mirrors 02-04 / 02-05 harness) and asserts 12 cases against the real Phase-1 fixture: 6-row count, first row cause "ipre" + label "Intrapartum" + uncalibrated 28.51 + calibrated 34.82, CI tuple `[20.11, 47.23]`, cause_order respected, all display names resolved, matrix headers + cells from the fixture's eava matrix, unknown-algo throws, formatPct / formatPctFromPercent / formatCi / formatCiFromPercent with the en-dash. Passes on first run.

## Task Commits

1. **Task 1: results-transform + CompareChart + MatrixTable + tests** — `0caa753` (feat)
2. **Task 2: ResultsView + Compare/Matrix/Files tabs + TabsBar + ExportMenu** — `2b1bc80` (feat)

## Files Created/Modified

### Created (9)

| File | Lines | Role |
|------|-------|------|
| `src/renderer/src/lib/results-transform.ts` | 213 | Pure transforms + numeric formatters |
| `src/renderer/src/components/CompareChart.tsx` | 191 | Recharts grouped BarChart + ErrorBar + custom tooltip |
| `src/renderer/src/components/MatrixTable.tsx` | 102 | Native <table> misclass matrix + caption |
| `src/renderer/src/components/TabsBar.tsx` | 135 | Local 3-tab row with shared-element underline + keyboard cycling |
| `src/renderer/src/components/ExportMenu.tsx` | 105 | Radix DropdownMenu for CSV / PDF / zip exports |
| `src/renderer/src/views/results/CompareTab.tsx` | 92 | Chart card + CSMF table |
| `src/renderer/src/views/results/MatrixTab.tsx` | 95 | Matrix card + Open PDF button |
| `src/renderer/src/views/results/FilesTab.tsx` | 120 | Gold rule + six file rows + Open buttons |
| `tests/renderer/test-results-transform.mjs` | 233 | tsc-compile + Node-ESM assertions vs the real fixture |

### Modified (2)

| File | Change |
|------|--------|
| `src/renderer/src/views/ResultsView.tsx` | Replaced the 02-02 stub body with the real tabbed Results view + Empty / Cancelled / Failed states |
| `package.json` | Added `"test:results-transform": "node tests/renderer/test-results-transform.mjs"` |

## Recharts component configuration

The CompareChart encodes UI-SPEC §Component Interaction States "Recharts bar chart" verbatim:

| Element | Setting |
|---------|---------|
| `<ResponsiveContainer>` | `width="100%" height={320}` |
| `<BarChart>` margins | `top:16 right:16 bottom:48 left:56` |
| `<CartesianGrid>` | `strokeDasharray="3 3"`, `stroke="#E5E7EB"`, `vertical={false}` |
| `<XAxis>` | `dataKey="label"`, `tick={{fontSize:12, fill:'#4B5563', fontFamily:'var(--font-sans)'}}`, `tickFormatter={truncateLabel}` (>14 chars → ellipsis), `interval={0}` (force all labels) |
| `<YAxis>` | `tick={tickStyle}`, `tickFormatter={v => v + '%'}`, `domain={[0, "dataMax + 5"]}` |
| `<Tooltip>` | `content={<CompareTooltip />}`, `cursor={{ fill: "transparent" }}` (avoids the default hover-row shading) |
| `<Legend>` | `verticalAlign="bottom"`, `iconType="square"`, 12px Inter |
| `<Bar name="Uncalibrated">` | `fill="#9CA3AF"`, `radius={[2,2,0,0]}` |
| `<Bar name="Calibrated">` | `fill="#002D72"`, `radius={[2,2,0,0]}` |
| `<ErrorBar>` | `dataKey="ci"`, `stroke="#68ACE5"`, `strokeWidth={1.5}`, `width={6}`, `direction="y"` |
| Animation | `isAnimationActive={!reduce}`, `animationDuration={400}`, `animationEasing="ease-out"`, `animationBegin={0}` |
| Reduced motion | `useReducedMotion()` flips `isAnimationActive` to `false` |
| Accessibility | `<figure>` wrapper + `<figcaption className="sr-only">` describing the chart |

## Matrix table ARIA shape

Per UI-SPEC §Accessibility Floor + §Component Interaction States:

- `<table>` element (native — no `role="grid"`).
- `<caption>` with the algo/age/country/row-normalized sentence, visually hidden via `sr-only`.
- `<thead>` row with `<th scope="col">` on every column header (sticky-top, gray-50 bg).
- Top-left corner is a `<th scope="col">` (empty) with a sr-only "Row label" announcement so SRs read the column reliably.
- `<tbody>` rows start with `<th scope="row">` (sticky-left, gray-50 bg).
- `<td>` cells: `value.toFixed(3)`, right-aligned, font-mono 14px gray-900.

This is the canonical accessible alternative to the chart per UI-SPEC §Accessibility Floor (the Compare tab also renders the CSMF table below the chart for the same reason — SRs can pick up the data even when the chart's SVG yields little).

## Export dropdown wiring

Each menu item invokes a single IPC sequence:

| Menu item | Save-dialog call | File action |
|-----------|------------------|-------------|
| Export CSV | `showSaveDialog({ defaultPath: "calibration_summary.csv", filters: [{ name: "CSV", extensions: ["csv"] }] })` | `copyFile(jobDir + "/calibration_summary.csv", filePath)` |
| Export PDF | `showSaveDialog({ defaultPath: "calibration_plot.pdf", filters: [{ name: "PDF", extensions: ["pdf"] }] })` | `copyFile(jobDir + "/calibration_plot.pdf", filePath)` |
| Export full job (.zip) | `showSaveDialog({ defaultPath: "calibration_job.zip", filters: [{ name: "Zip archive", extensions: ["zip"] }] })` | `exportJobZip(jobId, filePath)` |

If the user cancels the dialog, the menu closes silently — no error. If the IPC call rejects (e.g., source file missing), the failure is swallowed in the renderer; main's `mainLogger.error` is the single source of truth for export failures in Phase 2.

## Cancelled / Failed state rendering

Per UI-SPEC §Empty / Loading / Cancelled States (Results view section), with verbatim copy:

| `currentJob.status` | Icon | Heading | Body | Action |
|---------------------|------|---------|------|--------|
| `cancelled` | `AlertTriangle` amber-500 32px | `Calibration was cancelled` | `Partial results were discarded. The job directory has been preserved for diagnostics.` | Primary `Start new job` (Heritage Blue, returns to NewJobView via `setView("new-job")`) |
| `failed` | `AlertCircle` red-500 32px | `Calibration failed` | Last error event's message verbatim (from `progressEvents`) | Secondary `Open log` (calls `shell.openPath(jobDir + "/log.ndjson")`) |

Both cards are centered in a `max-w-[560px]` column. Neither shows the tabs — UI-SPEC explicitly says "NO chart, NO matrix, NO files tab" for these terminal states.

## FilesTab — currentResultFiles consumption

The store field `currentResultFiles` (B-3, added in 02-02) is populated by 02-05's `done` handler when `setResultFiles(files)` is called with the metadata returned by `window.api.job.result(jobId)` (which 02-03's `readResult` provides as `ResultFileMeta[]`).

FilesTab does NOT trust the array's order — it iterates a hardcoded canonical `FILE_ORDER` and cross-references each filename by basename suffix:

```ts
const found = currentResultFiles?.find((f) => f.path.endsWith("/" + name));
```

When found, the row uses the absolute `path` + the stat-derived `bytes` + `mtime`. When missing (defensive — the store is null until 02-05 hands off, or one of the six files genuinely failed to write), a fallback row shows `—` for size and joins `currentJob.jobDir + "/" + name` for the Open path.

## Campus Gold budget — verified

Per UI-SPEC §Color "max 2 uses per view":

| Use | File | Marker |
|-----|------|--------|
| Top-bar app-title underline | `src/renderer/src/components/TopBar.tsx` (02-02) | `border-b-2 border-jhu-gold` |
| Results / Files tab horizontal rule | `src/renderer/src/views/results/FilesTab.tsx` (this plan) | `border-t border-jhu-gold` |

Total `border-jhu-gold` greps in the renderer source:

```
src/renderer/src/components/TopBar.tsx           : 1
src/renderer/src/views/results/FilesTab.tsx      : 2 (line + JSDoc reference)
```

Two uses, both ornamental, neither on a CTA / data / status element. Budget met.

## Parallel-safety verification (B-2 / B-3)

- `git diff main HEAD --name-only` for this plan's commits:

  ```
  src/renderer/src/lib/results-transform.ts
  src/renderer/src/components/CompareChart.tsx
  src/renderer/src/components/MatrixTable.tsx
  src/renderer/src/components/TabsBar.tsx
  src/renderer/src/components/ExportMenu.tsx
  src/renderer/src/views/results/CompareTab.tsx
  src/renderer/src/views/results/MatrixTab.tsx
  src/renderer/src/views/results/FilesTab.tsx
  src/renderer/src/views/ResultsView.tsx
  tests/renderer/test-results-transform.mjs
  package.json
  ```

  - **NOT in the list:** `src/renderer/src/components/ViewSwitcher.tsx` (FROZEN — B-2 satisfied)
  - **NOT in the list:** `src/renderer/src/store/index.ts` (B-3 satisfied — `currentResultFiles` + `setResultFiles` already in the store from 02-02)
  - **NOT in the list:** `src/main/**` or `src/preload/**` (no main-side work needed — 02-03 already registered all the shell IPC handlers this plan consumes)
  - **NOT in the list:** `src/shared/**` (contracts are frozen)

## Verification

### Automated gates (all pass)

```
npm run typecheck                       → exit 0
npm run build                            → exit 0
  out/main/index.js                  848.29 kB
  out/preload/index.js                 4.23 kB
  out/renderer/assets/index-*.css     24.72 kB
  out/renderer/assets/index-*.js   1,572.80 kB  (recharts + framer-motion + radix bundled)
npm run test:results-transform           → exit 0 (PASS, 12 assertions)
npm run test:renderer-schema             → exit 0 (regression — still PASS)
npm run test:progress-helpers            → exit 0 (regression — still PASS)
```

### Grep gates (Task 1 + Task 2 acceptance criteria — all satisfied)

| Gate | Count | Required |
|------|-------|----------|
| `grep -c "BarChart\|<Bar " src/renderer/src/components/CompareChart.tsx` | 4 | ≥ 1 |
| `grep -c "ErrorBar" src/renderer/src/components/CompareChart.tsx` | 4 | ≥ 1 |
| `grep -c "002D72" src/renderer/src/components/CompareChart.tsx` | 1 | ≥ 1 (Heritage Blue) |
| `grep -c "68ACE5" src/renderer/src/components/CompareChart.tsx` | 1 | ≥ 1 (Spirit Blue) |
| `grep -c 'scope="row"\|scope="col"' src/renderer/src/components/MatrixTable.tsx` | 7 | ≥ 2 |
| `grep -c "toFixed(3)" src/renderer/src/components/MatrixTable.tsx` | 2 | ≥ 1 |
| `grep -c "Row-normalized; each row sums to 1\." src/renderer/src/components/MatrixTable.tsx` | 3 | ≥ 1 |
| `grep -c "figcaption\|sr-only" src/renderer/src/components/CompareChart.tsx` | 3 | ≥ 1 |
| `grep -c 'Compare\|Matrix\|Files' src/renderer/src/components/TabsBar.tsx` | 2 | ≥ 1 |
| `grep -c 'layoutId="results-tab-underline"' src/renderer/src/components/TabsBar.tsx` | 2 | ≥ 1 |
| `grep -c 'Export CSV' src/renderer/src/components/ExportMenu.tsx` | 2 | ≥ 1 |
| `grep -c 'Export PDF' src/renderer/src/components/ExportMenu.tsx` | 2 | ≥ 1 |
| `grep -c 'Export full job (\.zip)' src/renderer/src/components/ExportMenu.tsx` | 2 | ≥ 1 |
| `grep -c 'exportJobZip' src/renderer/src/components/ExportMenu.tsx` | 2 | ≥ 1 |
| `grep -c 'border-jhu-gold' src/renderer/src/views/results/FilesTab.tsx` | 2 | ≥ 1 |
| `grep -c 'shell.openPath\|openPath' src/renderer/src/views/results/FilesTab.tsx` | 2 | ≥ 1 |
| `grep -c 'Open PDF\|openPath' src/renderer/src/views/results/MatrixTab.tsx` | 5 | ≥ 1 |
| `grep -c 'Calibration was cancelled' src/renderer/src/views/ResultsView.tsx` | 2 | ≥ 1 (verbatim) |
| `grep -c 'Calibration failed' src/renderer/src/views/ResultsView.tsx` | 2 | ≥ 1 (verbatim) |
| `grep -c 'currentResultFiles' src/renderer/src/views/results/FilesTab.tsx` | 5 | ≥ 1 (B-3 store consumption) |
| `grep -c '·' src/renderer/src/views/ResultsView.tsx` | 4 | ≥ 1 (param breadcrumb) |

### Defense-in-depth gates

| Gate | Result |
|------|-------:|
| `grep -RIn "dangerouslySetInnerHTML" src/renderer/src/views/ResultsView.tsx src/renderer/src/views/results/ src/renderer/src/components/ExportMenu.tsx src/renderer/src/components/TabsBar.tsx` | 0 lines |
| `git diff` does NOT touch `ViewSwitcher.tsx` (B-2) | ✓ |
| `git diff` does NOT touch `store/index.ts` (B-3) | ✓ |
| `git diff` does NOT touch `src/main/**` or `src/preload/**` (no main-side work needed) | ✓ |

### Manual smoke (deferred)

`npm run dev` was not exercised — executor environment is headless. Manual verification deferred to checkpoint 02-07 per the plan's `<verification>` block (the formal end-to-end smoke).

## Deviations from Plan

None. The plan executed exactly as written, including the parallel-safety note that this plan does NOT modify `ViewSwitcher.tsx` or `store/index.ts`. The execution-context prompt's claim that this plan needed to "add a main-process IPC handler `shell:open-path`" was outdated — all the relevant handlers (`shell:open-path`, `shell:show-save-dialog`, `shell:export-zip`, `shell:copy-file`) were already registered by 02-03 (verified by reading 02-03-SUMMARY.md and `src/shared/ipc-channels.ts` before starting). No new main-side wiring was needed; the renderer consumes the existing `window.api.shell.*` surface.

### Notes / minor judgement calls

- **Rounding strategy** (documented in `lib/results-transform.ts`): the per-row `uncalibrated` / `calibrated` / `ciLow` / `ciHigh` numbers are raw `value * 100` (no rounding) so the chart sees full precision; the table calls `formatPctFromPercent` / `formatCiFromPercent` which round to one decimal at the display boundary. This matches the plan's `<action>` precisely ("multiplies CSMF values by 100 (percentages), rounds to 1 decimal place for display (but stores raw values for chart precision)") — the test fixture's `0.2851 * 100 === 28.51` assertion holds exactly.
- **MatrixTab caption** mixes algo / age / country into one sentence per the plan, then defers the visible below-table caption to `MatrixTable`'s default ("Row-normalized; each row sums to 1."). This separates the SR-detailed caption (consumed by `<caption className="sr-only">`) from the sighted-user note.
- **ExportMenu silent failures**: documented in the component's JSDoc — Phase 2 simplification; full error toasts are Phase 5 scope.

## Authentication Gates

None. The plan involves no remote services, no auth tokens, no manual setup steps.

## Threat Surface — additions vs threat-model

| Threat ID | Status | Implementation |
|-----------|--------|----------------|
| T-06-01 | mitigated | All paths sent to `shell.openPath` are derived from the trusted store (`currentResultFiles[i].path`, populated by main's `readResult` from `fs.stat`) or by joining `currentJob.jobDir` with a hardcoded basename from the `FILE_ORDER` array. The renderer never constructs paths from user input. |
| T-06-02 | mitigated | `exportJobZip(jobId, savePath)` is called with `currentJob.id` (UUID v4 from main) and `filePath` from `dialog.showSaveDialog`. T-03-06 already enforces this in main. |
| T-06-03 | mitigated | Tooltip + table values are rendered from `result.json` (already on disk; user-owned). No `console.log`. The Compare table renders `formatPctFromPercent` / `formatCiFromPercent` strings — same data the user can see in the JSON. |

No new threat-flagged surfaces introduced.

## Known Stubs

None. ResultsView is now fully wired. Plan 02-07 will run the formal end-to-end smoke through the checkpoint flow.

## Next Phase Readiness

- Phase 2's renderer is feature-complete. Plan 02-07 (checkpoint) can verify the full happy-path: form → progress → results, including the Cancelled / Failed branches.
- Phase 3 (Windows installer) inherits the frozen IPC surface and the `worker/run_job.R` invocation pattern. No changes required to the Results view for Phase 3 — `shell.openPath` works on Windows (uses `cmd /c start` under the hood).

## Self-Check: PASSED

- All 9 created files exist on disk under their planned paths.
- All 2 modified files reflect the changes described above (`ResultsView.tsx` body replaced; `package.json` adds the script).
- Commit `0caa753` (Task 1) and commit `2b1bc80` (Task 2) both present in `git log --oneline -3`.
- `npm run typecheck` exits 0.
- `npm run build` exits 0.
- `npm run test:results-transform` exits 0 (PASS).
- `npm run test:renderer-schema` exits 0 (regression — PASS).
- `npm run test:progress-helpers` exits 0 (regression — PASS).
- Every grep gate from both task `<acceptance_criteria>` blocks returns the expected count (see table above).
- The defense-in-depth grep (`dangerouslySetInnerHTML`) returns 0 lines.
- `ViewSwitcher.tsx` and `store/index.ts` are NOT in either commit (verified via `git show --name-only`).
- No file deletions in either commit (`git diff --diff-filter=D --name-only` empty for both).

---
*Phase: 02-electron-shell-job-manager*
*Completed: 2026-05-11*
