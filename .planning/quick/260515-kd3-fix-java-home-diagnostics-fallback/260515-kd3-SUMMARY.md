---
phase: quick
plan: 260515-kd3
subsystem: diagnostics
tags: [electron, typescript, java-home, diagnostics, spawn, ipc]

requires:
  - phase: 03-windows-installer
    provides: buildWorkerEnv() in spawn.ts that injects JAVA_HOME into the child Rscript spawn env

provides:
  - packagedJavaHomePath() exported from src/main/jobs/spawn.ts — single-source-of-truth bundled JRE path resolver for diagnostics
  - shellGetDiagnostics handler now reports bundled JRE path in packaged mode instead of (typically empty) process.env.JAVA_HOME

affects: [03-windows-installer, diagnostics, About-pane, rc6-smoke]

tech-stack:
  added: []
  patterns:
    - BUNDLED_JRE_REL module constant pattern — path-segment constant in spawn.ts acts as single source of truth; both buildWorkerEnv() and packagedJavaHomePath() derive from it, preventing path-literal drift

key-files:
  created: []
  modified:
    - src/main/jobs/spawn.ts (lines 82-118 — BUNDLED_JRE_REL constant + packagedJavaHomePath() helper; line 144 — buildWorkerEnv() refactored to use BUNDLED_JRE_REL)
    - src/main/index.ts (line 24 — new import; line 453 — javaHome resolution chain updated)
    - .planning/todos/completed/2026-05-14-fix-java-home-diagnostics-fallback.md (moved from pending via git mv + Resolution section appended)

key-decisions:
  - "260515-kd3: packagedJavaHomePath() returns null (not throws) when bundled JRE dir is missing in packaged mode — matches best-effort treatment of rscriptPath/rVersion/vacalibrationVersion in the same diagnostics handler"
  - "260515-kd3: path literal runtime/jdk-17-jre lives in BUNDLED_JRE_REL constant in spawn.ts; both buildWorkerEnv() and packagedJavaHomePath() reference it — structural prevention of drift"

patterns-established:
  - "Diagnostics-vs-spawn alignment: export a packagedFooPath() helper from the spawn module; diagnostics handler imports and calls it with a null-fallback chain (packaged ?? env ?? null)"

requirements-completed: []

duration: 8min
completed: 2026-05-15
---

# Quick Plan 260515-kd3: Fix JAVA_HOME Diagnostics Fallback Summary

**Exported `packagedJavaHomePath()` from spawn.ts backed by a `BUNDLED_JRE_REL` constant, wired into the shellGetDiagnostics handler so the About pane reports the bundled JRE path the worker spawn env actually injects instead of the (empty) main-process JAVA_HOME**

## Performance

- **Duration:** ~8 min
- **Started:** 2026-05-15T00:00:00Z
- **Completed:** 2026-05-15T00:08:00Z
- **Tasks:** 2
- **Files modified:** 3 (spawn.ts, index.ts, todo file move)

## Accomplishments

- Added `BUNDLED_JRE_REL = path.join("runtime", "jdk-17-jre")` module-private constant to `spawn.ts` as the single source of truth for the bundled JRE path segment — structural prevention of drift between worker spawn env and diagnostics handler
- Exported `packagedJavaHomePath()` helper from `spawn.ts` following the existing `packagedRscriptPath()` pattern from `rscript.ts`, with best-effort (no-throw) semantics matching the diagnostics handler's existing treatment of `rscriptPath`/`rVersion`/`vacalibrationVersion`
- Updated `shellGetDiagnostics` IPC handler in `index.ts` to resolve `javaHome` as `packagedJavaHomePath() ?? process.env.JAVA_HOME ?? null`; dev mode falls through to `process.env.JAVA_HOME` unchanged
- Moved pending todo to completed via `git mv` and appended `## Resolution` section with path-literal correction, design notes, and rc6 smoke verification path

## Task Commits

1. **Task 1: Add packagedJavaHomePath() helper and wire into diagnostics handler** - `1539865` (feat)
2. **Task 2: Move pending todo to completed with Resolution section** - `c36b430` (chore)

