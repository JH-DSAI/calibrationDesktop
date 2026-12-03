---
phase: quick-261203-egz
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - AUTOMATION.md
  - DESIGN.md
  - package.json
  - tests/renderer/test-results-transform.mjs
  - .github/workflows/test.yml
  - LICENSE
  - README.md
autonomous: true
requirements: [QR-SECRET, QR-LICENSE, QR-README, QR-TEST-CI]

must_haves:
  truths:
    - "No tracked or new file contains the calib-win01 VM password literal (git grep --untracked -F with the runtime-extracted value finds nothing)"
    - "AUTOMATION.md and DESIGN.md use `sshpass -e` and tell the reader to export SSHPASS from a local secret store"
    - "`npm test` runs typecheck plus all 10 node test files and exits 0"
    - "A checkout containing only tracked + new non-ignored files (what CI sees) passes `npm ci && npm test`"
    - "Repo has an Apache-2.0 LICENSE (copyright 2026 Johns Hopkins University) and package.json declares it"
    - "README.md exists and every command in it exists in package.json or scripts/"
  artifacts:
    - path: "LICENSE"
      provides: "Apache License 2.0 text"
      contains: "Copyright 2026 Johns Hopkins University"
    - path: "README.md"
      provides: "Project overview, quickstart, build, tests, links"
      contains: "npm test"
    - path: ".github/workflows/test.yml"
      provides: "CI running npm ci + npm test on ubuntu-latest / node 20"
      contains: "npm test"
    - path: "package.json"
      provides: "test script + license field"
      contains: "\"license\": \"Apache-2.0\""
  key_links:
    - from: ".github/workflows/test.yml"
      to: "package.json scripts.test"
      via: "run: npm test"
      pattern: "run: npm test"
    - from: "tests/renderer/test-results-transform.mjs"
      to: "inline fixture (no gitignored tmp/ read)"
      via: "const FIXTURE"
      pattern: "const FIXTURE"
---

<objective>
Quality-review hygiene for the DSAI Transition-phase review: scrub the committed calib-win01 VM password from tracked docs, add an Apache-2.0 LICENSE, add a README, and add `npm test` + a GitHub Actions workflow that actually passes.

Purpose: The repo is going through an external quality review; a plaintext credential, a missing license, a missing README and no CI are all review findings.
Output: Edited AUTOMATION.md, DESIGN.md, package.json, tests/renderer/test-results-transform.mjs; new LICENSE, README.md, .github/workflows/test.yml.

All decisions below are user-locked (from the task description). Do not revisit them. The user rotates the password in Azure; NO git history rewrite.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
Project root: /Users/ericliu/projects5/calibrationDesktop3 (cd here in EVERY Bash call; shell starts in another repo).

@/Users/ericliu/projects5/calibrationDesktop3/CLAUDE.md
@/Users/ericliu/projects5/calibrationDesktop3/package.json

Facts verified during planning (do not re-derive):

SECURITY RULE (applies to every task, every command, every artifact): NEVER print, echo, write, or commit the password value. Never write it into PLAN/SUMMARY/commit messages/new files. Never run unfiltered `git diff`, `grep -n`, or `cat` on AUTOMATION.md / DESIGN.md while the literal is present or on a diff that contains removed lines (use `git diff --stat` only). Use `git grep -l` / `-c` / `-q` only.

Password extraction (the ONLY way to obtain the value; reads the pre-edit commit 7ee9f1c, which stays valid forever because history is not rewritten). Put this at the start of any Bash call that needs it (shell state does not persist):
`PW=$(git show 7ee9f1c:AUTOMATION.md | grep -oE "sshpass -p '[^']+'" | head -1 | sed -E "s/sshpass -p '([^']+)'/\1/"); [ -n "$PW" ] || { echo "PW extract failed"; exit 1; }`

