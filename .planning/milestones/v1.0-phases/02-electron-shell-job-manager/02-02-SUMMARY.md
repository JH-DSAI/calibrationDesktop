---
phase: 02-electron-shell-job-manager
plan: 02
subsystem: electron-shell
tags: [electron, shell, zustand, electron-log, framer-motion, phase-2]
requires:
  - 02-01
provides:
  - "Zustand global store at src/renderer/src/store/index.ts (`useAppStore`, `useTabsEnabled`)"
  - "Application shell: TopBar (48px, gold rule under app title, 3 tabs) + ViewSwitcher (Framer Motion AnimatePresence)"
  - "ErrorBoundary (class component) + ErrorScreen (D-14 startup gate overlay)"
  - "Three real view files as STUBS (NewJobView, ProgressView, ResultsView) — replaced in place by 02-04/05/06"
  - "Main-process electron-log file logging at userData/logs/main.log with `redactLogInput()` helper (JOB-07)"
  - "IPC channel constants + preload bridge for shell:set-title, shell:log-error, shell:probe-rscript"
  - "Window-title format helpers at src/renderer/src/lib/title.ts (idle / running / done / cancelled / failed)"
  - "ResultFileMeta type in @shared/contracts (B-3 backfill for 02-06 FilesTab)"
affects:
  - "blocks 02-03 (main IPC handlers) — 02-03 registers ipcMain.handle(IPC.shellProbeRscript) here; the constant + preload bridge are already in place"
  - "blocks 02-04 (NewJobView) — replaces src/renderer/src/views/NewJobView.tsx body, default export name stays"
  - "blocks 02-05 (ProgressView) — replaces src/renderer/src/views/ProgressView.tsx body, default export name stays"
  - "blocks 02-06 (ResultsView) — replaces src/renderer/src/views/ResultsView.tsx body; uses currentResultFiles + setResultFiles already in store"
  - "FROZEN: src/renderer/src/components/ViewSwitcher.tsx — no other plan in Phase 2 may edit it"
tech_stack:
  added: []  # zustand@5.0.13 + electron-log@5.4.3 + framer-motion@11.18.2 + lucide-react@0.451.0 already installed by 02-01
  patterns:
    - "Zustand single store with cap on progressEvents (5000 entries, oldest dropped on overflow)"
    - "Tab indicator uses Framer Motion layoutId shared element (`layoutId=\"tab-underline\"`) with useReducedMotion fallback"
    - "View switching: AnimatePresence mode=wait + opacity/y transition; no client routing library"
    - "JOB-07 redaction: redactLogInput() strips csv_path / csv / rows / row keys before mainLogger.* calls"
    - "Renderer-side ambient `window.api` type lives in src/renderer/src/types/window-api.d.ts (preload .d.ts is excluded from the renderer TS project)"
    - "Preload bridge catches `No handler registered` race so App.tsx never sees an unhandled rejection while 02-03 is pending"
key_files:
  created:
    - path: src/main/logging.ts
      role: electron-log configured to userData/logs/main.log (INFO, 5 MB rotation, 3 archives) + `redactLogInput()` helper (JOB-07 keyset)
    - path: src/renderer/src/components/ErrorBoundary.tsx
      role: class-based React error boundary; componentDidCatch forwards to window.api.shell.logError (T-02-07)
    - path: src/renderer/src/components/ErrorScreen.tsx
      role: full-viewport blocking overlay; exports RSCRIPT_NOT_FOUND_TITLE literal; ARIA alertdialog
    - path: src/renderer/src/components/Tab.tsx
      role: 40px tab button with shared-element layoutId underline + useReducedMotion fallback
    - path: src/renderer/src/components/TopBar.tsx
      role: 48px white bar; app title with 2px Campus Gold border-b (one of two allowed gold uses in Phase 2)
    - path: src/renderer/src/components/ViewSwitcher.tsx
      role: AnimatePresence cross-view transition; FROZEN after this plan
    - path: src/renderer/src/lib/title.ts
      role: window-title format helpers + setWindowTitle() wrapper for shell:set-title
    - path: src/renderer/src/store/index.ts
      role: Zustand global store (currentView/currentJob/progressEvents/result/currentResultFiles/mcmcProgress + setters)
    - path: src/renderer/src/types/window-api.d.ts
      role: ambient `Window.api` declaration for the renderer TS project (preload .d.ts is excluded)
    - path: src/renderer/src/views/NewJobView.tsx
      role: STUB; replaced by plan 02-04
    - path: src/renderer/src/views/ProgressView.tsx
      role: STUB with UI-SPEC verbatim empty-state copy + "Go to New job" secondary button; replaced by plan 02-05
    - path: src/renderer/src/views/ResultsView.tsx
      role: STUB with UI-SPEC verbatim empty-state copy; replaced by plan 02-06
  modified:
    - path: src/shared/ipc-channels.ts
      role: added shellSetTitle / shellLogError / shellProbeRscript constants
    - path: src/shared/contracts.ts
      role: added `ResultFileMeta` interface (path + bytes + mtime) for B-3 backfill
    - path: src/main/index.ts
      role: wired mainLogger, ipcMain.on handlers for set-title + log-error, uncaughtException; TODO note for 02-03 to register probe-rscript handler
    - path: src/preload/index.ts
      role: contextBridge.exposeInMainWorld("api", { shell: { setTitle, logError, probeRscript } }); catches "no handler" race
    - path: src/preload/index.d.ts
      role: documented ShellApi + RscriptProbeResult types
    - path: src/renderer/src/App.tsx
      role: replaces scaffold placeholder; probeRscript on mount → ErrorScreen on failure, else ErrorBoundary + TopBar + ViewSwitcher
