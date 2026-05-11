# Phase 2: Electron Shell + Job Manager - Context

**Gathered:** 2026-05-11
**Status:** Ready for planning

<domain>
## Phase Boundary

Build the Electron + React + TypeScript desktop app on the macOS dev box that wraps the Phase 1 R worker behind a wizard-free UI. Scope:

- A **New-job view** form (single-page, all fields visible) that captures mode + algorithm + age group + country + missmat type + MCMC params + one CSV file, then validates and constructs the job-JSON contract from D-03.
- A **Job manager** in the Electron main process that creates a unique job directory under the user data dir, copies the CSV in, writes `job.json`, spawns `Rscript worker/run_job.R --job ... --out ...` as a main-process child (never the renderer), parses ndjson stdout into typed events, and pushes them to the renderer.
- A **Progress view** that renders streaming ndjson events as a phase strip on top + scrolling log below, with a determinate MCMC progress bar, a Cancel button (with confirmation), and a terminal "View Results" hand-off when the worker emits `done` and `result.json` exists.
- A **Results view** that loads `result.json` + `calibration_summary.csv` + `misclass_matrix.csv` + `calibration_plot.pdf` metadata and shows: uncalibrated vs calibrated CSMF (bar chart + table with 95% CIs), the misclassification matrix (table + PDF access), and export controls (CSV / PDF / full job zip).
- All user-facing error messages are presented verbatim from the frozen DESIGN.md §5 catalog (UI-09); the UI never paraphrases.
- All UI text is English only (UI-10).

This phase runs entirely on macOS dev. It invokes `Rscript` from the developer's locally-installed R (auto-detected on PATH with an env-var override) — the bundled Windows runtime, NSIS installer, and offline Stan `.rds` bundling are **Phase 3** scope. Ensemble multi-file upload (UI-06, WORK-05) is **Phase 4**. Job history (JOB-06) is **Phase 5**.

The phase is proven done when an EAVA sample CSV → job form → spawned Rscript → streaming progress → cancellable run → result.json read-back → CSMF chart + matrix + PDF access all work end-to-end on macOS dev, and the UI blocks all DESIGN.md §8.2 invalid states before submission.

</domain>

<decisions>
## Implementation Decisions

