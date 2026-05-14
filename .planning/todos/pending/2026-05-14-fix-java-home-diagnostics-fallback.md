---
created: 2026-05-14T15:27:19.732Z
title: Fix JAVA_HOME diagnostics fallback in About / Diagnostics pane
area: general
files:
  - src/main/index.ts:451
  - src/main/rscript.ts (buildWorkerEnv — bundled JAVA_HOME source of truth)
---

## Problem

Phase 3 rc5 clean-VM smoke (Test 6, 2026-05-14, calib-cleanvm) recorded JAVA_HOME in the About / Diagnostics pane as `—` even though the bundled Microsoft OpenJDK 17 is present and `vacalibration → openVA → InSilicoVA` rJava calls succeed during a calibration run.

Root cause: `src/main/index.ts:451` resolves `javaHome` for the diagnostics IPC handler by reading `process.env.JAVA_HOME ?? null` — i.e. the **Electron main-process env**. In packaged mode the bundled JRE path is only set inside `buildWorkerEnv()` (Plan 03-02), which mutates the **child Rscript spawn env**, not the main process. So the user's machine-level `JAVA_HOME` is what gets reported; on calib-cleanvm there is none → `null` → `—`.

This is a diagnostics-only bug — it does NOT affect actual calibration runs, which work because the worker spawn env is correct. But it does mean the About pane silently misreports a constraint the user can act on, and Phase 3 W-2 lock acceptance can't visually confirm the bundled JRE.

Documented in STATE.md as rc6 backlog "#21". Caught as a Phase 3 OBSERVATION (not BLOCKING) so rc5 still PASSed.

## Solution

One-line fix at `src/main/index.ts:451`: resolve the bundled JAVA_HOME the same way the worker spawn does. The simplest shape — extract the bundled-path resolver from `rscript.ts` into a shared helper (or just inline-call it) and prefer it over `process.env.JAVA_HOME` in packaged mode:

```ts
javaHome: packagedJavaHomePath() ?? process.env.JAVA_HOME ?? null,
```

Where `packagedJavaHomePath()` returns `path.join(process.resourcesPath, 'jre')` (or whatever path `buildWorkerEnv()` uses) when `app.isPackaged`, else `null`. Mirrors the rscript-resolver pattern from 03-02.

Dev mode keeps reading `process.env.JAVA_HOME` since there is no bundled JRE on the Mac dev machine — same fallback chain as `rscriptPath` resolution.

Smoke this by re-running Test 6 on calib-cleanvm against rc6: About pane should show the bundled `…\resources\jre\jdk-17.x.y+z` path instead of `—`.