decisions:
  - "ResultFileMeta lives in @shared/contracts (not inline in store) so 02-03's `readResult` can return values of this exact shape across the IPC boundary"
  - "PROGRESS_EVENT_CAP = 5000 in the Zustand store — every-500-iter MCMC cadence + 6 phase events means ~250k iterations of headroom before the cap matters; forward defense vs T-05-03"
  - "Renderer Window.api type duplicated in src/renderer/src/types/window-api.d.ts because tsconfig.json excludes src/preload (different TS project — Node typings). The two declarations are kept in sync by comment"
  - "Preload's probeRscript() catches `No handler registered` and returns {ok:false, error:'Rscript probe handler not available'} so App.tsx never sees an unhandled rejection during the window between 02-02 (constant + bridge) and 02-03 (handler)"
  - "ViewSwitcher.tsx is FROZEN — 02-04/05/06 must not edit it. Each view plan replaces its own view file in place; default export names stay so re-imports are stable"
  - "PreloadAPI bridges are intentionally minimal — only the three shell channels in this plan. Plan 02-03 will extend the same `api` object with `api.jobs.*` + `api.onProgress`"
metrics:
  duration_sec: 720
  files_created: 12
  files_modified: 6
  commits: 2
---

# Phase 02 Plan 02: App shell — Zustand store + TopBar + ViewSwitcher + view stubs + window-title IPC + ErrorBoundary + ErrorScreen Summary

Built the Phase 2 application shell on top of the 02-01 scaffold: a Zustand global store (`useAppStore`, `useTabsEnabled`) with the `currentResultFiles` backfill for 02-06, a 48px top bar with a 2px Campus Gold rule under the app title and three Framer-Motion-animated tabs, an `<AnimatePresence>` view switcher that mounts three real view files as stubs (replaceable in place by 02-04/05/06 without re-editing the switcher), a class-based ErrorBoundary that forwards to `mainLogger.error`, a blocking ErrorScreen overlay for the D-14 Rscript-probe startup gate, and main-process `electron-log` writing INFO-level lifecycle events to `~/Library/Application Support/va-calibration-desktop/logs/main.log` (macOS dev) with a `redactLogInput()` JOB-07 helper. The renderer's `App.tsx` calls `window.api.shell.probeRscript()` on mount; today (before 02-03 ships the handler) the preload bridge catches the `No handler registered` rejection and surfaces `{ok:false, error:"Rscript probe handler not available"}`, so the renderer will show the ErrorScreen during dev — by design. After 02-03 lands the success path lights up automatically.

## What changed

