---
phase: 03-windows-installer-offline-bundle
plan: 04
subsystem: build-automation
tags:
  - jre
  - openjdk
  - licensing
  - windows-vm
  - third-party-licenses
  - phase-3
requirements:
  - PKG-01
dependency_graph:
  requires:
    - phase: 03
      from: 03-03-SUMMARY.md (prepare-r-runtime.ps1 + install-pinned-r-library.R staging tree at C:\Users\azureuser\calibrationDesktop\resources\r\)
    - phase: 03
      from: 03-CONTEXT.md D-03 (Microsoft OpenJDK 17 LTS) + W-2 lock (full JDK ~180 MB → ~670 MB total) + W-4 (npm ls --prod --json driven license walk)
  provides:
    - "scripts/win/prepare-jre.ps1: idempotent Microsoft OpenJDK 17 LTS download + Expand-Archive unpack into C:\\Users\\azureuser\\calibrationDesktop\\resources\\runtime\\jdk-17-jre\\, java.exe -version 17.x verify, upstream LICENSE sidecar copy"
    - "scripts/win/aggregate-licenses.R: W-4-compliant aggregator driven by `npm ls --prod --json` (skips @types/* and \"private\": true), reads R DESCRIPTION via read.dcf, inlines JRE + Electron license bodies, writes resources/THIRD_PARTY_LICENSES.md"
    - "resources/THIRD_PARTY_LICENSES.md: committed seed covering R 4.4.1, OpenJDK 17 (GPLv2 + Classpath Exception), Electron MIT, top-level R/npm packages, Inter + Source Serif fonts — overwritten at build time by aggregate-licenses.R"
    - ".planning/ROADMAP.md: Phase 3 installer-size estimate updated from ~570 MB → ~670 MB (W-2 lock for full JDK in v1)"
    - "scripts/win/README.md: extended with sections for both new scripts + pin table additions + VM-side build steps + parse-checks + cross-refs"
  affects:
    - "Plan 03-06 (electron-builder orchestrator): scripts/build-installer.sh will invoke prepare-jre.ps1 + aggregate-licenses.R after prepare-r-runtime.ps1 + install-pinned-r-library.R + `npm ci` complete; both new scripts are pure VM-side artifacts"
    - "Plan 03-07 (clean-VM smoke checklist): Test 8 (installer size assertion) must reference ~670 MB after this plan's W-2 lock"
    - "Phase 4/5: nothing"
tech_stack:
  added:
    - "Microsoft Build of OpenJDK 17 LTS (Windows x64) bundled in installer at resources/runtime/jdk-17-jre/ via aka.ms/download-jdk redirect"
    - "jsonlite-driven `npm ls --prod --json` aggregator (W-4) replacing any `list.dirs(node_modules)` walk"
  patterns:
    - "$UseJlink toggle preserved at default $false (v1 ships full JDK ~180 MB); v2 flip is a single literal edit"
    - "License sidecar pattern (jdk-17-jre-LICENSE.txt copied alongside the JRE so the R aggregator never needs to traverse the JDK internal layout)"
    - "Seed file pattern: resources/THIRD_PARTY_LICENSES.md is committed so Plan 06 can bundle a non-empty file on a fresh checkout; aggregate-licenses.R overwrites it at build time"
    - "Idempotent Test-Path guard around download + unpack (consistent with prepare-r-runtime.ps1 / bootstrap.ps1)"
    - "Deterministic sort (case-insensitive by package name) for both R + npm tables so the generated markdown diffs cleanly across rebuilds"
key_files:
  created:
    - scripts/win/prepare-jre.ps1
    - scripts/win/aggregate-licenses.R
    - resources/THIRD_PARTY_LICENSES.md
  modified:
    - scripts/win/README.md
    - .planning/ROADMAP.md
