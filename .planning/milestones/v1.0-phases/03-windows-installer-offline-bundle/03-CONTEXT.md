# Phase 3: Windows Installer + Offline Bundle - Context

**Gathered:** 2026-05-12
**Status:** Ready for planning
**Mode:** Smart-discuss batch — user accepted all 8 proposed defaults without deep-dive.

<domain>
## Phase Boundary

Produce a single NSIS `.exe` from Electron Builder that bundles:

1. The Phase 2 Electron app (`out/main`, `out/preload`, `out/renderer` from `npm run build`).
2. R 4.4.x for Windows — runtime + private library with pinned dependencies (`vacalibration`, `rstan`, `StanHeaders`, `jsonlite`, `readr`, transitive deps).
3. Microsoft OpenJDK 17 LTS **JRE** — required because `vacalibration → openVA → InSilicoVA` depends on `rJava` which fails to load without `JAVA_HOME` pointing at a real JDK/JRE.
4. Pre-compiled Stan `.rds` files (`seqcalib.rds`, `seqcalib_mmat.rds`) — fetched from `calib-win01` at build time, NOT recompiled on user machines.
5. The three sample CSVs (`sample_eava_neonate.csv`, `sample_insilicova_neonate.csv`, `sample_interva_neonate.csv`) under `resources/samples/`.
6. The Phase 1 R worker (`worker/run_job.R` + `worker/pipeline/*.R`).

Phase 3 also delivers the first-launch sample loader (UI-08) — three "Load sample" buttons on the New-job view that fill the form with bundled-CSV defaults.

Validation target: a **clean Windows 10 x64 VM** with no network and no pre-installed R / Java / Rtools. The installer must install, the app must launch, EAVA sample must complete end-to-end, exports must work, and uninstall must remove the bundle (user data dir preserved across reinstalls).

This phase runs the build on `calib-win01` via SSH (per `AUTOMATION.md`) because Mac dev cannot cross-build NSIS reliably. The Stan `.rds` are scp'd from `calib-win01` where Phase 1 compiled them.

The phase is proven done when:
1. `electron-builder` on `calib-win01` produces a single `.exe` (PKG-01).
2. A clean Win10 VM with no network can install → launch → load EAVA sample → run end-to-end → export → uninstall (PKG-05).
3. App startup verifies the bundled `.rds` load (PKG-03) and surfaces a frozen DESIGN.md §5 error if they don't.
4. UI-08 sample buttons work without any user CSV-browsing.

</domain>

<decisions>
## Implementation Decisions

All eight gray areas below were proposed by the discuss step and accepted by the user without deep-dive ("None — accept all defaults"). They are locked for downstream planning.

### Build orchestration

- **D-01 (build host):** electron-builder runs on `calib-win01` via SSH using the existing AUTOMATION.md pattern. Mac dev cannot cross-build NSIS reliably (NSIS toolchain is Windows-only; signing and certificate paths fail on cross-build). Build script lives at `scripts/build-installer.sh` on Mac dev — it: (1) syncs the repo to the VM via rsync over SSH, (2) runs `npm ci && npm run build && npx electron-builder --win nsis` on the VM, (3) scp's the resulting `.exe` back to `dist/` on Mac dev. Reproducible because all build-time inputs (R version, Java path, Stan .rds) are pinned to a known VM state.

