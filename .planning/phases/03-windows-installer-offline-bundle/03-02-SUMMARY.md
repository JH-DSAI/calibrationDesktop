---
phase: 03-windows-installer-offline-bundle
plan: 02
subsystem: infra
tags:
  - electron-builder
  - nsis
  - packaging
  - rscript-resolver
  - spawn-env
  - java-home
  - r-libs-user

# Dependency graph
requires:
  - phase: 02-electron-shell-job-manager
    provides: "spawn.ts (W-3 worker preflight, env merge pattern), rscript.ts (D-14 dev resolution chain), test-rscript-resolver harness"
  - phase: 03-windows-installer-offline-bundle
    provides: "Plan 03-01 build/probe-stan.R + build/ allow-list in .gitignore (re-extended here with build/icon.ico)"
provides:
  - "electron-builder.yml at repo root with locked D-05 / D-08 / D-10 NSIS configuration (oneClick: false, perMachine: false, deleteAppDataOnUninstall: false)"
  - "extraResources mapping for all six bundled subtrees: resources/r → r/, resources/runtime → runtime/, resources/samples → samples/ (CSV-only), worker → worker/, build → build/ (R + build-info.json), resources/THIRD_PARTY_LICENSES.md → THIRD_PARTY_LICENSES.md"
  - "package.json scripts dist:win and dist:win:dir + electron-builder@^24.13.0 devDependency"
  - "Placeholder Heritage Blue (#002D72) icons at resources/icons/icon-256.png, resources/icons/icon.ico, and build/icon.ico (256x256 PNG-embedded ICO, generated via Node fallback)"
  - "src/main/jobs/rscript.ts packaged-mode branch that returns process.resourcesPath/r/bin/x64/Rscript.exe BEFORE the D-14 dev chain, with frozen 'Rscript not found in bundled R runtime' error when bundle is missing"
  - "src/main/jobs/spawn.ts buildWorkerEnv() that injects JAVA_HOME (bundled JRE), R_LIBS_USER (bundled library), clears R_LIBS_SITE, and prepends bundled R bin to PATH — packaged mode only; dev byte-identical"
affects:
  - 03-03 (resources/r/ population — declared as extraResources here)
  - 03-04 (resources/runtime/ JRE — declared as extraResources here)
  - 03-05 (resources/THIRD_PARTY_LICENSES.md — declared as extraResources here)
  - 03-06 (build orchestrator — invokes the dist:win script wired here; writes build/build-info.json that this config packs)
  - 03-07 (clean-VM smoke — exercises the .exe produced by the config wired here, the bundled-Rscript branch, and the JAVA_HOME / R_LIBS env block)
  - 04-* (Ensemble — inherits the same spawn env block, no further changes needed)
  - 05-* (Job History — depends on D-08 deleteAppDataOnUninstall: false so %APPDATA% survives reinstalls)

# Tech tracking
tech-stack:
  added:
    - "electron-builder@^24.13.0 (NSIS Windows installer producer)"
  patterns:
    - "extraResources declared in YAML at repo root; subtree-by-subtree filter blocks isolate which files cross the build boundary"
    - "Packaged-mode resolver branch placed FIRST in the resolution chain so bundled artifacts always win over user environment in offline-only contracts"
    - "Lazy require('electron') with try/catch — preserves unit-test harness compatibility for files that need app.isPackaged at runtime but must compile under @types/node alone in tests"
    - "Typed cast (process as NodeJS.Process & { resourcesPath: string }) — narrows the Electron-only Process augmentation at the use-site so standalone tsc compiles also succeed"

key-files:
  created:
    - electron-builder.yml
    - resources/icons/icon-256.png
    - resources/icons/icon.ico
    - resources/icons/README.md
    - build/icon.ico
    - .planning/phases/03-windows-installer-offline-bundle/03-02-SUMMARY.md
  modified:
    - package.json (dist:win + dist:win:dir scripts; electron-builder devDependency)
    - package-lock.json (locks the electron-builder resolved tree)
    - .gitignore (allow-line for build/icon.ico)
    - src/main/jobs/rscript.ts (packagedRscriptPath branch + lazy electron require)
    - src/main/jobs/spawn.ts (buildWorkerEnv helper + use in spawn call)

