# worker/pipeline/cause_mapping.R
# Cause-mapping module for VA-Calibration Desktop
#
# Ported from comsa_dashboard/backend/jobs/utils.R lines 152-323.
# All dashboard infra stripped per D-02 (no dashboard logging, no save_job,
# no add_job_file, no Plumber routes, no DB access).
# The orchestration function map_causes_to_broad() accepts an optional
# `emitter` argument hooking worker/pipeline/ndjson.R.
#
# Exported API:
#   get_broad_causes(age_group)                          -> character vector
#   is_broad_format(causes, age_group)                   -> logical scalar
#   fix_causes_for_vacalibration(df)                     -> data.frame
#   safe_cause_map(df, age_group)                        -> matrix
#   build_broad_matrix(df, age_group)                    -> matrix
#   build_cause_display_map(df, broad_matrix)            -> named list
#   build_cause_order(broad_matrix)                      -> character vector
#   map_causes_to_broad(df, age_group, emitter = NULL)   -> list
#
# DESIGN.md §3.5 six-rule contract:
#   Rule 1 - cause1→cause rename: handled upstream by read_input_csv (Plan 02)
#   Rule 2 - Undetermined→other: fix_causes_for_vacalibration()
#   Rule 3 - skip cause_map() if already broad: is_broad_format() + build_broad_matrix()
#   Rule 4 - dummy-row workaround for cause_map() bug: safe_cause_map()
#   Rule 5 - display-name preservation: build_cause_display_map()
#   Rule 6 - first-occurrence ordering: build_cause_order()
#
# Broad cause sets (FROZEN per DESIGN.md §3.5 — SINGLE SOURCE OF TRUTH):
#   neonate: congenital_malformation, pneumonia, sepsis_meningitis_inf, ipre,
#            other, prematurity
#   child:   malaria, pneumonia, diarrhea, severe_malnutrition, hiv, injury,
#            other, other_infections, nn_causes

# ---------------------------------------------------------------------------
# Helper: canonical broad cause names by age group
# ---------------------------------------------------------------------------

# Returns the FROZEN broad cause vector for the given age_group.
# These literals are the single source of truth for both the unit tests
# (tests/test_cause_mapping.R) and Plan 04's missing-matrix detection logic.
get_broad_causes <- function(age_group) {
  if (tolower(age_group) == "neonate") {
    c("congenital_malformation", "pneumonia", "sepsis_meningitis_inf", "ipre", "other", "prematurity")
  } else if (tolower(age_group) == "child") {
    c("malaria", "pneumonia", "diarrhea", "severe_malnutrition", "hiv", "injury", "other", "other_infections", "nn_causes")
  } else {
    stop(paste("Unsupported age_group:", age_group))
  }
}

# ---------------------------------------------------------------------------
# Helper: test whether causes are already in broad format
# ---------------------------------------------------------------------------

# Returns TRUE if every unique (non-empty, non-NA) cause in `causes` is
# already a canonical broad cause for the given age_group.
# Uses tolower(trimws()) normalisation so "Pneumonia" matches "pneumonia".
is_broad_format <- function(causes, age_group) {
  broad <- get_broad_causes(age_group)
  unique_causes <- unique(tolower(trimws(causes)))
  unique_causes <- unique_causes[!is.na(unique_causes) & nzchar(unique_causes)]
  all(unique_causes %in% broad)
}

# ---------------------------------------------------------------------------
# Helper: pre-process causes before calling cause_map()
# ---------------------------------------------------------------------------

# Per DESIGN.md §3.5 rule 2: convert Undetermined to other BEFORE cause_map().
#
# Workaround for the package's cause_map() bugs:
#   Bug 1 — "Undetermined" is missing from the internal mapping; silently
#            mismaps without this fix (DESIGN.md §3.5 rule 2).
#   (Bug 2 — missing-category "subscript out of bounds" is addressed by the
#            dummy-row workaround in safe_cause_map() below.)
fix_causes_for_vacalibration <- function(df) {
  # Map causes that cause_map() does not recognise to ones it does.
  # NOTE: cause_map converts all causes to lowercase before matching.
  # Per DESIGN.md §3.5 rule 2: convert Undetermined to other BEFORE cause_map()
  cause_fixes <- c(
    "Undetermined" = "other"
  )

  df$cause <- ifelse(df$cause %in% names(cause_fixes),
                     cause_fixes[df$cause],
                     df$cause)
  return(df)
}

