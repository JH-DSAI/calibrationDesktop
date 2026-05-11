<!-- GSD:project-start source:PROJECT.md -->
## Project

**VA-Calibration Desktop**

A standalone Windows desktop application (`.exe`) that lets public health researchers run Bayesian calibration of cause-specific mortality fractions (CSMF) on verbal autopsy outputs without writing R code. Wraps the existing `vacalibration` R/Stan package in an Electron + React UI with a bundled R sidecar, runs fully offline, and supports single-algorithm and multi-algorithm ensemble calibration of EAVA / InSilicoVA / InterVA outputs.

**Core Value:** Public health researchers can take a CSV of CCVA algorithm output, click through a wizard, and get calibrated CSMFs with credible intervals — on Windows, offline, without touching R. If everything else fails, this must work.

### Constraints

- **Platform**: Windows 10+ (x64) — no macOS, no Linux for v1. macOS only used for development; Windows VM is the build/test target.
- **Distribution**: Internal first (unsigned `.exe` acceptable), external second (requires code signing to reduce SmartScreen friction)
- **Offline**: Fully offline after install — no remote API calls, no telemetry, no online package installation. All data stays on the user's machine.
- **Privacy**: Do not log complete input rows. Logs contain only phases, dimensions, parameter selections, warnings, errors. No remote upload.
- **Language**: English only. No internationalization. No language switcher.
- **R runtime**: R 4.4+ bundled in installer, independent of any R the user may have installed. Private package library (`vacalibration`, `rstan`, `jsonlite`, `readr`) pinned at release.
- **Stack pinned by DESIGN.md**: Electron 30+, React 18 + TypeScript, Electron Builder (NSIS), JSON file + ndjson logs as IPC. Tauri considered but deferred.
- **Process model**: Calibration runs in an `Rscript.exe` child process spawned by the Electron main process — never in the renderer. UI talks to the worker via a job JSON file (in) + ndjson stream (progress) + deterministic output files (results).
- **No silent fallbacks**: The app MUST NEVER silently substitute a different country / age group / algorithm. If a misclassification matrix is unavailable, the worker stops and reports the parameter combination as an error.
<!-- GSD:project-end -->

<!-- GSD:stack-start source:STACK.md -->
## Technology Stack

Technology stack not yet documented. Will populate after codebase mapping or first phase.
<!-- GSD:stack-end -->

<!-- GSD:conventions-start source:CONVENTIONS.md -->
## Conventions

Conventions not yet established. Will populate as patterns emerge during development.
<!-- GSD:conventions-end -->

<!-- GSD:architecture-start source:ARCHITECTURE.md -->
## Architecture

Architecture not yet mapped. Follow existing patterns found in the codebase.
<!-- GSD:architecture-end -->

<!-- GSD:skills-start source:skills/ -->
## Project Skills

No project skills found. Add skills to any of: `.claude/skills/`, `.agents/skills/`, `.cursor/skills/`, `.github/skills/`, or `.codex/skills/` with a `SKILL.md` index file.
<!-- GSD:skills-end -->

<!-- GSD:workflow-start source:GSD defaults -->
## GSD Workflow Enforcement

Before using Edit, Write, or other file-changing tools, start work through a GSD command so planning artifacts and execution context stay in sync.

Use these entry points:
- `/gsd-quick` for small fixes, doc updates, and ad-hoc tasks
- `/gsd-debug` for investigation and bug fixing
- `/gsd-execute-phase` for planned phase work

Do not make direct repo edits outside a GSD workflow unless the user explicitly asks to bypass it.
<!-- GSD:workflow-end -->



<!-- GSD:profile-start -->
## Developer Profile

> Profile not yet configured. Run `/gsd-profile-user` to generate your developer profile.
> This section is managed by `generate-claude-profile` -- do not edit manually.
<!-- GSD:profile-end -->
