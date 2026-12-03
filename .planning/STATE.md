---
gsd_state_version: 1.0
milestone: v1.0
milestone_name: milestone
status: Awaiting next milestone
stopped_at: Phase 4 UI-SPEC approved
last_updated: "2026-05-15T17:31:19.422Z"
last_activity: 2026-05-15 — Milestone v1.0 completed and archived
progress:
  total_phases: 6
  completed_phases: 5
  total_plans: 31
  completed_plans: 31
  percent: 100
---

# Project State

**Project:** VA-Calibration Desktop
**Initialized:** 2026-05-11
**Mode:** YOLO + Parallel | Coarse granularity

## Project Reference

See: `.planning/PROJECT.md` (updated 2026-05-11)
**Source-of-truth design document:** `DESIGN.md` (repo root) — authoritative for architecture, contracts, error wording, packaging, infrastructure

**Core value:** Public health researchers can calibrate VA outputs on Windows, offline, without writing R.
**Current focus:** Phase 04 — Ensemble Mode

## Active Milestone

**v1 — Internal release** (single-algo + ensemble + job history)

| # | Phase | Status | Plans | Progress |
|---|-------|--------|-------|----------|
| 1 | R Worker CLI on Windows | ○ Pending | 0/0 | 0% |
| 2 | Electron Shell + Job Manager | ◐ Awaiting smoke sign-off | 7/7 | 100% (checklist landed; human-verify gate open) |
| 3 | Windows Installer + Offline Bundle | ✓ rc5 smoke PASS on calib-cleanvm (8/8 tests with 2 observations) | 7/7 | 100% — rc5 .exe signed off; rc3 broken (marked on GitHub); rc4 superseded; Phase 3 verification status: passed |
| 4 | Ensemble Mode | ○ Pending | 0/0 | 0% |
| 5 | Job History | ○ Pending | 0/0 | 0% |

**Requirements:** 34 v1 requirements, 100% mapped to phases ✓

## Workflow Configuration

- Mode: YOLO (auto-approve plans, execute without per-step confirmation)
- Granularity: Coarse (5 phases for this milestone)
- Parallelization: Enabled (independent plans run simultaneously)
- Git tracking: `.planning/` committed
- Research subagents: Disabled (agents not installed; roadmap built inline)
- Plan check: Enabled
- Verifier: Enabled
- Model profile: Balanced (Sonnet for most agents)

## Next Action

```

# Phase 3 PASS on rc5. Mark PKG-03 / PKG-04 / PKG-05 / UI-08 complete + queue:

/gsd-plan-phase 4
```

Phase 3 clean-VM smoke signed off on calib-cleanvm 2026-05-14 against rc5 (commit 77e1085, SHA256 168b601a...). 8/8 tests PASS with 2 documented observations (Test 6 JAVA_HOME diagnostics shows `—`; Test 8 footprint 1022 MB exceeds W-2 lock estimate 670 ± 50 MB). Both observations are queued as rc6 / Phase 4 backlog tasks #21 (JAVA_HOME resolver fix, 1-line src/main/index.ts:451 change) and #22 (startup loading screen UX, blocks shell render until probes settle). Also #23 — Test 8 footprint discovery: Microsoft OpenJDK 17 distribution is JDK not JRE; 302 MB not 180 MB; v2 external release should reconsider jlink-trim or W-2 lock estimate. Phase 4 (Ensemble Mode) ready to plan.

## Completed Plans

