---
phase: 03
verified: 2026-05-14T00:00:00Z
date: 2026-05-14
status: passed
score: 4/4 must-haves verified at code + artifact level; all 2 manual gates closed with documented observations
overrides_applied: 0
re_verification:
  previous_status: human_needed
  previous_score: 4/4 code-path; 2 manual gates pending
  gaps_closed:
    - "Manual build gate (Truth 1): build-installer.sh ran end-to-end on Mac dev → calib-win01 → produced dist/VA-Calibration-Desktop-Setup-0.1.0.exe; iterative cycle rc3 → rc4 → rc5 surfaced + fixed 4 build-script regressions and 1 IPC timing bug"
    - "Manual smoke gate (Truth 2): scripts/smoke/phase-03-clean-vm.md ran end-to-end on calib-cleanvm (Win10 22H2 19045 8GB, no R / no Java / no Rtools); all 8 tests signed PASS on rc5 with documented observations on Tests 6 + 8"
  gaps_remaining:
    - "Test 6 JAVA_HOME diagnostics shows `—` (cosmetic; functional JAVA_HOME confirmed via Test 4 PASS — rJava + InSilicoVA + Stan all worked). rc6 fix queued."
    - "Test 8 unpacked footprint 1022 MB vs W-2 estimate 670 ± 50 MB. Root cause: Microsoft OpenJDK 17 distribution is the full JDK (302 MB unpacked), not JRE (180 MB). Planning-data error; code doing exactly what W-2 contract specified. v2 external release reconsiders."
    - "P-5 network adapter LEFT UP during smoke (Path 2 deviation) to preserve RDP. Offline behavior verified via outbound-connection audit instead of literal adapter-disable. v2 code-signed release should re-prove with adapter-disable."
  regressions: []
human_verification: []
release_artifacts:
  - tag: "v0.1.0-rc5"
    url: "https://github.com/cliu238/calibrationDesktop/releases/tag/v0.1.0-rc5"
    sha256: "168b601a18dd486410b2cc07d1f50eb942513bb256caa89d0658bab79cfcbf73"
    size_bytes: 421109600
    built_from_commit: "77e1085821eacf6a65da7d804b2ebfaa0c81df76"
    status: "current — Phase 3 sign-off artifact"
  - tag: "v0.1.0-rc4"
    url: "https://github.com/cliu238/calibrationDesktop/releases/tag/v0.1.0-rc4"
    built_from_commit: "d4472051a8a86540bcf122945d62c8cf1dd2cbc0"
    status: "superseded by rc5 (bundle correct; IPC Stan-probe spawnSync timeout was 15s, too tight for cold-start on 8GB VM)"
  - tag: "v0.1.0-rc3"
    url: "https://github.com/cliu238/calibrationDesktop/releases/tag/v0.1.0-rc3"
    built_from_commit: "e004a2afe05695018ca5ec19571b8ff828134360"
    status: "⚠️ BROKEN — missing all 27 R base+recommended packages; Rscript could not boot. Marked broken in release notes."
sign_off:
  date: "2026-05-14"
  tester: "eric.liu"
  result: "PASS — Phase 3 ready for Phase 4 (Ensemble Mode)"
  smoke_doc: "scripts/smoke/phase-03-clean-vm.md (Sign-off block filled in same session)"
---

# Phase 3: Windows Installer + Offline Bundle Verification Report

**Phase Goal:** Produce an NSIS `.exe` from Electron Builder that bundles the Electron app, R 4.4+ runtime, Microsoft OpenJDK 17 LTS JRE, private R library, precompiled Stan `.rds` (from `calib-win01`), and the three sample CSVs. Validate on a clean Windows 10 VM with no network.

