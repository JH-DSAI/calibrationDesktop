# worker/pipeline/job_schema.R
# Job JSON reader, nested-shape validator (D-03), and MCMC param validator (WORK-07).
#
# Exports:
#   read_job_json(path)          — read and parse job.json
#   validate_job(job)            — validate nested shape, aggregate all errors
#   echo_job_to_outdir(job, dir) — write normalized job to <dir>/job.json

# ---------------------------------------------------------------------------
# Allowlists (DESIGN.md §3.4.1)
# ---------------------------------------------------------------------------
ALLOWED_ALGORITHMS <- c("eava", "insilicova", "interva")
ALLOWED_AGE_GROUPS <- c("neonate", "child")
ALLOWED_COUNTRIES  <- c("Bangladesh", "Ethiopia", "Kenya", "Mali",
                         "Mozambique", "Sierra Leone", "South Africa", "other")
ALLOWED_MISSMAT    <- c("prior", "fixed")

# ---------------------------------------------------------------------------
# read_job_json(path)
#   Reads and parses the job JSON file at `path`.
#   Returns the parsed list on success.
#   Stops with a non-frozen internal error on missing file or invalid JSON.
# ---------------------------------------------------------------------------
read_job_json <- function(path) {
  if (!file.exists(path)) {
    stop(paste0("job.json could not be parsed: file not found: ", path))
  }
  result <- tryCatch(
    jsonlite::fromJSON(
      path,
      simplifyVector    = TRUE,
      simplifyDataFrame = FALSE,
      simplifyMatrix    = FALSE
    ),
    error = function(e) {
      stop(paste0("job.json could not be parsed: ", conditionMessage(e)))
    }
  )
  if (!is.list(result)) {
    stop("job.json could not be parsed: top-level value must be a JSON object.")
  }
  result
}

