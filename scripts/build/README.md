# scripts/build/

Helpers invoked by `scripts/build-installer.sh` (Plan 06) to stage build-time
inputs before `electron-builder --win nsis` runs on `calib-win01`.

These scripts complement (but are distinct from) `scripts/win/`, which holds
Windows-side PowerShell + R scripts that run on the build VM. `scripts/build/`
is for **build orchestration** — bash helpers that run on Mac dev (or anywhere
with `sshpass + scp + ssh`) and prepare local artifacts that electron-builder
then packages.

## Files

| File                  | Plan  | Purpose                                                                                                                                      |
| --------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `fetch-stan-rds.sh`   | 03-05 | scp the two precompiled Stan `.rds` files (`seqcalib.rds`, `seqcalib_mmat.rds`) from calib-win01 into `resources/r/library/vacalibration/stan/`. |
| `preflight-vm.sh`     | 03-06 | Probe calib-win01 for R 4.4+ / Microsoft OpenJDK 17 / Rtools44 (warn-only) / system-installed vacalibration / Stan .rds source files / node+npm+git. Invoked as Step 1 of `scripts/build-installer.sh`. Exits 1 on any hard fail with a remediation pointer. |

The top-level orchestrator `scripts/build-installer.sh` lives one level up at
the project root, alongside `scripts/ssh-run.sh` + `scripts/ssh-push.sh`. See
the section below for its full 12-step sequence.

## Building the installer end-to-end (`scripts/build-installer.sh`)

`scripts/build-installer.sh` is the **operator entry point** for producing the
unsigned NSIS `.exe`. A developer on Mac dev runs one command and walks away
with `dist/VA-Calibration-Desktop-Setup-0.1.0.exe`:

```bash
bash scripts/build-installer.sh
```

It logs every step to `dist/build-${ISO-timestamp}.log` and to stdout (via
`tee -a`). Fail-fast: any non-zero exit aborts the chain.

### The 12-step sequence

| Step | Where   | What                                                                                          |
| ---- | ------- | --------------------------------------------------------------------------------------------- |
| 0    | Mac dev | Capture `git rev-parse HEAD` + ISO timestamp; write `build/build-info.json`.                 |
| 1    | Mac dev | `bash scripts/build/preflight-vm.sh` — probes 6 prerequisites on calib-win01. Abort on fail. |
| 2    | VM      | Pre-clean `C:/Users/azureuser/calibrationDesktop/`; push repo (rsync if available else scp).  |
| 3    | VM      | `prepare-r-runtime.ps1` — silent install R 4.4.1 + copy `{bin,library,etc,share}` subset.    |
| 4    | VM      | `install-pinned-r-library.R` — install `vacalibration@SHA` + transitive deps from PPM 2026-01-01. |
| 5    | VM      | **Copy-Item Stan `.rds`** from `~/AppData/Local/R/win-library/4.4/...` into staging library. |
| 6    | VM      | `prepare-jre.ps1` — download + unpack Microsoft OpenJDK 17 LTS.                              |
| 7    | VM      | `npm ci` (clean install of npm production + dev deps).                                       |
| 8    | VM      | `npm run build` (electron-vite output → `out/main`, `out/preload`, `out/renderer`).          |
| 9    | VM      | `aggregate-licenses.R` — overwrite `resources/THIRD_PARTY_LICENSES.md` with the live aggregate. |
| 10   | VM      | `npx electron-builder --win nsis --config electron-builder.yml`.                              |
| 11   | Mac dev | `scp` the `.exe` back to `dist/`; assert size >= 280 MB; print SHA256.                       |
| 12   | Mac dev | Print summary banner (artifact path, size, commit, timestamp, log path).                     |

### B-3 ordering rationale (CRITICAL)

The Stan `.rds` drop (Step 5) runs **AFTER** `prepare-r-runtime.ps1` (Step 3)
and `install-pinned-r-library.R` (Step 4). This is not arbitrary:

- `prepare-r-runtime.ps1` **wipes** `resources/r/` at the top so a stale
  staging tree from a previous run cannot pollute the bundle.
- `install-pinned-r-library.R` then installs `vacalibration` into the freshly-
  populated staging library. The PPM/GitHub install creates
  `resources/r/library/vacalibration/stan/` as an empty subdirectory (the
  .rds are runtime-compiled artifacts, not shipped by the source package).
- Step 5 drops the precompiled `.rds` into that just-created empty subdir.

Reversing the order (placing `.rds` first, then running `prepare-r-runtime.ps1`)
would cause the wipe to delete the `.rds` files — the bug the PLAN.md B-3 fix
addresses.