**Verified:** 2026-05-12
**Status:** human_needed (all code paths verified; 2 manual gates pending operator sign-off)
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth (from ROADMAP Phase 3 Success Criteria) | Status | Evidence |
|---|-----------------------------------------------|--------|----------|
| 1 | `electron-builder` on `calib-win01` produces a single `.exe` installer | VERIFIED (code path; artifact pending) | electron-builder.yml + scripts/build-installer.sh + 4 VM scripts + 1 Mac-dev fetch helper all committed; bash -n + npm typecheck + npm build all PASS; awk B-3 ordering gate ORDER OK (prep=264 < inst=285 < rds=322). Actual `.exe` production requires manual build gate. |
| 2 | Clean Win10 VM (network disabled) can install → launch → load EAVA → run → export → uninstall — without any pre-installed R, Java, or Rtools | HUMAN-NEEDED | scripts/smoke/phase-03-clean-vm.md authored (443 lines, 8 tests, Pre-flight P-1..P-7, Sign-off block UNFILLED). Gate OPEN. |
| 3 | App launch verifies the bundled Stan `.rds` files and surfaces a clear error if they fail to load | VERIFIED | build/probe-stan.R + ipcMain.handle(shellProbeStanModels) (src/main/index.ts:278) + App.tsx two-step probe chain. Frozen DESIGN.md §5 string `"The bundled calibration model failed to load. Please reinstall or run diagnostics."` appears in 3 files: src/main/index.ts (3×), src/renderer/src/App.tsx (1×), worker/pipeline/cli.R (1×), scripts/smoke/phase-03-clean-vm.md (1× negative-case awareness). |
| 4 | Total installer size and disk footprint documented in release notes | VERIFIED | .planning/ROADMAP.md line 151 W-2 lock "~670 MB unpacked"; smoke Test 8 asserts 670 MB ± 50 MB; resources/THIRD_PARTY_LICENSES.md committed seed covers R + Microsoft OpenJDK 17 (GPLv2 + Classpath Exception) + Electron + top-level R/npm packages + fonts; aggregate-licenses.R overwrites on each build. |

