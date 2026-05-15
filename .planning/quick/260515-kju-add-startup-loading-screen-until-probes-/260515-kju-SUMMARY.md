---
phase: quick
plan: 260515-kju
subsystem: main-process-startup
tags: [electron, typescript, splash-window, startup-probe, pkg-03, ux, rc6, quick]

requires:
  - phase: 03-windows-installer
    provides: resolveRscriptPath() in jobs/rscript.ts, packagedJavaHomePath() in jobs/spawn.ts, probe-stan.R in build/
  - phase: quick-260515-kd3
    provides: packagedJavaHomePath() exported helper (rc6 #21, committed 1539865)

provides:
  - createSplashWindow() + runStartupProbes() + createFatalErrorWindow() in src/main/splash.ts
  - probeStanModelsInternal() extracted to src/main/probes.ts, re-exported from index.ts
  - Main shell BrowserWindow gated on all-probes-ok in packaged mode
  - Simplified App.tsx (12-line composition; no probe orchestration in renderer)
  - splash.html bundled in installer via electron-builder.yml extraResources filter

affects: [03-windows-installer, startup-ux, App.tsx, rc6-smoke]

tech-stack:
  added: []
  patterns:
    - Native splash window pattern -- main process owns the startup gate; renderer never
      sees a half-loaded shell. Splash is a static HTML file (no React, no scripts,
      inline CSS only) loaded via BrowserWindow.loadFile().
    - probes.ts extraction pattern -- probe logic extracted to a dedicated module to avoid
      circular imports between index.ts (which imports splash.ts) and splash.ts (which
      needs probe access). index.ts re-exports the function for IPC backward compat.
    - escapeHtml() defense-in-depth -- all strings interpolated into the fatal-error
      window's data: URL HTML are escaped, even though they are currently main-side
      constants.

key-files:
  created:
    - build/splash.html (static Heritage Blue splash screen, pure ASCII, inline CSS)
    - src/main/splash.ts (createSplashWindow + runStartupProbes + createFatalErrorWindow)
    - src/main/probes.ts (probeStanModelsInternal -- extracted to break circular dep)
  modified:
    - src/main/index.ts (createWindow returns BrowserWindow; whenReady async; splash gate
      wired; ipcMain.handle one-liner wrapping probeStanModelsInternal; re-export added)
    - electron-builder.yml (build/ extraResources filter extended with splash.html)
    - src/renderer/src/App.tsx (stripped to 12-line composition; probe chain removed)
    - .gitignore (build/splash.html added to allow-list alongside probe-stan.R + icon.ico)
    - .planning/todos/completed/2026-05-14-add-startup-loading-screen-until-probes-settle.md
      (moved from pending/ via git mv; Resolution section appended)

key-decisions:
  - "260515-kju: probeStanModelsInternal moved to src/main/probes.ts (Rule 3 deviation
    from plan Option A) to break circular import index.ts<->splash.ts; index.ts re-exports
    the function so IPC handler surface and any existing callers are unaffected"
  - "260515-kju: build/splash.html added to .gitignore allow-list (same pattern as
    probe-stan.R and icon.ico) -- Rule 3 auto-fix for gitignore blocking git add"
  - "260515-kju: App.tsx removes STAN_NOT_AVAILABLE_TITLE export since it was only
    used by the probe chain; ErrorScreen.tsx is NOT deleted (defense-in-depth utility)"
  - "260515-kju: frozen DESIGN.md section 5 wording count now across probes.ts (3x) +
    splash.ts (1x) + worker/pipeline/cli.R (1x); index.ts copies removed when probe logic
    moved to probes.ts; total count unchanged (5 copies across 3 files)"

patterns-established:
  - "Splash gate pattern: createSplashWindow() shown before app.whenReady IPC setup
    completes; runStartupProbes() runs after IPC handlers are registered; main shell
    createWindow() is called only on all-probes-ok; dev mode skips via if(app.isPackaged)"
  - "probes.ts module pattern: when a helper is needed by both index.ts and by a new
    module that index.ts imports, extract to a standalone probes.ts module and re-export
    from index.ts to preserve IPC surface"