## Files Created/Modified

- `src/main/jobs/spawn.ts` — Added `BUNDLED_JRE_REL` constant (line 90), `packagedJavaHomePath()` exported function (lines 115-118), refactored `buildWorkerEnv()` bundledJre derivation to use `BUNDLED_JRE_REL` (line 144)
- `src/main/index.ts` — Added `import { packagedJavaHomePath } from "./jobs/spawn"` (line 24), changed `javaHome:` line from `process.env.JAVA_HOME ?? null` to `packagedJavaHomePath() ?? process.env.JAVA_HOME ?? null` (line 453)
- `.planning/todos/completed/2026-05-14-fix-java-home-diagnostics-fallback.md` — Moved from `pending/` via `git mv`; `## Resolution` section appended

## Decisions Made

- `packagedJavaHomePath()` uses `fs.existsSync()` and returns `null` on missing dir (does NOT throw) — aligns with the diagnostics handler's best-effort contract. The worker spawn env (`buildWorkerEnv()`) does not existence-check the JRE either; an actually-missing JRE surfaces as an rJava calibration-time failure, which is the correct error boundary.
- Path literal `runtime/jdk-17-jre` lives in a single `BUNDLED_JRE_REL` constant in `spawn.ts`; `buildWorkerEnv()` and `packagedJavaHomePath()` both reference it — prevents silent drift.
- `spawn.ts` already statically imports `app` from electron (line 30), so no lazy-require gymnastics needed (unlike `rscript.ts` which uses lazy require due to its standalone test harness).

## Path-Literal Correction

The original todo body speculated the bundled JRE path was `<resourcesPath>/jre`. Reading `src/main/jobs/spawn.ts:104-108` confirmed the actual layout from Plan 03-02 / 03-04 is `<resourcesPath>/runtime/jdk-17-jre`. The About pane will show `…\resources\runtime\jdk-17-jre` (not `…\resources\jre\jdk-17.x.y+z`).

## Verification Status

- **Source-tree gates passed:**
  - `npx tsc --noEmit -p tsconfig.node.json` — clean, no new errors
  - `grep -c '"jdk-17-jre"' src/main/jobs/spawn.ts src/main/index.ts` — 1 in spawn.ts, 0 in index.ts (single source of truth confirmed)
  - `grep -c 'process.env.JAVA_HOME' src/main/index.ts` — 1 (dev-mode fallback preserved)
  - `grep -n 'packagedJavaHomePath' src/main/jobs/spawn.ts src/main/index.ts` — export in spawn.ts, import + usage in index.ts
- **Visual confirmation deferred:** Re-run Phase 3 Test 6 on calib-cleanvm against rc6 (or successor installer). About / Diagnostics pane JAVA_HOME field should show `…\resources\runtime\jdk-17-jre` instead of `—`.

## Moved Todo

`.planning/todos/completed/2026-05-14-fix-java-home-diagnostics-fallback.md` — moved from `pending/` via `git mv` (rename tracked in history). Contains the original problem description plus the new `## Resolution` section recording the path-literal correction and verification path.

## Deviations from Plan

None — plan executed exactly as written.

## Issues Encountered

None.

## Next Phase Readiness

- Fix is source-tree complete and type-check verified. Queued as rc6 smoke item: re-run Phase 3 Test 6 on calib-cleanvm to confirm the About pane displays `…\resources\runtime\jdk-17-jre` instead of `—`.
- No other source files were touched. The remaining pending todo (rc6 #22 — startup loading screen) is unchanged.

---
*Phase: quick*
*Completed: 2026-05-15*

## Self-Check: PASSED

- `src/main/jobs/spawn.ts` exists: FOUND
- `src/main/index.ts` exists: FOUND
- `.planning/todos/completed/2026-05-14-fix-java-home-diagnostics-fallback.md` exists: FOUND
- Commit `1539865` exists: FOUND
- Commit `c36b430` exists: FOUND