| File | Purpose |
|------|---------|
| `src/main/logging.ts` (new) | electron-log file transport at `userData/logs/main.log`, info level, 5 MB rotation, 3 archives. Exports `mainLogger` + `redactLogInput()` helper (strips `csv_path`/`csv`/`rows`/`row` keys; JOB-07 contract block-commented at the top of the file). |
| `src/main/index.ts` (modified) | Imports `mainLogger` + `IPC`. On `whenReady`: `mainLogger.info("app-ready", { version, platform })`. After `createWindow()`: `mainLogger.info("window-created", { id, size })`. Registers `ipcMain.on(IPC.shellSetTitle, …)` (clamps title to 256 chars; T-02-06) and `ipcMain.on(IPC.shellLogError, …)` (truncates message at 1024 + stack at 4096). `process.on("uncaughtException", …)` funnels to `mainLogger.error("uncaught", …)`. TODO marker for 02-03 to register `ipcMain.handle(IPC.shellProbeRscript, …)`. |
| `src/shared/ipc-channels.ts` (modified) | Added `shellSetTitle: "shell:set-title"`, `shellLogError: "shell:log-error"`, `shellProbeRscript: "shell:probe-rscript"`. Kept the four 02-01 constants. |
| `src/shared/contracts.ts` (modified) | Added `interface ResultFileMeta { path: string; bytes: number; mtime: string }`. The B-3 store backfill (`currentResultFiles`) uses this shape; 02-03's `readResult` will return values of this exact type. |
| `src/preload/index.ts` (modified) | `contextBridge.exposeInMainWorld("api", { shell: { setTitle, logError, probeRscript } })`. `setTitle` + `logError` are fire-and-forget (`.send`); `probeRscript` is request/response (`.invoke`). The probe wrapper catches the `No handler registered` race so the renderer never sees an unhandled rejection during the 02-02/02-03 handoff window. |
| `src/preload/index.d.ts` (modified) | Declared `ShellApi`, `RendererApi`, `RscriptProbeResult` + ambient `Window.api`. |
| `src/renderer/src/types/window-api.d.ts` (new) | Duplicate ambient `Window.api` declaration for the renderer TS project. Necessary because `tsconfig.json` excludes `src/preload/**` (different TS project — Node typings). Kept in sync with `preload/index.d.ts`. |
| `src/renderer/src/lib/title.ts` (new) | `IDLE_TITLE = "VA-Calibration Desktop"` + `formatRunningTitle(algo, iter, total)` + `formatDoneTitle/Cancelled/Failed()` + `setWindowTitle(title)` wrapper. UI-10 English-only. |
| `src/renderer/src/components/ErrorBoundary.tsx` (new) | Class-based React error boundary. `getDerivedStateFromError` sets `hasError`. `componentDidCatch` forwards `(message, stack)` to `window.api.shell.logError` (T-02-07). Renders a red-50 / red-300 banner with Lucide `AlertCircle`, Source Serif 4 18px/600 heading "Something went wrong.", Inter 14px body "Please restart the app." Used `override` modifiers because the renderer tsconfig has `noImplicitOverride: true`. |
| `src/renderer/src/components/ErrorScreen.tsx` (new) | Full-viewport `fixed inset-0 z-50 bg-white` overlay; centered max-width 560px red-50/red-300 card with `AlertCircle` 32px red-500, Source Serif 4 18px/600 title, Inter 14px gray-900 body, optional monospace gray-50 instructions panel. ARIA: `role="alertdialog"`, `aria-modal="true"`, `aria-labelledby={useId()}`. Exports `RSCRIPT_NOT_FOUND_TITLE = "Rscript not found"` so the W-6 grep matches a real export, not just a doc comment. |
| `src/renderer/src/store/index.ts` (new) | Zustand store. State: `currentView ("new-job"|"progress"|"results", default "new-job")`, `currentJob`, `progressEvents` (capped at 5000), `result`, `currentResultFiles` (B-3 backfill), `mcmcProgress`. Actions: `setView`, `setCurrentJob`, `appendProgressEvent`, `clearProgressEvents`, `setResult`, `setResultFiles`, `setMcmcProgress`, `resetForNewJob`. Exports `useTabsEnabled` selector returning `{newJob: true, progress: currentJob !== null, results: result !== null}`. |
| `src/renderer/src/components/Tab.tsx` (new) | 40px button; `role="tab"`, `aria-selected`, `aria-disabled`. Active underline is a Framer Motion `<motion.span layoutId="tab-underline">` with a `useReducedMotion()` fallback that renders a plain `<span>` (snaps, no slide). Heritage Blue focus ring via `focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage`. Hover bg gray-100 + text gray-900 (inactive only). |
| `src/renderer/src/components/TopBar.tsx` (new) | 48px `<header>` with white bg + gray-200 bottom border. Left: app title `<span>` wearing `border-b-2 border-jhu-gold pb-[2px]` over Source Serif 4 18px/600 — the first of the two allowed gold uses per UI-SPEC §Color. Right: `<nav role="tablist" aria-label="App views">` with three `<Tab>` children (New job / Progress / Results) wired through `useAppStore.setView` and `useTabsEnabled`. |
| `src/renderer/src/views/NewJobView.tsx` (new STUB) | Heading "New job" + dev-note paragraph. Replaced in place by 02-04. |
| `src/renderer/src/views/ProgressView.tsx` (new STUB) | Heading "Progress" + UI-SPEC verbatim body "No job in progress. Start one from the New job tab." + a "Go to New job" secondary button that calls `setView("new-job")`. Replaced in place by 02-05. |
| `src/renderer/src/views/ResultsView.tsx` (new STUB) | Heading "Results" + UI-SPEC verbatim body "No results yet. Run a calibration to see results here." Replaced in place by 02-06. |
| `src/renderer/src/components/ViewSwitcher.tsx` (new, FROZEN) | Imports `NewJobView`, `ProgressView`, `ResultsView` from `../views/*View`. Renders inside `<AnimatePresence mode="wait">`; each view is a `<motion.div>` keyed by its view name with `initial/animate/exit` opacity + y (6 → 0) transition over 250ms `standard`. `useReducedMotion()` collapses the y translate (opacity remains). Each motion.div carries `role="tabpanel"` + `aria-labelledby` matching the TopBar tab id. **No other Phase 2 plan may edit this file.** |
| `src/renderer/src/App.tsx` (modified) | Replaces the scaffold placeholder. Holds `useState<ProbeState>` (pending / ok / error). On mount, awaits `window.api.shell.probeRscript()`; on `{ok:false}` sets `error`. Renders `<ErrorScreen title={RSCRIPT_NOT_FOUND_TITLE} message={probe.message} instructions=...>` on error (no shell renders below). Otherwise renders `<ErrorBoundary><div className="min-h-screen bg-gray-50 font-sans text-gray-900"><TopBar /><main><ViewSwitcher /></main></div></ErrorBoundary>`. |

