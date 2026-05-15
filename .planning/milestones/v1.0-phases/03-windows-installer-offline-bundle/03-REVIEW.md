---
phase: 03
status: fixed
date: 2026-05-12
fixed_date: 2026-05-12
depth: deep
files_reviewed: 19
files_reviewed_list:
  - src/main/index.ts
  - src/main/jobs/spawn.ts
  - src/main/jobs/rscript.ts
  - src/main/jobs/manager.ts
  - src/shared/ipc-channels.ts
  - src/shared/contracts.ts
  - src/preload/index.ts
  - src/preload/index.d.ts
  - src/renderer/src/App.tsx
  - src/renderer/src/components/AboutDialog.tsx
  - src/renderer/src/components/SampleLoadRow.tsx
  - src/renderer/src/components/TopBar.tsx
  - src/renderer/src/views/NewJobView.tsx
  - src/renderer/src/forms/new-job-schema.ts
  - src/renderer/src/types/window-api.d.ts
  - electron-builder.yml
  - build/probe-stan.R
  - scripts/build-installer.sh
  - scripts/build/preflight-vm.sh
  - scripts/build/fetch-stan-rds.sh
  - scripts/ssh-run.sh
  - scripts/win/prepare-r-runtime.ps1
  - scripts/win/prepare-jre.ps1
  - scripts/win/install-pinned-r-library.R
  - scripts/win/aggregate-licenses.R
  - scripts/smoke/phase-03-clean-vm.md
findings:
  blocker: 2
  warning: 5
  info: 4
  total: 11
---

# Phase 3: Code Review Report

**Reviewed:** 2026-05-12
**Depth:** deep (cross-file analysis incl. IPC contract surface + remote-command shell hardening)
**Files Reviewed:** 19 source files (plus 5 cross-referenced for callsite verification)
**Status:** issues_found

## Summary

The Phase 3 IPC surface (`shell:resolve-sample-path`, `shell:probe-stan-models`,
`shell:get-diagnostics`) is well-defended: handler inputs are allowlisted or
constructed from `process.resourcesPath`, subprocess calls use `spawnSync` with
explicit arg arrays, no shell interpolation, and a 15 s timeout on the Stan
probe. Logging is JOB-07 safe — stderr is sliced to 256 chars and CSV content
is not echoed.

The Stan-probe two-step gate in `App.tsx` correctly surfaces the verbatim
DESIGN.md §5 wording on failure and short-circuits in dev when both .rds files
are missing. The packaged-mode env block in `spawn.ts` clears `R_LIBS_SITE`
correctly and bundles JAVA_HOME deterministically. B-3 ordering in
`build-installer.sh` (Stan .rds drop AFTER prepare-r-runtime.ps1 + install-
pinned-r-library.R) is honored.

The two **BLOCKERs** are in the Mac→VM build orchestrator
(`scripts/build-installer.sh`):

1. **Credential leak via the `ps` process list** in the rsync push branch
   — `sshpass -p "$AZURE_VM_PASSWORD"` is interpolated into the `-e` rsync
   transport, exposing the VM password to any local user via
   `ps auxww`.
2. **`.env` is rsynced to the VM** — the rsync push (`rsync -avz ./`) has no
   `--exclude=.env` (and no `--exclude=.planning`, no `--exclude=.claude`).
   The `.env` file containing `AZURE_VM_PASSWORD` lands on the build VM at
   `C:/Users/azureuser/calibrationDesktop/.env`, then persists across the
   build (Step 7 `npm ci` does not touch it).

The remaining findings cover unquoted shell word-splitting in the scp-fallback
loop, a UI fade-in animation broken by an inline `style.opacity`, a
silent-fallback in `resolveRscriptPath` that may surprise an operator with a
stale `VACAL_RSCRIPT`, and several JOB-07-style logging notes.

---

## Critical Issues (BLOCKER)

### CR-01: AZURE_VM_PASSWORD exposed via `ps` (process list) in rsync push

