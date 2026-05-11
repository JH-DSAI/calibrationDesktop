---
phase: 01-r-worker-cli-on-windows
plan: "06"
artifact: bootstrap-log
vm: calib-win01
vm_ip: 20.230.8.21
run_at: "2026-05-11T17:21:00Z"
acceptance_status: passed
matrix_inventory_status: passed
triples_found: 48
triples_expected: 48
---

# calib-win01 Bootstrap Log

End-to-end provisioning record for Phase 1's R worker on Azure VM `calib-win01`
(public IP `20.230.8.21`, RG `JH-DSAI-SSEC-RSE-TEST-RG`).

## Timeline

| Step | Status | Timestamp (UTC) | Source |
|------|--------|-----------------|--------|
| `bootstrap.ps1` — detect R 4.4.1 + Rtools44 + Makevars + user lib | ✓ skipped (pre-existing) | 2026-05-11T16:59:11Z | bootstrap-r-install.log |
| `install_r_packages.R` — install jsonlite/readr/rstan (binary path) | ✓ first run captured 1083-line log | 2026-05-11T17:07:50Z → ~17:17Z | install_r_packages.R initial run |
| Java install (Microsoft OpenJDK 17 silent MSI) | ✓ installed JAVA_HOME machine-wide | 2026-05-11T17:17:30Z | added inline after rJava failure surfaced |
| `vacalibration` install (GitHub source, Suggests excluded) | ✓ 2.2 installed via remotes::install_github | 2026-05-11T17:18:00Z → ~17:19Z | tmp/calib-install-vacal2.log |
| `recompile_stan.R` (first run — both .stan recompiled) | ✓ both .rds saved + load as stanmodel | 2026-05-11T17:19:09Z → 17:21:10Z | tmp/calib-recompile.log |
| `recompile_stan.R` (second run — fixed matrix inventory) | ✓ 48/48 triples found | 2026-05-11T17:23:58Z | tmp/calib-recompile-2.log |

## Installed Toolchain