## Verification

### Automated gates (all pass)

```
npm run typecheck   → exit 0
npm run build       → exit 0
  out/main/index.js                                    1.49 kB
  out/preload/index.js                                 1.75 kB
  out/renderer/index.html                              0.72 kB
  out/renderer/assets/index-4HlmIhZH.css              16.90 kB
  out/renderer/assets/index-BEfwptme.js              485.69 kB
  out/renderer/assets/SourceSerif4-Variable-*.woff2   50.82 kB
  out/renderer/assets/Inter-Variable-*.woff2          48.26 kB
```

### Grep gates (Task 1 + Task 2 acceptance criteria — all satisfied)

| Gate | Count | Required |
|------|-------|----------|
| `grep -c "JOB-07" src/main/logging.ts` | ≥1 (≫1 — JOB-07 markers on each documentation line of the privacy block) | ≥1 |
| `grep -c "shell:set-title" src/shared/ipc-channels.ts` | 1 | ≥1 |
| `grep -c "shell:log-error" src/shared/ipc-channels.ts` | 1 | ≥1 |
| `grep -c "shell:probe-rscript" src/shared/ipc-channels.ts` | 1 | ≥1 |
| `grep -c "mainLogger.info" src/main/index.ts` | 2 | ≥2 |
| `grep -c "contextBridge.exposeInMainWorld" src/preload/index.ts` | 1 | ≥1 |
| `grep -c "probeRscript" src/preload/index.ts` | ≥1 | ≥1 |
| `grep "csv_path\|input.rows" src/main/index.ts` (non-comment lines) | 0 | =0 |
| `grep -q "Rscript not found" src/renderer/src/components/ErrorScreen.tsx` | yes (literal + exported `RSCRIPT_NOT_FOUND_TITLE`) | yes |
| `grep -c "VA-Calibration Desktop" src/renderer/src/lib/title.ts` | 9 (idle + 4 state formatters + JSDoc examples) | ≥5 |
| `grep -c "class.*extends.*Component" src/renderer/src/components/ErrorBoundary.tsx` | 1 | ≥1 |
| `grep -q 'role="alertdialog"' src/renderer/src/components/ErrorScreen.tsx` | yes | yes |
| `grep -c "useAppStore" src/renderer/src/store/index.ts` | 2 | ≥1 |
| `grep -c "currentView" src/renderer/src/store/index.ts` | 4 | ≥1 |
| `grep -c "appendProgressEvent" src/renderer/src/store/index.ts` | 2 | ≥1 |
| `grep -c "useTabsEnabled" src/renderer/src/store/index.ts` | 1 | ≥1 |
| `grep -c "currentResultFiles" src/renderer/src/store/index.ts` | 4 | ≥1 |
| `grep -c "setResultFiles" src/renderer/src/store/index.ts` | 2 | ≥1 |
| `grep -c "border-jhu-gold" src/renderer/src/components/TopBar.tsx` | 1 | ≥1 |
| `grep -c 'layoutId="tab-underline"' src/renderer/src/components/Tab.tsx` | 2 (one in code, one in JSDoc) | ≥1 |
| `grep -c 'role="tablist"' src/renderer/src/components/TopBar.tsx` | 2 (attribute + JSDoc) | ≥1 |
| `grep -c "No job in progress" src/renderer/src/views/ProgressView.tsx` | 1 | ≥1 |
| `grep -c "No results yet" src/renderer/src/views/ResultsView.tsx` | 2 (body + JSDoc) | ≥1 |
| `grep -c "AnimatePresence" src/renderer/src/components/ViewSwitcher.tsx` | 4 | ≥1 |
| `grep -Ec "from .\.\./views/(NewJobView\|ProgressView\|ResultsView)." src/renderer/src/components/ViewSwitcher.tsx` | 3 | ≥3 |
| `grep -c "Placeholder" src/renderer/src/components/ViewSwitcher.tsx` | 0 | =0 |
| `grep -c "probeRscript" src/renderer/src/App.tsx` | 2 | ≥1 |
| `grep -c "ErrorScreen" src/renderer/src/App.tsx` | 4 | ≥1 |
| `grep -c "ErrorBoundary" src/renderer/src/App.tsx` | 4 | ≥1 |