Where the literal lives (planning-time `git grep -c -F`): ONLY AUTOMATION.md (8 lines) and DESIGN.md (7 lines). Nothing in scripts/, CLAUDE.md, or .planning/.
- AUTOMATION.md: 8 lines of the form `sshpass -p '<PW>' ssh calib-win "..."` (sections 2.4, 3, and the R/npm/test command block ~line 128-134). Also 2 lines (~276, ~308, inside the 7.x script snippets that `source .env`) of the form `sshpass -p "$AZURE_VM_PASSWORD" ssh ...` — no literal, but convert for consistency.
- DESIGN.md: 6 lines of the form `sshpass -p '<PW>' ssh calib-win "..."` (~647-707) and 1 line `AZURE_VM_PASSWORD=<PW>` in the section 11.5 `.env` example block (~732).
- The literal contains shell/regex-special characters (e.g. `#`). Do NOT use sed with it; use perl with `\Q$ENV{PW}\E` quoting.
- scripts/ssh-run.sh, scripts/ssh-push.sh, scripts/build-installer.sh already use `sshpass -e` and load AZURE_VM_PASSWORD from the gitignored `.env` (CR-01 fix). Leave them alone.
- Historic .planning/milestones/*-PLAN.md files mention `sshpass -p "$VAR"` with variables only; leave them alone.

Tests (verified by running them on Mac, Node 22):
- `npm run typecheck` passes.
- These pass: tests/main/test-ensemble-manager.mjs, test-history-scanner.mjs, test-ndjson-parser.mjs (NOT wired into any script), test-rscript-resolver.mjs (NOT wired), tests/renderer/test-ensemble-results-transform.mjs, test-history-format.mjs, test-new-job-schema-ensemble.mjs, test-new-job-schema.mjs, test-progress-helpers.mjs.
- tests/renderer/test-results-transform.mjs FAILS today, two separate problems:
  (a) Stale assertion: commit d918e3e (WR-07) changed `buildCompareRows` / `buildPerAlgoCompareRows` so `ci` is Recharts offsets `[calibrated - ciLow, ciHigh - calibrated]`, but the test (~line 171-178) still asserts `ci[0] === 20.11`, `ci[1] === 47.23`. For "ipre": calibrated 34.82, ciLow 20.11, ciHigh 47.23 -> offsets 14.71 and 12.409999999999997 in JS float. `ciLow`/`ciHigh` assertions (20.11 / 47.23) are still correct.
  (b) CI blocker: it reads its fixture from `tmp/eava-out/result.json` (~line 155-157) and `tmp/` is gitignored, so a CI checkout has no fixture. The fixture is 2 KB of aggregate output only (n_records, CSMFs, CIs, misclassification matrix, cause names, bare output filenames — no input rows, no absolute paths), so inlining it is privacy-safe.
- All node tests self-compile with `node_modules/.bin/tsc` into the gitignored `tests/{main,renderer}/_build/` dirs — no separate build step needed.
- `postinstall` = `node scripts/copy-fonts.cjs`: pure node fs copy out of node_modules/@fontsource-variable; Linux-safe.
- test-rscript-resolver accepts both "Rscript found" and "frozen not-found message" outcomes; ubuntu-safe.
- No test launches Electron, so CI can set ELECTRON_SKIP_BINARY_DOWNLOAD=1 (electron's npm package still ships the .d.ts used by typecheck).
- R tests NOT runnable in CI (need R 4.4 + vacalibration + rstan): tests/test_cause_mapping.R, tests/test_cli.R, tests/test_csv_reader.R, tests/test_ensemble_outputs.R, tests/test_job_schema_ensemble.R, tests/test_missing_matrix.R, tests/test_ndjson.R, tests/test_outputs.R, tests/regression/test_regression_csmf.R.

Build flow (for README; verified):
- package.json scripts: dev, build, preview, start, typecheck, test:*, dist:win (`electron-builder --win nsis --config electron-builder.yml`), dist:win:dir, postinstall.
- The real installer flow is `scripts/build-installer.sh`, run from Mac dev: it pushes the repo to the Windows build VM calib-win01 over SSH (credentials from gitignored `.env` AZURE_VM_* vars), runs scripts/win/prepare-r-runtime.ps1, install-pinned-r-library.R, fetch-stan-rds, prepare-jre.ps1, npm ci, npm run build, aggregate-licenses.R, electron-builder --win nsis, then scp's the .exe back to `dist/`. electron-builder cannot cross-build NSIS from macOS. See scripts/win/README.md and AUTOMATION.md.
- NOTE: AUTOMATION.md / DESIGN.md mention `npm run electron:build` — that script does NOT exist. Do not put it in README (fixing those docs is out of scope).

LICENSE source: /Users/ericliu/projects5/comsa_dashboard/LICENSE (Apache 2.0, 190 lines). Its only copyright line is line 178: `   Copyright 2025 Chunyi Liu` (in the APPENDIX boilerplate).
</context>

<tasks>

<task type="auto">
  <name>Task 1: Scrub the VM password from AUTOMATION.md and DESIGN.md</name>
  <files>AUTOMATION.md, DESIGN.md</files>
  <action>
Follow the SECURITY RULE in context throughout. In ONE Bash call (cd to project root first): run the PW extraction line, then replace in place with perl, passing the value only via environment, e.g. `PW="$PW" perl -pi -e 's/sshpass -p \x27\Q$ENV{PW}\E\x27/sshpass -e/g; s/AZURE_VM_PASSWORD=\Q$ENV{PW}\E/AZURE_VM_PASSWORD=<set locally from your secret store; never commit>/g' AUTOMATION.md DESIGN.md` (single-quoted perl program so the shell does not expand `$ENV`). Then, in AUTOMATION.md only, convert the two variable-based lines `sshpass -p "$AZURE_VM_PASSWORD" ssh ...` to `SSHPASS="$AZURE_VM_PASSWORD" sshpass -e ssh ...` (safe to use Edit for these: they contain no literal).

Then add the reader note (use Edit; the files no longer contain the literal):
- AUTOMATION.md section 2.4 "Automation Connection Tool": directly above that code block, add a short bold "Credentials:" paragraph: the commands use `sshpass -e`, which reads the password from the `SSHPASS` environment variable; before running them do `export SSHPASS=...` with the value taken from your local secret store (e.g. the gitignored `.env` `AZURE_VM_PASSWORD`); never paste the password into a committed file. Mention that scripts/ssh-run.sh and scripts/ssh-push.sh already load it from `.env` automatically.
- DESIGN.md: one equivalent sentence immediately above the first block that now contains `sshpass -e ssh calib-win` (~line 645), pointing to AUTOMATION.md section 2.4.
Keep both notes to 2-3 lines. Do not touch anything else in these docs (the non-existent `npm run electron:build` references are out of scope).
  </action>
  <verify>
    <automated>cd /Users/ericliu/projects5/calibrationDesktop3 && PW=$(git show 7ee9f1c:AUTOMATION.md | grep -oE "sshpass -p '[^']+'" | head -1 | sed -E "s/sshpass -p '([^']+)'/\1/"); [ -n "$PW" ] || { echo "PW extract failed"; exit 1; }; if git grep --untracked -q -F -- "$PW"; then echo LEAK; git grep --untracked -l -F -- "$PW"; exit 1; fi; ! git grep -q "sshpass -p" -- AUTOMATION.md DESIGN.md && grep -q "export SSHPASS" AUTOMATION.md && echo CLEAN</automated>
  </verify>
  <done>Literal (runtime-extracted) is absent from every tracked and untracked-non-ignored file; AUTOMATION.md and DESIGN.md contain zero `sshpass -p`; AUTOMATION.md tells readers to `export SSHPASS` from a local secret store; `git diff --stat` shows only these two files changed by this task.</done>
</task>

<task type="auto">
  <name>Task 2: npm test script, CI-safe results-transform test, GitHub Actions workflow</name>
  <files>tests/renderer/test-results-transform.mjs, package.json, .github/workflows/test.yml</files>
  <action>
(1) tests/renderer/test-results-transform.mjs:
- Replace the `tmp/eava-out/result.json` readFileSync (~line 155-157) with an inline `const FIXTURE = { ... };` holding the exact content of the local tmp/eava-out/result.json (dump it with `node -e 'process.stdout.write(JSON.stringify(require("./tmp/eava-out/result.json"), null, 2))'` and paste it; keep `const result = FIXTURE;` so the rest of the test is unchanged). Keep the `readFileSync` import if still used for the transform source (it is). Reason: tmp/ is gitignored, so CI has no fixture; the fixture is aggregate-only (see context).
- Fix the stale WR-07 assertions (~line 171-178): keep `ciLow === 20.11` and `ciHigh === 47.23`; change the `ci[0]`/`ci[1]` asserts to the offset contract: `ci[0]` within 1e-9 of 14.71 (34.82 - 20.11) and `ci[1]` within 1e-9 of 12.41 (47.23 - 34.82), via `assert.ok(Math.abs(...) < 1e-9, msg)`. Do NOT change src/renderer/src/lib/results-transform.ts — the implementation is correct (Recharts ErrorBar offset semantics, commit d918e3e).
- Update the header comment lines that say the test reads `tmp/eava-out/result.json` and that the ci tuple equals lower/upper: say the fixture is an inline copy of a Phase-1 EAVA neonate result.json and `ci` is `[calibrated - ciLow, ciHigh - calibrated]` offsets.

(2) package.json:
- Add `"license": "Apache-2.0"` right after `"description"`.
- Add `"test:ndjson-parser": "node tests/main/test-ndjson-parser.mjs"` and `"test:rscript-resolver": "node tests/main/test-rscript-resolver.mjs"` alongside the existing test:* scripts.
- Add `"test"` = `npm run typecheck && ` chained with `npm run test:<name>` for ALL 10 test:* scripts (the 8 existing + the 2 new), joined by `&&` so the first failure fails the run.

(3) .github/workflows/test.yml (new, minimal): `name: test`; `on:` push to master and pull_request; top-level `permissions: contents: read`; one job `test` on `ubuntu-latest` with steps actions/checkout@v4, actions/setup-node@v4 (`node-version: 20`, `cache: npm`), `run: npm ci` with env `ELECTRON_SKIP_BINARY_DOWNLOAD: "1"` (no test launches Electron), `run: npm test`. Add a comment block at the top that names each R test file NOT run in CI (the 9 files listed in context: 8 under tests/*.R plus tests/regression/test_regression_csmf.R), states they need R 4.4 + vacalibration + rstan, and that they are run on the calib-win01 build VM per AUTOMATION.md. No other jobs, no matrix.
  </action>
  <verify>
    <automated>cd /Users/ericliu/projects5/calibrationDesktop3 && npm test && ! git grep -nE 'path\.join\(repoRoot, "tmp"' -- tests/ && D=$(mktemp -d) && git ls-files -co --exclude-standard | rsync -a --files-from=- . "$D/" && cd "$D" && ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci && npm test && echo CI_SIM_PASS</automated>
  </verify>
  <done>`npm test` exits 0 locally running typecheck + 10 node tests; the CI simulation (copy of tracked + new non-ignored files only, so no tmp/, node_modules, or _build) passes `npm ci && npm test`; test.yml uses ubuntu-latest, node 20, contents: read, and names all 9 R test files explicitly. If a Docker daemon is running, optionally also run the CI-sim dir under `node:20` (`docker run --rm -v "$D":/w -w /w node:20 bash -c "npm ci && npm test"`) and record the result in SUMMARY; if not, note that Node 20 was not exercised locally.</done>
</task>

<task type="auto">
  <name>Task 3: Add Apache-2.0 LICENSE and README.md</name>
  <files>LICENSE, README.md</files>
  <action>
(1) LICENSE: copy /Users/ericliu/projects5/comsa_dashboard/LICENSE verbatim (cp), then change ONLY line 178 from `   Copyright 2025 Chunyi Liu` to `   Copyright 2026 Johns Hopkins University` (keep the 3-space indent). Nothing else changes.

(2) README.md (keep it short, roughly 60-90 lines, no badges, no invented features). Sections:
- Title "VA-Calibration Desktop" + 2-3 sentence description taken from the CLAUDE.md "Project" section (standalone Windows desktop app wrapping the vacalibration R/Stan package in Electron + React with a bundled R sidecar; offline; single-algorithm and ensemble calibration of EAVA / InSilicoVA / InterVA outputs).
- Prerequisites: Node.js 20+ and npm for development. To run calibrations from a dev build: R 4.4+ with vacalibration, rstan, jsonlite, readr; read src/main/jobs/rscript.ts and describe its real Rscript resolution order (VACAL_RSCRIPT override, then whatever it actually checks). End users need nothing: the installer bundles R and the JRE.
- Development: `npm install`, `npm run dev`; `npm run build` / `npm run preview`; `npm run typecheck`.
- Windows installer: the supported path is `scripts/build-installer.sh` from macOS, which builds on the Windows build VM calib-win01 and copies the unsigned NSIS .exe to `dist/` (needs a local gitignored `.env` with the AZURE_VM_* variables; see AUTOMATION.md and scripts/win/README.md). On a prepared Windows host, `npm run dist:win` runs electron-builder directly (resources/r and resources/runtime must already be staged by scripts/win/). State that NSIS cannot be cross-built from macOS.
- Tests: `npm test` (typecheck + node unit tests; also what CI runs via .github/workflows/test.yml). R worker tests (`tests/*.R`, `tests/regression/`) need R + vacalibration and are run with `Rscript <file>` on a host that has them (check one R test file header to confirm the invocation before writing it).
- Docs: links to DESIGN.md (authoritative design) and AUTOMATION.md (build VM automation).
- License: "Apache License 2.0. See LICENSE." 
Do NOT include `npm run electron:build` (it does not exist) and do NOT include any credential or IP value beyond what is needed (no password; the VM name calib-win01 is fine).
  </action>
  <verify>
    <automated>cd /Users/ericliu/projects5/calibrationDesktop3 && diff <(sed '178d' /Users/ericliu/projects5/comsa_dashboard/LICENSE) <(sed '178d' LICENSE) && sed -n '178p' LICENSE | grep -q "Copyright 2026 Johns Hopkins University" && test -f README.md && ! grep -q "electron:build" README.md && for s in $(grep -oE 'npm run [a-z:-]+' README.md | awk '{print $3}' | sort -u); do node -e "process.exit(require('./package.json').scripts['$s']?0:1)" || { echo "MISSING script $s"; exit 1; }; done && grep -q "DESIGN.md" README.md && grep -q "AUTOMATION.md" README.md && grep -q "LICENSE" README.md && echo README_OK</automated>
  </verify>
  <done>LICENSE equals the comsa_dashboard Apache-2.0 text except line 178 reads "Copyright 2026 Johns Hopkins University"; README.md exists, every `npm run X` it mentions exists in package.json, it references scripts/build-installer.sh, DESIGN.md, AUTOMATION.md and LICENSE, and contains no password. Re-run Task 1's verify command (with --untracked) as a final leak check over the new files.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| repo -> public/reviewers | Everything tracked is visible to external quality reviewers and anyone with repo access |
| executor shell -> logs/artifacts | Command output and SUMMARY/commit text become persisted artifacts |
| GitHub Actions runner -> repo | CI token scope |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-q-01 | I (Info disclosure) | AUTOMATION.md, DESIGN.md plaintext VM password | mitigate | Task 1 replaces every literal with `sshpass -e` / placeholder; verify with runtime-extracted value via `git grep --untracked -F` |
| T-q-02 | I | Executor output, SUMMARY.md, commit message | mitigate | Password only ever held in a shell var extracted from `git show 7ee9f1c:AUTOMATION.md`; only `-q/-l/-c` greps and `git diff --stat`; never echo it |
| T-q-03 | I | Password still in git history | accept (transfer to user) | User-locked: no history rewrite; user rotates the Azure VM password, which invalidates the historic value |
| T-q-04 | E (Elevation) | .github/workflows/test.yml GITHUB_TOKEN | mitigate | Top-level `permissions: contents: read`; no secrets used in workflow |
| T-q-05 | I | Inlined test fixture | accept | Fixture is aggregate CSMF output only (no input rows, no paths) — consistent with JOB-07 privacy rule |
</threat_model>

<verification>
- Task 1 verify (leak check with runtime-extracted value, `--untracked`) prints CLEAN, also re-run after Task 3.
- `npm test` exits 0; CI simulation from tracked + new non-ignored files passes `npm ci && npm test`.
- LICENSE diff vs comsa_dashboard is only line 178; package.json has `"license": "Apache-2.0"`.
- README commands all resolve to package.json scripts or existing files under scripts/.
</verification>

<success_criteria>
- Zero occurrences of the VM password in any tracked or new file; docs instruct `export SSHPASS` from a local secret store.
- `npm test` = typecheck + 10 node tests, green locally and in a CI-equivalent clean copy.
- .github/workflows/test.yml: ubuntu-latest, node 20, npm ci, npm test, contents: read, R tests named explicitly.
- LICENSE (Apache-2.0, 2026 Johns Hopkins University), README.md, package.json license field present.
- Files created limited to LICENSE, README.md, .github/workflows/test.yml.
</success_criteria>

<output>
After completion, create `/Users/ericliu/projects5/calibrationDesktop3/.planning/quick/261203-egz-quality-review-hygiene/261203-egz-SUMMARY.md` (must NOT contain the password; mention that the user still needs to rotate the calib-win01 password in Azure and that the old value remains in git history by decision).
</output>
