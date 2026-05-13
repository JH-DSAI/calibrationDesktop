#!/usr/bin/env Rscript
# install-pinned-r-library.R - Reproducible R-library install for the bundled installer
# Plan 03-03 - CONTEXT D-11 / DESIGN.md S4
#
# Library reproducibility: PPM snapshot date + vacalibration GitHub SHA are the
# only two reproducibility seeds. vacalibration is NOT on CRAN; the SHA pin is
# the integrity story. Bumping any of these pins requires a deliberate edit and
# a brief note in .planning/phases/03-windows-installer-offline-bundle/03-CONTEXT.md
# (D-11 already permits this).
#
# This script is a PURE BUILD ARTIFACT - it does NOT ship to end users.
# It runs ONLY on the build VM (calib-win01) via SSH after prepare-r-runtime.ps1:
#
#   bash scripts/ssh-run.sh "Rscript C:/Users/azureuser/calibrationDesktop/scripts/win/install-pinned-r-library.R"
#
# Behaviour:
#   1. install.packages(<PINNED_PKGS>, repos=PPM dated snapshot) into STAGING_LIB
#   2. remotes::install_github("sandy-pramanik/vacalibration@<SHA>") into STAGING_LIB
#   3. Verify every package via packageVersion(); HARD-FAIL on any missing entry.
#   4. Print the staging-lib footprint so the operator sees the bundle size.
#
# Idempotency: re-running re-installs vacalibration (force=TRUE) but leaves
# already-present PPM packages alone (install.packages skips if already at
# the requested version) - safe to re-run.
#
# NOTE on Stan .rds files: this script does NOT recompile or fetch
# seqcalib.rds / seqcalib_mmat.rds. Plan 03-05 (fetch-stan-rds.sh) handles
# that by scp-ing the pre-compiled .rds files from calib-win01's system R
# library into the staging library after this script runs.

# ---------------------------------------------------------------------------
# Pinned constants
# ---------------------------------------------------------------------------

# PPM dated snapshot - frozen at v1 internal release. 2026-01-01 is the
# CONTEXT D-11 reference; if that exact snapshot is not yet published when
# the build runs, an operator may bump this date but must record the change
# in 03-CONTEXT.md.
PPM_SNAPSHOT_DATE <- "2026-01-01"
PPM_REPO <- paste0("https://packagemanager.posit.co/cran/", PPM_SNAPSHOT_DATE)

# vacalibration is NOT on CRAN - install from a pinned 40-char GitHub commit SHA.
# This SHA is the only integrity seed for vacalibration; PPM cannot mirror it.
# Source: https://api.github.com/repos/sandy-pramanik/vacalibration/commits/HEAD
# captured 2026-05-12. Bumping requires a deliberate edit + CONTEXT.md note.
VACALIBRATION_GITHUB_SHA <- "02645051968bb26ecf9bb335ba39de9bff04a264"
VACALIBRATION_GITHUB_REF <- paste0("sandy-pramanik/vacalibration@", VACALIBRATION_GITHUB_SHA)

# Staging library path - electron-builder picks this tree up via extraResources.
# Path is Windows forward-slash form so the literal string survives JSON/PowerShell
# round-trips on the build VM.
STAGING_LIB <- "C:/Users/azureuser/calibrationDesktop/resources/r/library"

# Exclude Suggests by default (mirrors Phase 1 install_r_packages.R).
# Suggests pull in test-only / vignette-only deps that are not needed at runtime.
HARD_DEPS <- c("Depends", "Imports", "LinkingTo")

# Packages installed from the PPM snapshot. vacalibration is NOT in this list -
# it goes through remotes::install_github with the SHA pin below.
PINNED_PKGS <- c(
  # Direct deps of the worker / vacalibration / openVA / InSilicoVA:
  "rstan",
  "StanHeaders",
  "jsonlite",
  "readr",
  "rJava",
  "openVA",
  "InSilicoVA",
  # Explicit additions covering transitive deps that DESCRIPTION-walking
  # under HARD_DEPS = c("Depends","Imports","LinkingTo") misses:
  #
  # - MCMCpack — vacalibration Imports MCMCpack (verified by smoke regression
  #   "could not find function 'MCMCmetrop1R'" / package not installed).
  # - foreach  — required transitively by plyr/MCMCpack chains; not pulled in
  #   automatically because some intermediate package lists it in Suggests only.
  # - fansi    — pillar/crayon transitive; pillar lists it in Suggests so the
  #   HARD_DEPS walk does not pick it up.
  "MCMCpack",
  "foreach",
  "fansi",
  # rstan Suggests chain (surfaced by clean-VM smoke at post-MCMC diagnostic
  # step). Belt-and-suspenders with the package_dependencies() closure
  # walk: if the closure call fails for any reason, these are still
  # installed explicitly.
  "knitr",
  "xfun",
  "evaluate",
  "highr",
  "yaml",
  "stringi",
  "stringr",
  "digest"
)