**File:** `scripts/build-installer.sh:168`
**Severity:** BLOCKER — credential disclosure to any local user on the Mac dev host

**Issue:**

In Step 2 the rsync push branch sets the `-e` (rsh) transport to:

```bash
-e "sshpass -p \"$AZURE_VM_PASSWORD\" ssh -o StrictHostKeyChecking=no"
```

`sshpass -p <pw>` puts the password in the command-line, which is visible via
`ps auxww`, `top`, and `/proc/<pid>/cmdline` (or `ps -ef` on macOS).
Anything that can read another local user's process list can scrape the VM
password while the build is running — and during a long `rsync` push that
window can be tens of seconds to minutes.

The same script gets it right in the scp-fallback branch (line 186 — exports
`SSHPASS=` and uses `sshpass -e`) and `scripts/ssh-run.sh` also uses
`sshpass -e`. The rsync branch is the lone outlier.

`set -x` is correctly OFF in the script, so the password is not echoed into
the build log — but the `ps` exposure is independent.

**Fix:**

```bash
# Move the password into the env (already done globally — just ensure SSHPASS
# is set BEFORE the rsync call) and switch to sshpass -e for the transport.
export SSHPASS="$AZURE_VM_PASSWORD"
if ! rsync -avz --delete \
    --exclude=node_modules \
    --exclude=dist \
    --exclude=out \
    --exclude=.git \
    --exclude=.env \
    --exclude=.planning \
    --exclude=.claude \
    --exclude=tmp \
    --exclude=resources/r/library \
    --exclude=resources/runtime \
    -e "sshpass -e ssh -o StrictHostKeyChecking=no" \
    ./ "${VM_USER}@${VM_HOST}:${VM_REPO}/" 2>&1; then
  echo "         rsync failed; falling back to scp -r per top-level entry."
  SCP_FALLBACK=1
fi
```

Note the additional `--exclude` entries — see CR-02.

---

### CR-02: `.env` (with AZURE_VM_PASSWORD) rsynced to the build VM

**File:** `scripts/build-installer.sh:161-169` (rsync branch)
**Severity:** BLOCKER — credential persisted on the remote build host

**Issue:**

The rsync push uses `./` as the source. The exclude list covers `node_modules,
dist, out, .git, resources/r/library, resources/runtime` — but does NOT
exclude:

- `.env` (contains `AZURE_VM_PASSWORD`)
- `.planning/` (Phase planning artifacts — not a credential, but unnecessary)
- `.claude/` (developer-local tooling state)
- `tmp/` (Phase 1 R-worker run output — may contain CSV-derived data, JOB-07)
- `dist/build-*.log` (this very build log — not yet rotated, but technically
  excluded by the top-level `dist` rule, so OK here)

After Step 2 the VM has `C:/Users/azureuser/calibrationDesktop/.env`
containing the cleartext password. Nothing in the pipeline removes it later.
The Step 2a pre-clean does a `Remove-Item ... ${VM_REPO_PS}` BEFORE the push,
so this is a fresh leak on every build run, not a stale-from-prior-run issue.

This is an offline private VM (`calib-win01`), but the secret is still
written to the disk of a separate host and persists for the next operator
who logs in.

The scp-fallback branch (line 185) uses `ls -1` which does NOT include
dotfiles by default, so it does NOT push `.env`. The rsync branch is the lone
leak path.

**Fix:** Add `--exclude=.env --exclude=.planning --exclude=.claude
--exclude=tmp` to the rsync invocation (see CR-01 fix). Also recommend a
defensive `Remove-Item ${VM_REPO_PS}/.env -Force -ErrorAction
SilentlyContinue` step after the push, so a future regression in the rsync
filter cannot re-introduce the leak silently.

---

## Warnings (WARNING)

### WR-01: Unquoted word-split in `FILES_TO_PUSH` loop breaks on spaces / special chars

**File:** `scripts/build-installer.sh:185-187`
**Severity:** WARNING — script breaks if a top-level filename contains
whitespace; defense in depth against future contributors adding such a file

