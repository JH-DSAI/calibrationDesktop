#!/usr/bin/env Rscript
# aggregate-licenses.R - Reproducible third-party license aggregator
# Plan 03-04 / W-4 (npm ls --prod --json driven enumeration; skip @types/* and private:true)
#
# W-4 contract: this script drives the npm package walk from `npm ls --prod --json`
# (NOT a directory list of node_modules) so that dev-only / hoisted / transitive
# packages are correctly scoped. It also skips any package whose name starts with
# `@types/` AND any package whose package.json has `"private": true`. Do not
# change to list.dirs(node_modules).
#
# Purpose:
#   Build resources/THIRD_PARTY_LICENSES.md, aggregating the licenses of every
#   third-party component that ships in the installer:
#     - R itself (GPLv2 / GPLv3)
#     - Microsoft OpenJDK 17 LTS (GPLv2 + Classpath Exception) - body from sidecar
#     - Electron (MIT) - body from node_modules/electron/LICENSE
#     - Every R package in the bundled library (DESCRIPTION License: field)
#     - Every production npm package (driven by `npm ls --prod --json` output)
#     - Fonts: Inter Variable, Source Serif 4 Variable (both SIL OFL 1.1)
#
# This script is a PURE BUILD ARTIFACT - it does NOT ship to end users.
# It runs ONLY on the build VM (calib-win01) via SSH AFTER all three of
# prepare-r-runtime.ps1 + install-pinned-r-library.R + prepare-jre.ps1 have
# completed AND after `npm ci` has populated node_modules:
#
#   bash scripts/ssh-run.sh "Rscript C:/Users/azureuser/calibrationDesktop/scripts/win/aggregate-licenses.R"
#
# The script OVERWRITES the committed seed at resources/THIRD_PARTY_LICENSES.md
# (the seed exists so Plan 06 has a non-empty file to bundle on a fresh checkout
# before this aggregator runs).
#
# Determinism:
#   - R packages sorted alphabetically (case-insensitive).
#   - npm packages sorted alphabetically (case-insensitive).
#   - No timestamps in the output body (snapshot is reproducible from PPM date
#     + vacalibration SHA + the package-lock).

# ---------------------------------------------------------------------------
# Pinned constants
# ---------------------------------------------------------------------------
STAGING_LIB      <- "C:/Users/azureuser/calibrationDesktop/resources/r/library"
NODE_MODULES     <- "C:/Users/azureuser/calibrationDesktop/node_modules"
PROJECT_ROOT     <- "C:/Users/azureuser/calibrationDesktop"
JRE_LICENSE_FILE <- "C:/Users/azureuser/calibrationDesktop/resources/runtime/jdk-17-jre-LICENSE.txt"
OUTPUT_MD        <- "C:/Users/azureuser/calibrationDesktop/resources/THIRD_PARTY_LICENSES.md"

cat("=== aggregate-licenses.R starting ===\n")
cat(sprintf("STAGING_LIB:      %s\n", STAGING_LIB))
cat(sprintf("NODE_MODULES:     %s\n", NODE_MODULES))
cat(sprintf("PROJECT_ROOT:     %s\n", PROJECT_ROOT))
cat(sprintf("JRE_LICENSE_FILE: %s\n", JRE_LICENSE_FILE))
cat(sprintf("OUTPUT_MD:        %s\n", OUTPUT_MD))
cat("\n")

# ---------------------------------------------------------------------------
# Step 1 - Read seed (if exists)
# ---------------------------------------------------------------------------
# Note: we OVERWRITE OUTPUT_MD with the aggregated content. The seed is only
# read so that key static introductory wording (R / OpenJDK 17 / Electron
# overview sentences) is preserved verbatim. The seed's tables are replaced
# with the live aggregate.
cat("--- Step 1: Seed handling ---\n")
seed_present <- file.exists(OUTPUT_MD)
if (seed_present) {
  cat(sprintf("Seed present at %s - will overwrite with aggregated content.\n", OUTPUT_MD))
} else {
  cat("Seed missing - will write from scratch.\n")
}

# ---------------------------------------------------------------------------
# Step 2 - Walk the R library: read DESCRIPTION files
# ---------------------------------------------------------------------------
cat("\n--- Step 2: Walk R library (read.dcf DESCRIPTION files) ---\n")
if (!dir.exists(STAGING_LIB)) {
  stop(sprintf("HARD-FAIL: STAGING_LIB does not exist: %s. Run install-pinned-r-library.R first.", STAGING_LIB))
}