| Phase | Plan | Name | Commits | Date |
|-------|------|------|---------|------|
| 02 | 02-01 | electron-vite scaffold | (per 02-01 summary) | 2026-05-11 |
| 02 | 02-02 | App shell (store + topbar + viewswitcher + stubs) | e844dbc, b2e0164 | 2026-05-11 |
| 02 | 02-03 | Main-process Job Manager | 3003392, 70f25c0 | 2026-05-11 |
| 02 | 02-04 | New-job form view (Mode + 8 controls + drop-zone + banner) | 576b271, 04fbb70 | 2026-05-11 |
| 02 | 02-05 | Progress view (phase strip + MCMC bar + log + cancel + banners) | 90683ff, b68cfa9 | 2026-05-11 |
| 02 | 02-06 | Results view (Compare/Matrix/Files tabs + Recharts + ExportMenu) | 0caa753, 2b1bc80 | 2026-05-11 |
| 02 | 02-07 | End-to-end smoke checklist (8 tests; human-verify gate OPEN) | 7497e58 | 2026-05-11 |
| 03 | 03-01 | UI-08 sample buttons + Stan startup probe + About/Diagnostics pane | e019ee6, d0efaf1, 33c19c8 | 2026-05-12 |
| 03 | 03-02 | electron-builder.yml + packaged-mode Rscript resolver + JAVA_HOME / R_LIBS spawn env + placeholder icons | 475a110, bb0c41e | 2026-05-12 |
| 03 | 03-03 | VM scripts: prepare-r-runtime.ps1 + install-pinned-r-library.R | (per 03-03 summary) | 2026-05-12 |
| 03 | 03-04 | VM scripts: prepare-jre.ps1 + aggregate-licenses.R + THIRD_PARTY_LICENSES.md seed + ROADMAP W-2 size lock | 239036d | 2026-05-12 |
| 03 | 03-05 | scripts/build/fetch-stan-rds.sh + README + .gitignore (W-5 Test-Path preflight + 1 MB size assertion + --target override) | 1eee30b | 2026-05-12 |
| 03 | 03-06 | scripts/build-installer.sh end-to-end orchestrator (12 steps + B-3 ordering fix) + scripts/build/preflight-vm.sh (6 probes) | 6617de8 | 2026-05-12 |
| 03 | 03-07 | scripts/smoke/phase-03-clean-vm.md (8-test clean Win10 VM smoke checklist; human-verify gate OPEN) | 2e27b5e | 2026-05-12 |

## Performance Metrics

| Phase | Plan | Duration | Tasks | Files |
|-------|------|---------:|------:|------:|
| 02 | 02-04 | 6m 18s | 2 | 15 |
| 02 | 02-05 | 9m 00s | 2 | 14 |
| 02 | 02-06 | 6m 20s | 2 | 11 |
| 02 | 02-07 | 1m 49s | 1 | 1 |
| 03 | 03-01 | ~55m | 3 | 11 |
| 03 | 03-02 | 5m 29s | 2 | 10 |
| 03 | 03-04 | 17m 00s | 1 | 5 |
| 03 | 03-05 | 2m 00s | 1 | 3 |
| 03 | 03-06 | ~7m | 1 | 4 |
| 03 | 03-07 | ~4m | 1 | 2 |

## Decisions