requirements-completed: []

duration: ~11min
completed: 2026-05-15
---

# Quick Plan 260515-kju: Add Startup Loading Screen Until Probes Settle Summary

**Native splash window gates the main shell BrowserWindow on all three startup probes (Rscript, Stan .rds, bundled JRE); user sees Heritage Blue splash first; App.tsx stripped to 12-line composition since main-process gate is now authoritative**

## Performance

- **Duration:** ~11 min
- **Started:** 2026-05-15T18:55:10Z
- **Completed:** 2026-05-15T19:06:00Z
- **Tasks:** 2
- **Files modified/created:** 9 (build/splash.html, src/main/splash.ts, src/main/probes.ts, src/main/index.ts, electron-builder.yml, src/renderer/src/App.tsx, .gitignore, todo move + Resolution section)

## Accomplishments

- Created `build/splash.html` -- static 1 KB Heritage Blue (#002D72) frameless splash, pure ASCII, inline CSS only, no scripts or remote assets. Renders "VA-Calibration Desktop" (Source Serif 22px) + "Checking bundled runtime..." (Inter 14px, 0.8 opacity) centered.
- Created `src/main/splash.ts` with three exported functions:
  - `createSplashWindow()` -- 480x280 frameless window, sandbox:true, no preload, shown via ready-to-show
  - `runStartupProbes()` -- sequential Rscript -> Stan -> JRE probe orchestration; returns `{ok:true}` or `{ok:false, title, message, instructions?}`
  - `createFatalErrorWindow()` -- 560x360 red-50 frameless window loaded via data: URL with escapeHtml() defense-in-depth, verbatim DESIGN.md section 5 wording on Stan failure, Close button
- Created `src/main/probes.ts` -- `probeStanModelsInternal()` extracted here (Rule 3 deviation, see Deviations) to break the circular import that would arise if it stayed inline in index.ts while index.ts imports from splash.ts
- Refactored `src/main/index.ts`:
  - `createWindow()` changed from `void` to `BrowserWindow` return type
  - `app.whenReady()` callback changed to `async`
  - Packaged mode: splash -> runStartupProbes -> close splash + show shell (ok) or close splash + fatal window (fail)
  - Dev mode: `else` branch shows shell directly with ready-to-show handler (byte-identical to Phase 2)
  - `ipcMain.handle(IPC.shellProbeStanModels)` remains as a one-liner wrapping `probeStanModelsInternal()`; `export { probeStanModelsInternal } from "./probes"` re-exports for any callers
  - Dead `resolveProbeStanScriptPath()` function removed (its logic lives in probes.ts now)
- Extended `electron-builder.yml` build/ extraResources filter with `"splash.html"` entry
- Simplified `src/renderer/src/App.tsx` to 12-line composition -- probe chain (useEffect, ProbeState, all 5 string consts) removed; ErrorBoundary + TopBar + ViewSwitcher remain
- Updated `.gitignore` to allow-list `build/splash.html` alongside the existing `probe-stan.R`, `.gitkeep`, `icon.ico` exceptions
- Moved pending todo to completed via `git mv` with Resolution section appended

## Task Commits

1. **Task 1: splash.html + splash.ts + probes.ts + index.ts gate wiring + electron-builder.yml** - `a47ef24` (feat)
2. **Task 2: Simplify App.tsx + move todo to completed** - `59896e4` (chore)

## Files Created/Modified

- `build/splash.html` -- NEW, 1 KB static HTML splash (allow-listed in .gitignore)
- `src/main/splash.ts` -- NEW, splash lifecycle + probe orchestration module
- `src/main/probes.ts` -- NEW, probeStanModelsInternal() (Rule 3 deviation; breaks circular dep)
- `src/main/index.ts` -- createWindow returns BrowserWindow; whenReady async with splash gate; probeStanModelsInternal re-exported; resolveProbeStanScriptPath removed
- `electron-builder.yml` -- build/ extraResources filter extended with splash.html
- `src/renderer/src/App.tsx` -- stripped to 12-line composition
- `.gitignore` -- build/splash.html allow-listed
- `.planning/todos/completed/2026-05-14-add-startup-loading-screen-until-probes-settle.md` -- moved from pending/; Resolution section appended

## Decisions Made

- `probeStanModelsInternal` moved to probes.ts (not inline in index.ts as plan locked) to break the circular dependency index.ts <-> splash.ts. index.ts re-exports it via `export { probeStanModelsInternal } from "./probes"` so existing callers and the IPC handler continue to work.
- `build/splash.html` allow-listed in .gitignore (same pattern as `probe-stan.R`, `icon.ico`, `.gitkeep`).
- STAN_NOT_AVAILABLE_TITLE export removed from App.tsx -- it was only used by the probe chain, which is now removed. No other renderer component imported it.
- Frozen DESIGN.md section 5 wording is now spread across probes.ts (3x), splash.ts (1x), worker/pipeline/cli.R (1x) -- total 5 instances, all in main-process or R worker code. App.tsx copy removed.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] probeStanModelsInternal extracted to src/main/probes.ts (not inline in index.ts)**
- **Found during:** Task 1 implementation
- **Issue:** The plan locked Option A (keep probeStanModelsInternal inline in index.ts), but this creates a circular import: index.ts imports from splash.ts (for createSplashWindow/runStartupProbes/createFatalErrorWindow), and splash.ts needs to call probeStanModelsInternal which was supposed to be in index.ts. Circular imports in electron-vite's CommonJS output can cause undefined values at module initialization time.
- **Fix:** Created `src/main/probes.ts` as a dedicated module for probeStanModelsInternal(). Both index.ts and splash.ts import from probes.ts. index.ts re-exports probeStanModelsInternal for backward compatibility and IPC surface preservation. The ipcMain.handle wrapper remains a one-liner. Behavior is byte-identical to the plan's intent.
- **Files modified:** src/main/probes.ts (new), src/main/index.ts (import + re-export added), src/main/splash.ts (import changed from ./index to ./probes)
- **Commit:** a47ef24