### Plan-level defense-in-depth gates (all pass)

| Gate | Result |
|------|--------|
| `grep -RIn "csv_path\|row content\|input.rows" src/main src/preload \| grep -v "// JOB-07" \| grep -v "redactLog"` returns 0 lines | 0 |
| `grep -RIn "Placeholder" src/renderer/src/components/ src/renderer/src/views/` returns 0 lines | 0 |

### Manual sanity (deferred)

`npm run dev` was not exercised — executor environment is headless and the plan does not require it for the verification gate. A human running `npm run dev` locally today (with no Rscript handler yet — 02-03 not landed) will see the ErrorScreen because the preload bridge translates the missing handler into `{ok:false}`. Once 02-03 lands, a human can verify the shell renders correctly.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `noImplicitOverride: true` required `override` modifiers in ErrorBoundary.tsx**
- **Found during:** Task 1, first typecheck pass
- **Issue:** Renderer tsconfig.json (from 02-01) sets `"noImplicitOverride": true`. The class methods `state` (initializer), `componentDidCatch`, and `render` all override `Component` base-class members. Build failed with TS4114 on three lines.
- **Fix:** Added `override` modifier to each.
- **Files modified:** `src/renderer/src/components/ErrorBoundary.tsx`
- **Commit:** e844dbc (rolled into Task 1)

**2. [Rule 3 - Blocking] `Window.api` not visible in renderer TS project**
- **Found during:** Task 1, first typecheck pass
- **Issue:** The preload bridge's `Window { api: ... }` ambient declaration lives in `src/preload/index.d.ts`, but `tsconfig.json` excludes `src/preload/**` (renderer + main use separate TS projects). The renderer's `lib/title.ts` + `components/ErrorBoundary.tsx` both reference `window.api`, which the renderer TS project saw as `Property 'api' does not exist on type 'Window & typeof globalThis'`.
- **Fix:** Created `src/renderer/src/types/window-api.d.ts` with a renderer-local duplicate of the ambient `Window.api` declaration. Documented sync responsibility in the file's JSDoc.
- **Files modified:** added `src/renderer/src/types/window-api.d.ts`
- **Commit:** e844dbc (rolled into Task 1)
- **Alternative considered:** loosening the renderer tsconfig's `exclude` to include `src/preload/index.d.ts`. Rejected — would pull Node-typed declarations into the DOM-typed renderer project and create surface area for typing collisions.