`prepare-r-runtime.ps1` has an additional defensive guard (Plan 03-03): it
preserves any pre-existing `.rds` in `<staging>\library\vacalibration\stan\`
across the wipe by stashing them under `$env:TEMP`. That branch is insurance,
not the hot path; the canonical flow is Step-3-then-Step-5.

### build-info.json contract

Step 0 writes `build/build-info.json` on Mac dev BEFORE any VM work begins:

```json
{
  "commit": "<git rev-parse HEAD>",
  "buildTimestamp": "<ISO-8601 UTC>",
  "builtBy": "scripts/build-installer.sh"
}
```

This file is the canonical persistence source for **Plan 01's**
`shell:get-diagnostics` handler, which reads from
`process.resourcesPath/build/build-info.json` at packaged-mode runtime to
populate the About / Diagnostics pane.

Plan 02's `electron-builder.yml` `extraResources` entry packs
`build/build-info.json` into the installer's `resources/build/` directory.

Step 10 also sets `VACAL_COMMIT_SHA` + `VACAL_BUILD_TIMESTAMP` env vars when
invoking electron-builder. These are a **defense-in-depth fallback only** —
Plan 01's handler reads env first, JSON second. The JSON file is the
production source.

### Logging

All output is mirrored into `dist/build-${ISO-timestamp}.log` via `exec >
>(tee -a "$LOG") 2>&1`. Each step header is greppable (`### STEP N — ...`)
so a long log is easy to navigate.

`AZURE_VM_PASSWORD` is **never** echoed. `set -x` is not enabled.

### Re-runs

The script is idempotent in two senses:

- The VM staging directory is pre-cleaned before the push, so a previous
  failed run cannot leave behind stale `node_modules` or `dist`.
- Each VM-side script (`prepare-r-runtime.ps1`, `prepare-jre.ps1`,
  `install-pinned-r-library.R`) is itself idempotent (per Plan 03-03 and
  03-04 idempotency contracts).

To re-run after fixing a failed step, just invoke the script again — it
restarts from Step 0 and re-pushes the repo. Future v2 may add per-step
resume.

### Plan 03-07 hand-off (smoke test)

The `.exe` produced by this orchestrator is the input to Plan 03-07's clean-VM
smoke checklist (`scripts/smoke/phase-03-clean-vm.md`). Disable the smoke VM's
network adapter BEFORE copying the installer over to prove PKG-04 offline
operation.

---

## Helper scripts (this directory)

## `preflight-vm.sh`

### Purpose

Step 1 of `scripts/build-installer.sh`. Probes `calib-win01` for all
prerequisites the build pipeline needs and aborts the build cleanly (exit 1)
on any hard fail — saves the operator from a half-complete run that dies mid-
pipeline with an opaque error.

### How to run (standalone)

```bash
bash scripts/build/preflight-vm.sh
```

Use this before kicking off `scripts/build-installer.sh` to confirm the VM is
ready, or after a `bootstrap.ps1` re-run to verify it took.

### Probes

| # | Probe                                  | Hard fail? | Remediation pointer                          |
| - | -------------------------------------- | ---------- | -------------------------------------------- |
| 1 | R 4.4+ at the canonical CRAN path      | Yes        | `scripts/win/bootstrap.ps1`                  |
| 2 | Microsoft OpenJDK 17 (any `jdk-17*`)   | Yes        | `scripts/win/prepare-jre.ps1` or `bootstrap.ps1` |
| 3 | Rtools44 (`C:\rtools44\usr\bin\make.exe`) | **No (warn)** | Only needed for source-only R packages       |
| 4 | `vacalibration` installed system-wide  | Yes        | Phase 1 `install_r_packages.R`               |
| 5 | Stan `.rds` source files exist on VM   | Yes        | Phase 1 `recompile_stan.R`                   |
| 6 | `node`, `npm`, `git` all on PATH       | Yes        | `bootstrap.ps1`                              |

Probe 2 uses `Get-ChildItem -Filter 'jdk-17*'` so a minor build bump (e.g.
`jdk-17.0.20+`) does not falsely fail.

Probe 5 duplicates Plan 03-05's W-5 preflight — the build pipeline benefits
from early failure (saves the rsync + several VM-side install steps when the
.rds source is missing).

### Output format

Each probe prints either `[ok] ...` on success, `[warn] ...` on non-fatal
issues, or `[FAIL] ...` followed by an indented remediation hint. The final
summary line reads:

```
==> Preflight PASSED — all probes succeeded (6 ok)
```

or, on any fail:

```
==> Preflight FAILED: 5 ok, 1 fail, 0 warn

Preflight FAILED — calib-win01 is missing required state.
  See:  scripts/win/bootstrap.ps1
  See:  .planning/phases/01-r-worker-cli-on-windows/calib-win01-bootstrap-log.md
  See:  AUTOMATION.md §5 (R / Rtools / Node / Git install) §4.1 (file transfer)
```

### Contract: `scripts/ssh-run.sh`

All probes invoke `bash scripts/ssh-run.sh "<command>"` so credential loading
(`.env` → `AZURE_VM_PASSWORD`) is centralised. No duplication of the sshpass
+ ssh pattern in this script.

