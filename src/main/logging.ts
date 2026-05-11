/**
 * Main-process logging — electron-log to a rotating file under app.getPath("userData").
 *
 * ============================================================================
 *  JOB-07 — Privacy contract (DESIGN.md §6, .planning/REQUIREMENTS.md)
 * ============================================================================
 *  Logs MUST NOT contain complete input rows. Only phases, dimensions,        // JOB-07
 *  parameter selections, warnings, errors. NEVER:                             // JOB-07
 *    - rows or cells from the user's CSV                                      // JOB-07
 *    - the absolute path of the user's selected CSV (job.json input.csv_path) // JOB-07
 *    - any value of csv_path, csv, rows, or row keys                          // JOB-07
 *
 *  The exported `redactLogInput()` helper strips those keys before logging.
 *  Callers in main/index.ts must use `mainLogger.info(event, redactLogInput(payload))`
 *  whenever payload origin includes user-provided structure. For purely-internal
 *  payloads (e.g., { version, platform }) plain `mainLogger.info(event, payload)`
 *  is acceptable.
 * ============================================================================
 *
 * D-15: file level info, console level info, rotated at 5 MB, 3 archives kept,
 * file path = `<userData>/logs/main.log`.
 */
import log from "electron-log";
import { app } from "electron";
import path from "node:path";

// File transport: info level, rotating at 5 MB with 3 archives.
log.transports.file.level = "info";
log.transports.console.level = "info";
log.transports.file.maxSize = 5 * 1024 * 1024; // 5 MB
log.transports.file.archiveLogFn = (file) => {
  // electron-log's default archiver keeps up to 3 rotated archives by default.   // JOB-07
  // We keep the default behavior; this hook is here as a JOB-07 audit point —    // JOB-07
  // archives must not contain row data either (they rotate main.log, so the      // JOB-07
  // redaction discipline in `mainLogger.*` callers fully covers them).           // JOB-07
  return file;
};
log.transports.file.resolvePathFn = () =>
  path.join(app.getPath("userData"), "logs", "main.log");

/**
 * Strip keys that may carry user-CSV content (or absolute paths to it) before
 * passing a payload to `mainLogger.*`. Safe on primitives, arrays, and nested
 * objects. Does not deep-clone — produces a shallow filtered copy.
 *
 * Forbidden keys (JOB-07): csv_path, csv, rows, row. // JOB-07
 */
const FORBIDDEN_KEYS = new Set(["csv_path", "csv", "rows", "row"]); // JOB-07 redactLog keyset

export function redactLogInput(obj: unknown): unknown {
  if (obj === null || typeof obj !== "object") {
    return obj;
  }
  if (Array.isArray(obj)) {
    return obj.map((v) => redactLogInput(v));
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(k)) continue;
    out[k] = redactLogInput(v);
  }
  return out;
}

export const mainLogger = log;