**Issue:**

```bash
FILES_TO_PUSH=$(ls -1 | grep -v -E '^(node_modules|dist|out|\.git)$' || true)
export SSHPASS="$AZURE_VM_PASSWORD"
for f in $FILES_TO_PUSH; do
  ...
done
```

The unquoted `$FILES_TO_PUSH` is subject to word-splitting. A repo file or
directory at the root with a space in its name (e.g., a future "My Notes.md")
silently splits and each token gets scp'd separately as a non-existent path,
exiting the script via `set -e`.

Also: parsing `ls` is generally fragile. The standard recommendation is
`for f in *` with explicit `case` skips, or a `find . -mindepth 1 -maxdepth 1
-print0 | while IFS= read -d '' f` pattern.

**Fix:**

```bash
shopt -s nullglob
for f in *; do
  case "$f" in
    node_modules|dist|out|.git) continue ;;
  esac
  echo "           scp -r ${f} -> ${VM_REPO_PS}/${f}"
  sshpass -e scp -r \
    -o StrictHostKeyChecking=no \
    -o ConnectTimeout=30 \
    "$f" \
    "${VM_USER}@${VM_HOST}:${VM_REPO}/"
done
```

(`for f in *` does NOT match dotfiles, which matches the current ls-based
behavior — so `.env` stays excluded in the scp path.)

---

### WR-02: AboutDialog backdrop fade-in is broken by inline `style.opacity`

**File:** `src/renderer/src/components/AboutDialog.tsx:161-167`
**Severity:** WARNING — animation regression; the backdrop snaps in instead
of fading

**Issue:**

```tsx
<motion.div
  initial={backdropAnim.initial}        // { opacity: 0 } (non-reduced)
  animate={backdropAnim.animate}        // { opacity: 0.5 }
  transition={backdropAnim.transition}  // 0.15s
  className="fixed inset-0 z-50 bg-gray-900"
  style={{ opacity: 0.5 }}              // <-- pins opacity to 0.5
/>
```

The inline `style={{ opacity: 0.5 }}` is applied on every render. Framer
Motion sets `style.opacity` via `MotionValue`, but a static inline `style`
prop on a `motion.div` competes with the animated value and pins the initial
render at 0.5 — there is no fade-in. The user sees the backdrop snap to half
opacity instead of fading.

The dialog body (`motion.div` at line 170-175) does NOT have this conflicting
inline style, so its scale/opacity animation works correctly.

**Fix:** Remove the inline `style={{ opacity: 0.5 }}` — Framer Motion's
`animate={{ opacity: 0.5 }}` already drives the final value.

```tsx
<motion.div
  initial={backdropAnim.initial}
  animate={backdropAnim.animate}
  transition={backdropAnim.transition}
  className="fixed inset-0 z-50 bg-gray-900"
/>
```

---

### WR-03: `resolveRscriptPath` silent fallback when `VACAL_RSCRIPT` is set but missing

**File:** `src/main/jobs/rscript.ts:111-119`
**Severity:** WARNING — violates the "no silent substitution" project
constraint (CLAUDE.md) for the dev path

**Issue:**

```ts
const override = env.VACAL_RSCRIPT;
if (typeof override === "string" && override.length > 0) {
  if (isExistingFile(override)) {
    return override;
  }
  // Override set but the file is missing — fall through to the other
  // strategies. The probe handler surfaces the final not-found error.
}
```

If a developer exports `VACAL_RSCRIPT=/wrong/path` and that file is missing,
the function silently falls through to `/opt/homebrew/bin/Rscript`. The
operator believes they're using their explicit override but the bundled
Homebrew R is selected instead. The comment acknowledges this but the
behavior contradicts CLAUDE.md's "No silent fallbacks" project constraint and
DESIGN.md §5's frozen-error-message ethos.