**2. [Rule 3 - Blocking] build/splash.html added to .gitignore allow-list**
- **Found during:** Task 1, git add stage
- **Issue:** The build/ directory is gitignored with `build/*`; specific files are allow-listed (probe-stan.R, .gitkeep, icon.ico). `build/splash.html` would be rejected by git add without an allow-list entry.
- **Fix:** Added `!build/splash.html` to .gitignore following the established pattern.
- **Files modified:** .gitignore
- **Commit:** a47ef24

## Known Stubs

None -- the splash renders its own static content; the fatal-error window renders main-side constants. No UI data is mocked.

## Verification Status

- **Source-tree gates passed:**
  - `npm run typecheck` -- clean
  - `npm run build` -- clean (electron-vite bundles all 3 new main modules)
  - `npm run test:renderer-schema` -- PASS (no renderer regression from App.tsx simplification)
  - All grep assertions from the plan's `<verify>` section pass
- **Visual confirmation deferred:** Re-run Phase 3 Test 6 on calib-cleanvm against rc6. On packaged launch the splash window must appear first; after ~0.5-2 s the splash closes and the main shell appears. On a corrupt .rds, the splash appears then after ~30 s the red-50 fatal window appears with "Stan model not available" and the frozen wording.

## Threat Surface Scan

No new network endpoints, auth paths, file access patterns, or schema changes at trust boundaries beyond those covered in the plan's threat model (T-quick-01 through T-quick-08, all mitigated).

---
*Phase: quick*
*Completed: 2026-05-15*

## Self-Check: PASSED

- `build/splash.html` exists: FOUND
- `src/main/splash.ts` exists: FOUND
- `src/main/probes.ts` exists: FOUND
- `src/main/index.ts` exists: FOUND
- `electron-builder.yml` updated: FOUND
- `src/renderer/src/App.tsx` simplified: FOUND
- `.planning/todos/completed/2026-05-14-add-startup-loading-screen-until-probes-settle.md` exists: FOUND
- Commit `a47ef24` exists: FOUND
- Commit `59896e4` exists: FOUND