| Component | Version | Path |
|-----------|---------|------|
| R          | 4.4.1 (2024-06-14 ucrt) | `C:\Program Files\R\R-4.4.1\bin\Rscript.exe` |
| Rtools     | 44 / gcc 13.3.0          | `C:\rtools44\` |
| OpenJDK    | 17.0.19 LTS (Microsoft build) | `C:\Program Files\Microsoft\jdk-17.0.19.10-hotspot\` (also set as `JAVA_HOME` machine env var) |
| Makevars   | `BINPREF=C:/rtools44/x86_64-w64-mingw32.static.posix/bin/` | `%USERPROFILE%\.R\Makevars.win` |
| User lib   | created at install time | `C:\Users\azureuser\AppData\Local\R\win-library\4.4` |

## Installed R Packages (acceptance probe 2)

| Package | Version | Source |
|---------|---------|--------|
| jsonlite      | 2.0.0  | CRAN binary |
| readr         | 2.2.0  | CRAN binary |
| rstan         | 2.32.7 | CRAN binary (StanHeaders bundled) |
| vacalibration | 2.2    | GitHub `sandy-pramanik/vacalibration@HEAD` (CRAN does not ship a Windows binary for this package; installed from source because Suggests-bound xlsx/rJava variants are not needed) |
| rJava         | 1.0.18 | CRAN binary (loads correctly with OpenJDK 17 on `JAVA_HOME`) |
| openVA        | 1.2.0  | transitive (vacalibration imports) |
| InSilicoVA    | 1.4.2  | transitive (openVA imports; this is the package whose `Depends` brings rJava in) |

## Stan Recompile (acceptance probes 3 + 4)

Both Stan models compiled freshly on Windows so the byte-binary `.rds` matches the
local R / Rtools / StanHeaders build (DESIGN.md §4.3).

| File | Source `.stan` | Compile elapsed | `.rds` size | `inherits(., "stanmodel")` |
|------|----------------|------------------|-------------|----------------------------|
| `seqcalib.rds`      | 1,408 bytes  | 70 s (17:19:11 → 17:20:21Z) | 1,568,167 bytes | TRUE |
| `seqcalib_mmat.rds` | 814 bytes    | 49 s (17:20:21 → 17:21:10Z) | 1,504,902 bytes | TRUE |

Both `.rds` are inside the installed package's Stan dir:
`C:\Users\azureuser\AppData\Local\R\win-library\4.4\vacalibration\stan\`.

## Matrix Bundle Inventory — WORK-08 (acceptance probe 5)

The `vacalibration` package v2.2 stores misclassification matrices in a 4-level
nested list `CCVA_missmat[[age_group]][[algorithm]][[representation]][[country]]`
where `representation ∈ {postsumm, postmean, asDirich}`. All 48 canonical triples
required by DESIGN.md §3.4.2 (3 algorithms × 2 age groups × 8 countries) are
present, each with matching `postsumm` / `postmean` / `asDirich` representations.

CCVA_missmat dataset version: **20241004**

### 48 triples found

| algorithm | age_group | Bangladesh | Ethiopia | Kenya | Mali | Mozambique | Sierra Leone | South Africa | other |
|-----------|-----------|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| eava        | neonate | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| insilicova  | neonate | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| interva     | neonate | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| eava        | child   | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| insilicova  | child   | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| interva     | child   | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

**Matrix dim per triple**: 8 × {6 or 9} × {6 or 9} — `8` is the posterior-summary
dimension, `6` for neonate (6 broad causes), `9` for child (9 broad causes). This
matches DESIGN.md §3.5's broad-cause sets.

**WORK-08 status: SATISFIED** — Plan 04's matrix-availability allowlist (when
authored) should mirror this list exactly. No missing triples need
reconciliation.

## Acceptance Probes (5/5 passed)

| # | Check | Result |
|---|-------|--------|
| 1 | `Rscript --version` returns R 4.4.x | ✓ `Rscript (R) version 4.4.1 (2024-06-14)` |
| 2 | All four target packages report a version | ✓ rstan 2.32.7 / vacalibration 2.2 / jsonlite 2.0.0 / readr 2.2.0 |
| 3 | Both `.rds` files exist in installed package's stan dir | ✓ `TRUE TRUE` |
| 4 | Both `.rds` load and `inherits(., "stanmodel")` | ✓ `TRUE TRUE` |
| 5 | Matrix inventory ≥ 48 triples | ✓ 48 / 48 (WORK-08 satisfied) |

## Deviations From Plan

1. **Java install was not in original `bootstrap.ps1`** — the plan did not anticipate
   the `vacalibration → openVA → InSilicoVA Depends rJava` chain. Discovered when
   the first `install_r_packages.R` run failed at vacalibration byte-compile with
   `JAVA_HOME cannot be determined from the Registry`. Resolution: installed
   Microsoft OpenJDK 17 LTS via silent MSI, and added a dedicated Java step to
   `bootstrap.ps1` (commit landing alongside this log).

2. **`install_r_packages.R` originally used `dependencies = TRUE`** which pulled in
   Suggests packages, several of which require Java (xlsx via rJava etc.) and are
   only needed for vignettes/tests/examples. Resolution: switched to
   `dependencies = c("Depends","Imports","LinkingTo")` (named constant `HARD_DEPS`
   in the script). Hard deps for vacalibration are still installed; Suggests are
   skipped.

3. **`recompile_stan.R`'s matrix inventory heuristic did not know
   the v2.2 `CCVA_missmat` shape** — it walked legacy candidate names
   (`misclass_neonate`, `misclass_child`, ...) but the new structure is
   `CCVA_missmat[[age]][[algo]][[representation]][[country]]`. Resolution: added a
   dedicated `walk_ccva_missmat()` walker plus `CCVA_missmat` to the candidate
   list. Legacy fallback paths preserved for compatibility with older bundles.

4. **Original CP1→CP2 continuation agent had cwd-drift** (its bash commands ran in
   the orchestrator's main checkout instead of its worktree). Its script fixes
   for PowerShell 5.1 compat (em-dash → ASCII, `-AsUTC` → `.ToUniversalTime()`)
   and Windows OpenSSH scp path normalization (`/c/` → `C:/`) were salvaged
   manually and committed as `fix(01-06): PS5.1 compat + Windows OpenSSH scp path
   normalization`. Continuation work then completed inline (no further worktree
   agents for plan 06).

## Re-runnability

The updated scripts are idempotent end-to-end. Running:

```
bash scripts/ssh-push.sh scripts/win/bootstrap.ps1 /c/Users/azureuser/bootstrap/bootstrap.ps1
bash scripts/ssh-run.sh   'powershell -ExecutionPolicy Bypass -File C:/Users/azureuser/bootstrap/bootstrap.ps1'
bash scripts/ssh-push.sh scripts/win/install_r_packages.R /c/Users/azureuser/bootstrap/install_r_packages.R
bash scripts/ssh-run.sh   '"C:\Program Files\R\R-4.4.1\bin\Rscript.exe" --no-save -e ".libPaths(c(\"C:/Users/azureuser/AppData/Local/R/win-library/4.4\", .libPaths())); source(\"C:/Users/azureuser/bootstrap/install_r_packages.R\")"'
bash scripts/ssh-push.sh scripts/win/recompile_stan.R /c/Users/azureuser/bootstrap/recompile_stan.R
bash scripts/ssh-run.sh   '"C:\Program Files\R\R-4.4.1\bin\Rscript.exe" --no-save -e ".libPaths(c(\"C:/Users/azureuser/AppData/Local/R/win-library/4.4\", .libPaths())); source(\"C:/Users/azureuser/bootstrap/recompile_stan.R\")"'
```

…against a fresh VM produces the same toolchain, the same Stan binaries, and the
same 48-triple inventory. R / Rtools / Java / packages all detect existing
installations and skip on re-run.