Note: in packaged mode the `packagedRscriptPath()` branch runs first and
throws the frozen "Rscript not found in bundled R runtime" message when the
bundled binary is missing — so the silent-fallback only affects dev. Still,
in dev mode an operator who sees a calibration succeed against an unexpected
R may chase a phantom bug for hours.

**Fix:** Throw a frozen English message when `VACAL_RSCRIPT` is set but
missing, mirroring the packaged-mode branch:

```ts
const override = env.VACAL_RSCRIPT;
if (typeof override === "string" && override.length > 0) {
  if (isExistingFile(override)) {
    return override;
  }
  throw new Error(
    `VACAL_RSCRIPT is set to "${override}" but the file does not exist. ` +
    `Unset VACAL_RSCRIPT to fall back to Homebrew / PATH discovery.`,
  );
}
```

---

### WR-04: `shell:resolve-sample-path` returned absolute path is not allowlisted on the `job:start` side

**File:** `src/main/jobs/manager.ts:72-105` (createJob) — together with the
sample-path callsite in `src/renderer/src/forms/new-job-schema.ts:268`
**Severity:** WARNING — pre-existing Phase 2 design, but now exposed to a
new attack vector via the sample-path roundtrip

**Issue:**

`shell:resolve-sample-path` correctly resolves to `process.resourcesPath/
samples/sample_<algo>_neonate.csv` and returns it to the renderer. The
renderer then submits that path as `csvSourcePath` to `job:start`.

The `createJob()` handler stat-checks the source file (good) but does NOT
verify the path is rooted in any allowlist. A regressed or compromised
renderer could pass `/etc/passwd` as `csvSourcePath` and the main process
would `fs.copyFile` it into `<userData>/jobs/<jobId>/input.csv`. Worker then
fails preflight, but the file has already been copied — a "read arbitrary
file into userData" gadget.

The renderer is the trust boundary; CSP + sandbox: true + contextIsolation
make this gadget unreachable in practice. But the IPC surface is supposed to
be defense-in-depth (as the `resolveJobsRootPath` allowlist for `openPath` /
`copyFile` already demonstrates). The sample-path Phase-3 addition makes the
inconsistency more glaring — `openPath` enforces an allowlist; `job:start`
does not.

**Fix:** Add a 50 MB + isFile check (already present) PLUS a path-prefix
allowlist. The legitimate sources are:

1. `process.resourcesPath/samples/sample_*_neonate.csv` (sample loader)
2. Any path returned by `dialog.showOpenDialog(...)` — already-OS-blessed

A clean implementation: have `job:start` reject any `csvSourcePath` that does
NOT match (1), and verify Browse-dialog paths via a one-shot
"recently-dialog'd" allowlist set in `shell:show-open-dialog`.

This is non-trivial; flagging as WARNING (not BLOCKER) because the attack
requires a renderer-side bypass of contextIsolation, which Plan 02-02 already
mitigates.

---

### WR-05: `mainLogger.info("rscript-probe-ok", { path: rscriptPath })` leaks bundled-binary path

**File:** `src/main/index.ts:222`
**Severity:** WARNING — inconsistent with the JOB-07 defense-in-depth
guidance enshrined elsewhere in the same file

**Issue:**

The `shell:probe-rscript` handler logs the full resolved Rscript path:

```ts
mainLogger.info("rscript-probe-ok", { path: rscriptPath });
```

Meanwhile the `shell:get-diagnostics` handler is explicit (line 442-443):

> // JOB-07: log only whitelisted static keys — never the rscriptPath,
> // javaHome, or any version string value (defense-in-depth).