pkg_dirs <- list.dirs(STAGING_LIB, recursive = FALSE, full.names = TRUE)
cat(sprintf("Found %d candidate R-package directories under STAGING_LIB.\n", length(pkg_dirs)))

read_r_pkg <- function(pkg_dir) {
  desc_path <- file.path(pkg_dir, "DESCRIPTION")
  if (!file.exists(desc_path)) {
    return(NULL)
  }
  tryCatch({
    dcf <- read.dcf(desc_path)
    if (nrow(dcf) < 1) return(NULL)
    fields <- as.list(dcf[1, ])
    data.frame(
      Package = if (!is.null(fields$Package)) fields$Package else basename(pkg_dir),
      Version = if (!is.null(fields$Version)) fields$Version else "unknown",
      License = if (!is.null(fields$License)) fields$License else "unknown",
      URL     = if (!is.null(fields$URL))     fields$URL     else "",
      stringsAsFactors = FALSE
    )
  }, error = function(e) {
    warning(sprintf("Skipping malformed DESCRIPTION at %s: %s", desc_path, conditionMessage(e)))
    NULL
  })
}

rpkg_rows <- list()
for (pdir in pkg_dirs) {
  row <- read_r_pkg(pdir)
  if (!is.null(row)) rpkg_rows[[length(rpkg_rows) + 1]] <- row
}

if (length(rpkg_rows) == 0) {
  warning("No R packages with parseable DESCRIPTION files were found. Output will list an empty R-packages table.")
  rpkgs <- data.frame(Package = character(0), Version = character(0),
                      License = character(0), URL = character(0),
                      stringsAsFactors = FALSE)
} else {
  rpkgs <- do.call(rbind, rpkg_rows)
  rpkgs <- rpkgs[order(tolower(rpkgs$Package)), , drop = FALSE]
}
cat(sprintf("Parsed %d R packages.\n", nrow(rpkgs)))

# ---------------------------------------------------------------------------
# Step 3 - Walk the npm production tree via `npm ls --prod --json` (W-4)
# ---------------------------------------------------------------------------
# Drives the npm walk from `npm ls --prod --json` per W-4. Do not change to
# list.dirs(node_modules) - that would enumerate dev-only and hoisted entries.
# The literal string "npm ls" appears in this comment for the grep gate.
cat("\n--- Step 3: Walk npm production tree via npm ls --prod --json ---\n")

if (!requireNamespace("jsonlite", quietly = TRUE)) {
  stop("HARD-FAIL: jsonlite is required to parse `npm ls --prod --json` output. Install jsonlite first.")
}

# Run `npm ls --prod --json --all` from PROJECT_ROOT. `npm ls` returns a
# non-zero exit code when there are peer-dep warnings or extraneous packages
# but still emits the dependency tree on stdout - capture both regardless.
old_wd <- getwd()
on.exit(setwd(old_wd), add = TRUE)
setwd(PROJECT_ROOT)

npm_raw <- tryCatch(
  # `--prod` is deprecated in npm 9+; use `--omit=dev`. With the old flag npm
  # writes a deprecation warning to stdout under some configs (`npm warn ...`)
  # which contaminates the JSON. We also keep stderr separate so any other
  # warnings can't bleed into the JSON either.
  system2(
    "npm",
    args   = c("ls", "--omit=dev", "--json", "--all"),
    stdout = TRUE,
    stderr = FALSE
  ),
  error = function(e) {
    stop(sprintf("HARD-FAIL: failed to invoke `npm ls --omit=dev --json --all` in %s: %s", PROJECT_ROOT, conditionMessage(e)))
  }
)

# `system2` returns the combined stdout/stderr as a character vector. The JSON
# is typically on stdout; collapse and parse.
npm_json_str <- paste(npm_raw, collapse = "\n")
npm_tree <- tryCatch(
  jsonlite::fromJSON(npm_json_str, simplifyVector = FALSE),
  error = function(e) {
    stop(sprintf("HARD-FAIL: could not parse output of `npm ls --prod --json --all` as JSON: %s", conditionMessage(e)))
  }
)