### New-job form layout
- **D-01:** Single-page form (all fields visible, logical grouping: Algorithm/Age/Country block → MCMC block → File picker → Run). No stepped wizard, no collapsible Advanced section. Rationale: fast for power users on a 6-field surface; researchers will run many jobs in a session and want to see all choices at once.
- **D-02:** Invalid states are prevented by **disabling the Run button** until all required fields are valid, with **inline error messages under each invalid field**. Inline messages use the **frozen DESIGN.md §5 wording verbatim** (e.g., "Burn-in must be smaller than total MCMC iterations." under the `nBurn` field). No "validate on submit" banner pattern; no greying-out of downstream sections. The UI surfaces blockers as the user edits.
- **D-03:** CSV file input = a **drag-and-drop zone + a "Browse…" fallback button** in the File section. Once a file is added: show filename + size + a "Replace" affordance. No inline CSV preview in Phase 2 (would require reading the file in renderer or asking main; defer to a future polish phase if needed).
- **D-04:** When `validate_csv_input()` in the R worker (or the renderer's pre-flight validator) returns aggregated row-level errors, surface them as a **red banner above the File picker with a scrollable list** of every aggregated message verbatim (e.g., "Row 47 has an empty ID.", "Row 102 has an empty ID.", …). Run becomes disabled until a new file is added. No modal, no separate review screen — user stays on the form. Matches DESIGN.md §3.3.2 / §5 aggregation contract.

### Progress view UX
- **D-05:** Layout = **phase strip on top + scrolling log below**. The strip shows the six phases (data-prep → cause-mapping → stan-compile-or-load → vacalibration/MCMC → post-processing → done) with icons for pending / active / complete / failed. The log shows every parsed ndjson event with a timestamp prefix, auto-scrolled to the bottom while running, with a "Pause auto-scroll" affordance if the user scrolls up. Combines glanceable status with full detail.
- **D-06:** MCMC phase rendering = **determinate progress bar + iteration counter ("iter 2500 / 5000") + elapsed timer**. **No ETA estimate** — Stan's per-iter cost isn't uniform across warmup vs sampling, so a linear ETA would mislead. The bar fills as the worker emits each every-500-iter `progress` event per D-05 in Phase 1.
- **D-07:** On the terminal `done` event: stay on the progress view, mark all phases checked, show a **green "Calibration complete" banner with a primary "View Results" button**. User decides when to navigate. Does NOT auto-navigate. Does NOT use a split-view layout. Lets the user inspect the log one last time before moving on.
- **D-08:** Cancel UX = **confirmation modal → SIGTERM → Cancelled state**. Click Cancel → modal "Cancel this calibration? The R worker will be stopped and partial results discarded." → on confirm, main sends SIGTERM with a brief grace period and SIGKILL fallback → view marks the run cancelled, the log gets a final "⚠ Cancelled by user" line (rendered client-side; not from the worker), and a "Start new job" primary action returns to the New-job form. The job directory is **preserved** on disk for diagnostics (Phase 5 history can surface cancelled runs later).

### Claude's Discretion
The user selected only two gray areas for deep discussion (Form layout + Progress view UX) and trusted Claude's default judgement on the rest. The decisions below are Claude's chosen defaults for the implementation areas that were not deep-dived. The user can override any of these by editing this CONTEXT.md before `/gsd-plan-phase 2`, or by raising them during plan review.

- **D-09 (build tooling):** Use **electron-vite** (the modern Electron + React + TypeScript scaffold, with Vite-powered HMR for the renderer and esbuild for main/preload). Two TypeScript projects (`main/` + `renderer/`) sharing a `shared/` types package. Package.json scripts: `dev` (electron-vite serve), `build`, `preview`. Phase 3 will replace `dev` with `electron-builder --win` for NSIS packaging.
- **D-10 (process model + IPC):** Renderer → main commands via `ipcRenderer.invoke('job:start' | 'job:cancel' | 'job:result')` handled by `ipcMain.handle`. Main → renderer streaming via `webContents.send('job:progress', {jobId, event})`, with the renderer subscribing on `ipcRenderer.on`. Every event is keyed by `jobId` so the renderer ignores events from a previous run after Cancel. The R child is owned solely by the main process — the renderer never touches `child_process`. (Implements JOB-02, JOB-03.)
- **D-11 (renderer state):** Use **Zustand** for the global store (current job + current results + progress events buffer). Avoids Redux boilerplate; small surface; persists nothing across reloads in Phase 2 (history is Phase 5). Form state lives in component-local `useState` (no need for the Zustand store inside the form itself).
- **D-12 (TypeScript contracts):** Hand-written TS interfaces in `shared/contracts.ts` matching the **frozen** Phase 1 shapes — `JobJson`, `NdjsonEvent` (discriminated union on `type`: `progress | done | error`), `ResultJson` (matching DESIGN.md §3.7 + the D-03/D-04 normalization from Phase 1). **No runtime schema validation** of the worker's `result.json` in Phase 2 — the contract is closed and the worker writes a fixed shape; if a field is missing it's a bug to fix at the worker, not a UI fallback. (Implements JOB-03, JOB-05.)
- **D-13 (CSV file handling):** The Electron main process **copies the user's selected CSV into the job directory** under a fixed name (e.g., `input.csv`), then writes the in-job path into `job.json` before spawning the worker. The user's original file is never touched after the copy. This keeps a run self-contained on disk for replay/diagnostics, regardless of where the source CSV lived. (Implements JOB-01.)
- **D-14 (mac dev `Rscript` resolution):** Main process resolves `Rscript` from `process.env.VACAL_RSCRIPT` if set, otherwise from `PATH` (Homebrew `/opt/homebrew/bin/Rscript` or `/usr/local/bin/Rscript`). If not found, the app surfaces a blocking startup error with install instructions. Not exposed in the UI for Phase 2 — Phase 3's installer uses the bundled `Rscript.exe` and a Settings view (v2) is where this becomes user-visible.
- **D-15 (logging + privacy):** Worker's `log.ndjson` is the source of truth for diagnostics (JOB-07 already enforced by the Phase 1 worker — no input rows in logs). Renderer-side logging uses **electron-log** writing to the user data dir at INFO level (lifecycle events only — spawn / cancel / done / errors), explicitly never logging the contents of any uploaded CSV. DevTools console logs are dev-only.
- **D-16 (results view layout + charts):** Tabbed layout per the DESIGN.md §3.8 sketch — tabs: **Compare** (uncalibrated-vs-calibrated CSMF bar chart + table with 95% CIs) | **Matrix** (misclassification matrix table + PDF access) | **Files** (links to all six job-directory artifacts + Export menu). Charting library: **Recharts** for the CSMF bar chart with error bars (95% CI). Rationale: pure-React, declarative, mature error-bar support, no D3 wiring needed.
- **D-17 (PDF + export flow):** `calibration_plot.pdf` access = an **"Open PDF" button that uses `shell.openPath()` to open the file in the OS's default viewer** (Preview on macOS, Edge/Reader on Windows). No embedded `pdfjs`/`react-pdf` viewer in Phase 2 — keeps bundle size and complexity down; users get the platform-native viewer. UI-07 export = a **single "Export" button with a dropdown menu** (Export CSV / Export PDF / Export full job zip). The zip is created in main using **archiver** and saved via `dialog.showSaveDialog`.
- **D-18 (cancel signal on macOS):** Main uses `child.kill('SIGTERM')` first; if the process hasn't exited within ~3 seconds, send `SIGKILL`. (Phase 3 will translate this to Windows `taskkill /T /F` semantics in the equivalent code path.)
- **D-19 (window / shell chrome):** Single primary window. Top-level navigation = three views (New job / Progress / Results) with a simple tab bar or stacked-card flow. No menubar customization beyond the Electron defaults for Phase 2 (a custom application menu is polish for v2). Window size: ~1024×768 default, resizable, min 800×600.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Source of truth
- `DESIGN.md` (repo root) — authoritative design contract. Specific sections this phase depends on:
  - §2 (technical architecture: Electron + React + R sidecar, IPC via JSON file + ndjson)
  - §3.3 (CSV format + validation rules — UI must understand the aggregated-error contract)
  - §3.4.1 (UI parameter table: algorithm casing, age groups, 8 country values, MCMC defaults)
  - §3.6 (worker process model + progress event JSON shape — UI parses this)
  - §3.7 (output contract — what the Results view reads back)
  - §3.8 (Result Display Module — ASCII mock that informs D-16)
  - §5 (error message catalog — FROZEN, UI passes through verbatim)
  - §6 (local data + privacy — JOB-07 logging constraint)
  - §7 (module responsibilities — Desktop Shell / Renderer UI / Job Manager / Result Reader)
  - §8 (UI design: main views, invalid state prevention §8.2, startup flow §8.3)
  - §9 (test strategy — end-to-end on sample CSVs)
  - §10 (key risks — MCMC frozen-app risk addressed by D-05/D-06)

### Project planning
- `.planning/PROJECT.md` — project scope, constraints, key decisions
- `.planning/REQUIREMENTS.md` — v1 requirements; this phase covers JOB-01..05, JOB-07, UI-01..05, UI-07, UI-09, UI-10
- `.planning/ROADMAP.md` §"Phase 2" — goal, requirements, success criteria, out-of-scope

### Phase 1 hand-off (frozen contracts)
- `.planning/phases/01-r-worker-cli-on-windows/01-CONTEXT.md` — Phase 1 decisions; in particular **D-03** (nested job.json shape that Phase 2 constructs), **D-04** (lowercase algorithm normalization), **D-05/D-06** (ndjson cadence + Stan compile-vs-load events), **D-07** (smoke + regression scope), **D-10** (exit codes 0/1; structured errors via result.json/log.ndjson)
- `worker/run_job.R` — entry point Phase 2 spawns
- `worker/pipeline/*.R` — pipeline helpers (read-only from Phase 2's perspective; do not modify)
- `resources/samples/sample-jobs/*.json` — reference job.json files (canonical example of the contract)

### Charting + libraries
- Recharts — https://recharts.org/ (bar chart with `ErrorBar` for 95% CIs)
- electron-vite — https://electron-vite.org/ (build tooling per D-09)
- Zustand — https://github.com/pmndrs/zustand (renderer state per D-11)
- archiver — https://github.com/archiverjs/node-archiver (job-zip export per D-17)
- electron-log — https://github.com/megahertz/electron-log (renderer diagnostics per D-15)

### Sample data (test fixtures, already in repo)
- `resources/samples/sample_eava_neonate.csv`
- `resources/samples/sample_insilicova_neonate.csv`
- `resources/samples/sample_interva_neonate.csv`

### Infrastructure (not used in Phase 2 directly, but referenced for Phase 3 hand-off)
- `AUTOMATION.md` (repo root) — SSH automation patterns for `calib-win01`
- DESIGN.md §11 — Windows VM + build automation

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- **Phase 1 R worker** (`worker/run_job.R` + `worker/pipeline/*.R`): complete, smoke- and regression-tested on `calib-win01`. Phase 2 treats this as a closed sub-process — spawn it, parse its stdout, read its output files. Do not modify worker code; if the contract needs to bend, raise it as a Phase 1 deviation and re-plan.
- **Sample job.json files** (`resources/samples/sample-jobs/*.json`): canonical examples of the D-03 nested shape. The Electron form constructs this exact structure.
- **Sample CSVs** (`resources/samples/`): three EAVA/InSilicoVA/InterVA neonate files (1190 records each). Phase 2 uses them as integration-test inputs and as the "Load sample" data sources during dev (the in-app "Load sample" UI itself is **UI-08, Phase 3** — Phase 2 dev just uses them by browsing manually).

### Established Patterns (from project)
- **Frozen error wording** (DESIGN.md §5): all user-facing error text is byte-for-byte from the catalog. The UI consumes contract text verbatim; no paraphrasing, no helpful additions. This is enforced for both worker-emitted errors (read from `log.ndjson` or `result.json`) and UI-side validation messages (e.g., the inline `nBurn < nMCMC` message under the field).
- **No silent fallback** (WORK-11 / DESIGN.md §5): if the user picks a combination the worker rejects (no matrix for that algorithm × age × country), the UI surfaces the exact parameter triple in the error banner. It never auto-substitutes a different value.
- **ndjson over stdout** (DESIGN.md §3.6.1): main process parses line-by-line. Buffer partial lines across reads (a single read may not end on a newline). Tag each parsed event with the current `jobId` before forwarding to renderer.
- **English only** (UI-10 / DESIGN.md §8.3): no `i18n` framework, no language switcher, all strings inlined in TSX. Hard rule.

### Integration Points
- **Job directory layout** — Phase 2's job manager creates `<userData>/jobs/<job-id>/` and passes its absolute path via `--out`. After the run, the directory contains the six DESIGN.md §3.7 contract files plus the copied `input.csv` (per D-13). Phase 5 (job history) will list these directories.
- **`job.json` round-trip** — Phase 2 writes the request `job.json` from the form. The Phase 1 worker echoes the parsed/normalized `job.json` back into the same path (D-03 last sentence). The Results view should read the *worker-echoed* version, not the original, because lowercase algorithm normalization (D-04) happens worker-side.
- **`result.json` is the Results view's data source** — load it on entering the Results view (or when transitioning from Progress → Results), parse against the TS `ResultJson` interface from `shared/contracts.ts`. For Phase 2's single-algorithm runs, `ensemble: false`, `algorithm` is a length-1 array, and `per_algorithm: null` — the Compare and Matrix tabs use the top-level `calibrated_csmf` / `misclassification_matrix` keys.
- **Cancel + partial state** — when the user cancels, no `result.json` is written. The Results view must handle the "cancelled, no results" state by rendering the cancelled banner and a "Start new job" CTA — not by trying to load `result.json` and failing silently.
- **macOS-only dev** — `process.platform === 'darwin'` only for Phase 2. Anywhere we branch on platform (e.g., signal vs taskkill), keep the Windows branch present but unexercised; Phase 3 will run those paths.

</code_context>

<specifics>
## Specific Ideas

- The progress view's **phase strip** should map ndjson `phase` values directly: `data-prep`, `cause-mapping`, `stan-compile` OR `stan-load` (first run vs subsequent), `vacalibration` (MCMC), `post-processing`, `done`. The strip is a fixed 6-step UI; if the worker emits an unknown phase, log it and keep the previous active step highlighted — never crash the view. (Aligns with DESIGN.md §3.6.2 phases plus the Phase 1 D-06 "stan-load" event.)
- The **MCMC progress bar** computes `pct = sampling_iter / nMCMC` where `sampling_iter` is parsed out of the worker's "Sampling: 2500 / 5000" message format (D-05). Don't parse free-form text — if the worker upgrades to structured fields (e.g., `iter`, `total_iter` on the event), prefer those. Phase 2's parser should accept both: extract from a structured field first, fall back to a regex on `message`.
- The **inline form error wording** must match DESIGN.md §5 exactly. Examples that map directly:
  - `nBurn >= nMCMC` → "Burn-in must be smaller than total MCMC iterations."
  - `nThin < 1` → "Thinning interval must be at least 1."
  - Missing algorithm selection in single mode → not in §5 directly; use UI-02 style "Please select InterVA, InSilicoVA, or EAVA." (which IS the §5 wording for "Unsupported algorithm").
- The **CSV error banner** lists row-by-row errors aggregated by the worker (DESIGN.md §5 "Row {n} has an empty ID." pattern). The banner must not truncate the list visually; a scrollable region with a max-height (~200px) and a count badge ("12 row errors") is the right shape.
- **Window title** while a job is running: `VA-Calibration Desktop — Running EAVA (iter 2500 / 5000)`. Updates on every MCMC progress event. (Small touch but signals progress when the app is backgrounded.)

</specifics>

<deferred>
## Deferred Ideas

These came up during analysis but belong in other phases or v2. Don't lose them, don't act on them now.

- **First-launch sample-CSV loader** (UI-08) → **Phase 3** (Windows Installer). Phase 2 doesn't ship a wizard or "Load EAVA sample" buttons — devs use Browse to pick from `resources/samples/`.
- **Ensemble multi-file upload + ensemble result view** (UI-06, WORK-05) → **Phase 4**. The New-job form's "Mode" selector exists in Phase 2 but Single is the only enabled option (or Ensemble is hidden) — TBD during planning. Form schema should be designed so the Ensemble fields slot in without restructuring.
- **Job history view** (JOB-06) → **Phase 5**. Phase 2 keeps a `currentJob` in memory only; no list view, no reopen, no delete actions.
- **Settings view** (SET-01..03) → **v2**. The R runtime status display, package version readout, retention path picker, and diagnostic export all live there.
- **Code-signed installer** (DIST-01) → **v2**.
- **Embedded PDF viewer** (pdfjs / react-pdf) → not planned. Phase 2 uses `shell.openPath()`; revisit only if user feedback demands inline viewing.
- **ETA estimate on MCMC progress bar** → explicitly rejected (D-06). Don't add later without revisiting the misleading-estimate concern.
- **Auto-navigate to Results on `done`** → explicitly rejected (D-07). The "View Results" button is intentional.
- **Custom application menu / keyboard shortcuts** → polish; defer to v2 unless trivial.
- **CSV preview after drop** (showing first 5 rows pre-Run) → defer; not in UI-01 scope.
- **Persist the in-progress job across an app restart** → out of scope; Phase 2 holds job state in memory only.

</deferred>

---

*Phase: 2-electron-shell-job-manager*
*Context gathered: 2026-05-11*
