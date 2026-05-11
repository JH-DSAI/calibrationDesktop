# Phase 2: Electron Shell + Job Manager - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-05-11
**Phase:** 2-electron-shell-job-manager
**Areas discussed:** New-job form layout, Progress view UX

---

## Gray Area Selection

| Option | Description | Selected |
|--------|-------------|----------|
| New-job form layout | Stepped wizard vs single-page form; how UI-02 invariants surface | ✓ |
| Progress view UX | Phase strip vs structured per-phase vs plain log; how MCMC cadence renders | ✓ |
| Results view layout & charts | Tabbed (DESIGN.md §3.8) vs single scroll; chart library choice | |
| PDF + export flow | Embedded PDF viewer vs OS-open; export menu vs three buttons | |

**Notes:** User selected the two visible-UX areas for deep discussion; trusted Claude's defaults for Results view layout and PDF/export flow. Those defaults are recorded in CONTEXT.md as D-16, D-17.

---

## New-job form layout

### Q1 — How should the New-job form be structured?

| Option | Description | Selected |
|--------|-------------|----------|
| Single-page form (Recommended) | All fields visible on one screen with logical grouping (Algorithm/Age/Country → MCMC → File → Run). Fast for power users; easy to see all choices at once. Good fit for the 6-field surface area. | ✓ |
| Stepped wizard | Each section is its own step. More guided for first-time users; matches DESIGN.md §8.3 "first-launch wizard" framing but adds clicks for repeat use. | |
| Hybrid: collapsible sections | Single page, but Advanced (MCMC, missmat_type) collapsed by default; basic fields always visible. | |

**User's choice:** Single-page form
**Notes:** Captured as D-01.

### Q2 — How should UI-02 invalid states (e.g., nBurn ≥ nMCMC, age group not selected) be enforced?

| Option | Description | Selected |
|--------|-------------|----------|
| Disabled Run + inline messages (Recommended) | Run button disabled until all required fields are valid; inline messages under each invalid field using frozen DESIGN.md §5 wording. Immediate feedback as user edits. | ✓ |
| Run always enabled, validate on submit | Click Run anytime; errors appear in a single banner at top listing all problems. Simpler render, slower feedback. | |
| Disable downstream fields until upstream valid | E.g., MCMC params section greyed-out until algorithm + age + country selected. Strongest "unreachable invalid states" but heavier. | |

**User's choice:** Disabled Run + inline messages
**Notes:** Captured as D-02. Inline message wording is byte-for-byte from DESIGN.md §5.

### Q3 — How should the CSV file be added to the job?

| Option | Description | Selected |
|--------|-------------|----------|
| Drag-and-drop zone + Browse button (Recommended) | Large drop zone with "Browse…" fallback. After add: filename + size + Replace affordance. Standard desktop pattern. | ✓ |
| Browse button only | Single "Choose CSV…" button opens native file dialog. Simpler, no drag layer. | |
| Drop zone with inline CSV preview | Drop zone PLUS preview of first ~5 rows. More feedback but requires reading the file in renderer. | |

**User's choice:** Drag-and-drop zone + Browse button
**Notes:** Captured as D-03. Inline CSV preview is deferred (not blocking UI-01).

### Q4 — When the CSV validator returns aggregated row-level errors, how should they be surfaced?

| Option | Description | Selected |
|--------|-------------|----------|
| Banner above File picker with scrollable list (Recommended) | Red banner above the File section listing every aggregated error verbatim ("Row 47 has an empty ID.", …) in a scrollable region. Run disabled until new file added. | ✓ |
| Separate full-screen "Fix errors" view | Dedicated review screen with "Back to form" button. More room for long lists but adds a navigation step. | |
| Modal dialog with error list | Pops up on top of the form. Dismissing returns to the form. Familiar but can feel like a wall when long. | |

**User's choice:** Banner above File picker with scrollable list
**Notes:** Captured as D-04. Aggregation is enforced both in the worker (Phase 1 D-04, frozen) and in the form's pre-flight; the banner is the single point of presentation.

---

## Progress view UX

### Q1 — How should the live progress be presented while the worker runs?

| Option | Description | Selected |
|--------|-------------|----------|
| Phase strip + scrolling log (Recommended) | Top: horizontal strip of six phases with current highlighted, completed checked. Below: scrolling terminal-style log of every ndjson event with timestamps. Combines glanceable status with full detail. | ✓ |
| Structured per-phase view only | Each phase is its own row with spinner/check/X and latest message inside. Cleaner but loses chronological flow if events arrive out of phase order. | |
| Plain scrolling log only | Just a terminal-style stream. Minimal UI, maximum transparency. Familiar to R/CLI users but less glanceable for researchers. | |

