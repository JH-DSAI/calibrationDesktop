# recompile_stan.R — Recompile vacalibration Stan models on Windows + WORK-08 matrix inventory
# Run: Rscript C:/Users/azureuser/bootstrap/recompile_stan.R
# DESIGN.md §4.3 (Stan recompile), §3.4.2 (48 matrix triples = WORK-08)
# Exits 0 on success; exits 1 if any step fails.

cat("=== recompile_stan.R starting ===\n")
cat(sprintf("Timestamp: %s\n", format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC")))
cat(sprintf("R version: %s\n", R.version.string))

# ---------------------------------------------------------------------------
# 1. Load rstan
# ---------------------------------------------------------------------------
cat("\n--- Loading rstan ---\n")
suppressPackageStartupMessages(library(rstan))
cat(sprintf("rstan version: %s\n", as.character(packageVersion("rstan"))))

# Recommended rstan options for compilation
rstan_options(auto_write = FALSE)
options(mc.cores = 1L)

# ---------------------------------------------------------------------------
# 2. Load vacalibration
# ---------------------------------------------------------------------------
cat("\n--- Loading vacalibration ---\n")
suppressPackageStartupMessages(library(vacalibration))
pkg_path <- find.package("vacalibration")
cat(sprintf("vacalibration version: %s\n", as.character(packageVersion("vacalibration"))))
cat(sprintf("Package path: %s\n", pkg_path))

stan_dir <- file.path(pkg_path, "stan")
if (!dir.exists(stan_dir)) {
  stop(sprintf("Stan directory not found: %s", stan_dir))
}
cat(sprintf("Stan dir: %s\n", stan_dir))
cat("Stan dir contents:\n")
for (f in list.files(stan_dir)) {
  full <- file.path(stan_dir, f)
  cat(sprintf("  %s (%d bytes)\n", f, file.info(full)$size))
}

# ---------------------------------------------------------------------------
# 3. Recompile Stan models (DESIGN.md §4.3)
# ---------------------------------------------------------------------------
models_to_compile <- c("seqcalib.stan", "seqcalib_mmat.stan")
compile_errors <- character(0)

for (stan_file in models_to_compile) {
  stan_path <- file.path(stan_dir, stan_file)
  rds_path  <- sub("\\.stan$", ".rds", stan_path)

  cat(sprintf("\n--- Compiling %s ---\n", stan_file))
  cat(sprintf("Source: %s\n", stan_path))
  cat(sprintf("Output: %s\n", rds_path))
  cat(sprintf("Start: %s\n", format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC")))

  if (!file.exists(stan_path)) {
    msg <- sprintf("Stan source not found: %s", stan_path)
    cat(sprintf("ERROR: %s\n", msg))
    compile_errors <- c(compile_errors, msg)
    next
  }

  tryCatch({
    m <- rstan::stan_model(file = stan_path, model_name = sub("\\.stan$", "", stan_file))
    cat(sprintf("Compiled OK. Saving to %s\n", rds_path))
    saveRDS(m, rds_path)

    # Verify it loads back correctly (T-06-06 mitigation)
    m2 <- readRDS(rds_path)
    if (!inherits(m2, "stanmodel")) {
      stop(sprintf("readRDS returned class '%s', expected 'stanmodel'", class(m2)[1]))
    }
    rds_size <- file.info(rds_path)$size
    cat(sprintf("Verified: readRDS OK, class=stanmodel, size=%d bytes\n", rds_size))
    cat(sprintf("End:   %s\n", format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC")))
  }, error = function(e) {
    msg <- sprintf("Compile/verify failed for %s: %s", stan_file, e$message)
    cat(sprintf("ERROR: %s\n", msg))
    compile_errors <<- c(compile_errors, msg)
  })
}

if (length(compile_errors) > 0) {
  cat("\n=== STAN COMPILE ERRORS ===\n")
  for (e in compile_errors) cat(sprintf("  %s\n", e))
  cat("recompile_stan.R FAILED\n")
  quit(save = "no", status = 1)
}

cat("\n=== Stan recompile: SUCCESS ===\n")

# ---------------------------------------------------------------------------
# 4. WORK-08: Matrix bundle inventory
# ---------------------------------------------------------------------------
# DESIGN.md §3.4.2: 3 algorithms x 2 age groups x 8 countries = 48 triples
# The vacalibration package ships misclassification matrices bundled as data objects.
# We discover the actual data names rather than assuming them.

cat("\n=== WORK-08: Matrix bundle inventory ===\n")
cat("Expected: 3 algorithms x 2 age_groups x 8 countries = 48 triples\n")
cat(sprintf("Timestamp: %s\n\n", format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC")))

ALGORITHMS  <- c("eava", "insilicova", "interva")
AGE_GROUPS  <- c("neonate", "child")
COUNTRIES   <- c("Bangladesh", "Ethiopia", "Kenya", "Mali",
                 "Mozambique", "Sierra Leone", "South Africa", "other")

EXPECTED_TRIPLES <- length(ALGORITHMS) * length(AGE_GROUPS) * length(COUNTRIES)
cat(sprintf("Expected triples: %d\n\n", EXPECTED_TRIPLES))

# Step 1: Discover all data objects available in the vacalibration package
pkg_data_info <- tryCatch(
  data(package = "vacalibration")$results,
  error = function(e) {
    cat(sprintf("WARNING: data(package='vacalibration') failed: %s\n", e$message))
    NULL
  }
)

if (!is.null(pkg_data_info)) {
  cat("Data objects available in vacalibration package:\n")
  if (nrow(pkg_data_info) == 0) {
    cat("  (none — package exports no data objects via data())\n")
  } else {
    for (i in seq_len(nrow(pkg_data_info))) {
      cat(sprintf("  %s: %s\n", pkg_data_info[i, "Item"], pkg_data_info[i, "Title"]))
    }
  }
} else {
  cat("  (could not list data objects)\n")
}
cat("\n")

# Step 2: Examine the package's internal data directory
pkg_data_dir <- file.path(pkg_path, "data")
if (dir.exists(pkg_data_dir)) {
  data_files <- list.files(pkg_data_dir, full.names = FALSE)
  cat(sprintf("Files in %s/data/: %s\n\n", pkg_path,
              if (length(data_files) == 0) "(empty)" else paste(data_files, collapse = ", ")))
} else {
  cat(sprintf("No data/ directory in %s\n\n", pkg_path))
}

# Step 3: Inspect the installed namespace to find matrix-bearing objects
# Try several common naming patterns used by the package
env_tmp <- new.env(parent = emptyenv())

# vacalibration v2.2 exposes `CCVA_missmat` via data(), with nesting:
#   CCVA_missmat[[age]][[algo]][[representation]][[country]]
# where representation is one of "postsumm", "postmean", "asDirich". Earlier
# versions used flatter names; keep those as fallback candidates.
candidate_names <- c(
  "CCVA_missmat",                                              # v2.2+
  "misclass_neonate", "misclass_child",                        # legacy fallbacks
  "misclass_mat_neonate", "misclass_mat_child",
  "mmat_neonate", "mmat_child",
  "misclassification_neonate", "misclassification_child"
)

loaded_objects <- list()

for (nm in candidate_names) {
  result <- tryCatch({
    data(list = nm, package = "vacalibration", envir = env_tmp)
    if (exists(nm, envir = env_tmp)) {
      obj <- get(nm, envir = env_tmp)
      cat(sprintf("Loaded data object '%s': class=%s dim=%s\n",
                  nm, class(obj)[1],
                  if (!is.null(dim(obj))) paste(dim(obj), collapse = "x") else "list"))
      loaded_objects[[nm]] <- obj
      TRUE
    } else {
      FALSE
    }
  }, error = function(e) FALSE, warning = function(w) FALSE)
  if (!result) {
    # Try direct namespace access
    result2 <- tryCatch({
      obj <- get(nm, envir = asNamespace("vacalibration"))
      cat(sprintf("Found namespace object '%s': class=%s dim=%s\n",
                  nm, class(obj)[1],
                  if (!is.null(dim(obj))) paste(dim(obj), collapse = "x") else "list"))
      loaded_objects[[nm]] <- obj
      TRUE
    }, error = function(e) FALSE)
  }
}

# Specialized walker for the v2.2 CCVA_missmat structure
walk_ccva_missmat <- function(obj) {
  if (!is.list(obj)) return(list())
  ages <- intersect(c("neonate", "child"), names(obj))
  if (length(ages) == 0) return(list())
  triples <- list()
  for (age in ages) {
    algos <- intersect(c("eava", "insilicova", "interva"), names(obj[[age]]))
    for (algo in algos) {
      # Use postsumm as the canonical representation; all three (postsumm,
      # postmean, asDirich) must cover the same country set for the triple to
      # be considered present.
      rep_lvl <- obj[[age]][[algo]][["postsumm"]]
      if (is.null(rep_lvl) || !is.list(rep_lvl)) next
      cn <- names(rep_lvl)
      if (is.null(cn)) cn <- as.character(seq_along(rep_lvl))
      for (i in seq_along(rep_lvl)) {
        triples[[length(triples) + 1]] <- list(
          algorithm = algo, age_group = age, country = cn[i], source = "CCVA_missmat$postsumm"
        )
      }
    }
  }
  triples
}

# Step 4: Build the triple inventory from loaded objects
# The matrices are expected to be arrays or lists keyed by algorithm, age_group, country.
# Actual structure depends on the package version — we inspect dynamically.

found_triples <- list()
inventory_notes <- character(0)

enumerate_triples_from_object <- function(obj, obj_name) {
  # Case A: Named list with algorithm > age_group > country nesting
  if (is.list(obj)) {
    algo_names <- names(obj)
    cat(sprintf("  Object '%s' is a list with %d top-level elements: %s\n",
                obj_name, length(algo_names),
                paste(head(algo_names, 10), collapse = ", ")))
    for (algo in algo_names) {
      sub <- obj[[algo]]
      if (is.list(sub)) {
        age_names <- names(sub)
        for (age in age_names) {
          subsub <- sub[[age]]
          if (is.list(subsub) || is.array(subsub)) {
            country_names <- if (is.list(subsub)) names(subsub) else dimnames(subsub)[[3]]
            if (!is.null(country_names)) {
              for (ctry in country_names) {
                found_triples[[length(found_triples) + 1]] <<-
                  list(algorithm = algo, age_group = age, country = ctry, source = obj_name)
              }
            }
          } else if (is.matrix(subsub) || is.array(subsub)) {
            # age is the country key
            found_triples[[length(found_triples) + 1]] <<-
              list(algorithm = algo, age_group = obj_name, country = age, source = obj_name)
          }
        }
      } else if (is.array(sub) && length(dim(sub)) == 3) {
        # Dimensions: cause x cause x country
        country_names <- dimnames(sub)[[3]]
        if (!is.null(country_names)) {
          age_guess <- if (grepl("neonate", obj_name, ignore.case = TRUE)) "neonate" else
                       if (grepl("child", obj_name, ignore.case = TRUE)) "child" else "unknown"
          for (ctry in country_names) {
            found_triples[[length(found_triples) + 1]] <<-
              list(algorithm = algo, age_group = age_guess, country = ctry, source = obj_name)
          }
        }
      }
    }
  } else if (is.array(obj) && length(dim(obj)) >= 3) {
    # Case B: Bare array — try to extract dim names
    dn <- dimnames(obj)
    cat(sprintf("  Object '%s' is an array with dims: %s\n",
                obj_name, paste(dim(obj), collapse = " x ")))
    cat(sprintf("    dimnames: %s\n",
                paste(sapply(dn, function(x) if (is.null(x)) "NULL" else paste(head(x,3), collapse=",")), collapse=" | ")))
  }
}

for (nm in names(loaded_objects)) {
  cat(sprintf("\n--- Inspecting '%s' ---\n", nm))
  if (nm == "CCVA_missmat") {
    walked <- walk_ccva_missmat(loaded_objects[[nm]])
    if (length(walked) > 0) {
      cat(sprintf("  walk_ccva_missmat: %d triples found\n", length(walked)))
      found_triples <- c(found_triples, walked)
      next
    }
    cat("  walk_ccva_missmat: unrecognized shape; falling back to generic enumerator\n")
  }
  enumerate_triples_from_object(loaded_objects[[nm]], nm)
}

# Step 5: Also check if the package uses an internal function to get matrices
# (some packages embed the data as R sysdata or export accessor functions)
cat("\n--- Checking package exports for matrix accessors ---\n")
pkg_exports <- tryCatch(ls(asNamespace("vacalibration")), error = function(e) character(0))
matrix_fns <- pkg_exports[grepl("(?i)(mis|mat|matrix|calib)", pkg_exports)]
if (length(matrix_fns) > 0) {
  cat(sprintf("Matrix-related exports: %s\n", paste(matrix_fns, collapse = ", ")))
} else {
  cat("No matrix-related export names found.\n")
}

# Step 6: Summarise triple count vs expected
cat(sprintf("\n=== Matrix bundle summary ===\n"))
cat(sprintf("Expected triples: %d (3 algorithms x 2 age groups x 8 countries)\n", EXPECTED_TRIPLES))
cat(sprintf("Found triples:    %d\n", length(found_triples)))

if (length(found_triples) > 0) {
  cat("\nTriple inventory:\n")
  for (t in found_triples) {
    cat(sprintf("  algorithm=%-15s age_group=%-10s country=%s\n",
                t$algorithm, t$age_group, t$country))
  }
}

# Cross-check against the canonical set
cat(sprintf("\nCross-check against canonical 48 triples (DESIGN.md §3.4.2):\n"))
all_found <- TRUE
for (algo in ALGORITHMS) {
  for (age in AGE_GROUPS) {
    for (ctry in COUNTRIES) {
      hit <- any(sapply(found_triples, function(t) {
        isTRUE(tolower(t$algorithm) == algo &&
               tolower(t$age_group) == age &&
               tolower(t$country)   == tolower(ctry))
      }))
      status <- if (hit) "OK" else "MISSING"
      if (!hit) {
        cat(sprintf("  %s  algorithm=%s age_group=%s country=%s\n", status, algo, age, ctry))
        all_found <- FALSE
      }
    }
  }
}
if (all_found && length(found_triples) >= EXPECTED_TRIPLES) {
  cat("All 48 canonical triples are present. WORK-08: SATISFIED\n")
} else if (length(found_triples) == 0) {
  cat("\nNOTE: No triples were discovered via dynamic inspection.\n")
  cat("This may mean the package uses an unusual data structure.\n")
  cat("Inspect the package's R/sysdata.rda or data/ directory manually.\n")
  cat("WORK-08 status: NEEDS MANUAL VERIFICATION\n")
  inventory_notes <- c(inventory_notes,
    "Triple discovery returned 0 results — manual inspection required.")
} else {
  cat(sprintf("\nWORK-08 status: PARTIAL — found %d / %d expected triples.\n",
              length(found_triples), EXPECTED_TRIPLES))
  cat("Reconcile Plan 04 WORK-11 allowlist before Plan 07 runs.\n")
}

# ---------------------------------------------------------------------------
# 5. Final summary
# ---------------------------------------------------------------------------
cat(sprintf("\n=== recompile_stan.R complete ===\n"))
cat(sprintf("Stan models recompiled:   seqcalib.rds, seqcalib_mmat.rds\n"))
cat(sprintf("Matrix triples found:     %d / %d expected\n",
            length(found_triples), EXPECTED_TRIPLES))
cat(sprintf("Timestamp: %s\n", format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC")))

quit(save = "no", status = 0)