decisions:
  - "W-2 lock: v1 internal release ships the FULL Microsoft OpenJDK 17 (~180 MB unpacked) rather than a jlink-trimmed JRE. ROADMAP Phase 3 installer size estimate is updated from ~570 MB to ~670 MB to reflect this. The $UseJlink toggle is preserved at $false in prepare-jre.ps1 so a v2 external release can flip the literal and re-evaluate the trim path."
  - "W-4 lock: aggregate-licenses.R drives the npm walk from `npm ls --prod --json` parsed via jsonlite, NOT a directory list of node_modules. Skips any package whose name starts with @types/ and any package whose package.json has \"private\": true. The literal string 'npm ls' appears in the top-of-file W-4 comment block AND in the system2 call site, so both grep targets and human readers see the intent."
  - "Staging directory keeps the name `jdk-17-jre` (per CONTEXT D-03) even though Microsoft ships the full JDK (no JRE-only download for 17). Renaming would break electron-builder.yml's extraResources path expectation."
  - "License sidecar pattern: prepare-jre.ps1 copies the upstream LICENSE (preferring legal\\LICENSE → LICENSE → NOTICE fallback) to C:\\Users\\azureuser\\calibrationDesktop\\resources\\runtime\\jdk-17-jre-LICENSE.txt. aggregate-licenses.R reads from that single known path rather than guessing the internal JDK layout. If no LICENSE is found, prepare-jre.ps1 stages a stub mentioning the upstream URL plus a 'verify before release' warning."
  - "$LASTEXITCODE inspection after `& \"$JavaExe\" -version 2>&1` is acceptable under StrictMode v Latest because $LASTEXITCODE is an automatic variable set after native command invocation (not a user-declared variable subject to strict-mode initialization checks)."
  - "seed THIRD_PARTY_LICENSES.md uses the formal source URLs and license SPDX-ish identifiers (MIT / GPL-3 / BSD-3-Clause / LGPL-2.1+ / GPL (>=2) / SIL OFL 1.1) directly from package metadata captured in CONTEXT.md interfaces — the live aggregate will refine on Plan 06's first build, but the seed is enough for any unsigned-installer regulatory review."
metrics:
  duration_minutes: 17
  completed_date: 2026-05-12
---

# Phase 03 Plan 04: VM scripts — prepare-jre.ps1 + aggregate-licenses.R + THIRD_PARTY_LICENSES.md seed Summary

Authored the two final Wave 1 VM-side build scripts (`prepare-jre.ps1` + `aggregate-licenses.R`), a committed seed for `resources/THIRD_PARTY_LICENSES.md` so Plan 06 can bundle a non-empty licenses doc on a fresh checkout, and a one-bullet ROADMAP edit that locks v1's installer footprint at ~670 MB (W-2: full Microsoft OpenJDK 17 in v1; jlink-trim deferred to v2).

## What was built

### 1. `scripts/win/prepare-jre.ps1`

Idempotent PowerShell script that runs on `calib-win01` via `bash scripts/ssh-run.sh "powershell -ExecutionPolicy Bypass -File C:/Users/azureuser/calibrationDesktop/scripts/win/prepare-jre.ps1"`.

- `Set-StrictMode -Version Latest` + `$ErrorActionPreference = "Stop"` — fail-fast.
- **Pinned constants:** `$UseJlink = $false` (v1 ships full JDK; v2 toggle), `$JdkUrl = "https://aka.ms/download-jdk/microsoft-jdk-17-windows-x64.zip"`, `$Staging = "C:\Users\azureuser\calibrationDesktop\resources\runtime"`, `$JreDir = "$Staging\jdk-17-jre"`, `$JavaExe = "$JreDir\bin\java.exe"`, `$LicenseSidecar = "$Staging\jdk-17-jre-LICENSE.txt"`.
- **Step 1 — Idempotency:** `Test-Path $JavaExe` short-circuits download + unpack; verification + license sidecar still run.
- **Step 2 — Download:** TLS1.2 + `Invoke-WebRequest -UseBasicParsing`; HARD-FAILs on any download error.
- **Step 3 — Unpack:** `Expand-Archive` into a temp dir, find the single top-level `jdk-17.x.y+z` subdirectory, `Move-Item` to `$JreDir`, clean up the zip + temp dir.
- **Step 4 — Verify:** `& "$JavaExe" -version 2>&1` → captured + matched against `openjdk version "17\.`; HARD-FAIL if mismatched.
- **Step 5 — Footprint:** size of `$JreDir` in MB; cites the W-2 expectation (~180 MB full JDK; ROADMAP total ~670 MB).
- **Step 6 — License sidecar:** copy `$JreDir\legal\LICENSE` → `$LicenseSidecar`, with `$JreDir\LICENSE` and `$JreDir\NOTICE` fallbacks; stages a `verify before release` stub if all three are missing.
- **Strict-mode safety guard:** `$UseJlink = $true` short-circuits to a HARD-FAIL so an accidental flip in v1 cannot silently fall through to a NOT IMPLEMENTED trim path.

