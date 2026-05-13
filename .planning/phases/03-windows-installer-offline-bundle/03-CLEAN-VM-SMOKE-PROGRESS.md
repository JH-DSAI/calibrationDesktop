# Phase 3 Clean-VM Smoke — Session Progress (Pause 2 2026-05-12 21:00 UTC)

## TODO — fix closure walker bloat (rc4)

rc3 build accidentally pulled **2208 R packages** (vs expected ~150) because
the `tools::package_dependencies(..., which="Suggests", recursive=TRUE)`
call recursively walks the Suggests graph, which on CRAN is essentially
"everything connected to everything" (ggplot2→testthat→covr→xml2→httr→...
half of CRAN). rc3 .exe will be ~1.5-2 GB instead of ~670 MB. Smoke still
proves bundle correctness (R6 / knitr / LAPACK all present), but the
installer is too big for production.

Fix one of:

(A) Split recursive walk by which:
```r
hard <- tools::package_dependencies(packages=seeds, which=HARD_DEPS, recursive=TRUE)
soft <- tools::package_dependencies(packages=seeds, which="Suggests", recursive=FALSE)
closure_pkgs <- unique(c(seeds, unlist(hard), unlist(soft)))
```

(B) **Recommended** — delete the closure walker entirely. The
belt-and-suspenders PINNED_PKGS list already includes the Suggests-chain
packages (knitr/xfun/evaluate/highr/yaml/stringi/stringr/digest), and
install.packages will pull their HARD_DEPS automatically. The closure
walker is redundant.

Then rebuild → rc4 → re-run smoke. Expected installer size: 600-700 MB.

---

## Latest update (post rc2 smoke)

rc2 (commit `87d590a`) FIXED the LAPACK error from rc1. Worker now runs
MCMC sampling to completion (R-hat warnings appear, proving 200 iters ran).
New failure surfaced at post-MCMC diagnostic step:

  `there is no package called 'knitr'`

knitr lives in rstan's Suggests chain (not Depends/Imports/LinkingTo), so
our HARD_DEPS walk missed it.

Structural fix in commit `e532360`:
- Added `tools::package_dependencies(..., which=c("Depends","Imports","LinkingTo","Suggests"))`
  recursive closure walk in install-pinned-r-library.R
- Expanded verify list with knitr + 7 friends (xfun, evaluate, highr, yaml,
  stringi, stringr, digest)
- Next build (v0.1.0-rc3) should contain the complete runtime closure.

To produce v0.1.0-rc3:
1. `bash scripts/build-installer.sh` (~30 min wall)
2. `gh release create v0.1.0-rc3 dist/VA-Calibration-Desktop-Setup-0.1.0.exe --repo cliu238/calibrationDesktop ...`
3. Update `/tmp/clean-vm-extract-rc2.ps1` rc2→rc3 + SHA; run via az run-command.
4. Expect: `WORKER_EXITCODE=0`, `MMAT_ROW0_SUM=1`, `TEST4_VERDICT=PASS`.

If rc3 ALSO surfaces a missing package, you have two options:
- Patch (quick): add it to PINNED_PKGS + commit; rebuild.
- Structural (better): the closure walker fallback failed — investigate
  why `tools::package_dependencies()` didn't include it. Could be the
  package is loaded via `requireNamespace()` from a non-listed call.

---

## Original (rc1 attempt)


This document captures where the clean-VM smoke stopped and what's left.
It exists so the next session (or you, manually) can resume without re-deriving
context from chat scrollback.

## What we have built and verified

### Infrastructure
- **calib-win01** (`20.230.8.21`) — build VM. R 4.4.1, OpenJDK 17, Rtools44, vacalibration 2.2 system-wide. `AUTOMATION.md`.
- **calib-cleanvm** (`20.230.72.74`) — clean Win10 22H2 VM in `JH-DSAI-SSEC-RSE-TEST-RG`. RDP only (NSG rule `RDP`). Pre-verified: NO R / Java / Rtools / OpenJDK system-wide.
  - Credentials are in `.env` under `CLEAN_VM_*`. Created via `az vm create`.