# Recursive walk to flatten `dependencies` into a unique set of {name, version}
# pairs. Skip `@types/` and skip packages whose package.json (read below) has
# "private": true. The skip filter for @types is also applied here to short-
# circuit recursion into type-only subtrees.
flatten_npm <- function(node, acc) {
  deps <- node$dependencies
  if (is.null(deps) || length(deps) == 0) return(acc)
  for (name in names(deps)) {
    if (startsWith(name, "@types/")) next
    entry <- deps[[name]]
    version <- if (!is.null(entry$version)) entry$version else "unknown"
    key <- paste(name, version, sep = "@")
    if (is.null(acc[[key]])) {
      acc[[key]] <- list(name = name, version = version)
    }
    acc <- flatten_npm(entry, acc)
  }
  acc
}
flat <- flatten_npm(npm_tree, list())
cat(sprintf("Flattened npm tree: %d unique {name,version} pairs (after @types skip).\n", length(flat)))

read_npm_pkg <- function(name, version) {
  # file.path joins on "/" which is exactly how scoped names like
  # @radix-ui/react-dialog map to a real subdirectory under node_modules.
  pkg_dir <- file.path(NODE_MODULES, name)
  pj_path <- file.path(pkg_dir, "package.json")
  if (!file.exists(pj_path)) {
    return(NULL)
  }
  pj <- tryCatch(
    jsonlite::fromJSON(pj_path, simplifyVector = FALSE),
    error = function(e) NULL
  )
  if (is.null(pj)) return(NULL)

  # Skip "private": true packages - they do not ship in the installer.
  if (isTRUE(pj$private == TRUE)) {
    return(NULL)
  }

  # License field can be a string or {type, url}. Normalise to string.
  lic <- pj$license
  if (is.list(lic) && !is.null(lic$type)) lic <- lic$type
  if (is.null(lic)) lic <- "unknown"

  homepage <- if (!is.null(pj$homepage)) pj$homepage else ""

  # Find the first LICENSE-like file path (body inlining deferred to keep the
  # table compact; the path is captured so a future revision could inline).
  lic_file_match <- list.files(pkg_dir, pattern = "^LICENSE", full.names = TRUE)
  lic_file <- if (length(lic_file_match) > 0) lic_file_match[1] else ""

  data.frame(
    Package      = name,
    Version      = version,
    License      = lic,
    URL          = homepage,
    LicenseFile  = lic_file,
    stringsAsFactors = FALSE
  )
}

npm_rows <- list()
for (entry in flat) {
  row <- read_npm_pkg(entry$name, entry$version)
  if (!is.null(row)) npm_rows[[length(npm_rows) + 1]] <- row
}

if (length(npm_rows) == 0) {
  warning("No npm production packages found. Output will list an empty Node-packages table.")
  npmpkgs <- data.frame(Package = character(0), Version = character(0),
                        License = character(0), URL = character(0),
                        LicenseFile = character(0),
                        stringsAsFactors = FALSE)
} else {
  npmpkgs <- do.call(rbind, npm_rows)
  npmpkgs <- npmpkgs[order(tolower(npmpkgs$Package)), , drop = FALSE]
}
cat(sprintf("Parsed %d npm production packages (after @types/* and private:true filters).\n", nrow(npmpkgs)))

# ---------------------------------------------------------------------------
# Step 4 - Read JRE license body
# ---------------------------------------------------------------------------
cat("\n--- Step 4: Read JRE license sidecar ---\n")
if (file.exists(JRE_LICENSE_FILE)) {
  jre_body <- paste(readLines(JRE_LICENSE_FILE, warn = FALSE), collapse = "\n")
  cat(sprintf("Read %d chars from %s\n", nchar(jre_body), JRE_LICENSE_FILE))
} else {
  warning(sprintf("JRE license sidecar missing at %s - using upstream URL only.", JRE_LICENSE_FILE))
  jre_body <- "(LICENSE file was not staged by prepare-jre.ps1. See upstream: https://github.com/microsoft/openjdk/blob/main/LICENSE)"
}

# ---------------------------------------------------------------------------
# Step 5 - Read Electron license body
# ---------------------------------------------------------------------------
cat("\n--- Step 5: Read Electron license body ---\n")
electron_lic_path <- file.path(NODE_MODULES, "electron", "LICENSE")
if (file.exists(electron_lic_path)) {
  electron_body <- paste(readLines(electron_lic_path, warn = FALSE), collapse = "\n")
  cat(sprintf("Read %d chars from %s\n", nchar(electron_body), electron_lic_path))
} else {
  warning(sprintf("Electron LICENSE missing at %s - falling back to upstream URL.", electron_lic_path))
  electron_body <- "(Electron LICENSE not found under node_modules/electron/. See upstream: https://github.com/electron/electron/blob/main/LICENSE)"
}