---

## `fetch-stan-rds.sh`

### Purpose

The two Stan `.rds` files are byte-binary artifacts compiled against the pinned
R 4.4.1 / Rtools44 / StanHeaders toolchain on `calib-win01` during Phase 1
verification (see `.planning/phases/01-r-worker-cli-on-windows/calib-win01-bootstrap-log.md`).
They are **not** recompiled on user machines; D-04 locks in the design that
they are fetched at build time.

PKG-02 requires Stan `.rds` files recompiled on the Windows build VM and shipped
as compiled artifacts. PKG-03's startup probe (Plan 01) loads from this exact
path in packaged mode.

### How to run (standalone)

From Mac dev with `.env` populated (`AZURE_VM_PASSWORD` at minimum):

```bash
bash scripts/build/fetch-stan-rds.sh
```

To pull into a non-default directory (used by Plan 06's orchestrator when the
staging library lives on the VM rather than Mac dev):

```bash
bash scripts/build/fetch-stan-rds.sh --target /path/to/some/stan/dir
```

### Source / destination

| Side     | Path                                                                                          |
| -------- | --------------------------------------------------------------------------------------------- |
| VM       | `C:/Users/azureuser/AppData/Local/R/win-library/4.4/vacalibration/stan/seqcalib.rds`          |
| VM       | `C:/Users/azureuser/AppData/Local/R/win-library/4.4/vacalibration/stan/seqcalib_mmat.rds`     |
| Mac dev  | `resources/r/library/vacalibration/stan/seqcalib.rds` (default `--target`)                    |
| Mac dev  | `resources/r/library/vacalibration/stan/seqcalib_mmat.rds`                                    |

The destination layout is INSIDE the bundled `vacalibration` package's `stan/`
subdirectory so electron-builder picks them up via `extraResources` and the
packaged app's startup probe can load them at `process.resourcesPath/r/library/vacalibration/stan/`.

### Preflight (W-5 gate)

Before any `scp`, the script `ssh`'s to calib-win01 and runs
`Test-Path '<remote-path>'` for **both** expected `.rds` paths via the
`scripts/ssh-run.sh` helper.

If either file is missing, the script exits 1 with a clear English error
message pointing the operator at Phase 1's `recompile_stan.R` invocation. This
prevents the silent-fail mode where `scp` succeeds with zero bytes — or fails
opaquely — when the source has not been compiled yet.

### Size assertion

After each `scp`, the script asserts the destination file is at least
1 MB (`MIN_RDS_BYTES=1000000`). Phase 1 recorded `seqcalib.rds = 1,568,167`
bytes and `seqcalib_mmat.rds = 1,504,902` bytes; a truncated transfer or a
stub `.rds` would be far below 1 MB.

### Idempotency

`scp` overwrites the destination. Re-running the script fetches the latest
`.rds` from the VM (latest-from-VM wins). Safe to run repeatedly.

### Contract: `scripts/ssh-run.sh`

`fetch-stan-rds.sh` invokes `bash scripts/ssh-run.sh "<powershell-command>"`
for the W-5 preflight. That helper is the existing Phase 1 utility — it
loads `.env`, exports `SSHPASS`, and execs `ssh -o StrictHostKeyChecking=no
${AZURE_VM_USERNAME}@${AZURE_VM_PUBLIC_IP} "<command>"`. The PowerShell
one-liner `Test-Path '<path>'` returns `True` or `False` on stdout; the
fetch script greps for `True` to confirm preflight success.

### .gitignore

The fetched `.rds` files (and the rest of `resources/r/library/**`) are
gitignored — they are build artifacts, not source-controlled inputs. Each
build pulls fresh from the VM.

### Environment variables

| Variable                | Source                | Notes                                          |
| ----------------------- | --------------------- | ---------------------------------------------- |
| `AZURE_VM_PASSWORD`     | `.env` (project root) | Required. Used by `sshpass -e` for `scp`/`ssh`. |
| `AZURE_VM_USERNAME`     | `.env` (optional)     | Defaults to `azureuser` per AUTOMATION.md §1.1. |
| `AZURE_VM_PUBLIC_IP`    | `.env` (optional)     | Defaults to `20.230.8.21` per AUTOMATION.md §1.1. |

### See also

- `AUTOMATION.md` §4.1.1 — scp syntax for Windows OpenSSH (`/C/...` form)
- `scripts/ssh-push.sh` — sibling Mac→VM file push helper (mirror pattern)
- `scripts/ssh-run.sh` — `ssh` command-runner used by the W-5 preflight
- `.planning/phases/01-r-worker-cli-on-windows/calib-win01-bootstrap-log.md` —
  source of truth for the `.rds` paths + Phase-1-recorded sizes
- `.planning/phases/03-windows-installer-offline-bundle/03-CONTEXT.md` D-04 —
  the design decision locking in Stan `.rds` source/destination paths
