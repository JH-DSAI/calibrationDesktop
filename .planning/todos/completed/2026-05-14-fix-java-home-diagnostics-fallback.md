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

## Resolution

**Fixed in quick plan 260515-kd3 (2026-05-15). Commit: 1539865**

### What was done

1. **`src/main/jobs/spawn.ts`** — Added a module-private constant `BUNDLED_JRE_REL = path.join("runtime", "jdk-17-jre")` as the single source of truth for the bundled JRE path segment. Exported a new `packagedJavaHomePath()` helper that returns the absolute bundled JRE path when `app.isPackaged` is true AND the directory exists on disk, else `null`. Refactored `buildWorkerEnv()` to derive `bundledJre` from `BUNDLED_JRE_REL` rather than rebuilding the literal inline.

2. **`src/main/index.ts`** — Added `import { packagedJavaHomePath } from "./jobs/spawn"` and updated the `shellGetDiagnostics` handler's `javaHome` field from `process.env.JAVA_HOME ?? null` to `packagedJavaHomePath() ?? process.env.JAVA_HOME ?? null`.

### Path-literal correction

The original todo body speculated the bundled JRE path was `<resourcesPath>/jre`. The correct layout (per Plan 03-02 / 03-04) is `<resourcesPath>/runtime/jdk-17-jre`. The actual path was confirmed by reading `src/main/jobs/spawn.ts:104-108` directly. The About pane will now show `…\resources\runtime\jdk-17-jre`, not `…\resources\jre\jdk-17.x.y+z`.

### Design notes

- **Single source of truth enforced:** The string `"jdk-17-jre"` appears in exactly one location across both files (the `BUNDLED_JRE_REL` constant in spawn.ts). Drift between the worker spawn env and the diagnostics handler is structurally impossible.
- **Best-effort behavior:** `packagedJavaHomePath()` returns `null` (does NOT throw) when the bundled JRE directory is missing in packaged mode — matches the diagnostics handler's existing best-effort treatment of `rscriptPath` / `rVersion` / `vacalibrationVersion`.
- **Dev mode preserved:** When `!app.isPackaged`, `packagedJavaHomePath()` returns `null` and the chain falls through to `process.env.JAVA_HOME` — no regression for the macOS dev workflow.

### Verification status

- Source-tree gates passed: `npx tsc --noEmit -p tsconfig.node.json` clean; grep assertions per plan all pass.
- Visual confirmation deferred: re-run Phase 3 Test 6 on calib-cleanvm against rc6 (or successor). The About / Diagnostics pane JAVA_HOME field should show `…\resources\runtime\jdk-17-jre` instead of `—`.