cat("=== install-pinned-r-library.R starting ===\n")
cat(sprintf("Timestamp:               %s\n", format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC")))
cat(sprintf("R version:               %s\n", R.version.string))
cat(sprintf("PPM snapshot date:       %s\n", PPM_SNAPSHOT_DATE))
cat(sprintf("PPM repo:                %s\n", PPM_REPO))
cat(sprintf("vacalibration SHA pin:   %s\n", VACALIBRATION_GITHUB_SHA))
cat(sprintf("STAGING_LIB:             %s\n", STAGING_LIB))
cat(sprintf("HARD_DEPS:               %s\n", paste(HARD_DEPS, collapse = ", ")))
cat(sprintf("PINNED_PKGS:             %s\n", paste(PINNED_PKGS, collapse = ", ")))
cat("\n")

# ---------------------------------------------------------------------------
# Step 1 - Ensure STAGING_LIB exists
# ---------------------------------------------------------------------------
cat("--- Step 1: Ensure STAGING_LIB exists ---\n")
if (!dir.exists(STAGING_LIB)) {
  dir.create(STAGING_LIB, recursive = TRUE, showWarnings = FALSE)
  cat(sprintf("Created STAGING_LIB: %s\n", STAGING_LIB))
} else {
  cat(sprintf("STAGING_LIB exists: %s\n", STAGING_LIB))
}

# IMPORTANT — restrict libPaths to STAGING_LIB + .Library (base R) during
# the entire install. The Phase 1 bootstrap installed vacalibration AND its
# transitive deps (R6, cli, rlang, tibble, vroom, hms, lifecycle, ...) into
# the build VM's USER library at C:\Users\azureuser\AppData\Local\R\.... If
# those user-library entries are visible in `.libPaths()`, install.packages()
# treats those packages as "already installed" and SKIPS writing them into
# STAGING_LIB even though `lib = STAGING_LIB` is set. The result is a missing
# package set at user runtime (e.g. "there is no package called 'R6'").
#
# Solution: tighten the search path so dependency resolution can ONLY see
# the install target and base R. .Library stays so install.packages itself
# can load methods/utils/etc.; the user library is dropped entirely. We
# save the original and restore it on exit so nothing else on the VM is
# affected.
ORIG_LIBPATHS <- .libPaths()
on.exit(.libPaths(ORIG_LIBPATHS), add = TRUE)
.libPaths(c(STAGING_LIB, .Library))

cat(sprintf(".libPaths() restricted to: %s\n\n", paste(.libPaths(), collapse = " | ")))

# ---------------------------------------------------------------------------
# Step 2 - Install all CRAN-available deps from PPM into STAGING_LIB
# ---------------------------------------------------------------------------
cat("--- Step 2: install.packages(PINNED_PKGS, repos=PPM) ---\n")
cat(sprintf("  repos:        %s\n", PPM_REPO))
cat(sprintf("  lib:          %s\n", STAGING_LIB))
cat(sprintf("  dependencies: %s\n", paste(HARD_DEPS, collapse = ", ")))
cat(sprintf("  type:         binary (Windows binary; falls back to source per R default if missing)\n\n"))

# Step 2a — compute the FULL transitive closure (including Suggests) for
# PINNED_PKGS + vacalibration's upstream deps. The smoke-VM regression
# trail proved that HARD_DEPS alone misses packages used at runtime by
# vacalibration / rstan / openVA (e.g. knitr, xfun, evaluate from rstan's
# Suggests chain; magrittr / fansi / pillar from cli's chain). Treat every
# Imports/Depends/LinkingTo/Suggests-reachable package as a runtime dep
# so a single install.packages call brings them all in.
cat("\n--- Step 2a: tools::package_dependencies() closure (incl. Suggests) ---\n")
closure_pkgs <- tryCatch({
  avail <- available.packages(repos = PPM_REPO)
  seeds <- c(PINNED_PKGS, "vacalibration", "knitr")  # vacalibration is github-only, but we let
                                                      # package_dependencies fall back to NULL for it
  walked <- tools::package_dependencies(
    packages   = seeds,
    db         = avail,
    which      = c("Depends", "Imports", "LinkingTo", "Suggests"),
    recursive  = TRUE
  )
  all_pkgs <- unique(c(seeds, unlist(walked)))
  # Drop anything not present on PPM (e.g. vacalibration, base packages)
  all_pkgs <- all_pkgs[all_pkgs %in% rownames(avail)]
  cat(sprintf("  closure: %d packages\n", length(all_pkgs)))
  all_pkgs
}, error = function(e) {
  cat(sprintf("  closure walk FAILED (%s) -- falling back to seeds only\n", conditionMessage(e)))
  PINNED_PKGS
})

install.packages(
  closure_pkgs,
  lib          = STAGING_LIB,
  repos        = PPM_REPO,
  dependencies = HARD_DEPS,
  type         = "binary",
  quiet        = FALSE
)

# ---------------------------------------------------------------------------
# Step 3 - Install vacalibration from a PINNED GitHub SHA into STAGING_LIB
# ---------------------------------------------------------------------------
cat("\n--- Step 3: remotes::install_github('sandy-pramanik/vacalibration@<SHA>') ---\n")
cat(sprintf("  ref pin:   %s\n", VACALIBRATION_GITHUB_REF))
cat(sprintf("  lib:       %s\n", STAGING_LIB))
cat(sprintf("  upgrade:   never (PPM deps already installed; do not refetch)\n"))
cat(sprintf("  force:     TRUE (overwrite any partial prior attempt)\n\n"))

# Ensure remotes is available before calling install_github
if (!requireNamespace("remotes", quietly = TRUE, lib.loc = STAGING_LIB) &&
    !requireNamespace("remotes", quietly = TRUE)) {
  cat("  remotes not present - installing from PPM first ...\n")
  install.packages(
    "remotes",
    lib          = STAGING_LIB,
    repos        = PPM_REPO,
    dependencies = HARD_DEPS,
    type         = "binary",
    quiet        = FALSE
  )
}

remotes::install_github(
  VACALIBRATION_GITHUB_REF,
  lib          = STAGING_LIB,
  dependencies = HARD_DEPS,
  upgrade      = "never",
  force        = TRUE,
  quiet        = FALSE
)

# ---------------------------------------------------------------------------
# Step 4 - Verify every required package is present in STAGING_LIB
# ---------------------------------------------------------------------------
cat("\n--- Step 4: Verify every required package in STAGING_LIB ---\n")
# `remotes` is a build-time tool (used to call install_github above). It is
# NOT a runtime dependency of the bundled worker, so it does NOT need to be
# present in STAGING_LIB. Verify the runtime set PLUS the critical
# transitive deps that the worker actually loads at runtime — catching the
# "there is no package called 'R6'" smoke regression class explicitly.
verify_pkgs <- c(
  # Direct deps
  "vacalibration", "rstan", "StanHeaders", "jsonlite", "readr",
  "rJava", "openVA", "InSilicoVA",
  # Transitive deps loaded by readr / tibble / vroom / rlang chain:
  "R6", "cli", "rlang", "tibble", "vroom", "hms", "lifecycle", "tzdb",
  "vctrs", "pillar", "magrittr", "fansi", "glue", "utf8",
  # Transitive deps loaded by rstan:
  "Rcpp", "RcppParallel", "RcppEigen", "BH", "inline", "loo",
  "pkgbuild", "withr", "QuickJSR",
  # Transitive deps from vacalibration / openVA / InSilicoVA / etc.:
  "ggplot2", "plyr", "foreach", "MCMCpack", "Matrix", "coda",
  "InterVA4", "InterVA5",
  # rstan Suggests chain (surfaced by clean-VM smoke for rc1 + rc2):
  "knitr", "xfun", "evaluate", "highr", "yaml", "stringi", "stringr", "digest"
)

missing <- character(0)
for (pkg in verify_pkgs) {
  v <- tryCatch(
    as.character(packageVersion(pkg, lib.loc = STAGING_LIB)),
    error = function(e) NA_character_
  )
  if (is.na(v)) {
    cat(sprintf("  [MISSING] %s NOT in STAGING_LIB\n", pkg))
    missing <- c(missing, pkg)
  } else {
    cat(sprintf("  INSTALLED %-15s %s at STAGING_LIB\n", pkg, v))
  }
}

if (length(missing) > 0) {
  stop(sprintf(
    "HARD-FAIL: the following package(s) are not installed in STAGING_LIB: %s. Aborting bundle (no silent substitution per D-11).",
    paste(missing, collapse = ", ")
  ))
}

# ---------------------------------------------------------------------------
# Step 5 - Footprint report
# ---------------------------------------------------------------------------
cat("\n--- Step 5: STAGING_LIB footprint ---\n")
files <- list.files(STAGING_LIB, recursive = TRUE, full.names = TRUE)
if (length(files) == 0) {
  cat("  (empty - this should not happen if Step 4 passed)\n")
} else {
  total_bytes <- sum(file.info(files)$size, na.rm = TRUE)
  total_mb <- round(total_bytes / (1024 * 1024), 1)
  cat(sprintf("  files:    %d\n", length(files)))
  cat(sprintf("  total:    %s MB\n", format(total_mb, nsmall = 1)))
  cat("  Target (ROADMAP Phase 3): ~150 MB rstan+StanHeaders + ~80 MB transitive R deps + vacalibration\n")
}

# ---------------------------------------------------------------------------
# Step 6 - Stan .rds hand-off note
# ---------------------------------------------------------------------------
cat("\n")
cat("NOTE: Stan .rds files are bundled by plan 03-05 (fetch-stan-rds.sh); they are NOT installed here.\n")

cat(sprintf("\nTimestamp: %s\n", format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC")))
cat("=== install-pinned-r-library.R complete ===\n")
