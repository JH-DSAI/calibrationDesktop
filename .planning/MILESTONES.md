# Milestones

## v1.0 Internal Pilot (Shipped: 2026-05-15)

**Phases completed:** 6 phases, 31 plans, 35 tasks

**Key accomplishments:**

- One-liner:
- One-liner:
- Seven pure cause-mapping helpers ported from reference dashboard with all dashboard infra stripped, plus map_causes_to_broad() orchestrator implementing all six DESIGN.md §3.5 rules, and nine regression test cases covering the skip branch, Undetermined rewrite, dummy-row workaround, display-name preservation, ordering, and all three real sample CSVs.
- 1. [Rule 1 - Bug, RETRACTED] Data object name: CCVA_missmat was correct all along
- 1. [Rule 1 - Bug] Incorrect expected values in normalize_mmat test cases
- Status: PASSED — Phase 1 verification gate cleared.
- 1. [Rule 3 - Blocking] `noImplicitOverride: true` required `override` modifiers in ErrorBoundary.tsx
- 1. [Rule 3 - Blocking] `ChildProcessWithoutNullStreams` type mismatch
- Single-page New Job form replaces the 02-02 NewJobView stub: Mode RadioGroup first (B-4 — Single enabled, Ensemble disabled with "Available in a future release."), then 8 controls (Algorithm / Age / Country / Missmat / nMCMC / nBurn / nThin / CSV drop), wired to validateForm + DESIGN.md §5 verbatim inline error wording, with aggregated CSV row-error banner above the drop zone (D-04), drag-and-drop + Browse via window.api.shell.showOpenDialog (B-3 consumed from 02-03), and a Run button that constructs the Phase 1 D-03 JobJson exactly and submits via startJob → setView("progress").
- Built the Progress view: a 6-step phase strip with W-7 dynamic STAN COMPILE / STAN LOAD label, a determinate MCMC progress bar (Heritage Blue fill, CSS-only width transition, no ETA per D-06), a 320px scrolling log container with pause/resume auto-scroll, a Radix Dialog Cancel confirmation modal, and three terminal banners (Done with explicit "View Results" CTA per D-07, Failed rendering the worker error `message` verbatim per W-1b / UI-09, Cancelled with "Start new job" CTA and a client-side "Cancelled by user." log line per W-1a / D-08).
- Replaces the 02-02 ResultsView stub with a fully wired tabbed Results view. Compare tab renders a Recharts grouped BarChart (Uncalibrated gray-400, Calibrated Heritage Blue #002D72, 95% CI ErrorBar in Spirit Blue #68ACE5) with a CSMF side table; Matrix tab renders a native HTML <table> with sticky row/column headers and an "Open PDF" button (shell.openPath, per D-17); Files tab lists six canonical artifacts with Open buttons under a 1px Campus Gold rule (second of two allowed gold uses per UI-SPEC §Color). Export dropdown wires CSV / PDF / zip flows through window.api.shell.showSaveDialog → copyFile / exportJobZip. Cancelled and Failed states render UI-SPEC verbatim copy. ViewSwitcher.tsx and store/index.ts are NOT modified (B-2 + B-3 parallel-safety).
- Plan deliverable is the checklist at `scripts/smoke/phase-02-e2e.md`. The actual end-to-end run on macOS and the human Sign-off REMAIN OPEN — they are the Phase 2 gate that must close before `/gsd-plan-phase 3` kicks off.
- Three new IPC channels (resolveSamplePath, probeStanModels, getDiagnostics) wired to a SampleLoadRow above the New-job form, an About modal launched from the TopBar with 11 diagnostic fields, and a two-step startup probe in App.tsx that surfaces the verbatim DESIGN.md section 5 wording on Stan load failure.
- electron-builder NSIS config (oneClick:false, perMachine:false, deleteAppDataOnUninstall:false) wired to repo root; main-process now resolves bundled Rscript.exe and injects JAVA_HOME + R_LIBS_USER + clears R_LIBS_SITE in packaged mode while preserving byte-identical dev behaviour.
- scp helper that pulls precompiled Stan `.rds` artifacts from calib-win01 into `resources/r/library/vacalibration/stan/`, gated by a W-5 `Test-Path` preflight and a 1 MB size sanity check.
- End-to-end Mac→SSH→VM .exe build orchestrator with the B-3 ordering fix (Stan .rds drop AFTER prepare-r-runtime + install-pinned-r-library) plus a 6-probe calib-win01 preflight that fails fast with remediation pointers.
- `scripts/smoke/phase-03-clean-vm.md` authored with 8 PASS/FAIL/N/A tests, Pre-flight P-1..P-7 cleanliness probes + explicit network-adapter disable (PKG-04 offline guarantee), W-2 670 MB unpacked footprint assertion, I-2 PDF outcome OBSERVATION (vacal 2.2 real chart OR vacal 2.0 placeholder — both PASS), and Sign-off block mirroring `phase-02-e2e.md` with expanded fields.
- validate_job() extended to accept 2-3-algorithm ensemble JobJson (D-12) with two DESIGN.md §8.2 frozen guard messages, two canonical ensemble fixtures, and an 8-case TDD test suite covering both modes
- paths.ts:
- ModeRadio.tsx:
- CompareTab:
- One-liner:
- One-liner:
- One-liner:
- One-liner:
- 9-test manual smoke checklist authored and committed — covers all four ROADMAP success criteria, D-02a cancelled-marker integration, and the D-10 LOCKED running-row Reopen renderer short-circuit (Test 9).

---