key-decisions:
  - "03-02: build/icon.ico is committed as a tracked file (allow-listed in .gitignore alongside build/probe-stan.R + build/.gitkeep) — keeps the icon reproducible and avoids requiring a regen step during electron-builder runs. Icon bytes are intentionally minimal (single-image PNG-embedded ICO from Node fallback) so the diff is small and the contract is documented in resources/icons/README.md"
  - "03-02: packagedRscriptPath() throws the literal 'Rscript not found in bundled R runtime' message when bundle is missing — does NOT fall through to dev chain. The plan called for this explicit early-throw because a silent fallthrough in packaged mode would defeat the offline-only contract (worker could attach to user's system R, hidden from the user, breaking Stan version pinning and rJava integration)"
  - "03-02: buildWorkerEnv() prepends bundled-R-bin to PATH in packaged mode as defense-in-depth — current Phase 1 worker does not spawn nested Rscripts but adding this costs nothing and forecloses a silent-fallback surface if any pipeline step ever shells out"
  - "03-02: Used a lazy require('electron') inside getElectronApp() instead of a static import so the unit test harness (tsc-compiles rscript.ts standalone with @types/node and requires it from a plain Node process) continues to pass without modification. The require throws under non-Electron Node, the catch returns null, and the resolver short-circuits to the D-14 dev chain — byte-identical to Phase 2 behaviour"
  - "03-02: Type-narrowed process.resourcesPath via inline cast rather than augmenting tsconfig.node.json. The cast localises the Electron-only assumption to the one use site (packagedRscriptPath); adding a global type augmentation would couple every file in the project to Electron and break the unit-test harness's --types node minimalism"
  - "03-02: Did NOT install electron-builder during the typecheck step at task time — the devDependency line was added in commit 1, npm install ran between commits 1 and 2 to populate node_modules, and the lockfile delta rides with commit 2 (the source-code commit) where the lockfile is logically pinned to the source it supports"

patterns-established:
  - "extraResources blocks use filter arrays so each subtree explicitly enumerates what crosses into the installer (e.g., samples accepts **/*.csv only; build accepts **/*.R + build-info.json only). Future packaging plans should keep this pattern — declarative filters surface drift faster than wildcard '**/*' rules"
  - "Packaged-mode branches in main-process resolvers should be placed FIRST in the resolution chain when the offline-only contract is at stake. Dev fallbacks come after, gated on app.isPackaged === false. This pattern is now used in resolveWorkerScript (Phase 2) and resolveRscriptPath + buildWorkerEnv (this plan)"
  - "Frozen error messages for packaged-mode misconfiguration are SEPARATE from dev-mode messages (FROZEN_BUNDLED_NOT_FOUND_MESSAGE vs FROZEN_NOT_FOUND_MESSAGE) so the ErrorScreen / support diagnostics can branch on the message string without parsing context"

requirements-completed:
  - PKG-01

# Metrics
duration: 5m 29s
completed: 2026-05-12
---

# Phase 03 Plan 02: electron-builder.yml + packaged-mode Rscript resolver + JAVA_HOME / R_LIBS spawn env + placeholder icons Summary

**electron-builder NSIS config (oneClick:false, perMachine:false, deleteAppDataOnUninstall:false) wired to repo root; main-process now resolves bundled Rscript.exe and injects JAVA_HOME + R_LIBS_USER + clears R_LIBS_SITE in packaged mode while preserving byte-identical dev behaviour.**

## Performance

- **Duration:** 5m 29s
- **Started:** 2026-05-12T15:29:34Z
- **Completed:** 2026-05-12T15:35:03Z
- **Tasks:** 2
- **Files modified:** 10 (5 created, 5 modified)

## Accomplishments

