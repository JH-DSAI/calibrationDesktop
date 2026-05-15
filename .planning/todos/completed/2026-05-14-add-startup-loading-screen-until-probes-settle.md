---
created: 2026-05-14T15:27:19.732Z
title: Add startup loading screen until probes settle
area: ui
files:
  - src/main/index.ts (BrowserWindow + ready-to-show + probeStanModels orchestration)
  - src/renderer/ (App shell entry; needs a pre-shell loading state)
---

## Problem

Phase 3 rc5 clean-VM smoke (calib-cleanvm, 2026-05-14) flagged a UX gap: when the user launches the packaged .exe, the Electron shell renders the empty New-job form before the Stan-model readRDS probe + JAVA_HOME / R / vacalibration version checks have settled. The shell briefly shows misleading "ready" state (sample buttons visible, no error banner) for ~0.5–2 s while the main process is still probing.

If a probe ultimately fails (corrupt .rds, missing JRE, missing R), the user has already seen the form and started clicking before the error banner replaces the shell content. The current 03-01 Stan probe does block calibration when it fails, but it does NOT block the shell from rendering — there is no first-paint gate.

Documented in STATE.md as rc6 backlog "#22". Caught as a Phase 3 OBSERVATION on calib-cleanvm; did not block rc5 sign-off because the probes happened to succeed.

## Solution

TBD — two approaches to weigh:

1. **Native splash window** — `BrowserWindow.loadFile('splash.html')` shown immediately at app startup; promote to the main shell only after the probe IPC handler resolves OK. Main owns the gate; renderer never sees a half-loaded state. Aligns with Electron's `ready-to-show` event.

2. **In-shell loading state** — Renderer mounts but shows a full-viewport loading screen until a `diagnostics:get` IPC round-trip succeeds. Simpler, no extra window, but the renderer still owns the gate and a slow probe means a longer "white screen" before any pixels.

Recommend Option 1 (native splash) — keeps the renderer free of probe-orchestration logic and gives the main process a clean reject path (show a fatal-error window) for probe failures, which is what PKG-03 contract demands. Option 2 is faster to ship but ties shell load order to probe completion, which crosses the process boundary unnecessarily.

Either way the gate must:
- Block the New-job form from being interactive until all of: Stan `.rds` probe OK, bundled R version detected, bundled JRE path resolved.
- Render in <100 ms (no React tree on the splash; static HTML if Option 1).
- Surface probe failures with the frozen DESIGN.md §5 wording — NOT a generic "loading failed".

## Resolution

**Fixed in quick plan 260515-kju (2026-05-15). Commit: a47ef24**

### What was done

1. **`build/splash.html`** -- NEW. Static frameless splash (Heritage Blue #002D72 background, "VA-Calibration Desktop" + "Checking bundled runtime..." centered, ASCII only, inline CSS, no scripts). Added to .gitignore allow-list alongside probe-stan.R + icon.ico.

2. **`src/main/splash.ts`** -- NEW. Three exported functions: `createSplashWindow()` (factory for the 480x280 frameless window), `runStartupProbes()` (sequential probe orchestrator -- Rscript via resolveRscriptPath, Stan .rds via probeStanModelsInternal, bundled JRE via packagedJavaHomePath), `createFatalErrorWindow(arg)` (560x360 red-50 frameless window with the verbatim DESIGN.md section 5 frozen wording on Stan failure, escapeHtml() defense-in-depth on all interpolated strings).

3. **`src/main/probes.ts`** -- NEW (Rule 3 deviation from plan Option A). Contains `probeStanModelsInternal()` extracted here instead of inline in index.ts to break the circular import that would arise from index.ts importing splash.ts and splash.ts importing index.ts. index.ts re-exports probeStanModelsInternal for backward compat; ipcMain.handle remains a one-liner wrapping it.

4. **`src/main/index.ts`** -- `createWindow` signature changed to return BrowserWindow. `app.whenReady` is now async: in packaged mode it creates the splash -> awaits runStartupProbes -> closes splash + shows shell (on ok) OR closes splash + opens fatal window (on fail). Dev mode bypasses the splash entirely (`else` branch is byte-identical to today's behavior).

5. **`electron-builder.yml`** -- Extended the build/ extraResources filter to include `splash.html` alongside the existing `**/*.R` and `build-info.json`.

6. **`src/renderer/src/App.tsx`** -- Removed the two-step probe chain (RSCRIPT_INSTALL_INSTRUCTIONS, STAN_NOT_AVAILABLE_TITLE export, STAN_LOAD_FAILURE_MSG, STAN_INSTRUCTIONS, ProbeState, useEffect orchestrator, error-state render). The main-process gate is authoritative; the renderer mounts directly into the shell.

### Architectural choice

**Option 1 (native splash window) -- LOCKED.** The main process owns the gate; the renderer never sees a half-loaded shell. Option 2 (in-shell loading state) was the alternative weighed in the original todo body and rejected because it would have kept the gate in the renderer (defeating the rc6 #22 OBSERVATION's root cause).

Dev mode bypasses the splash entirely (`if (app.isPackaged)` branch in whenReady) -- the macOS dev workflow is byte-identical to Phase 2.

### Design notes

- **Frozen DESIGN.md section 5 wording reuse:** The "The bundled calibration model failed to load. Please reinstall or run diagnostics." literal now lives in src/main/probes.ts (3x -- rscript-unavailable, probe-script-missing, and failed-result branches), src/main/splash.ts (1x -- STAN_LOAD_FAILURE_MSG const), and worker/pipeline/cli.R. App.tsx's copy was removed in step 6.
- **probeStanModelsInternal in probes.ts:** The IPC handler is preserved (renderer-side window.api.shell.probeStanModels still works for the About-dialog re-fetch path), but main can now call the internal function without an IPC round-trip -- splash.ts uses this.
- **No new IPC surface:** This change is purely main-process internal + a renderer simplification. No new IPC channels, no preload changes.
- **Sandbox preserved:** The splash + fatal windows both use `sandbox: true, contextIsolation: true, nodeIntegration: false` (no preload). The fatal window's inline HTML uses data: URL with escapeHtml on all interpolated strings -- defense-in-depth against any future code path that lets renderer-supplied text reach the fatal window.

### Verification status

- Source-tree gates passed: `npm run typecheck` clean; `npm run build` clean; `npm run test:renderer-schema` clean; all grep assertions pass.
- Visual confirmation deferred: re-run Phase 3 Test 6 on calib-cleanvm against rc6. On packaged launch the splash window appears first; on a corrupt-.rds run the fatal window appears with the frozen wording. The empty New-job form is never visible.