# ---------------------------------------------------------------------------
# Helper: safe wrapper around cause_map() (dummy-row workaround)
# ---------------------------------------------------------------------------

# The package's cause_map() has a "subscript out of bounds" bug when not all
# required broad cause categories are represented in the input.
# Fix: add one dummy row per required broad category, call cause_map(), then
# strip the dummy rows from the result.
# (Reference: comsa_dashboard/backend/jobs/utils.R lines 170-172)
#
# Per DESIGN.md §3.5 rule 4.
safe_cause_map <- function(df, age_group) {
  # Define dummy causes for each required broad cause category.
  # The dummy cause strings are chosen to map to each required broad category
  # via the package's internal lookup table.
  if (tolower(age_group) == "neonate") {
    # Neonate requires: congenital_malformation, pneumonia, sepsis_meningitis_inf,
    #                   ipre, other, prematurity
    dummy_causes <- c(
      "congenital malformation",  # -> congenital_malformation
      "neonatal pneumonia",       # -> pneumonia
      "neonatal sepsis",          # -> sepsis_meningitis_inf
      "birth asphyxia",           # -> ipre
      "other",                    # -> other
      "prematurity"               # -> prematurity
    )
  } else if (tolower(age_group) == "child") {
    # Child requires: malaria, pneumonia, diarrhea, severe_malnutrition, hiv,
    #                 injury, other, other_infections, nn_causes
    dummy_causes <- c(
      "malaria",                  # -> malaria
      "pneumonia",                # -> pneumonia
      "diarrheal diseases",       # -> diarrhea
      "severe malnutrition",      # -> severe_malnutrition
      "hiv/aids related death",   # -> hiv
      "road traffic accident",    # -> injury
      "other",                    # -> other
      "measles",                  # -> other_infections
      "congenital malformation"   # -> nn_causes
    )
  } else {
    stop(paste("Unsupported age_group:", age_group))
  }

  # Build dummy records with unique IDs that cannot conflict with real data
  dummy_df <- data.frame(
    ID    = paste0("__dummy_", seq_along(dummy_causes), "__"),
    cause = dummy_causes,
    stringsAsFactors = FALSE
  )

  # Prepend any extra columns present in df (e.g. if df has more columns than
  # the two required ones, cause_map may behave differently — keep minimal)
  df_core <- df[, c("ID", "cause"), drop = FALSE]

  # Combine real data with dummy rows
  df_with_dummies <- rbind(df_core, dummy_df)

  result <- vacalibration::cause_map(df = df_with_dummies, age_group = age_group)

  # Remove dummy rows from result (DESIGN.md §3.5 rule 4)
  dummy_ids <- dummy_df$ID
  result <- result[!rownames(result) %in% dummy_ids, , drop = FALSE]

  return(result)
}

# ---------------------------------------------------------------------------
# Helper: build one-hot broad matrix directly (skip-branch, rule 3)
# ---------------------------------------------------------------------------

# Builds a one-hot indicator matrix directly from causes that are already in
# broad format, without calling cause_map().
# Rows are labelled by df$ID; columns are the canonical broad causes.
# Each row has exactly one 1 (one-hot per DESIGN.md §9).
build_broad_matrix <- function(df, age_group) {
  broad  <- get_broad_causes(age_group)
  causes <- tolower(trimws(df$cause))

  mat <- matrix(0L,
                nrow = nrow(df),
                ncol = length(broad),
                dimnames = list(df$ID, broad))
  for (i in seq_len(nrow(df))) {
    idx <- match(causes[i], broad)
    if (!is.na(idx)) mat[i, idx] <- 1L
  }
  mat
}

# ---------------------------------------------------------------------------
# Helper: build display-name mapping (rule 5)
# ---------------------------------------------------------------------------

# Returns a named list: broad_cause -> most-frequent original cause string.
# df:           data.frame with ID and cause columns (ORIGINAL user data, NOT df_fixed)
# broad_matrix: one-hot matrix from safe_cause_map or build_broad_matrix
#               (rows labelled by ID matching df$ID)
# Per DESIGN.md §3.5 rule 5.
build_cause_display_map <- function(df, broad_matrix) {
  result <- list()
  for (broad_cause in colnames(broad_matrix)) {
    # Find which records mapped to this broad cause
    row_indices <- which(broad_matrix[, broad_cause] == 1)
    if (length(row_indices) > 0) {
      # Match row labels (IDs) back to original df rows
      original_causes <- df$cause[match(rownames(broad_matrix)[row_indices], df$ID)]
      # Use the most frequent original cause name for this broad category
      freq   <- table(original_causes)
      result[[broad_cause]] <- names(freq)[which.max(freq)]
    }
  }
  result
}

