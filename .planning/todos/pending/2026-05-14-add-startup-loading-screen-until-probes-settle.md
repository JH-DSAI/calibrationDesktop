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