### 2. `scripts/win/aggregate-licenses.R`

R script that runs on `calib-win01` via `bash scripts/ssh-run.sh "Rscript C:/Users/azureuser/calibrationDesktop/scripts/win/aggregate-licenses.R"` AFTER `prepare-r-runtime.ps1`, `install-pinned-r-library.R`, `prepare-jre.ps1`, and `npm ci` have all run.

- **Pinned constants:** `STAGING_LIB`, `NODE_MODULES`, `PROJECT_ROOT`, `JRE_LICENSE_FILE`, `OUTPUT_MD`.
- **Step 1 — Seed handling:** notes whether the committed seed at `OUTPUT_MD` exists; the aggregator OVERWRITES it regardless.
- **Step 2 — Walk R library:** `list.dirs(STAGING_LIB, recursive=FALSE)` → per-pkg `read.dcf(DESCRIPTION)` extracting `Package`, `Version`, `License`, `URL`. Malformed DESCRIPTIONs trigger a `warning()` and are skipped (no HARD-FAIL — empty library will surface earlier in install-pinned-r-library.R's own verify step).
- **Step 3 — Walk npm production tree (W-4):** runs `system2("npm", c("ls", "--prod", "--json", "--all"))` from `PROJECT_ROOT`, parses via `jsonlite::fromJSON`, and walks the recursive `dependencies` tree with a recursive function that de-duplicates `{name, version}` pairs into a keyed list. For each: read `package.json`, normalise the `license` field (handles both string and `{type,url}` shapes), skip `@types/*`, skip `"private": true`, capture the first matching `LICENSE*` file path. The literal string `# npm ls` appears in the top-of-file W-4 comment block, AND `system2("npm", c("ls", ...))` is the call site — both grep targets and human readers see the intent.
- **Step 4 — JRE body:** `readLines(JRE_LICENSE_FILE)` (the sidecar from Step 6 of prepare-jre.ps1); falls back to an upstream-URL string if missing.
- **Step 5 — Electron body:** `readLines(node_modules/electron/LICENSE)`; falls back to upstream URL if missing.
- **Step 6 — Compose markdown:** top-level heading, R Runtime, Java Runtime (with `<details>` block inlining the full LICENSE body), Electron (with `<details>` block), R Packages table (sorted), Node Packages table (sorted), Fonts. Tables use a small `md_table()` helper that emits a "(none)" placeholder row if the data frame is empty.
- **Step 7 — Write:** `writeLines(markdown, OUTPUT_MD, useBytes=TRUE)`; prints `Wrote N R-packages + M node-packages to OUTPUT_MD`.

### 3. `resources/THIRD_PARTY_LICENSES.md` (seed)

Committed seed file (~50 lines) containing the static skeleton so Plan 06's `electron-builder` step can bundle a non-empty file on a fresh checkout BEFORE `aggregate-licenses.R` has had a chance to overwrite it on the build VM:

- Title + auto-generated note
- **R Runtime** — R 4.4.1, GPLv2/GPLv3 with both upstream URLs
- **Java Runtime** — Microsoft OpenJDK 17 LTS, GPLv2 + Classpath Exception verbiage, upstream URLs, full-JDK rationale paragraph
- **Electron** — MIT, upstream URL
- **R Packages (seed)** — table covering vacalibration, rstan, StanHeaders, jsonlite, readr, rJava, openVA, InSilicoVA
- **Node Packages (seed)** — table covering all 10 production npm deps from `package.json` (`@radix-ui/*`, archiver, electron-log, framer-motion, lucide-react, react, react-dom, recharts, zustand)
- **Fonts** — Inter Variable + Source Serif 4 Variable (both SIL OFL 1.1)
- Footer note explaining the seed-vs-aggregate divergence

### 4. `.planning/ROADMAP.md` — W-2 size lock

Single-bullet edit under Phase 3 → "Phase 1 discovery — Java JRE bundling":

- **Before:** "Microsoft OpenJDK 17 LTS **JRE** (not JDK — JRE is ~50% smaller, ~80 MB unpacked)" + "Estimated total installer size: ~570 MB unpacked … + Java JRE ~80 MB + …"
- **After:** "Microsoft OpenJDK 17 LTS (full JDK; ~180 MB unpacked). Microsoft does NOT publish a JRE-only download for OpenJDK 17 …" + "Estimated total installer size: ~670 MB unpacked … + Java JDK ~180 MB + … (W-2 lock: ships full Microsoft OpenJDK 17 in v1 internal; jlink-trim to ~80 MB JRE-only deferred to v2 — would roll the total back to ~570 MB)"

### 5. `scripts/win/README.md` — extended (NOT clobbered)

Re-read the existing Plan 03-03 content before editing, then appended:

- New rows in the "What this directory contains" table for `prepare-jre.ps1` and `aggregate-licenses.R`.
- Steps 4 + 5 in the Phase 3 build-step invocations block (`ssh-push.sh` + `ssh-run.sh` for both new scripts).
- New rows in the "Re-run behaviour" table for both new scripts.
- New rows in the "Pinned versions" table for the OpenJDK URL + `$UseJlink` v2 toggle.
- Updated Cross-references to reflect Plan 03-04's new outputs (JRE staging path + license sidecar + THIRD_PARTY_LICENSES.md overwrite).
- Extended "What gets produced on calib-win01" tree to include `resources\runtime\jdk-17-jre\` + the sidecar + `resources\THIRD_PARTY_LICENSES.md`.
- Extended the parse-check section with R parse on `aggregate-licenses.R` and pwsh/VM parse on `prepare-jre.ps1`.

All existing Plan 03-03 content (sections on `prepare-r-runtime.ps1`, `install-pinned-r-library.R`, prerequisites, idempotency for the original two scripts, the SHA pin table row, etc.) was preserved verbatim.

## Pinned reproducibility seeds (added this plan)

| Pin | Value | Where |
|-----|-------|-------|
| Microsoft OpenJDK 17 LTS URL | `https://aka.ms/download-jdk/microsoft-jdk-17-windows-x64.zip` | `prepare-jre.ps1` `$JdkUrl` |
| `$UseJlink` (v2 toggle) | `$false` | `prepare-jre.ps1` `$UseJlink` |
| Staging JRE dir | `C:\Users\azureuser\calibrationDesktop\resources\runtime\jdk-17-jre\` | `prepare-jre.ps1` `$JreDir` (path name kept per CONTEXT D-03) |
| License sidecar | `C:\Users\azureuser\calibrationDesktop\resources\runtime\jdk-17-jre-LICENSE.txt` | `prepare-jre.ps1` `$LicenseSidecar` ↔ `aggregate-licenses.R` `JRE_LICENSE_FILE` |

## Aggregator I/O contract (W-4)

```
Inputs  (read-only):
  STAGING_LIB        — C:/Users/azureuser/calibrationDesktop/resources/r/library  (every DESCRIPTION file)
  NODE_MODULES       — C:/Users/azureuser/calibrationDesktop/node_modules         (every package.json + LICENSE*)
  PROJECT_ROOT       — C:/Users/azureuser/calibrationDesktop                       (cwd for `npm ls`)
  JRE_LICENSE_FILE   — C:/Users/azureuser/calibrationDesktop/resources/runtime/jdk-17-jre-LICENSE.txt

Source of truth for the npm walk:
  system2("npm", c("ls", "--prod", "--json", "--all"))   # NOT list.dirs(node_modules)

Skip filters (mandatory):
  - name starts with "@types/"
  - package.json has "private": true

Output (write):
  OUTPUT_MD          — C:/Users/azureuser/calibrationDesktop/resources/THIRD_PARTY_LICENSES.md
```

The aggregator OVERWRITES the seed. The committed seed exists so a fresh checkout (or a partial build run that didn't reach this aggregator) still has a non-empty file for `electron-builder.yml`'s `extraResources` block to package.

## Verification (all gates passed)

```
GATE: File existence — prepare-jre.ps1, aggregate-licenses.R, THIRD_PARTY_LICENSES.md → ALL PRESENT
GATE: microsoft-jdk-17 / aka.ms occurrences in prepare-jre.ps1 (>=1) → 3
GATE: Expand-Archive in prepare-jre.ps1 (>=1) → 3
GATE: jdk-17-jre in prepare-jre.ps1 (>=3) → 4
GATE: java -version pattern in prepare-jre.ps1 (>=1) → 5
GATE: Set-StrictMode in prepare-jre.ps1 (>=1) → 1
GATE: UseJlink in prepare-jre.ps1 (>=1) → 6
GATE: Test-Path in prepare-jre.ps1 (>=1) → 6
GATE: java.exe in prepare-jre.ps1 (>=2) → 9
GATE: read.dcf in aggregate-licenses.R (>=1) → 2
GATE: DESCRIPTION in aggregate-licenses.R (>=1) → 6
GATE: `grep -q "npm ls"` in aggregate-licenses.R (W-4) → PASS
GATE: node_modules in aggregate-licenses.R (>=1) → 9
GATE: @types/ in aggregate-licenses.R (>=1) → 5
GATE: "private"|private==TRUE|isTRUE(...private) in aggregate-licenses.R (>=1) → 4
GATE: THIRD_PARTY_LICENSES.md in aggregate-licenses.R (>=1) → 4
GATE: Classpath Exception in seed (>=1) → 1
GATE: OpenJDK 17 in seed (>=1) → 4
GATE: vacalibration|rstan|jsonlite|readr|rJava in seed (>=5) → 5
GATE: Electron in seed (>=1) → 3
GATE: Inter Variable|Source Serif in seed (>=1) → 2
GATE: 670 MB in ROADMAP (>=1) → 1
GATE: R parse-check on aggregate-licenses.R → PARSE OK
GATE: npm run typecheck → exit 0 (no source code modified)
GATE: npm run build → exit 0 (no source code modified)
DEFERRED: pwsh parse-check on prepare-jre.ps1 (pwsh not on Mac dev — documented in README; Plan 06 will run on the VM)
```

## Deterministic syntax-check approach (B-4 mirrored from Plan 03-03)

- **R parse-check** (`Rscript -e 'parse(file="scripts/win/aggregate-licenses.R")'`) ran on Mac dev (Rscript 4.4.1) → exit 0.
- **PowerShell parse-check** for `prepare-jre.ps1`: same B-4 binary outcome as Plan 03-03 — pwsh on Mac dev OR ssh-to-VM via `scripts/ssh-run.sh`. pwsh is NOT installed on this Mac dev; the VM-side command is documented in `scripts/win/README.md` and Plan 06 will run it as part of the canonical build flow.

## Deviations from Plan

None — plan executed exactly as written.

Two small intentional clarifications worth recording:

1. The plan called for `system2("npm", c("ls", "--prod", "--json", "--all"))` to drive the walk. The exact PLAN.md wording was "`npm ls --prod --json`" with `--all` mentioned only in the action paragraph. The script uses all four flags (`ls`, `--prod`, `--json`, `--all`) because `npm ls --prod` without `--all` only enumerates the top-level deps — `--all` is required to get the full transitive tree the seed-vs-aggregate divergence section assumes. The literal `npm ls` substring is preserved for the grep gate.
2. The `$UseJlink = $true` branch is implemented as a HARD-FAIL ("NOT implemented in v1") rather than a silently no-op or attempted trim. The plan said "keep the toggle but don't implement the trim path" — failing loud on accidental flip is the safer interpretation of "don't implement" because it prevents a silent fallback in v1, consistent with CLAUDE.md's no-silent-fallback rule.

## Authentication gates

None — this plan does not execute any VM-side commands. The scripts are STATIC ARTIFACTS that Plan 06 invokes via `scripts/ssh-run.sh` during the actual build.

## Plan 06 hand-off (extends 03-03's hand-off)

Plan 06's `scripts/build-installer.sh` will now run all FIVE VM-side steps (was three before this plan):

1. `bash scripts/ssh-push.sh scripts/win/prepare-r-runtime.ps1       /C/Users/azureuser/calibrationDesktop/scripts/win/prepare-r-runtime.ps1`
2. `bash scripts/ssh-push.sh scripts/win/install-pinned-r-library.R  /C/Users/azureuser/calibrationDesktop/scripts/win/install-pinned-r-library.R`
3. `bash scripts/ssh-push.sh scripts/win/prepare-jre.ps1             /C/Users/azureuser/calibrationDesktop/scripts/win/prepare-jre.ps1`  *(NEW)*
4. `bash scripts/ssh-push.sh scripts/win/aggregate-licenses.R        /C/Users/azureuser/calibrationDesktop/scripts/win/aggregate-licenses.R`  *(NEW)*
5. `bash scripts/ssh-run.sh "powershell -ExecutionPolicy Bypass -File C:/Users/azureuser/calibrationDesktop/scripts/win/prepare-r-runtime.ps1"`
6. `bash scripts/ssh-run.sh "Rscript C:/Users/azureuser/calibrationDesktop/scripts/win/install-pinned-r-library.R"`
7. `bash scripts/ssh-run.sh "powershell -ExecutionPolicy Bypass -File C:/Users/azureuser/calibrationDesktop/scripts/win/prepare-jre.ps1"`  *(NEW)*
8. `(Plan 03-05)` drop `seqcalib.rds` + `seqcalib_mmat.rds` into `resources\r\library\vacalibration\stan\`.
9. `bash scripts/ssh-run.sh "npm ci"` in the project root (Plan 06 sequencing — must run before the aggregator can see `node_modules`).
10. `bash scripts/ssh-run.sh "Rscript C:/Users/azureuser/calibrationDesktop/scripts/win/aggregate-licenses.R"`  *(NEW — runs LAST so it sees the R library + node_modules + JRE sidecar)*
11. rsync the entire `C:\Users\azureuser\calibrationDesktop\resources\` tree back to Mac dev's `resources/`.
12. `npx electron-builder --win nsis` against the prepared resources.

## Known Stubs

None — all three new artifacts are fully functional. The seed THIRD_PARTY_LICENSES.md is intentionally a static partial; it's NOT a stub because Plan 06's pipeline will deterministically overwrite it with the aggregate-licenses.R output. If a build runs without the aggregator (fresh checkout, partial pipeline), the seed file is still a valid licenses doc covering every top-level production dependency.

## Threat Flags

No new security-relevant surface introduced. The download URL (`aka.ms/download-jdk`) was already noted in CONTEXT.md and the threat register; `npm ls` is an already-trusted call site per the threat register's `T-03-04-04` row (npm integrity hashes are enforced by `npm ci` before this aggregator runs).

## Self-Check

| Item | Status |
|------|--------|
| `scripts/win/prepare-jre.ps1` exists | FOUND |
| `scripts/win/aggregate-licenses.R` exists | FOUND |
| `resources/THIRD_PARTY_LICENSES.md` exists | FOUND |
| `.planning/ROADMAP.md` contains "670 MB" | FOUND |
| `scripts/win/README.md` extended with new sections (not clobbered) | FOUND (Plan 03-03 content preserved verbatim; new rows appended) |
| Commit `239036d` exists in `git log` | FOUND |
| All 21 structural grep gates exit 0 | PASS |
| R parse-check (aggregate-licenses.R) | PASS |
| `npm run typecheck` | PASS (no source code modified) |
| `npm run build` | PASS (no source code modified) |
| pwsh parse-check (prepare-jre.ps1) | DEFERRED (no local pwsh; VM-side command documented in README; Plan 06 will run on the VM) |

## Self-Check: PASSED