The two handlers disagree about whether `rscriptPath` is safe to log. The
get-diagnostics policy is the stricter one and reflects the JOB-07 contract.
The path itself is not user-CSV-derived (it's process-environment data), but
the inconsistency is a maintainability bug — a future contributor will
either tighten one or relax the other, and the codebase doesn't say which is
correct.

**Fix:** Pick one policy and apply it consistently. Recommend log only
`{ hasPath: rscriptPath !== null }` in `shell:probe-rscript` to align with
the get-diagnostics handler:

```ts
mainLogger.info("rscript-probe-ok", { hasPath: true });
```

The renderer still receives the full path in the response (it needs it for
the `dev_skipped` fallback dev UX).

---

## Info (INFO)

### IN-01: Comment-as-contract drift in `electron-builder.yml`

**File:** `electron-builder.yml:6-11`
**Severity:** INFO — documentation rot

**Issue:**

The header comment cites "T-03-02-02" and "the smoke checklist" as the
contract justification for `oneClick: false` / `perMachine: false` /
`deleteAppDataOnUninstall: false`. The threat-model reference (T-03-02-02)
does not appear elsewhere in this PR — only in this file. If the threat
model is in `.planning/phases/03-windows-installer-offline-bundle/03-CONTEXT.md`
the comment should cite that path; if it's a virtual identifier the comment
should say so.

**Fix:** Cite the concrete file:
`// see .planning/phases/03-windows-installer-offline-bundle/03-CONTEXT.md (T-03-02-02)`.

---

### IN-02: `STAN_DROP_MODE=both` path is documented but its failure mode is silent

**File:** `scripts/build-installer.sh:278-281`
**Severity:** INFO — operator UX

**Issue:**

```bash
if [ "${STAN_DROP_MODE:-vm-only}" = "both" ]; then
  echo "    [STAN_DROP_MODE=both] Also pulling Stan .rds back to Mac dev via fetch-stan-rds.sh"
  bash "$PROJECT_ROOT/scripts/build/fetch-stan-rds.sh"
fi
```

`fetch-stan-rds.sh` exit code propagates via `set -e`, so a failure DOES
abort. Good. But a typo like `STAN_DROP_MODE=Both` (capital B) silently
defaults to `vm-only` with no warning that the operator's opt-in was a
no-op. Worth a `[ "${STAN_DROP_MODE:-vm-only}" != "vm-only" ] && [
"${STAN_DROP_MODE}" != "both" ] && { echo "unknown STAN_DROP_MODE..."; }`
guard.

**Fix:** Add an explicit unknown-value guard:

```bash
case "${STAN_DROP_MODE:-vm-only}" in
  vm-only) ;;
  both) bash "$PROJECT_ROOT/scripts/build/fetch-stan-rds.sh" ;;
  *) echo "WARN: STAN_DROP_MODE='${STAN_DROP_MODE}' not recognised (expected vm-only|both); defaulting to vm-only." >&2 ;;
esac
```

---

### IN-03: `App.tsx` step-2 transition state may never render

**File:** `src/renderer/src/App.tsx:93-95`
**Severity:** INFO — cosmetic, not a bug

**Issue:**

```ts
// Advance to step 2.
if (cancelled) return;
setProbe({ status: "pending", step: "stan" });

// Step 2: Stan-models probe (PKG-03 / D-13).
try {
  const stanRes = await window.api.shell.probeStanModels();
```

The `setProbe(pending, step:"stan")` queues a re-render, but the very next
statement immediately awaits the Stan probe IPC. In packaged mode the IPC
resolves in tens of milliseconds; in dev mode `dev_skipped` resolves
synchronously. React typically batches the two state updates so the
intermediate `step: "stan"` never reaches the DOM. This is benign — both
states render "shell, no overlay" per the comment at line 139-142 — but the
state machine implies a UI tick that doesn't happen.

**Fix:** Either accept the elided render (no change) or simplify to a single
boolean `probed: rscript | stan | ok | error` — the explicit `step` field is
informational only.

---

### IN-04: `aggregate-licenses.R` writes `useBytes = TRUE` without BOM consideration

**File:** `scripts/win/aggregate-licenses.R:363`
**Severity:** INFO — possible encoding inconsistency between seed and
aggregator output

**Issue:**

```r
writeLines(markdown, OUTPUT_MD, useBytes = TRUE)
```

`useBytes = TRUE` writes the byte-identical R string without conversion.
This is correct for content that's already UTF-8 (which the script
constructs). However, if the seed `resources/THIRD_PARTY_LICENSES.md` was
edited on Windows with a BOM and a future revision tries to merge seed
content (currently the seed is only read for presence-check at line 63-67),
the aggregator output may end up BOM-less while the seed had one. Not a
real bug today, just brittle for v2.