**User's choice:** Phase strip + scrolling log
**Notes:** Captured as D-05. Phase strip maps to the six DESIGN.md §3.6.2 phases (plus the stan-load variant from Phase 1 D-06).

### Q2 — How should the MCMC phase render?

| Option | Description | Selected |
|--------|-------------|----------|
| Progress bar + iteration counter + elapsed time (Recommended) | Determinate progress bar (iter/total) + "iter 2500 / 5000" counter + elapsed timer. No ETA. | ✓ |
| Progress bar + counter + estimated remaining | Same as above but compute a linear ETA. Friendlier feeling but can swing because Stan's per-iter cost isn't uniform across warmup vs sampling. | |
| Counter + spinner only (no bar) | Just "Sampling: 2500 / 5000" and a spinner. Honest but less glanceable. | |

**User's choice:** Progress bar + iteration counter + elapsed time
**Notes:** Captured as D-06. ETA explicitly rejected to avoid misleading users.

### Q3 — How should the transition to Results happen on the terminal `done` event?

| Option | Description | Selected |
|--------|-------------|----------|
| "View Results" button + success banner (Recommended) | Stay on progress view, mark all phases checked, show green "Calibration complete" banner with primary "View Results" button. User decides when to leave. | ✓ |
| Auto-navigate to Results immediately | App jumps to Results view on `done`. Fewer clicks. | |
| Split view: Results panel slides in next to progress log | Progress log shrinks to sidebar, Results renders to the right. Heavier layout. | |

**User's choice:** "View Results" button + success banner
**Notes:** Captured as D-07.

### Q4 — Cancel UX and cancelled-state behavior

| Option | Description | Selected |
|--------|-------------|----------|
| Confirm modal → SIGTERM → 'Cancelled' state with 'Start new job' (Recommended) | Click Cancel → modal "Cancel this calibration? The R worker will be stopped and partial results discarded." → on confirm, SIGTERM (grace + SIGKILL fallback) → "⚠ Cancelled by user" in log → "Start new job" CTA. Job dir preserved. | ✓ |
| Single-click cancel (no confirm) | Immediate terminate. Faster but easy to mis-click during a long MCMC run. | |
| Inline confirm: Cancel button morphs to "Confirm cancel?" | First click changes the button; second click within ~5s terminates. No modal interruption but still safe. | |

**User's choice:** Confirm modal → SIGTERM → "Cancelled" state with "Start new job"
**Notes:** Captured as D-08. Job directory preserved on disk for diagnostics; Phase 5 can later list cancelled runs.

---

## Claude's Discretion

The user opted to skip discussion for Results view layout & charts and PDF + export flow, and to accept Claude's defaults for everything not surfaced as a gray area. Claude's defaults are recorded in CONTEXT.md as:

- D-09: Build tooling = electron-vite (Electron + Vite + React + TS scaffold)
- D-10: IPC = `ipcRenderer.invoke` for commands + `webContents.send` for streaming, keyed by `jobId`
- D-11: Renderer state = Zustand (small store; form uses local state)
- D-12: TypeScript contracts = hand-written interfaces in `shared/contracts.ts`; no runtime schema validation
- D-13: CSV file handling = main copies user CSV into job dir as `input.csv`; worker reads from there
- D-14: macOS `Rscript` resolution = env var override → PATH auto-detect; blocking startup error if not found
- D-15: Logging = electron-log INFO-level lifecycle events to user data dir; never logs CSV contents
- D-16: Results view = tabbed (Compare / Matrix / Files) per DESIGN.md §3.8; charts via Recharts with `ErrorBar`
- D-17: PDF access = `shell.openPath()` (OS viewer); export = single dropdown menu using `archiver` + save dialog
- D-18: Cancel signal = SIGTERM → 3s grace → SIGKILL (macOS path; Windows equivalent slotted for Phase 3)
- D-19: Single primary window, ~1024×768, top-level three views (New job / Progress / Results); Electron default menu

---

## Deferred Ideas

(All recorded in CONTEXT.md `<deferred>` section.)

- First-launch sample-CSV loader (UI-08) → Phase 3
- Ensemble multi-file upload + ensemble result view (UI-06, WORK-05) → Phase 4
- Job history view (JOB-06) → Phase 5
- Settings view (SET-01..03) → v2
- Code-signed installer (DIST-01) → v2
- Embedded PDF viewer (pdfjs / react-pdf) → not planned; revisit only on user feedback
- ETA estimate on MCMC progress bar → explicitly rejected
- Auto-navigate to Results on `done` → explicitly rejected
- Custom application menu / keyboard shortcuts → v2 polish
- CSV preview after drop → not blocking UI-01
- Persist in-progress job across app restart → out of scope (Phase 2 holds job in memory)
