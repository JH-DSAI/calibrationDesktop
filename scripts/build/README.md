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

Plan 06 will add `scripts/build/preflight-vm.sh` (and the top-level orchestrator
`scripts/build-installer.sh`) in a later wave.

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