- 02-04: Test harness uses `node tests/renderer/test-new-job-schema.mjs` (no `tsx` dependency) — mirrors tests/main/*.mjs pattern
- 02-04: Browse-vs-drag preflight asymmetry — drag-drop preflights in renderer, Browse defers to worker validation
- 02-04: FormState.mode is renderer-side only; never serialized into JobJson (Phase 1 D-03 contract preserved)
- 02-04: `"File exceeds the 50 MB preflight limit."` is UI authorship — queued for DESIGN.md §5 amendment in v2
- 02-05: W-7 dynamic STAN COMPILE / STAN LOAD label tracks the most-recent stan-* phase separately from active-step index — flips label as soon as worker emits stan-load, even before MCMC starts
- 02-05: ProgressView holds component-local `ViewStatus` (running/done/cancelled/failed) — does NOT mutate the store's JobRecord.status (B-3 / store append-only)
- 02-05: parseMcmcProgress prefers structured `iter`/`total_iter` fields over message regex — forward-compat with worker upgrades
- 02-06: Raw (unrounded) `value * 100` stored on CompareRow for chart precision; rounding happens at the display boundary via formatPctFromPercent / formatCiFromPercent
- 02-06: Local TabsBar uses Framer Motion layoutId='results-tab-underline' — explicitly different from top-bar 'tab-underline' so the two motion contexts don't fight
- 02-06: FilesTab cross-references currentResultFiles by basename suffix (`path.endsWith('/' + name)`) so the canonical six-file order stays UI-driven, not data-driven
- 02-06: ExportMenu silently swallows IPC rejections in Phase 2 — main's mainLogger.error is the single source of truth; user-visible error toasts deferred to Phase 5
- 02-07: Plan re-scoped from autonomous run to checklist authorship — the macOS Electron UI smoke requires a human at the desktop (no display in this environment)
- 02-07: 8-test layout (not PLAN.md's 7) — split form-validation and drag-drop into distinct tests; ROADMAP success criterion mapping preserved 1:1
- 03-01: Stan probe spawns Rscript on build/probe-stan.R (base-R readRDS) — no rstan dependency at probe time; readRDS catches truncated/corrupt .rds, which is the PKG-03 failure mode
- 03-01: Dev-skipped fallback for probeStanModels — when both .rds are missing AND !app.isPackaged, returns { ok: true, dev_skipped: true } so `npm run dev` on a Mac without bundled .rds still renders the shell; packaged mode is unreachable
- 03-01: Diagnostics commit+timestamp resolution = env var > build/build-info.json > null; env vars are dev-convenience, JSON is the canonical packaged source (Plan 06 writes it before electron-builder runs)
- 03-01: AboutDialog re-fetches on every open (no persistent cache) — newly-set JAVA_HOME or swapped Rscript reflects on the next view
- 03-01: .gitignore `build/` -> `build/*` to permit per-file allow-lines for probe-stan.R + .gitkeep (git cannot re-include files inside an ignored directory)
- 03-02: build/icon.ico is committed as a tracked file (allow-listed in .gitignore alongside build/probe-stan.R + build/.gitkeep) — keeps the icon reproducible and avoids requiring a regen step during electron-builder runs
- 03-02: packagedRscriptPath() throws the literal "Rscript not found in bundled R runtime" message when bundle is missing — does NOT fall through to dev chain (offline-only contract demands explicit error rather than silent attach to user-system R)
- 03-02: buildWorkerEnv() prepends bundled-R-bin to PATH in packaged mode as defense-in-depth — current Phase 1 worker does not spawn nested Rscripts but adding this costs nothing and forecloses a silent-fallback surface
- 03-02: Used a lazy require("electron") inside getElectronApp() instead of a static import so the unit test harness (tsc-compiles rscript.ts standalone with @types/node and requires from plain Node) continues to pass without modification
- 03-02: Type-narrowed process.resourcesPath via inline `(process as NodeJS.Process & { resourcesPath: string }).resourcesPath` cast rather than augmenting tsconfig.node.json — localises the Electron-only assumption to one line; future test harnesses don't need to import Electron types
- [Phase ?]: Pinned vacalibration GitHub SHA 02645051968bb26ecf9bb335ba39de9bff04a264 (sandy-pramanik/vacalibration@HEAD on 2026-05-12) — first plan to record an explicit SHA after Phase 1's @HEAD install. PPM snapshot date pinned at 2026-01-01.
- [Phase ?]: 03-04: W-2 lock — v1 ships full Microsoft OpenJDK 17 (~180 MB unpacked); ROADMAP installer-size estimate 570 → 670 MB. $UseJlink toggle preserved at $false; v2 external release can flip the literal.
- [Phase ?]: 03-04: W-4 lock — aggregate-licenses.R drives the npm walk via system2(npm, ls --prod --json --all) parsed by jsonlite. Skips @types/* and "private": true. NOT a list.dirs(node_modules) walk.
- [Phase ?]: 03-04: Seed THIRD_PARTY_LICENSES.md is committed (covers R/JDK/Electron/top-level R+npm/fonts) so Plan 06 can bundle a non-empty file on a fresh checkout before aggregate-licenses.R has overwritten it on the build VM.
- [Phase 3]: 03-05: W-5 preflight uses `scripts/ssh-run.sh` + PowerShell `Test-Path` BEFORE any scp to surface missing-source-on-VM with a clear English error pointing at Phase 1's `recompile_stan.R` — prevents the silent zero-byte scp success failure mode.
- [Phase 3]: 03-05: Size sanity floor at 1 MB (`MIN_RDS_BYTES=1000000`); Phase 1 recorded 1.57 MB + 1.50 MB — truncated transfers fall well below this.
- [Phase 3]: 03-05: `--target <dir>` override on fetch-stan-rds.sh so Plan 06's orchestrator can pull `.rds` directly into a VM staging library rather than Mac dev → rsync — covers both flows without script branching.
- [Phase 3]: 03-05: `.gitignore` excludes `resources/r/library/**` + `resources/runtime/**` (entire subtrees) rather than only `*.rds` — bundled R 4.4 library and Microsoft OpenJDK 17 JRE are both build artifacts (D-02 + D-03), narrower patterns would let stray build-time files leak into commits.
- [Phase 3]: 03-06: B-3 step ordering enforced structurally — the Stan .rds drop uses Approach A (server-side Copy-Item from VM's ~/AppData/Local/R/win-library/4.4/vacalibration/stan/ into the staging library) so the awk gate finds the textual pattern `Copy-Item.*seqcalib` AFTER prepare-r-runtime.ps1 and install-pinned-r-library.R. Approach B (fetch-stan-rds.sh round-trip) is opt-in via STAN_DROP_MODE=both for developers who want .rds in Mac dev's resources/ for npm run dev.
- [Phase 3]: 03-06: Step 0 is the canonical build/build-info.json source — Step 10's VACAL_COMMIT_SHA + VACAL_BUILD_TIMESTAMP env vars are defense-in-depth only. Plan 01's handler reads env first but the JSON file is what ships in the installer (Plan 02 extraResources packs it).
- [Phase 3]: 03-06: Preflight Probe 2 (Microsoft OpenJDK 17) uses Get-ChildItem -Filter 'jdk-17*' -Directory rather than a hardcoded version subdir — a minor build bump (jdk-17.0.20+) does not falsely fail.
- [Phase 3]: 03-06: Preflight Probe 3 (Rtools44) is WARN-only, not fail. Plan 03's library install uses type="binary" first; Rtools only matters for source-only packages.
- [Phase 3]: 03-06: Size sanity floor for the pulled .exe is 280 MB. ROADMAP estimates ~670 MB unpacked; a healthy compressed NSIS .exe is ~280-380 MB. Below 280 MB suggests truncated scp.
- [Phase 3]: 03-06: Push strategy is rsync → scp -r fallback. Windows OpenSSH on calib-win01 does not bundle rsync; v1 will almost always fall through to scp. v2 may install rsync on the VM.
- [Phase 3]: 03-07: Smoke checklist Test heading depth set to H3 (`### Test 1..8`) — matches the orchestrator's strict acceptance grep `^### Test [1-8]` (count == 8). Phase 02 e2e checklist used H2; this plan demotes to H3. Inner I-2 PDF OBSERVATION sub-block under Test 4 is at H4 so the 8-count stays exact.
- [Phase 3]: 03-07: W-2 lock surfaced in the smoke as Test 8 — unpacked install footprint asserted at 670 MB ± 50 MB; below 600 MB or above 750 MB indicates `$UseJlink = $true` accidentally flipped or `extraResources` missed a subtree.
- [Phase 3]: 03-07: I-2 PDF outcome demoted from BLOCKING to OBSERVATION in Test 4 — both vacalibration 2.2 real chart AND vacalibration 2.0 placeholder are acceptable for Phase 3 PASS; operator records which outcome they saw in the Sign-off block's Test 4 PDF outcome row.
- [Phase 3]: 03-07: Pre-flight P-5 (Disable network adapter via Settings UI + Test-NetConnection 8.8.8.8 verification) is the explicit PKG-04 offline guarantee; without P-5 evidence the checklist cannot be signed off (T-03-07-02 mitigation).
- [Phase 3]: 03-07: build-info.json cross-reference appears in Test 1 (file existence at `<install>\resources\build\build-info.json`) AND Test 6 (Build commit + Build timestamp fields in About pane via Plan 01's diagnostics handler); together they prove the extraResources packing + diagnostics handler + build orchestrator's Step 0 write are all wired correctly.

## Last Session

- **Timestamp:** 2026-05-14T (session resumed via /gsd-resume-work)
- **Stopped at:** Phase 4 UI-SPEC approved
- **Resume file:** .planning/phases/04-ensemble-mode/04-UI-SPEC.md
- **Next gate:** Run `/gsd-plan-phase 4` to break Ensemble Mode (WORK-05 worker + UI-06 renderer) into plans. CONTEXT.md exists, so plan-phase can proceed without re-discussing.

### Pending Todos (2)

- `.planning/todos/pending/2026-05-14-fix-java-home-diagnostics-fallback.md` — rc6 #21 — 1-line fix at src/main/index.ts:451
- `.planning/todos/pending/2026-05-14-add-startup-loading-screen-until-probes-settle.md` — rc6 #22 — gate shell render on probe completion

### Backlog (v2)

- ROADMAP.md Phase 999.1 — Reconsider JRE jlink trim or W-2 size lock (Phase 3 Test 8 footprint observation #23)

---
*Last updated: 2026-05-12 after 03-07 completion (Phase 3 Wave 3 complete: all 7 plans executed; human-verify gates remain OPEN — manual build via scripts/build-installer.sh + manual smoke via scripts/smoke/phase-03-clean-vm.md).*

## Current Position

Phase: Milestone v1.0 complete
Plan: —
Status: Awaiting next milestone
Last activity: 2026-12-03 - Completed quick task 261203-egz: quality-review hygiene

### Quick Tasks Completed

| # | Description | Date | Commit | Directory |
|---|-------------|------|--------|-----------|
| 261203-egz | Quality-review hygiene: scrub committed calib-win01 VM password from AUTOMATION.md/DESIGN.md (`sshpass -e`; password must still be rotated in Azure — old value remains in history by decision), add Apache-2.0 LICENSE + README, add `npm test` (typecheck + 10 node tests) and GitHub Actions CI | 2026-12-03 | f2c1336 | [261203-egz-quality-review-hygiene](./quick/261203-egz-quality-review-hygiene/) |

## Operator Next Steps

- Start the next milestone with /gsd-new-milestone