# ---------------------------------------------------------------------------
# Helper: build cause ordering (rule 6)
# ---------------------------------------------------------------------------

# Returns a character vector of broad cause names ordered by first occurrence
# in the user's data.  Broad causes not present in the data are appended at
# the end in canonical order.
# Per DESIGN.md §3.5 rule 6.
build_cause_order <- function(broad_matrix) {
  order_vec <- character(0)
  for (i in seq_len(nrow(broad_matrix))) {
    broad_cause <- colnames(broad_matrix)[which(broad_matrix[i, ] == 1)]
    if (length(broad_cause) == 1 && !(broad_cause %in% order_vec)) {
      order_vec <- c(order_vec, broad_cause)
    }
  }
  # Append broad causes not yet seen (e.g. those only appearing via dummy rows
  # which were already stripped, or absent from the dataset entirely)
  remaining <- setdiff(colnames(broad_matrix), order_vec)
  c(order_vec, remaining)
}

# ---------------------------------------------------------------------------
# Orchestration: map_causes_to_broad (entry point for Plan 04)
# ---------------------------------------------------------------------------

# Orchestrates all six DESIGN.md §3.5 rules via the seven helpers above.
#
# Arguments:
#   df        - data.frame with columns `ID` (character) and `cause` (character).
#               Already passed through read_input_csv (Plan 02): cause1 renamed
#               to cause if necessary (rule 1 handled upstream).
#   age_group - "neonate" or "child" (validated upstream by validate_job, Plan 01)
#   emitter   - optional ndjson emitter from ndjson_open() (Plan 02).
#               If NULL the function emits nothing (pure helper mode).
#
# Returns a named list:
#   broad_matrix  - one-hot matrix (nrow(df) x K); each row sums to 1
#   display_names - named list: broad_cause -> most-frequent original cause name
#   cause_order   - character vector: broad causes ordered by first occurrence
#
# The function is deterministic and idempotent given the same input data.frame.
map_causes_to_broad <- function(df, age_group, emitter = NULL) {
  # Step 1: emit aggregate cause count (JOB-07: aggregate only, no raw strings)
  n_unique <- length(unique(df$cause))
  broad_causes <- get_broad_causes(age_group)
  n_broad <- length(broad_causes)
  if (!is.null(emitter)) {
    ndjson_emit(emitter,
                type    = "progress",
                phase   = "cause-mapping",
                message = paste0("Mapping ", n_unique, " causes (age_group=", age_group, ")"))
  }

  # Step 2 / 3: choose branch based on whether causes are already broad
  if (is_broad_format(df$cause, age_group)) {
    # DESIGN.md §3.5 rule 3: skip cause_map(), build directly
    if (!is.null(emitter)) {
      ndjson_emit(emitter,
                  type    = "progress",
                  phase   = "cause-mapping",
                  message = "Causes already in broad format, skipping cause_map()")
    }
    va_broad <- build_broad_matrix(df, age_group)
  } else {
    # Step 3 (else-branch): rules 2 + 4
    if (!is.null(emitter)) {
      ndjson_emit(emitter,
                  type    = "progress",
                  phase   = "cause-mapping",
                  message = "Mapping specific causes to broad categories")
    }
    # Rule 2: convert Undetermined -> other before cause_map()
    df_fixed <- fix_causes_for_vacalibration(df)
    # Rule 4: dummy-row workaround applied inside safe_cause_map
    va_broad <- safe_cause_map(df = df_fixed, age_group = age_group)
  }

  # Step 4: display-name map and cause ordering — use ORIGINAL df, NOT df_fixed
  # (preserves user-typed names, mirrors reference vacalibration.R lines 84-86 / 124-126)
  display_names <- build_cause_display_map(df, va_broad)
  cause_order   <- build_cause_order(va_broad)

  # Step 5: emit summary — broad-cause column names only (fixed allowlist, JOB-07)
  if (!is.null(emitter)) {
    ndjson_emit(emitter,
                type    = "progress",
                phase   = "cause-mapping",
                message = paste0("Mapped to broad causes: ",
                                 paste(colnames(va_broad), collapse = ", ")))
  }

  list(
    broad_matrix  = va_broad,
    display_names = display_names,
    cause_order   = cause_order
  )
}
