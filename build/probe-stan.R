# build/probe-stan.R
# Plan 03-01 — PKG-03 startup Stan-models probe (D-13).
#
# Tiny R one-liner that takes two .rds paths as command-line args and verifies
# each can be deserialised with base R's readRDS(). On success writes "OK" to
# stdout and exits 0; on any failure writes "FAILED: <message>" and exits 1.
#
# We deliberately do NOT library(rstan) here — readRDS succeeds on a well-formed
# serialised file even if rstan is not loaded (the resulting object's class
# attributes are unresolved but the file integrity check is what PKG-03 needs).
# A truncated or corrupt .rds will throw, which is the failure mode we surface.
args <- commandArgs(trailingOnly = TRUE)
tryCatch({
  for (p in args) {
    if (!file.exists(p)) {
      stop(paste0("file not found: ", p))
    }
    invisible(readRDS(p))
  }
  cat("OK\n")
  quit(status = 0)
}, error = function(e) {
  msg <- gsub("[\r\n]+", " ", conditionMessage(e))
  cat(paste0("FAILED: ", msg, "\n"))
  quit(status = 1)
})