**3. [Rule 2 - Critical] Plan-level defense-in-depth grep for csv_path leakage matched JSDoc lines**
- **Found during:** Task 2, plan-level verification pass
- **Issue:** The Phase-2 verification block specifies `grep -RIn "csv_path\|row content\|input.rows" src/main src/preload | grep -v "// JOB-07" | grep -v "redactLog"` MUST return 0 lines. After Task 1, four JSDoc lines in `src/main/logging.ts` mentioned `csv_path` while describing the JOB-07 contract — they were captured by the leakage grep because none of the lines contained the `// JOB-07` exclusion marker (block-comment `*` lines don't match `// JOB-07`).
- **Fix:** Added inline `// JOB-07` marker comments to each documentation line that intentionally mentions `csv_path` / row content. The marker is the plan's documented escape hatch; the grep now returns 0 lines without weakening the documentation.
- **Files modified:** `src/main/logging.ts`, `src/main/index.ts`
- **Commit:** b2e0164 (rolled into Task 2 as the natural completion point)

### Notes / minor judgement calls

- **ResultFileMeta in shared/contracts:** The plan offered a choice ("define inline if not in shared contracts"). I added it to `shared/contracts.ts` because 02-03's `readResult` IPC handler returns this exact shape across the main/renderer boundary — keeping it in shared contracts avoids drift.
- **ProgressView "Go to New job" button:** UI-SPEC §Empty / Loading / Cancelled States specifies this secondary button. Implemented in the stub (it's part of the verbatim empty-state copy contract), even though the stub will be replaced by 02-05. 02-05 may retain or reshape the button depending on its layout; the verbatim-copy gate stays.
- **Tab.tsx `layoutId="tab-underline"`:** Both occurrences are in active code (one in the `layoutId` prop, one in the JSDoc note). The grep counts ≥ 1 either way.
- **App.tsx renders `<ErrorScreen>` during the pending probe state too:** No — App.tsx renders the shell during `pending` AND `ok`; only `error` renders the ErrorScreen. This means the (very brief) pending window shows TopBar + NewJobView stub. There is no flash because the IPC call resolves locally in main. No spinner needed at this duration.

## Authentication Gates

None. The plan involves no remote services, no auth tokens, no manual setup steps.

## Threat Surface — additions vs threat-model

| Threat ID | Status | Implementation |
|-----------|--------|----------------|
| T-02-05 | mitigated | `mainLogger.info("app-ready", { version, platform })` + `mainLogger.info("window-created", { id, size })` log only static dimensions; `redactLogInput()` helper available for any future payload that may carry user-CSV data; `// JOB-07` markers gate the defense-in-depth verification grep |
| T-02-06 | mitigated | `ipcMain.on(IPC.shellSetTitle, …)` casts payload.title to `String(...).slice(0, 256)` before `mainWindow.setTitle(...)`. One-way channel — no response, no echo |
| T-02-07 | mitigated | ErrorBoundary `componentDidCatch` calls `window.api.shell.logError(error.message, error.stack)`; main truncates to 1024 + 4096 chars and writes `mainLogger.error("renderer-error", { message, stack })` |
| T-02-08 | mitigated | App.tsx short-circuits to ErrorScreen on `{ok:false}` from `probeRscript`; preload bridge catches `No handler registered` so the renderer never sees an unhandled rejection |

No new threat-flagged surfaces introduced.

## Known Stubs

| File | Reason |
|------|--------|
| `src/renderer/src/views/NewJobView.tsx` | Plan 02-02 owns the file's creation as a stub; plan 02-04 replaces the body with the real Algorithm/Age/Country/Missmat/MCMC/File picker/Run form. Stub satisfies the ViewSwitcher import and renders the heading correctly. |
| `src/renderer/src/views/ProgressView.tsx` | Plan 02-02 owns the stub; plan 02-05 replaces the body with the phase strip + MCMC progress bar + log + Cancel button. Stub displays the UI-SPEC verbatim empty-state and a working "Go to New job" button. |
| `src/renderer/src/views/ResultsView.tsx` | Plan 02-02 owns the stub; plan 02-06 replaces the body with the Compare / Matrix / Files tabs. Stub displays the UI-SPEC verbatim empty-state. |

All three stubs are explicitly bounded to follow-on plans within Phase 2 and documented as such in inline JSDoc — they are NOT goal-blocking. The plan's goal (a working shell with three tabs, store, logging, error reporting, and startup gate) is achieved.

## Wiring Contract (FROZEN)

Every Phase 2 view plan that follows attaches its view to its own file:

- **02-04 (NewJobView):** edit `src/renderer/src/views/NewJobView.tsx` ONLY; keep `export default function NewJobView`.
- **02-05 (ProgressView):** edit `src/renderer/src/views/ProgressView.tsx` ONLY; keep `export default function ProgressView`.
- **02-06 (ResultsView):** edit `src/renderer/src/views/ResultsView.tsx` ONLY; keep `export default function ResultsView`; use `useAppStore().currentResultFiles` and `setResultFiles` directly (already wired in this plan).

**`src/renderer/src/components/ViewSwitcher.tsx` is FROZEN.** It imports the three real view files by relative path; the imports are stable because each view's default export name does not change across the stub → real swap. No future Phase 2 plan may edit ViewSwitcher.

`src/renderer/src/store/index.ts` is **append-only**: 02-03 may add an `onProgress`-driven dispatcher hook on top; 02-04/05/06 may add view-scoped selectors; nobody adds new top-level state fields without a new plan and a CONTEXT update.

## App.tsx probe-rscript flow (handoff to 02-03)

```
                    ┌──────────────────────────────────────┐
                    │ App.tsx (renderer)                   │
                    │  useEffect on mount:                 │
                    │    await window.api.shell.probeRscript()
                    └─────────────────┬────────────────────┘
                                      │ ipcRenderer.invoke
                                      ▼
                  ┌───────────────────────────────────────┐
                  │ preload/index.ts                      │
                  │  try { ipcRenderer.invoke(...) }      │
                  │  catch /No handler registered/:       │
                  │    return { ok:false, error:          │
                  │      "Rscript probe handler not       │
                  │       available" }                    │
                  └─────────────────┬─────────────────────┘
                                    │ IPC.shellProbeRscript
                                    ▼
                  ┌───────────────────────────────────────┐
                  │ main/index.ts                         │
                  │  TODO(02-03): ipcMain.handle(         │
                  │    IPC.shellProbeRscript, async () => │
                  │      resolveRscriptPath() ...)        │
                  │  (Not yet registered — until 02-03    │
                  │   lands, invoke rejects with          │
                  │   "No handler registered")            │
                  └───────────────────────────────────────┘

  App.tsx branch on result:
    ok:true  → render <ErrorBoundary><TopBar /><ViewSwitcher /></ErrorBoundary>
    ok:false → render <ErrorScreen title="Rscript not found"
                                   message={error}
                                   instructions={RSCRIPT_INSTALL_INSTRUCTIONS} />
```

After 02-03 lands the handler:
- Dev with `Rscript` on PATH: probe returns `{ok:true, path:"/opt/homebrew/bin/Rscript"}`, shell renders.
- Dev with `VACAL_RSCRIPT=/nonexistent`: probe returns `{ok:false, error:"VACAL_RSCRIPT points to a missing file: /nonexistent"}`, ErrorScreen renders.

## userData log file path during dev

- **macOS dev:** `~/Library/Application Support/va-calibration-desktop/logs/main.log`
- **Windows installer (Phase 3):** `%APPDATA%/va-calibration-desktop/logs/main.log`

Lifecycle events `app-ready` and `window-created` land here on launch. JOB-07: the file MUST NEVER contain CSV row content or paths to the user's CSV; `redactLogInput()` is the protection helper, and the verification grep gate (defense-in-depth) confirms no `csv_path`/`row content`/`input.rows` token leaks into `src/main` or `src/preload` code paths.

## Self-Check: PASSED

- All 12 created files exist on disk under their planned paths.
- All 6 modified files reflect the changes described above.
- `npm run typecheck` exits 0.
- `npm run build` exits 0.
- Every grep gate from both task `<acceptance_criteria>` blocks returns the expected count.
- The plan-level defense-in-depth grep (`csv_path|row content|input.rows` minus `// JOB-07` minus `redactLog`) returns 0 lines.
- The parallel-safety grep (`Placeholder` in components+views) returns 0 lines.
- Commit `e844dbc` (Task 1) + commit `b2e0164` (Task 2) both present in `git log --oneline -3`.
- No file deletions in either commit (`git diff --diff-filter=D --name-only` empty for both).