**Fix:** Document the expectation that the seed is BOM-less UTF-8, or add
an explicit `Encoding<-` cast at the read step.

---

_Reviewed: 2026-05-12_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: deep_

---

## Resolution Table (2026-05-12, applied by gsd-code-fixer)

| ID    | Severity | Status | Disposition | Notes |
|-------|----------|--------|-------------|-------|
| CR-01 | BLOCKER  | FIXED  | Patched     | `sshpass -p "$PWD"` → `sshpass -e` in rsync `-e` transport (commit 8910daf). |
| CR-02 | BLOCKER  | FIXED  | Patched     | Added `--exclude=.env --exclude=.planning --exclude=.claude --exclude=tmp` to rsync, plus a defensive Step 2c `Remove-Item -ErrorAction SilentlyContinue '${VM_REPO_PS}/.env'` (commit 4d3d456). |
| WR-01 | WARNING  | FIXED  | Patched     | scp-fallback `for f in $FILES_TO_PUSH` → `shopt -s nullglob; for f in *; case ... esac` with explicit skip set matching CR-02 (commit ffe3dc0). |
| WR-02 | WARNING  | FIXED  | Patched     | Removed inline `style={{ opacity: 0.5 }}` from `AboutDialog.tsx` backdrop motion.div (commit 5eb4e38). |
| WR-03 | WARNING  | FIXED  | Patched     | `resolveRscriptPath` now throws when `VACAL_RSCRIPT` is set but the file does not exist. Test-rscript-resolver Case 4 updated to assert the new throw contract (commit 0d6e70e). |
| WR-04 | WARNING  | FIXED  | Patched (hardening) | Added `validateCsvSourcePath()` defense-in-depth shape check on `job:start` — rejects non-string / empty / relative paths. Allowlist semantics per instructions: any absolute string accepted; the renderer trust boundary (CSP + sandbox + contextIsolation) handles the source-allowlist concern (commit ed7c703). |
| WR-05 | WARNING  | FIXED  | Patched     | `mainLogger.info("rscript-probe-ok", { path: rscriptPath })` → `{ hasPath: true }` to align with the get-diagnostics JOB-07 policy. Renderer still receives the full path in the IPC response (commit d29cc47). |
| IN-01 | INFO     | DEFERRED | —         | Comment-as-contract drift (T-03-02-02 citation). Trivial doc fix but not strictly needed for v1; can roll into a future doc-pass commit. |
| IN-02 | INFO     | FIXED  | Patched     | `STAN_DROP_MODE` switched to a `case` statement with an explicit `*) echo "WARN: ..." >&2` arm for unrecognised values (commit 0830f09). |
| IN-03 | INFO     | WONTFIX | —          | Cosmetic two-state-batched-render observation. Review itself recommends "no change". |
| IN-04 | INFO     | FIXED  | Patched     | Added inline comment documenting the BOM-less UTF-8 contract for the seed and the aggregator output in `aggregate-licenses.R` (commit c499d40). |

**Verification (run inside the worktree, post-fix):**
- `npm run typecheck` — PASS
- `npm run build` — PASS (preload, renderer)
- `npm run test:renderer-schema` — PASS
- `npm run test:progress-helpers` — PASS
- `npm run test:results-transform` — PASS
- `node tests/main/test-ndjson-parser.mjs` — PASS
- `node tests/main/test-rscript-resolver.mjs` — PASS (Case 4 now asserts the WR-03 throw)
- `bash -n scripts/build-installer.sh scripts/build/preflight-vm.sh scripts/build/fetch-stan-rds.sh scripts/ssh-run.sh` — ALL CLEAN

_Fixed: 2026-05-12_
_Fixer: Claude (gsd-code-fixer)_