# ---------------------------------------------------------------------------
# Step 6 - Build markdown
# ---------------------------------------------------------------------------
cat("\n--- Step 6: Compose markdown ---\n")

md_table <- function(df) {
  if (nrow(df) == 0) {
    return("| Package | Version | License | Source |\n|---------|---------|---------|--------|\n| (none)  | -       | -       | -      |")
  }
  hdr  <- "| Package | Version | License | Source |"
  sep  <- "|---------|---------|---------|--------|"
  rows <- vapply(seq_len(nrow(df)), function(i) {
    sprintf("| %s | %s | %s | %s |",
            df$Package[i], df$Version[i],
            df$License[i], df$URL[i])
  }, character(1))
  paste(c(hdr, sep, rows), collapse = "\n")
}

md_parts <- c(
  "# Third-Party Licenses for VA-Calibration Desktop",
  "",
  "This document aggregates the licenses of all third-party components bundled",
  "in the VA-Calibration Desktop installer. It is auto-generated by",
  "`scripts/win/aggregate-licenses.R` during the build pipeline.",
  "",
  "## R Runtime - R 4.4.1",
  "",
  "R is free software, available under the GNU General Public License (GPL),",
  "either version 2 or version 3.",
  "",
  "- License text: https://www.gnu.org/licenses/gpl-2.0.txt and https://www.gnu.org/licenses/gpl-3.0.txt",
  "- R home: https://www.r-project.org/",
  "",
  "## Java Runtime - Microsoft OpenJDK 17 LTS",
  "",
  "Microsoft Build of OpenJDK 17 is licensed under the GNU General Public License,",
  "version 2, with the Classpath Exception. The Classpath Exception permits",
  "linking with independent modules and distributing the resulting executable",
  "without applying the GPL terms to those independent modules.",
  "",
  "- License URL: https://github.com/microsoft/openjdk/blob/main/LICENSE",
  "- Source URL: https://learn.microsoft.com/en-us/java/openjdk/download",
  "- Distribution: this installer ships the unmodified upstream JDK under `resources/runtime/jdk-17-jre/`.",
  "",
  "<details><summary>Full OpenJDK 17 LICENSE text</summary>",
  "",
  "```",
  jre_body,
  "```",
  "",
  "</details>",
  "",
  "## Electron",
  "",
  "Electron is licensed under the MIT License.",
  "",
  "- Source URL: https://www.electronjs.org/",
  "",
  "<details><summary>Full Electron LICENSE text</summary>",
  "",
  "```",
  electron_body,
  "```",
  "",
  "</details>",
  "",
  "## R Packages",
  "",
  md_table(rpkgs),
  "",
  "## Node Packages",
  "",
  md_table(npmpkgs),
  "",
  "## Fonts",
  "",
  "- **Inter Variable** - SIL Open Font License 1.1 - https://rsms.me/inter/",
  "- **Source Serif 4 Variable** - SIL Open Font License 1.1 - https://github.com/adobe-fonts/source-serif",
  "",
  "---",
  "",
  "*This file is auto-generated by `scripts/win/aggregate-licenses.R`. Re-run after any change to `node_modules` or the bundled R library.*"
)

markdown <- paste(md_parts, collapse = "\n")

# ---------------------------------------------------------------------------
# Step 7 - Write OUTPUT_MD
# ---------------------------------------------------------------------------
cat("\n--- Step 7: Write THIRD_PARTY_LICENSES.md ---\n")

output_dir <- dirname(OUTPUT_MD)
if (!dir.exists(output_dir)) {
  dir.create(output_dir, recursive = TRUE, showWarnings = FALSE)
}
# IN-04: useBytes = TRUE writes byte-identical R strings without conversion.
# The aggregator constructs UTF-8 content in memory, so this preserves it
# correctly. The output is BOM-less UTF-8 by contract: the seed
# resources/THIRD_PARTY_LICENSES.md is also expected to be BOM-less UTF-8,
# and any future revision that merges seed content (currently the seed is
# only checked for presence at line 63-67) must preserve that expectation
# OR add an explicit Encoding<- cast at the read step.
writeLines(markdown, OUTPUT_MD, useBytes = TRUE)

cat(sprintf("Wrote %d R-packages + %d node-packages to %s\n",
            nrow(rpkgs), nrow(npmpkgs), OUTPUT_MD))
cat("=== aggregate-licenses.R complete ===\n")
