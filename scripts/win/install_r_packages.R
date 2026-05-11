# install_r_packages.R — Install pinned R package set for calib-win01
# Run: Rscript C:/Users/azureuser/bootstrap/install_r_packages.R
# DESIGN.md §4.1 / AUTOMATION.md §5.3
# Installs: jsonlite, readr, rstan, vacalibration (in dependency order)
# If vacalibration is unavailable on CRAN for Windows binary, falls back to GitHub source.

cat("=== install_r_packages.R starting ===\n")
cat(sprintf("Timestamp: %s\n", format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC")))
cat(sprintf("R version: %s\n", R.version.string))
cat(sprintf(".libPaths(): %s\n\n", paste(.libPaths(), collapse = " | ")))

# ---------------------------------------------------------------------------
# 1. Ensure a writable user library exists
# ---------------------------------------------------------------------------
user_lib <- Sys.getenv("R_LIBS_USER")
if (!nzchar(user_lib)) {
  user_lib <- file.path(
    Sys.getenv("USERPROFILE", unset = path.expand("~")),
    "Documents", "R", "win-library",
    paste0(R.version$major, ".",
           strsplit(R.version$minor, "\\.")[[1]][1])
  )
}

if (!dir.exists(user_lib)) {
  dir.create(user_lib, recursive = TRUE, showWarnings = FALSE)
  cat(sprintf("Created user library: %s\n", user_lib))
} else {
  cat(sprintf("Using existing user library: %s\n", user_lib))
}

# Prepend to library path so installs land in the writable location
.libPaths(c(user_lib, .libPaths()))

# ---------------------------------------------------------------------------
# 2. Helper: install a package if not already installed
# ---------------------------------------------------------------------------
# Exclude Suggests by default: vacalibration's transitive Suggests pull in xlsx/rJava
# variants that need Java, and Suggests are only needed for vignettes/tests/examples.
HARD_DEPS <- c("Depends", "Imports", "LinkingTo")

install_if_missing <- function(pkg, repos = "https://cloud.r-project.org",
                                type = "binary",
                                dependencies = HARD_DEPS) {
  if (requireNamespace(pkg, quietly = TRUE)) {
    cat(sprintf("  [SKIP] %s already installed (version %s)\n",
                pkg, as.character(packageVersion(pkg))))
    return(invisible(TRUE))
  }
  cat(sprintf("  [INSTALL] %s ...\n", pkg))
  install.packages(pkg,
    lib = user_lib,
    repos = repos,
    type = type,
    dependencies = dependencies,
    quiet = FALSE
  )
  if (!requireNamespace(pkg, quietly = TRUE)) {
    stop(sprintf("Failed to install package: %s", pkg))
  }
  cat(sprintf("  [OK] %s installed: %s\n", pkg, as.character(packageVersion(pkg))))
  return(invisible(TRUE))
}

# ---------------------------------------------------------------------------
# 3. Install packages in dependency order
# ---------------------------------------------------------------------------
cat("\n--- Installing dependencies ---\n")

# jsonlite (no heavy deps)
install_if_missing("jsonlite")

# readr
install_if_missing("readr")

# rstan — try binary first, fall back to source
cat("\n--- Installing rstan (this may take a while) ---\n")
if (!requireNamespace("rstan", quietly = TRUE)) {
  tryCatch({
    install_if_missing("rstan", type = "binary")
  }, error = function(e) {
    cat(sprintf("  Binary install failed: %s\n  Retrying from source...\n", e$message))
    install.packages("rstan",
      lib = user_lib,
      repos = "https://cloud.r-project.org",
      type = "source",
      dependencies = HARD_DEPS
    )
    if (!requireNamespace("rstan", quietly = TRUE)) {
      stop("rstan install from source also failed.")
    }
    cat(sprintf("  [OK] rstan installed from source: %s\n",
                as.character(packageVersion("rstan"))))
  })
} else {
  cat(sprintf("  [SKIP] rstan already installed (version %s)\n",
              as.character(packageVersion("rstan"))))
}

# vacalibration — try CRAN binary, fall back to GitHub source
cat("\n--- Installing vacalibration ---\n")
if (!requireNamespace("vacalibration", quietly = TRUE)) {
  cran_ok <- tryCatch({
    install.packages("vacalibration",
      lib = user_lib,
      repos = "https://cloud.r-project.org",
      type = "binary",
      dependencies = HARD_DEPS
    )
    requireNamespace("vacalibration", quietly = TRUE)
  }, error = function(e) {
    cat(sprintf("  CRAN binary install failed: %s\n", e$message))
    FALSE
  })

  if (!cran_ok) {
    cat("  Falling back to GitHub source: sandy-pramanik/vacalibration\n")
    if (!requireNamespace("remotes", quietly = TRUE)) {
      install.packages("remotes", lib = user_lib,
                       repos = "https://cloud.r-project.org",
                       type = "binary", dependencies = HARD_DEPS)
    }
    remotes::install_github("sandy-pramanik/vacalibration",
      lib = user_lib,
      dependencies = HARD_DEPS,
      upgrade = "never"
    )
    if (!requireNamespace("vacalibration", quietly = TRUE)) {
      stop("vacalibration GitHub install also failed.")
    }
    cat("  [NOTE] vacalibration installed from GitHub (not CRAN binary)\n")
    cat(sprintf("  GitHub install at: %s\n", find.package("vacalibration")))
  }
} else {
  cat(sprintf("  [SKIP] vacalibration already installed (version %s)\n",
              as.character(packageVersion("vacalibration"))))
}

# ---------------------------------------------------------------------------
# 4. Print final version summary
# ---------------------------------------------------------------------------
cat("\n=== Package version summary ===\n")
pkgs <- c("jsonlite", "readr", "rstan", "vacalibration")
for (pkg in pkgs) {
  if (requireNamespace(pkg, quietly = TRUE)) {
    cat(sprintf("  %-20s %s\n", pkg, as.character(packageVersion(pkg))))
  } else {
    cat(sprintf("  %-20s NOT INSTALLED (ERROR)\n", pkg))
  }
}

# Fail loudly if any package is missing
missing_pkgs <- pkgs[!sapply(pkgs, requireNamespace, quietly = TRUE)]
if (length(missing_pkgs) > 0) {
  stop(sprintf("The following packages failed to install: %s",
               paste(missing_pkgs, collapse = ", ")))
}

cat(sprintf("\nTimestamp: %s\n", format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC")))
cat("=== install_r_packages.R complete ===\n")