- **D-02 (R runtime acquisition):** Build script downloads `R-4.4.1-win.exe` from CRAN (https://cran.r-project.org/bin/windows/base/old/) to a staging directory on `calib-win01`, runs a silent install (`/SILENT /DIR="..."`), then copies the needed subset — `bin/`, `library/`, `etc/`, `share/` — into `resources/r/` for electron-builder to pick up via `extraResources`. The R version is pinned in `scripts/build-installer.sh`; bumping it requires a deliberate edit. We do NOT use R-portable (no official portable build; the silent-install path is more reliable).

- **D-03 (Java JRE):** Microsoft OpenJDK 17 LTS JRE. License: GPLv2 + Classpath Exception (redistribution allowed; license notice included in the installer's third-party licenses doc at `resources/THIRD_PARTY_LICENSES.md`). Bundled to `resources/runtime/jdk-17-jre/`. Estimated size: ~80 MB unpacked. Eclipse Temurin JRE 17 was considered as an alternative but the build VM already runs Microsoft OpenJDK, so we stay consistent.

- **D-04 (Stan `.rds` source):** Build script scp's `seqcalib.rds` and `seqcalib_mmat.rds` from `calib-win01:~/calibrationDesktop/resources/r/library/vacalibration/stan/` into `resources/r/library/vacalibration/stan/` BEFORE electron-builder runs. These files were Stan-compiled on `calib-win01` during Phase 1 verification (DESIGN.md §4.3). They are NOT rebuilt during the installer build (would require running Stan compilation again, ~30-60s per model). The build script asserts file size + mtime before packaging.

### Installer behavior

- **D-05 (install scope):** Per-user install. NSIS frontmatter: `oneClick: false`, `perMachine: false`. Target path: `%LOCALAPPDATA%\Programs\VA-Calibration-Desktop\` (electron-builder's default for per-user installs). No admin rights required, which simplifies the clean-VM smoke test (no UAC prompts during install). User data lives at `%APPDATA%\va-calibration-desktop\` (electron's default per `app.getPath('userData')`).

- **D-06 (UI-08 first-launch UX):** Three "Load sample" buttons appear on the New-job view, NOT a separate welcome wizard. Layout: a small "Load sample" affordance above the form's algorithm selector — clicking "Load EAVA sample" / "Load InSilicoVA sample" / "Load InterVA sample" populates the form with the corresponding bundled CSV path (from `resources/samples/`) and sane defaults (algorithm matches button, age_group="neonate", country="Mozambique", missmat_type="prior", nMCMC=2000, nBurn=1000, nThin=1). The user can run immediately or edit any field before Run. This is a single Phase 2 form augmentation, not a new view. The full first-launch wizard (DIST-02) is v2 polish, deferred.

- **D-07 (JAVA_HOME plumbing):** The Electron main process sets `JAVA_HOME` to the bundled JRE path in the `spawn(..., { env: { ...process.env, JAVA_HOME: <bundledJre> } })` call from Phase 2's `src/main/jobs/spawn.ts`. No PowerShell wrapper script. The bundled JRE path resolves via `app.isPackaged ? path.join(process.resourcesPath, "runtime", "jdk-17-jre") : null` — null in dev so the user's system JAVA_HOME is used. Phase 2's `resolveRscriptPath()` is extended in the same file to resolve the bundled `Rscript.exe` when `app.isPackaged` and fall back to the existing dev resolver (env VACAL_RSCRIPT → PATH) otherwise.

- **D-08 (reinstall + uninstall):** NSIS `oneClick: false` produces a standard installer with progress page + finish page. Reinstalling overwrites the install directory entirely. The uninstaller removes the install directory but **preserves the user data dir** (`%APPDATA%\va-calibration-desktop\`) so job history survives upgrades and reinstalls — sets up Phase 5 history. Uninstaller does NOT prompt to delete user data in v1 (that's a v2 polish; for now it's intentionally non-destructive).

### Claude's Discretion

Implementation details not requiring user judgment:

- **D-09 (build-script structure):** Wrap the SSH+rsync+remote-npm steps in `scripts/build-installer.sh` (bash, runs on Mac dev). Script is idempotent; uses `set -euo pipefail`. Re-running over an existing checkout on the VM does a clean `npm ci` first. Logs to `dist/build-{timestamp}.log`.

- **D-10 (electron-builder config layout):** Add a `build` section to `package.json` (or split into `electron-builder.yml` if it grows >50 lines). `extraResources` field lists `resources/r`, `resources/runtime`, `resources/samples`, `worker`, and `resources/THIRD_PARTY_LICENSES.md`. `nsis` block: `oneClick: false`, `perMachine: false`, `allowToChangeInstallationDirectory: true`, `installerIcon`, `uninstallerIcon` (use a placeholder icon for v1 internal).

- **D-11 (R library install on the build VM):** Before bundling, the build script runs `Rscript -e "install.packages(c('vacalibration','rstan','StanHeaders','jsonlite','readr'), repos='https://cran.r-project.org', dependencies=TRUE)"` against a pinned snapshot repo (MRAN is deprecated — use `https://packagemanager.posit.co/cran/2025-01-01/` or similar dated snapshot) so the library is reproducible. The library lives in a private R_LIBS_USER path, NOT the system R library on `calib-win01`. The build copies the private library into `resources/r/library/` for packaging.

- **D-12 (worker spawn from packaged app):** In packaged mode the Electron main process spawns `path.join(process.resourcesPath, "r", "bin", "x64", "Rscript.exe")` with args `[path.join(process.resourcesPath, "worker", "run_job.R"), "--job", jobJson, "--out", outDir]`. Env: `JAVA_HOME` set to bundled JRE, `R_LIBS_USER` set to bundled `resources/r/library/`, `R_LIBS_SITE` cleared so the worker never sees the user's machine library. PATH is left alone.

- **D-13 (startup .rds verification — PKG-03):** Phase 2's Rscript probe at app start gets extended to also probe the .rds files. New IPC channel `shell:probe-stan-models` returns `{ ok: boolean, error?: string }`. Calls `Rscript -e` with a small one-liner that `readRDS()`'s each file. If either fails to load, the existing `ErrorScreen` overlay surfaces the frozen DESIGN.md §5 message "The bundled calibration model failed to load. Please reinstall or run diagnostics." (already in the `frozen_error` registry from Phase 1).

- **D-14 (clean-VM smoke test):** A second clean Windows 10 x64 VM (call it `calib-win02` or a snapshot) with **network adapter disabled** AND no R / Java / Rtools / Rstudio is the smoke target. Test sequence: install installer → launch app → click "Load EAVA sample" → Run → wait for done → View Results → Export zip → uninstall → confirm install directory removed and `%APPDATA%\va-calibration-desktop\` preserved. The smoke is documented in `scripts/smoke/phase-03-clean-vm.md` (parallels Phase 2's smoke checklist).

- **D-15 (logging in packaged mode):** Phase 2's electron-log already writes to `app.getPath('userData')/logs/main.log`. In packaged mode that resolves to `%APPDATA%\va-calibration-desktop\logs\main.log` automatically — no extra work. JOB-07 redaction guarantees stay in place.

- **D-16 (code signing scope):** Out of scope for Phase 3 per ROADMAP "Out of scope" line. DIST-01 (code signing) is deferred to v2. The unsigned `.exe` will trigger SmartScreen on first launch — acceptable for internal distribution; the smoke test documents this expected UX.

- **D-17 (installer assets / branding):** Use placeholder icons for v1 internal (a 256×256 PNG + .ico generated from the existing `src/renderer/src/assets/` Heritage Blue palette or a simple "VC" monogram). Polished branding is a v2 task.

- **D-18 (release artifact + version):** electron-builder produces `dist/VA-Calibration-Desktop-Setup-{version}.exe` based on `package.json` "version". Set version to `0.1.0` for the first internal release (matches the current `package.json` from Phase 2). Build metadata (commit SHA + build timestamp) is embedded via an `extraMetadata` field so it appears in About.

- **D-19 (UI-08 sample-button source data):** The three sample buttons reference the bundled CSV paths via `path.join(process.resourcesPath, "samples", "sample_<algo>_neonate.csv")`. In dev the path resolves relative to repo root via the existing `resources/samples/` directory. A new IPC channel `shell:resolve-sample-path(algorithm)` returns the absolute path; the form's `FileDropZone` simulates an "external CSV" attach using this path so the rest of the new-job pipeline (CSV preflight, JobJson construction, main-side `createJob`-copies-to-input.csv) is exactly the same as a user-drag-dropped run. Zero new code paths in the form.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Source of truth

- `DESIGN.md` (repo root) — authoritative design contract:
  - §4 (R runtime + Stan recompile + install layout) — esp. §4.3 (Stan .rds), §4.4 (install layout)
  - §5 (frozen error catalog — "The bundled calibration model failed to load...")
  - §6 (local data + privacy)
  - §10 (key risks — installer size acceptable per the v1 size note)
  - §11 (Windows VM + SSH automation)

- `AUTOMATION.md` (repo root) — SSH automation, calib-win01 access, key paths

### Project planning

- `.planning/PROJECT.md` — project scope, offline constraint
- `.planning/REQUIREMENTS.md` — this phase covers PKG-01..05 + UI-08
- `.planning/ROADMAP.md` §"Phase 3" — goal, success criteria, Java JRE discovery, ~570 MB size estimate

### Phase 1 / Phase 2 hand-offs

- `.planning/phases/01-r-worker-cli-on-windows/01-SUMMARY.md` — worker invocation contract; `Rscript run_job.R --job ... --out ...`
- `.planning/phases/01-r-worker-cli-on-windows/calib-win01-bootstrap-log.md` — Java/R install state on the build VM
- `.planning/phases/02-electron-shell-job-manager/02-CONTEXT.md` — D-14 dev Rscript resolver (to be extended for packaged mode in this phase)
- `.planning/phases/02-electron-shell-job-manager/02-03-SUMMARY.md` — `spawn.ts` Rscript spawn pattern; cwd handling
- `.planning/phases/02-electron-shell-job-manager/02-04-SUMMARY.md` — New-job form structure to augment with UI-08 buttons
- `.planning/phases/02-electron-shell-job-manager/02-VERIFICATION.md` — sign-off baseline

### External docs

- electron-builder NSIS reference — https://www.electron.build/nsis.html
- electron-builder `extraResources` — https://www.electron.build/contents
- CRAN R Windows base — https://cran.r-project.org/bin/windows/base/
- Microsoft OpenJDK 17 LTS — https://learn.microsoft.com/en-us/java/openjdk/download
- Posit Public Package Manager (dated snapshots) — https://packagemanager.posit.co/

### Sample data + worker (already in repo)

- `resources/samples/sample_eava_neonate.csv`, `sample_insilicova_neonate.csv`, `sample_interva_neonate.csv`
- `worker/run_job.R`, `worker/pipeline/*.R`

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable assets

- **Phase 2 spawn pipeline** (`src/main/jobs/spawn.ts`): already builds the child env per call. Extend `resolveRscriptPath()` with a packaged-mode branch (no behavior change in dev). Add `JAVA_HOME` to the env block — single-line change.
- **Phase 2 IPC probe pattern** (`src/main/index.ts`): `shell:probe-rscript` handler is the analog for the new `shell:probe-stan-models` handler. ErrorScreen rendering pattern in `App.tsx` already handles "blocking startup error" — extend the probe state to a 2-step check (rscript → stan).
- **Phase 2 frozen_error registry** (`worker/pipeline/cli.R` lines 21): `stan_load_failure` key already exists with the verbatim §5 message — the Stan probe surfaces this via the same path.

### Established patterns

- **NSIS perMachine: false** is the right default — installer doesn't require admin, smoke is simpler.
- **`resources` packaging**: electron-builder packs `resources/*` into the app's `resources` directory at install time, accessible via `process.resourcesPath` at runtime. The convention is already followed in Phase 2 (the worker's resolver expects `process.resourcesPath/worker/run_job.R` in packaged mode — D-12).
- **English only (UI-10)** — no i18n in v1. The three sample-button labels are inlined strings.

### Integration points

- **Worker spawn from packaged app** — When `app.isPackaged` is true, `spawn.ts` resolves all three of: `Rscript.exe` (from `resources/r/bin/x64/`), `JAVA_HOME` (from `resources/runtime/jdk-17-jre/`), `R_LIBS_USER` (from `resources/r/library/`). All paths are computed once at module load.
- **Stan .rds load probing** — runs once at app start via `shell:probe-stan-models`. On success the app continues; on failure ErrorScreen blocks the UI (same pattern as the existing Rscript probe).
- **UI-08 button flow** — The new buttons inject a path into the form state via a synthetic File object (mirror Phase 2's Browse path that uses `window.api.shell.readCsvHead` for header preflight). Reuses the existing form state and validation; the Run path is byte-identical to the user-drag-drop case.

</code_context>

<specifics>
## Specific Ideas

- The build script should fail fast with a clear error if any of these are missing on `calib-win01`: R 4.4+ installed, Microsoft OpenJDK 17 JRE installed, the two Stan `.rds` files present, the private R library populated with `vacalibration` + transitive deps. Don't silently substitute.
- The clean-VM smoke checklist should explicitly note: "Disable network adapter in VM settings BEFORE installer copy — proves PKG-04 offline operation."
- The "Load sample" buttons should set the form's `mode` field to "single" explicitly (locks the Ensemble disabled radio path — UI-01 / Phase 4 seam).
- The `THIRD_PARTY_LICENSES.md` doc must include: R license (GPLv2/GPLv3), Microsoft OpenJDK 17 LTS (GPLv2 + Classpath Exception), Electron (MIT), every R package in the bundled library, and every npm package in `node_modules` that ships in the installer (electron-builder generates a base list via `license` field, which we extend).
- The installer's About / version pane should show: app version, commit SHA, R version, JRE version, vacalibration version, Stan models hash. Helps support diagnostics. Already half-implemented via Phase 2's electron-log lifecycle events; surface via a "Diagnostics" menu item or About dialog in this phase.

</specifics>

<deferred>
## Deferred Ideas

- **Code signing (DIST-01)** — v2 external release polish; reduces SmartScreen friction.
- **Polished first-launch wizard (DIST-02)** — v2 polish; Phase 3 ships the minimum-viable sample buttons only.
- **Error-message audit (DIST-03)** — separate cross-cutting task post-v1.
- **Auto-update / squirrel.windows** — out of scope for v1; deliberately not wired so the installer stays simple.
- **macOS / Linux installers** — explicitly out of v1 per PROJECT.md.
- **Settings view (SET-01..03)** — v2; runtime/path picker UI is not in Phase 3.
- **Diagnostic export tool** — v2; users can manually zip the user-data dir if support requests it.

</deferred>

---

*Phase: 03-windows-installer-offline-bundle*
*Context gathered: 2026-05-12*