### Two installer attempts
- **v0.1.0-rc1** ([release](https://github.com/cliu238/calibrationDesktop/releases/tag/v0.1.0-rc1)) — 395 MiB, SHA256 `0b36bb1f…b33c`.
  Built with the R libPaths + PINNED_PKGS fix from commits `8684bb0` / `1a00b82`. Got past `there is no package called 'R6'`.
- **v0.1.0-rc2** — needs to be cut. See "Pending" below.

### Verified end-to-end (against extracted rc1 bundle on calib-cleanvm)
- **Bundle packages PASS** — all 26 critical R packages present in `resources/r/library/`:
  R6 v2.6.1, cli v3.6.5, rlang v1.1.6, tibble v3.3.0, vroom v1.6.7, hms v1.1.4, lifecycle v1.0.4,
  tzdb v0.5.0, vctrs v0.6.5, pillar v1.11.1, fansi v1.0.7, glue v1.8.0, utf8 v1.2.6, Rcpp v1.1.0,
  ggplot2 v4.0.1, MCMCpack v1.7-1, foreach v1.5.2, plyr v1.8.9, rstan v2.32.7, StanHeaders v2.32.10,
  vacalibration v2.2, rJava v1.0-11, openVA v1.2.0, InSilicoVA v1.4.2, jsonlite v2.0.0, readr v2.1.6.
- **Stan .rds** — both `seqcalib.rds` and `seqcalib_mmat.rds` are bundled and load via `readRDS()`.
- **Worker pipeline** — data-prep, csv-validation, cause-mapping, stan-load, MCMC start all succeed.

### Final block on rc1
LAPACK DLL miss: `unable to load shared object 'resources/r/modules/x64/lapack.dll'` →
`LAPACK routines cannot be loaded` →  worker exits 1, no result.json.

Root cause: `scripts/win/prepare-r-runtime.ps1` only copies `{bin, library, etc, share}` from
the installed R tree, missing `modules/` (which is where lapack.dll/Rlapack.dll live).

## What this commit fixes

`scripts/win/prepare-r-runtime.ps1` now also copies `R-4.4.1\modules\` into
`resources/r/modules/`. The preflight check at the foreach loop verifies the
directory exists before the run, so we hard-fail if R's install layout changes.

## To produce v0.1.0-rc2 and finish the smoke

### 1. Rebuild the .exe (calib-win01, ~30 min)

```bash
cd /Users/ericliu/projects5/calibrationDesktop3
bash scripts/build-installer.sh
# Sanity:
ls -lh dist/VA-Calibration-Desktop-Setup-0.1.0.exe
```

Expected: file size grows slightly (modules/ adds ~5-10 MB of LAPACK/BLAS DLLs).

### 2. Upload to GitHub release

```bash
NEW_SHA=$(shasum -a 256 dist/VA-Calibration-Desktop-Setup-0.1.0.exe | awk '{print $1}')
echo "New SHA256: $NEW_SHA"

gh release create v0.1.0-rc2 \
  "dist/VA-Calibration-Desktop-Setup-0.1.0.exe" \
  --repo cliu238/calibrationDesktop \
  --title "v0.1.0-rc2 — clean-VM smoke candidate (LAPACK fix)" \
  --notes "Adds bundling of R modules/ directory (lapack.dll / Rlapack.dll). rc1 was missing this, causing 'LAPACK routines cannot be loaded' on the first MCMC step. SHA256: $NEW_SHA" \
  --prerelease
```

### 3. Re-run the clean-VM smoke

The proven flow:

```bash
# Re-use the bundle-extract smoke script, change rc1 -> rc2 in the gh release download line,
# and update the expected SHA256 placeholder.
sed -i.bak \
  -e 's|v0.1.0-rc1|v0.1.0-rc2|' \
  -e "s|0B36BB1FE3182335F62C4583B9994B2791611646F202652C3DB829773BD6B33C|${NEW_SHA^^}|" \
  /tmp/clean-vm-extract.ps1

az vm run-command invoke \
  --resource-group JH-DSAI-SSEC-RSE-TEST-RG \
  --name calib-cleanvm \
  --command-id RunPowerShellScript \
  --scripts @/tmp/clean-vm-extract.ps1 \
  -o json | python3 -c "import json,sys; r=json.load(sys.stdin); [print('===',e['code'],'===\n',e['message']) for e in r.get('value',[])]"
```

Expected (if LAPACK fix works):

```
BUNDLE_PACKAGES_VERDICT = PASS (all 26 critical R packages present)
WORKER_EXITCODE = 0
RESULT_N_RECORDS = 1190
RESULT_ALGORITHM = eava
RESULT_CSMF_KEYS = congenital_malformation, pneumonia, sepsis_meningitis_inf, ipre, other, prematurity
MMAT_ROW0_SUM = 1
TEST4_VERDICT = PASS
```

### 4. Clean up

```bash
# Stop the smoke VM (keeps disk, costs ~$5/month)
az vm deallocate -g JH-DSAI-SSEC-RSE-TEST-RG -n calib-cleanvm

# Or delete entirely:
# az vm delete -g JH-DSAI-SSEC-RSE-TEST-RG -n calib-cleanvm --yes
```

### 5. Update Phase 3 VERIFICATION.md

Promote from `human_needed` → `passed` once Test 4 returns PASS.

## Skipped tests (4 of 8 from `scripts/smoke/phase-03-clean-vm.md`)

These require a real GUI session (RDP into calib-cleanvm + interaction):

| Test | What it covers |
|------|----------------|
| Test 3 | Drag CSV onto FileDropZone (real OS drag event) |
| Test 5 | Cancel modal — visual confirmation of "Cancel calibration?" dialog |
| Test 6 | Recharts BarChart visual correctness + "Open PDF" launches Preview |
| Test 8 (visual) | Footprint number is observed (we did this automatically; the visual confirmation step is human) |

You can RDP in via the credentials in `.env` and walk through these whenever convenient.

## Files referenced (and their state)

- `scripts/win/prepare-r-runtime.ps1` — fixed (this commit)
- `scripts/build-installer.sh` — green; runs all 11 steps end-to-end
- `scripts/build/preflight-vm.sh` — green; all 7 probes pass
- `scripts/build/fetch-stan-rds.sh` — green
- `scripts/win/install-pinned-r-library.R` — green; 115 R packages in STAGING_LIB
- `scripts/win/prepare-jre.ps1` — green; JDK 17 unpack OK
- `scripts/win/aggregate-licenses.R` — green
- `scripts/smoke/phase-03-clean-vm.md` — manual checklist; 4/8 tests are GUI-only

## Key invariants we verified along the way

- vacalibration 2.0 ↔ 2.2 compat shim (commit `0e99bff`) works against the v2.2 on calib-win01.
- `.libPaths()` restriction trick (commit `8684bb0`) forces transitive deps into STAGING_LIB.
- PINNED_PKGS additions {MCMCpack, foreach, fansi} cover the HARD_DEPS-walk gaps.
- The bundle now contains every package the worker actually loads at runtime (proven by direct DESCRIPTION-file inspection on the extracted clean-VM bundle).