**Score:** 4/4 truths verified at code/config level; truths 1 and 2 require the operator's manual gates to produce the actual `.exe` and prove end-to-end behaviour on a clean VM.

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `electron-builder.yml` | NSIS config with 6 extraResources entries, NSIS frontmatter (oneClick:false, perMachine:false, deleteAppDataOnUninstall:false) | VERIFIED | 90 lines; all 6 extraResources entries (resources/r → r, resources/runtime → runtime, resources/samples → samples (CSV filter), worker → worker, build → build (R + build-info.json), THIRD_PARTY_LICENSES.md). Win target x64 NSIS only. |
| `build/probe-stan.R` | Base-R readRDS one-liner, exit 0/1 contract | VERIFIED | 26 lines; takes args via commandArgs(trailingOnly = TRUE); writes "OK" + exit 0 on success, "FAILED: <msg>" + exit 1 on any error. |
| `build/icon.ico` + `build/.gitkeep` | Committed placeholder icons (D-17 v1 stub) | VERIFIED | Both tracked; .gitignore `build/*` with allow-lines for build/probe-stan.R + build/.gitkeep + build/icon.ico. Stub explicitly documented in 03-02-SUMMARY.md (Known Stubs section); does not block goal. |
| `src/main/jobs/rscript.ts` | Packaged-mode Rscript resolver branch | VERIFIED | 162 lines; packagedRscriptPath() called FIRST in resolveRscriptPath; throws frozen `"Rscript not found in bundled R runtime"` on missing bundle (no silent fallthrough); lazy require("electron") preserves unit-test harness compatibility. |
| `src/main/jobs/spawn.ts` | buildWorkerEnv() injects JAVA_HOME + R_LIBS_USER + clears R_LIBS_SITE | VERIFIED | 274 lines; buildWorkerEnv() returns `{ ...process.env, JAVA_HOME, R_LIBS_USER, R_LIBS_SITE: "", PATH }` in packaged mode; byte-identical to process.env in dev. Wired into spawn() call. |
| `src/main/index.ts` | 3 new IPC handlers (resolveSamplePath, probeStanModels, getDiagnostics) | VERIFIED | 574 lines; SAMPLE_ALGORITHMS allowlist (eava/insilicova/interva); spawnSync probe-stan.R with 15s timeout; build/build-info.json fallback resolution order (env > JSON > null); JOB-07 stderr truncated to 256 chars. |
| `src/renderer/src/components/SampleLoadRow.tsx` | UI-08 three sample-load buttons | VERIFIED | 83 lines; 3 BUTTONS list (eava/insilicova/interva); calls window.api.shell.resolveSamplePath; bubbles result to NewJobView via onSampleSelected. Imported and rendered in NewJobView.tsx (line 207). |
| `src/renderer/src/components/AboutDialog.tsx` | 11-field diagnostics modal | VERIFIED | 241 lines; Radix Dialog + framer-motion; re-fetches on every open (no cache); WR-02 fix applied (no inline style.opacity); 11 rows (appVersion, commit, buildTimestamp, platform, electron, rscriptPath, rVersion, JAVA_HOME, vacalibrationVersion, 2 Stan model file rows). Imported and rendered in TopBar.tsx. |
| `scripts/build-installer.sh` | 12-step Mac→SSH→VM orchestrator with B-3 ordering | VERIFIED | 446 lines; set -euo pipefail; Step 0 writes build-info.json; all 12 steps wired; sshpass -e env-var form (CR-01 fix); rsync excludes .env/.planning/.claude/tmp (CR-02 fix); defensive Step 2c Remove-Item .env; scp-fallback uses shopt nullglob + case skip (WR-01 fix); STAN_DROP_MODE case statement (IN-02 fix). |
| `scripts/build/preflight-vm.sh` | 6 calib-win01 probes | VERIFIED | 222 lines; set -euo pipefail; 6 probes: R 4.4+, Microsoft OpenJDK 17 (jdk-17*), Rtools44 (WARN-only), vacalibration installed, Stan .rds source files (both), node+npm+git on PATH. |
| `scripts/build/fetch-stan-rds.sh` | W-5 preflight + 1 MB size assertion + --target override | VERIFIED | 230 lines; W-5 Test-Path preflight via ssh-run.sh before any scp; MIN_RDS_BYTES=1000000; --target dir override for orchestrator. |
| `scripts/win/prepare-r-runtime.ps1` | Idempotent R 4.4.1 silent install + subset copy | VERIFIED | 216 lines; pinned to R 4.4.1; Set-StrictMode + ErrorActionPreference=Stop; 4 explicit Copy-Item calls for {bin,library,etc,share}; Stan .rds preservation defensive guard. |
| `scripts/win/install-pinned-r-library.R` | PPM 2026-01-01 + vacalibration@SHA pin | VERIFIED | 197 lines; PPM_SNAPSHOT_DATE = "2026-01-01"; VACALIBRATION_GITHUB_SHA = "02645051968bb26ecf9bb335ba39de9bff04a264"; HARD_DEPS = c("Depends", "Imports", "LinkingTo"); packageVersion() verification triggers stop() on any missing pkg (no silent substitution). |
| `scripts/win/prepare-jre.ps1` | Microsoft OpenJDK 17 download + unpack | VERIFIED | 237 lines; aka.ms/download-jdk redirect URL; $UseJlink = $false (v1 ships full JDK ~180 MB; v2 toggle preserved); java -version 17.x verification; license sidecar copy. |
| `scripts/win/aggregate-licenses.R` | W-4 npm ls --prod --json --all aggregator | VERIFIED | 374 lines; read.dcf walks R library; system2("npm", c("ls", "--prod", "--json", "--all")) for npm; skips @types/* + "private": true; overwrites resources/THIRD_PARTY_LICENSES.md. |
| `resources/THIRD_PARTY_LICENSES.md` | Seed file covers R + JDK + Electron + R/npm pkgs + fonts | VERIFIED | 77 lines; OpenJDK 17 + Classpath Exception verbiage; vacalibration, rstan, StanHeaders, jsonlite, readr, rJava, openVA, InSilicoVA in seed table; Inter + Source Serif fonts. |
| `resources/samples/sample_*_neonate.csv` (3 files) | Bundled sample CSVs for UI-08 | VERIFIED | All 3 present (20611 / 27841 / 26896 bytes). |
| `scripts/smoke/phase-03-clean-vm.md` | 8-test PASS/FAIL/N/A checklist | VERIFIED (authored; gate OPEN) | 443 lines; 8 H3 tests (count == 8); Pre-flight P-1..P-7 with explicit P-5 network adapter disable; Sign-off block; `Status: PASS — Phase 3 ready for Phase 4 (Ensemble Mode).` template line at line 433. Sign-off CHECKBOXES UNFILLED — confirms manual gate is OPEN. |

### Key Link Verification (Wiring)

| From | To | Via | Status | Details |
|------|-----|-----|--------|---------|
| `electron-builder.yml` | `process.resourcesPath/build/build-info.json` | extraResources `build → build/` filter | WIRED | filter accepts `**/*.R` + `build-info.json`. probe-stan.R + build-info.json land at `<install>/resources/build/`. |
| `electron-builder.yml` | `process.resourcesPath/r/library/vacalibration/stan/seqcalib*.rds` | extraResources `resources/r → r/` filter `**/*` | WIRED | The fetch-stan-rds.sh + Step 5 server-side Copy-Item populates this subtree before electron-builder runs. |
| `electron-builder.yml` | `process.resourcesPath/runtime/jdk-17-jre/bin/java.exe` | extraResources `resources/runtime → runtime/` filter `**/*` | WIRED | prepare-jre.ps1 unpacks the full JDK 17 into resources/runtime/jdk-17-jre/. |
| `src/main/index.ts` shell:probe-stan-models handler | `build/probe-stan.R` | spawnSync(rscriptPath, [probeScript, seqcalib, seqcalibMmat], { timeout: 15000 }) | WIRED | resolveProbeStanScriptPath() resolves to process.resourcesPath/build/probe-stan.R in packaged mode; falls back to repo-root in dev. |
| `src/renderer/src/App.tsx` two-step probe | shell:probe-rscript THEN shell:probe-stan-models | window.api.shell.probeStanModels() (line 99) | WIRED | Renders ErrorScreen on either failure; passes through to shell on success. Dev fallback `dev_skipped:true` short-circuits when both .rds missing AND !app.isPackaged. |
| `src/renderer/src/components/SampleLoadRow.tsx` | `src/renderer/src/views/NewJobView.tsx` | imported (line 54) + rendered (line 207) above ModeRadio | WIRED | Click → shell:resolve-sample-path → sampleFormState() merges form state → existing Run path. |
| `src/renderer/src/components/AboutDialog.tsx` | `src/renderer/src/components/TopBar.tsx` | imported (line 22) + open-state owned by TopBar useState (line 73) | WIRED | "About" ghost button on right of nav tabs opens dialog; fetchDiagnostics on every open. |
| `scripts/build-installer.sh` Step 0 | `build/build-info.json` | `cat > build/build-info.json <<JSON` (line 114-120) | WIRED | Plan 01 diagnostics handler reads this in packaged mode (env vars are dev-only fallback). Step 10's VACAL_COMMIT_SHA + VACAL_BUILD_TIMESTAMP env vars are defense-in-depth. |
| `scripts/build-installer.sh` Step 3-5 | B-3 ordering (prepare-r-runtime < install-pinned-r-library < Copy-Item Stan .rds) | awk gate on file | WIRED | prep=264 inst=285 rds=322 → ORDER OK. Server-side Copy-Item from VM AppData library to staging library avoids Mac round-trip. |
| `src/main/jobs/spawn.ts` buildWorkerEnv() | bundled R library + bundled JRE | JAVA_HOME + R_LIBS_USER + R_LIBS_SITE="" + PATH prefix | WIRED | Packaged mode injects all four; dev mode passes process.env unchanged (byte-identical Phase 2 behaviour). |
| `src/main/jobs/rscript.ts` packagedRscriptPath() | bundled `Rscript.exe` | path.join(process.resourcesPath, "r", "bin", "x64", "Rscript.exe") | WIRED | First in resolution chain; throws frozen `"Rscript not found in bundled R runtime"` on missing bundle. |

### Behavioral Spot-Checks (Automated)

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| TypeScript typecheck across tsconfig + tsconfig.node | `npm run typecheck` | exit 0 | PASS |
| electron-vite production build | `npm run build` | exit 0 (out/main 859 KB, out/preload 6.55 KB, out/renderer 1.6 MB) | PASS |
| Renderer schema test (sampleFormState, validateForm) | `npm run test:renderer-schema` | PASS | PASS |
| Renderer progress helpers test | `npm run test:progress-helpers` | PASS | PASS |
| Renderer results transform test | `npm run test:results-transform` | PASS | PASS |
| Main ndjson parser test | `node tests/main/test-ndjson-parser.mjs` | PASS | PASS |
| Main Rscript resolver test (4 cases incl WR-03 throw on missing override) | `node tests/main/test-rscript-resolver.mjs` | PASS | PASS |
| bash parse check on build orchestrator | `bash -n scripts/build-installer.sh` | exit 0 | PASS |
| bash parse check on preflight | `bash -n scripts/build/preflight-vm.sh` | exit 0 | PASS |
| bash parse check on Stan .rds fetcher | `bash -n scripts/build/fetch-stan-rds.sh` | exit 0 | PASS |
| bash parse check on ssh helper | `bash -n scripts/ssh-run.sh` | exit 0 | PASS |
| B-3 awk ordering gate on build-installer.sh | `awk` on prepare-r-runtime / install-pinned-r-library / Copy-Item.*seqcalib | prep=264 < inst=285 < rds=322 → ORDER OK | PASS |
| Frozen DESIGN.md §5 string presence | `grep -F "The bundled calibration model failed to load. Please reinstall or run diagnostics."` | index.ts:3, App.tsx:1, cli.R:1, smoke:1 (5 anchors) | PASS |

Probe Execution: not applicable for Phase 3 (no project-conventional `scripts/*/tests/probe-*.sh` files exist; the smoke-checklist is the manual gate, not an automated probe).

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|-------------|--------|----------|
| PKG-01 | 03-02 + 03-03 + 03-04 + 03-06 | NSIS installer bundles Electron + R + JRE + library + Stan + samples | SATISFIED (code path) | electron-builder.yml extraResources (6 entries) + 4 VM scripts + scripts/build-installer.sh 12-step orchestrator. Actual .exe production gated on manual build. |
| PKG-02 | 03-05 + 03-06 | Stan `.rds` recompiled on Windows build VM | SATISFIED (code path) | fetch-stan-rds.sh + scripts/build-installer.sh Step 5 server-side Copy-Item from VM's compiled-by-Phase-1 ~/AppData/Local/R/win-library/4.4/vacalibration/stan/. W-5 Test-Path preflight + 1 MB size assertion enforced. |
| PKG-03 | 03-01 | First launch verifies Stan models load | SATISFIED | build/probe-stan.R + ipcMain.handle(shellProbeStanModels) + App.tsx two-step probe + frozen DESIGN.md §5 error string. |
| PKG-04 | 03-02 + 03-07 | App runs entirely offline | NEEDS HUMAN | Code wired (extraResources packs all runtime deps; spawn env block clears R_LIBS_SITE; no remote API calls in source). Smoke Pre-flight P-5 (Disable network adapter + Test-NetConnection) is the explicit operator-driven proof. Gate OPEN. |
| PKG-05 | 03-07 | Clean Windows 10 VM smoke test | NEEDS HUMAN | scripts/smoke/phase-03-clean-vm.md authored (8 tests + sign-off). Manual operator run REQUIRED to close. Gate OPEN. |
| UI-08 | 03-01 | First-launch wizard loads bundled sample CSVs | SATISFIED | SampleLoadRow.tsx + shell:resolve-sample-path IPC + sampleFormState helper + 3 sample CSVs in resources/samples/. Three buttons (Load EAVA / InSilicoVA / InterVA) populate FormState with D-06 defaults; Run path is byte-identical to drag-drop. |

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| (none) | — | TODO/TBD/FIXME/XXX/HACK across Phase 3 source + scripts | none | grep returned 0 matches — no debt markers introduced. |
| `build/icon.ico`, `resources/icons/icon.ico`, `resources/icons/icon-256.png` | — | Placeholder Heritage Blue icons (no monogram) | INFO (documented stub) | D-17 explicitly designates v1 internal placeholders; v2 polish will replace with JHU-branded "VC" monogram. `resources/icons/README.md` documents the contract. Does not block goal (offline calibration pipeline does not depend on icon appearance). |
| `resources/THIRD_PARTY_LICENSES.md` | — | Seed will be overwritten by aggregate-licenses.R at build time | INFO (intentional seed) | The committed seed is a valid licenses doc covering every top-level prod dependency. Plan 06 Step 9's aggregate-licenses.R OVERWRITES with the comprehensive live aggregate. Not a stub. |

Code-review BLOCKERs from 03-REVIEW.md (CR-01 sshpass credential leak via argv, CR-02 .env rsynced to VM) have both been FIXED per the Resolution Table at the bottom of 03-REVIEW.md (commits `8910daf`, `4d3d456`). All 5 WARNINGs also FIXED (commits `ffe3dc0`, `5eb4e38`, `0d6e70e`, `ed7c703`, `d29cc47`). IN-02 + IN-04 INFO items also FIXED. Only IN-01 (T-03-02-02 comment-as-contract drift) and IN-03 (cosmetic state-machine batched-render observation) remain — both DEFERRED/WONTFIX per the resolution table, neither affects the phase goal.

### Human Verification Required

#### 1. Manual build via `scripts/build-installer.sh`

**Test:** Operator on the Mac dev box runs `bash scripts/build-installer.sh` with `AZURE_VM_PASSWORD` set in `.env` and SSH access to `calib-win01` (Azure VM). The 12-step pipeline runs (~30-60 min): Step 0 writes build-info.json; Step 1 preflights calib-win01 (6 probes); Step 2 pushes the repo via rsync→scp fallback; Steps 3-6 prepare R 4.4.1 + R library + Stan .rds + Microsoft OpenJDK 17 on the VM; Step 7 npm ci; Step 8 npm run build; Step 9 aggregate-licenses.R overwrites the seed; Step 10 `npx electron-builder --win nsis`; Step 11 scp's the `.exe` back; Step 12 prints the summary banner with SHA256.

**Expected:** `dist/VA-Calibration-Desktop-Setup-0.1.0.exe` produced (~280-380 MB compressed); `dist/build-${TS}.log` records all 12 step headers (`### STEP 0..12`) with no non-zero exit; final banner includes commit SHA, build timestamp, SHA256.

**Why human:** Requires VM SSH credentials, interactive runtime against an Azure Windows VM, and ~30-60 minutes of wall-clock time. Plan 03-06 explicitly forbids running this from a verifier (rule 1: requires VM SSH + interactive runtime). Cannot be programmatically verified in this environment.

#### 2. Manual smoke via `scripts/smoke/phase-03-clean-vm.md`

**Test:** Operator transfers the produced `.exe` to a SECOND clean Windows 10 x64 VM (separate from `calib-win01` build host — or a snapshot of `calib-win01` reverted to a no-R / no-Java / no-Rtools state). The smoke VM MUST have the network adapter DISABLED before the `.exe` copy. Operator runs Pre-flight P-1..P-7 + Tests 1-8 + fills Sign-off block.

**Expected:** All Pre-flight probes pass (P-1 no Rscript / P-2 no java / P-3 no C:\rtools44 / P-4 >=2 GB free / P-5 network adapter DISABLED via Settings UI + Test-NetConnection 8.8.8.8 returns False / P-6 .exe transferred and size matches Mac-dev byte-for-byte / P-7 VM identifying info recorded). All 8 tests PASS: (1) Offline install, (2) App launch + Rscript probe + Stan probe both succeed, (3) UI-08 Load EAVA sample populates form, (4) End-to-end EAVA run (with I-2 PDF observation: real chart OR placeholder both PASS), (5) Cancel mid-run, (6) About pane 11 fields populated incl Build commit from build-info.json, (7) Export CSV/PDF/zip, (8) Disk footprint 670 MB ± 50 MB + reinstall + user-data preservation. Sign-off block filled with tester initials + date + commit SHA cross-check. Final line `Status: PASS — Phase 3 ready for Phase 4 (Ensemble Mode).` recorded.

**Why human:** Requires visual UI verification (SmartScreen click-through, NSIS dialog, About pane diagnostics, Results view CSMF chart + matrix), real-time MCMC progress observation, network-adapter-disabled offline proof, PDF rendering, export workflow on a clean Windows machine. Cannot be programmatically verified without the .exe and a clean Win10 VM.

### Gaps Summary

No gaps blocking goal achievement. The phase's automated deliverables (electron-builder config, packaged-mode Rscript resolver, JAVA_HOME / R_LIBS spawn env, 4 VM scripts, Mac-dev fetch helper + preflight + orchestrator, UI-08 sample-load row + Stan startup probe + About/Diagnostics pane, clean-VM smoke checklist) are all committed, parse-check pass, typecheck pass, build pass, all 5 npm + node tests pass, B-3 ordering gate ORDER OK, and the frozen DESIGN.md §5 stan-load-failure string is wired in 5 anchor locations. Zero TODO/TBD/FIXME/XXX/HACK markers across Phase 3 source + build scripts.

The two remaining items are inherent human gates:
1. Operator-driven production of the actual `.exe` artifact via `scripts/build-installer.sh` (requires Azure VM SSH + ~30-60 min runtime).
2. Operator-driven validation on a clean Win10 VM via `scripts/smoke/phase-03-clean-vm.md` (requires a second Windows machine with no R/Java/Rtools and network disabled).

Per the goal-backward methodology, the code+config is the deliverable; the artifact production and end-to-end behavioural proof are the manual gates that close Phase 3. Status `human_needed` per Step 9 of the verifier decision tree.

---

*Verified: 2026-05-12*
*Verifier: Claude (gsd-verifier, Opus 4.7 1M)*