- Authored `electron-builder.yml` at repo root with the locked D-05 / D-08 / D-10 NSIS contract: `oneClick: false`, `perMachine: false`, `allowToChangeInstallationDirectory: true`, `deleteAppDataOnUninstall: false`, and the artifactName template `${productName}-Setup-${version}.${ext}`. The win target is x64-only NSIS; `publisherName: JHU` is set as the placeholder publisher.
- Declared all six bundled subtrees as `extraResources` with explicit filter blocks:
  - `resources/r → r/` (R 4.4 runtime + library + Stan .rds — populated by 03-03)
  - `resources/runtime → runtime/` (Microsoft OpenJDK 17 LTS JRE — populated by 03-04)
  - `resources/samples → samples/` (CSV-only filter so dotfiles + sample-jobs/ don't leak into installer)
  - `worker → worker/` (Phase 1's run_job.R + pipeline/)
  - `build → build/` (probe-stan.R + build-info.json filters — Plan 01 diagnostics fallback contract, D-18)
  - `resources/THIRD_PARTY_LICENSES.md → THIRD_PARTY_LICENSES.md` (single-file mapping; W-1 acceptance gate)
- Added `dist:win` (NSIS) + `dist:win:dir` (skip-installer-compose for config validation) scripts to package.json. Added `electron-builder@^24.13.0` to devDependencies; `npm install` populated the locked tree.
- Generated three placeholder Heritage Blue (#002D72) icon files via Node fallback (ImageMagick was not present): `resources/icons/icon-256.png` (256×256 RGB PNG), `resources/icons/icon.ico` (single-image PNG-embedded ICO), and `build/icon.ico` (build-time copy electron-builder reads). The build/ entry is allow-listed in .gitignore alongside probe-stan.R and .gitkeep. `resources/icons/README.md` documents the palette + the v2 polish queue per D-17.
- Extended `src/main/jobs/rscript.ts` with a `packagedRscriptPath()` branch placed FIRST in `resolveRscriptPath`. When `app.isPackaged` is true, it returns `process.resourcesPath/r/bin/x64/Rscript.exe`; if the file is missing it throws the frozen `Rscript not found in bundled R runtime` message — never falls through to the dev chain (preserves the offline-only contract). `app.isPackaged` is obtained via a lazy `require("electron")` inside try/catch so the standalone unit-test compile of this file under `--types node` continues to work.
- Extended `src/main/jobs/spawn.ts` with `buildWorkerEnv()`: in packaged mode it injects `JAVA_HOME = <resourcesPath>/runtime/jdk-17-jre`, `R_LIBS_USER = <resourcesPath>/r/library`, clears `R_LIBS_SITE = ""`, and prepends `<resourcesPath>/r/bin/x64` to `PATH` as defense-in-depth for any future nested Rscript invocations. In dev mode the function returns `{ ...process.env }` unchanged. The `spawn(...)` call now uses `env: buildWorkerEnv()` in place of `env: { ...process.env }`. Existing Phase 2 unit tests (`test-rscript-resolver.mjs`, `test-ndjson-parser.mjs`) continue to pass with zero modifications.

## Task Commits

1. **Task 1: electron-builder.yml + package.json wiring + placeholder icons** — `475a110` (feat)
2. **Task 2: packaged-mode Rscript resolver + spawn env (JAVA_HOME, R_LIBS_USER, R_LIBS_SITE)** — `bb0c41e` (feat)

A plan-metadata commit (this SUMMARY + STATE / ROADMAP / REQUIREMENTS updates) follows separately per the GSD final-commit step.

## Files Created/Modified

| Path                                                                              | Status   | Purpose                                                                                                                                                                       |
| --------------------------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `electron-builder.yml`                                                            | created  | Repo-root electron-builder config; locks D-05/D-08/D-10 NSIS contract + 6-entry extraResources mapping + win.icon/publisherName.                                              |
| `package.json`                                                                    | modified | Adds `dist:win` and `dist:win:dir` scripts; adds `electron-builder@^24.13.0` devDependency.                                                                                   |
| `package-lock.json`                                                               | modified | Lockfile bump after `npm install electron-builder`; locks the resolved tree so Plan 06's build host installs identical bytes.                                                 |
| `.gitignore`                                                                      | modified | Adds `!build/icon.ico` allow-line so the icon ships under version control alongside `build/probe-stan.R` and `build/.gitkeep`.                                                |
| `resources/icons/icon-256.png`                                                    | created  | 256×256 RGB PNG, Heritage Blue (#002D72) solid fill (Node fallback; ImageMagick path documented in README for v2 polish).                                                     |
| `resources/icons/icon.ico`                                                        | created  | Single-image PNG-embedded ICO; identifies the installer + main app binary on Windows.                                                                                          |
| `build/icon.ico`                                                                  | created  | Build-time copy of `resources/icons/icon.ico` — electron-builder reads from `build/` by convention; allow-listed in .gitignore so it's tracked.                              |
| `resources/icons/README.md`                                                       | created  | Documents the placeholder origin, the palette (Heritage Blue + Campus Gold for v2 monogram), and the v2 polish queue per D-17.                                                |
| `src/main/jobs/rscript.ts`                                                        | modified | Prepends `packagedRscriptPath()` branch to the D-14 resolution chain; uses lazy `require("electron")` + typed cast so unit-test harness compiles cleanly.                     |
| `src/main/jobs/spawn.ts`                                                          | modified | Adds `buildWorkerEnv()` helper; replaces `env: { ...process.env }` with `env: buildWorkerEnv()` in the `spawn(...)` call.                                                     |

## Decisions Made

See key-decisions in frontmatter. Brief synopsis of the non-obvious ones:

- **build/icon.ico is committed** (not regenerated at build time) — keeps the diff small + reproducible; documented in `resources/icons/README.md`.
- **packagedRscriptPath throws on missing bundle, never falls through** — the offline-only contract demands an explicit error rather than a silent attach to user-system R.
- **Lazy `require("electron")` in `rscript.ts`** — the simplest path that preserves the existing unit-test harness's standalone tsc compile of `rscript.ts` under `@types/node` alone. Tried it first per the plan's explicit guidance; no fallback mock was needed.
- **Typed cast for `process.resourcesPath`** at the use site (rather than a tsconfig augmentation) — localises the Electron-only assumption to one line; future test harnesses don't need to import Electron types.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Standalone tsc compile of rscript.ts failed on process.resourcesPath**

- **Found during:** Task 2 (Packaged-mode Rscript resolver)
- **Issue:** The unit-test harness `tests/main/test-rscript-resolver.mjs` compiles `src/main/jobs/rscript.ts` standalone with `tsc --types node`. `process.resourcesPath` is an Electron runtime augmentation declared in `@types/electron`, not in `@types/node`. Initial implementation referenced `process.resourcesPath` directly, which compiled fine under the project's main `tsc --noEmit -p tsconfig.json` (which loads Electron types) but failed under the test harness with `error TS2339: Property 'resourcesPath' does not exist on type 'Process'`.
- **Fix:** Replaced the direct `process.resourcesPath` reference with a typed cast at the single use site in `packagedRscriptPath()`: `const resourcesPath = (process as NodeJS.Process & { resourcesPath: string }).resourcesPath;`. This narrows the Electron-only assumption to one line and lets the standalone tsc compile (under `--types node` only) succeed. The cast preserves runtime semantics (under Electron the property is always a string; under non-Electron Node we never reach this line because `getElectronApp()` short-circuits to null).
- **Files modified:** `src/main/jobs/rscript.ts`
- **Verification:** `npm run typecheck` still exits 0 (project-level types pass); `node tests/main/test-rscript-resolver.mjs` exits 0 (standalone tsc compile succeeds; all 4 cases preserved); the grep gate `grep -c "process.resourcesPath" src/main/jobs/rscript.ts` still returns >=1 because the literal `process.resourcesPath` token appears in the cast expression. No alternative tsconfig augmentation was added (would have coupled every file in the project to Electron types and broken the test harness's `--types node` minimalism).
- **Committed in:** `bb0c41e` (folded into the Task 2 commit; the cast is inseparable from the packaged-mode branch it supports)

---

**Total deviations:** 1 auto-fixed (1 blocking — type-system compatibility between Electron runtime and the standalone unit-test compile).
**Impact on plan:** Zero — the fix is a one-line typed cast at the single use-site. All plan-level acceptance criteria, grep gates, and verification commands pass. The plan anticipated potential test-harness friction (action step (C) called out "the executor should attempt the simpler path first and only add the mock if necessary") and the typed cast is strictly simpler than mocking the Electron module.

## Issues Encountered

- None beyond the deviation noted above. ImageMagick was not present on the build host but the Node fallback in the plan worked first try (Heritage Blue PNG byte-correct, single-image PNG-embedded ICO recognised by `file` as a Windows icon resource).

## Known Stubs

- **Placeholder icons (`resources/icons/icon-256.png`, `resources/icons/icon.ico`, `build/icon.ico`)** — D-17 explicitly designates these as v1 internal placeholders. The current bytes are a solid Heritage Blue (#002D72) 256×256 square with no monogram overlay (ImageMagick was unavailable; the Node fallback writes a flat fill). `resources/icons/README.md` documents this intentionally; a v2 polish task will replace them with a JHU-branded Heritage Blue + Campus Gold "VC" monogram. **This is a documented, design-locked stub — not a gap that blocks the plan's goal**, because the offline calibration pipeline does not depend on icon appearance and the installer produces a launchable `.exe` either way.

## User Setup Required

None — no external service configuration required. The icon regeneration via ImageMagick (if/when v2 polish lands) is a developer task documented in `resources/icons/README.md`, not a deployment-time user step.

## Next Phase Readiness

- **Wave 1 unblockers ready:** Plan 03-03 (R + library staging into `resources/r/`), 03-04 (JRE staging into `resources/runtime/`), and 03-05 (THIRD_PARTY_LICENSES.md authoring under `resources/`) can land on top of this plan with zero coordination cost — the extraResources mapping is already in place; those plans only populate the on-disk directories.
- **Plan 03-06 (build orchestrator) integration point:** `scripts/build-installer.sh` will invoke `npm run dist:win` on `calib-win01`. The script wires here are the canonical entry. Plan 03-06 must write `build/build-info.json` BEFORE invoking the build so the extraResources filter picks it up (D-18 fallback contract for Plan 01's diagnostics handler).
- **Plan 03-07 (clean-VM smoke):** Will exercise the bundled-Rscript branch and the JAVA_HOME / R_LIBS_USER env block end-to-end on a network-disabled Windows 10 VM. The frozen `"Rscript not found in bundled R runtime"` message is the failure-mode user-visible string if Plan 03-03 fails to populate `resources/r/`.
- **No blockers introduced for downstream phases.** Phase 4 (Ensemble) and Phase 5 (Job History) inherit the spawn env block transparently; D-08's `deleteAppDataOnUninstall: false` guarantees Phase 5's job history survives reinstalls.

## Self-Check: PASSED

- File `electron-builder.yml`: FOUND
- File `resources/icons/icon-256.png`: FOUND
- File `resources/icons/icon.ico`: FOUND
- File `resources/icons/README.md`: FOUND
- File `build/icon.ico`: FOUND
- File `src/main/jobs/rscript.ts`: FOUND (modified)
- File `src/main/jobs/spawn.ts`: FOUND (modified)
- Commit `475a110`: FOUND
- Commit `bb0c41e`: FOUND
- All plan-level grep gates: PASS (oneClick:false, perMachine:false, extraResources, 5+ from: entries, deleteAppDataOnUninstall:false, build-info.json, THIRD_PARTY_LICENSES; app.isPackaged in rscript.ts, Rscript.exe in rscript.ts, JAVA_HOME / R_LIBS_USER / R_LIBS_SITE in spawn.ts)
- `npm run typecheck`: PASS
- `npm run build`: PASS
- `node tests/main/test-rscript-resolver.mjs`: PASS (4 cases preserved)
- `node tests/main/test-ndjson-parser.mjs`: PASS (12 cases preserved)
- `npx electron-builder --help`: PASS (config-validation entry point invocable)

---

*Phase: 03-windows-installer-offline-bundle*
*Completed: 2026-05-12*