# ---------------------------------------------------------------------------
# validate_job(job)
#   Validates the nested D-03 job structure. Aggregates ALL errors (no fail-fast).
#   Returns:
#     list(ok = TRUE,  normalized = <job with algorithm lowercased per D-04>)
#     list(ok = FALSE, errors = <character vector of error messages>)
# ---------------------------------------------------------------------------
validate_job <- function(job) {
  errors <- character(0L)

  # Helper: accumulate an error
  add_error <- function(msg) {
    errors <<- c(errors, msg)
  }

  # ---- input block -------------------------------------------------------
  input <- job[["input"]]
  if (is.null(input) || !is.list(input)) {
    add_error("job.json: missing required 'input' object.")
    input <- list()  # continue checking what we can
  }

  # input$csv_path — required, non-empty string, file must exist
  csv_path <- input[["csv_path"]]
  if (is.null(csv_path) || !is.character(csv_path) || nchar(trimws(csv_path)) == 0L) {
    add_error("job.json: 'input.csv_path' is required and must be a non-empty string.")
  } else if (!file.exists(csv_path)) {
    add_error(paste0("job.json: 'input.csv_path' file not found: ", csv_path))
  }

  # input$id_column — optional, defaults to "ID"
  id_column <- input[["id_column"]]
  if (is.null(id_column)) {
    id_column <- "ID"
  }

  # input$cause_column — optional, defaults to "cause"
  cause_column <- input[["cause_column"]]
  if (is.null(cause_column)) {
    cause_column <- "cause"
  }

  # ---- params block -------------------------------------------------------
  params <- job[["params"]]
  if (is.null(params) || !is.list(params)) {
    add_error("job.json: missing required 'params' object.")
    params <- list()  # continue checking
  }

  # params$algorithm — required; normalize to lowercase per D-04
  algorithm_raw <- params[["algorithm"]]
  algorithm     <- NULL
  if (is.null(algorithm_raw) || !is.character(algorithm_raw) || nchar(trimws(algorithm_raw)) == 0L) {
    add_error("job.json: 'params.algorithm' is required and must be a non-empty string.")
  } else {
    algorithm <- tolower(trimws(algorithm_raw))
    if (!algorithm %in% ALLOWED_ALGORITHMS) {
      add_error(frozen_error("unsupported_algorithm"))
      algorithm <- NULL  # invalid; don't propagate
    }
  }

  # params$age_group — required
  age_group <- params[["age_group"]]
  if (is.null(age_group) || !is.character(age_group) || nchar(trimws(age_group)) == 0L) {
    add_error("job.json: 'params.age_group' is required and must be a non-empty string.")
    age_group <- NULL
  } else if (!age_group %in% ALLOWED_AGE_GROUPS) {
    add_error(paste0("job.json: 'params.age_group' must be one of: ",
                     paste(ALLOWED_AGE_GROUPS, collapse = ", "), "."))
    age_group <- NULL
  }

  # params$country — required
  country <- params[["country"]]
  if (is.null(country) || !is.character(country) || nchar(trimws(country)) == 0L) {
    add_error("job.json: 'params.country' is required and must be a non-empty string.")
    country <- NULL
  } else if (!country %in% ALLOWED_COUNTRIES) {
    add_error(paste0("job.json: 'params.country' must be one of: ",
                     paste(ALLOWED_COUNTRIES, collapse = ", "), "."))
    country <- NULL
  }

  # params$missmat_type — optional, defaults to "prior"
  missmat_type <- params[["missmat_type"]]
  if (is.null(missmat_type)) {
    missmat_type <- "prior"
  } else if (!missmat_type %in% ALLOWED_MISSMAT) {
    add_error(paste0("job.json: 'params.missmat_type' must be one of: ",
                     paste(ALLOWED_MISSMAT, collapse = ", "), "."))
    missmat_type <- "prior"
  }

  # params$nMCMC — optional, defaults to 5000; must be a positive integer
  nMCMC <- params[["nMCMC"]]
  if (is.null(nMCMC)) {
    nMCMC <- 5000L
  } else {
    nMCMC_int <- suppressWarnings(as.integer(nMCMC))
    if (is.na(nMCMC_int) || nMCMC_int < 1L) {
      add_error("job.json: 'params.nMCMC' must be a positive integer.")
      nMCMC <- 5000L
    } else {
      nMCMC <- nMCMC_int
    }
  }

  # params$nBurn — optional, defaults to 2000; must be a positive integer and < nMCMC
  nBurn <- params[["nBurn"]]
  if (is.null(nBurn)) {
    nBurn <- 2000L
  } else {
    nBurn_int <- suppressWarnings(as.integer(nBurn))
    if (is.na(nBurn_int) || nBurn_int < 1L) {
      add_error("job.json: 'params.nBurn' must be a positive integer.")
      nBurn <- 2000L
    } else {
      nBurn <- nBurn_int
    }
  }
  # WORK-07: nBurn must be strictly less than nMCMC
  if (nBurn >= nMCMC) {
    add_error(frozen_error("nburn_ge_nmcmc"))
  }

  # params$nThin — optional, defaults to 1; must be a positive integer >= 1
  nThin <- params[["nThin"]]
  if (is.null(nThin)) {
    nThin <- 1L
  } else {
    nThin_int <- suppressWarnings(as.integer(nThin))
    if (is.na(nThin_int)) {
      add_error("job.json: 'params.nThin' must be a positive integer.")
      nThin <- 1L
    } else {
      nThin <- nThin_int
      # WORK-07: nThin must be >= 1
      if (nThin < 1L) {
        add_error(frozen_error("nthin_lt_1"))
      }
    }
  }

  # ---- output_dir ---------------------------------------------------------
  output_dir <- job[["output_dir"]]
  if (is.null(output_dir) || !is.character(output_dir) || nchar(trimws(output_dir)) == 0L) {
    add_error("job.json: 'output_dir' is required and must be a non-empty string.")
    output_dir <- ""
  }

  # ---- Return result ------------------------------------------------------
  if (length(errors) > 0L) {
    return(list(ok = FALSE, errors = errors))
  }

  # Build the normalized job (algorithm lowercased per D-04)
  normalized <- list(
    input = list(
      csv_path     = csv_path,
      id_column    = id_column,
      cause_column = cause_column
    ),
    params = list(
      algorithm    = algorithm,
      age_group    = age_group,
      country      = country,
      missmat_type = missmat_type,
      nMCMC        = nMCMC,
      nBurn        = nBurn,
      nThin        = nThin
    ),
    output_dir = output_dir
  )

  list(ok = TRUE, normalized = normalized)
}

# ---------------------------------------------------------------------------
# echo_job_to_outdir(job, out_dir)
#   Writes the normalized job object to <out_dir>/job.json.
#   Creates out_dir recursively if it does not exist.
#   Uses auto_unbox = TRUE so scalars are not wrapped in arrays
#   (Phase 2's TypeScript parser requires non-array scalars per the contract).
# ---------------------------------------------------------------------------
echo_job_to_outdir <- function(job, out_dir) {
  if (!dir.exists(out_dir)) {
    dir.create(out_dir, recursive = TRUE, showWarnings = FALSE)
  }
  out_path <- file.path(out_dir, "job.json")
  json_str <- jsonlite::toJSON(job, pretty = TRUE, auto_unbox = TRUE, null = "null")
  writeLines(json_str, con = out_path)
  invisible(out_path)
}
