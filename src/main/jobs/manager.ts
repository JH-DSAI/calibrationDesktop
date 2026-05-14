/**
 * Job manager — orchestrates createJob → spawn → ndjson events → exit →
 * cancel → readResult. Registered as the renderer-facing IPC surface
 * (job:start / job:cancel / job:result) via `registerJobIpc()`.
 *
 * Threat-model anchors:
 *   - T-03-01 — UUID v4 jobIds; spawn (no shell) is in spawn.ts.
 *   - T-03-02 / JOB-07 — mainLogger calls in this file MUST NEVER include   // JOB-07
 *     `csv_path` or any user-CSV content. The acceptance-criteria grep gate  // JOB-07
 *     enforces this (`grep -E 'mainLogger\.(info|warn|error).*csv_path'` must // JOB-07
 *     return 0). Per-job log payloads include only:                          // JOB-07
 *       { jobId, algorithm, age_group, country, missmat_type,                // JOB-07
 *         nMCMC, nBurn, nThin, phase, type, code, signal, status }           // JOB-07
 *   - T-03-04 — csvSourcePath is validated (statSync isFile) before copy;
 *     destination filename is fixed (`input.csv`) so user input cannot
 *     escape the job dir.
 *   - T-03-05 — cancel logs both SIGTERM-requested and SIGKILL-forceful
 *     entries; final status flips on the child's `exit` event.
 *   - T-04-03-* — per-algo CSV copy preserves T-03-04 input-validation
 *     invariants per (algo, path) entry; loop ordering is alphabetical so
 *     the on-disk job.json matches 04-01's normalized algorithm vector ordering.
 */
import { ipcMain, BrowserWindow, type WebContents } from "electron";
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { WorkerChild } from "./spawn";

import { mainLogger } from "../logging";
import { IPC } from "@shared/ipc-channels";
import type {
  Algorithm,
  JobJson,
  JobStatus,
  NdjsonEvent,
} from "@shared/contracts";

import {
  ensureJobDir,
  inputCsvPath,
  inputCsvPathForAlgo,
  jobDir as resolveJobDir,
  jobJsonPath,
} from "./paths";
import { resolveRscriptPath } from "./rscript";
import { spawnWorker, killWorker } from "./spawn";
import { readResult } from "./result-reader";

// UUID v4 shape — used both as jobId issuance check (T-03-01) and as the
// caller-supplied jobId validation guard.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// WR-13 — hard size cap enforced in main, matching the renderer's
// MAX_PREFLIGHT_BYTES (csv-preflight.ts). The renderer cap only applies to
// drag-drop (File API); Browse-selected paths bypass the renderer-side
// check entirely and would otherwise let a 10 GB file be fs.copyFile'd into
// the job dir, blocking the IPC roundtrip for tens of seconds with no UX
// feedback. Kept in sync with the renderer constant by convention.
const MAX_CSV_BYTES = 50 * 1024 * 1024;

/**
 * WR-04 (Phase 3) — csvSourcePath input validation for `job:start`.
 *
 * Defense-in-depth shape check on the renderer-supplied CSV path. The
 * legitimate sources at the renderer trust boundary are:
 *   (a) `shell:resolve-sample-path` — main returns process.resourcesPath/
 *       samples/sample_<algo>_neonate.csv (project-static).
 *   (b) `shell:show-open-dialog` — main returns an OS-blessed absolute path
 *       that the user explicitly selected.
 *
 * Both produce non-empty absolute string paths. This guard rejects:
 *   - non-string inputs (number, object, null, undefined)
 *   - the empty string
 *   - relative paths (path.isAbsolute === false)
 *
 * It deliberately does NOT enforce a directory prefix: the showOpenDialog
 * path is by design unconstrained ("any file the user wants to calibrate")
 * and constraining it would break the documented Browse flow. CSP +
 * sandbox: true + contextIsolation make a renderer-side forged path
 * unreachable in practice; this is hardening for a future regression in
 * those layers.
 *
 * JOB-07 safe: returns null on rejection. The caller logs a reason without
 * the raw value (which could be user-CSV-derived in a regressed renderer).
 */
function validateCsvSourcePath(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  if (raw.length === 0) return null;
  if (!path.isAbsolute(raw)) return null;
  return raw;
}

/** Allowlist of valid algorithm keys for the ensemble CSV source map. */
const VALID_ALGO_KEYS: ReadonlySet<string> = new Set(["eava", "insilicova", "interva"]);

/**
 * Validate the unified csvSourcePaths argument accepted by the IPC handler.
 * Dispatches to the existing string check for single mode, or validates the
 * record shape for ensemble mode (T-04-03-01).
 *
 * JOB-07 safe: returns ok/reason without logging any path values.
 */
function validateCsvSources(
  raw: unknown,
): { ok: true; value: string | Record<Algorithm, string> } | { ok: false; reason: string } {
  if (typeof raw === "string") {
    const valid = validateCsvSourcePath(raw);
    if (valid === null) {
      return { ok: false, reason: "csvSourcePaths must be a non-empty absolute path string" };
    }
    return { ok: true, value: valid };
  }
  if (raw !== null && typeof raw === "object" && !Array.isArray(raw)) {
    const rec = raw as Record<string, unknown>;
    const keys = Object.keys(rec);
    if (keys.length === 0) {
      return { ok: false, reason: "csvSourcePaths record must have at least one entry" };
    }
    for (const key of keys) {
      if (!VALID_ALGO_KEYS.has(key)) {
        return { ok: false, reason: "Unknown algorithm key in csvSourcePaths." };
      }
      if (validateCsvSourcePath(rec[key]) === null) {
        return { ok: false, reason: `csvSourcePaths[${key}] must be a non-empty absolute path string` };
      }
    }
    return { ok: true, value: rec as Record<Algorithm, string> };
  }
  return { ok: false, reason: "csvSourcePaths must be a string or a record of algorithm -> path" };
}

interface JobEntry {
  status: JobStatus;
  child: WorkerChild | null;
  webContents: WebContents | null;
  /** True once we've seen a `done` or `error` event from the worker. */
  sawTerminalEvent: boolean;
}

const jobs = new Map<string, JobEntry>();

/**
 * Allocate a new job: validate the CSV source(s), copy into the job dir,
 * rewrite jobJson.input.csv_path + jobJson.output_dir, write job.json, and  // JOB-07
 * record an in-memory entry. Does NOT spawn the worker (startJob does).
 *
 * In single mode: copies one CSV to <jobDir>/input.csv (Phase 2 contract, byte-identical).
 * In ensemble mode: copies N CSVs to <jobDir>/input_<algo>.csv (D-14); rewrites
 *   jobJson.input.csv_path as a Record<Algorithm, string> keyed by algo (D-12).
 *
 * Throws on validation failure — IPC handler translates to {ok:false,error}.
 */
async function createJob(
  jobJson: JobJson,
  csvSourcePaths: string | Record<Algorithm, string>,
  webContents: WebContents | null,
): Promise<{ jobId: string; jobDir: string }> {
  if (typeof csvSourcePaths === "string") {
    // -----------------------------------------------------------------------
    // SINGLE mode (Phase 2 path — byte-identical behavior)
    // -----------------------------------------------------------------------
    // T-03-01 — generate jobId server-side; renderer never provides it.
    const jobId = randomUUID();
    if (!UUID_RE.test(jobId)) {
      throw new Error(`Generated jobId failed UUID validation: ${jobId}`);
    }

    const jobDir = resolveJobDir(jobId);
    ensureJobDir(jobId);

    // T-03-04 — verify the source CSV is a real, readable file before copy.
    // WR-13: also enforce the 50 MB size cap. The renderer-side preflight only
    // covers drag-drop; Browse-selected files would otherwise bypass the limit.
    try {
      const st = await fs.stat(csvSourcePaths);
      if (!st.isFile()) {
        throw new Error("CSV path is not a file");
      }
      if (st.size > MAX_CSV_BYTES) {
        throw new Error("File exceeds the 50 MB preflight limit.");
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      // Surface the basename only — not the absolute path (JOB-07).
      throw new Error(`CSV file not found or not readable: ${msg}`);
    }

    await fs.copyFile(csvSourcePaths, inputCsvPath(jobId));

    // Rewrite the job-json shape to point at the in-job CSV copy.
    const normalized: JobJson = {
      ...jobJson,
      input: {
        ...jobJson.input,
        csv_path: inputCsvPath(jobId), // JOB-07: in-job path, never logged
      },
      output_dir: jobDir,
    };

    await fs.writeFile(
      jobJsonPath(jobId),
      JSON.stringify(normalized, null, 2),
      "utf8",
    );

    // JOB-07 — log only non-PII params. NEVER include csv_path / rows.
    mainLogger.info("job-created", {
      jobId,
      algorithm: jobJson.params.algorithm,
      age_group: jobJson.params.age_group,
      country: jobJson.params.country,
      missmat_type: jobJson.params.missmat_type,
      nMCMC: jobJson.params.nMCMC,
      nBurn: jobJson.params.nBurn,
      nThin: jobJson.params.nThin,
    });

    jobs.set(jobId, {
      status: "pending",
      child: null,
      webContents,
      sawTerminalEvent: false,
    });

    return { jobId, jobDir };

  } else {
    // -----------------------------------------------------------------------
    // ENSEMBLE mode (Phase 4 — D-14 multi-CSV copy)
    // -----------------------------------------------------------------------

    // createJob requires pre-validated csvSourcePaths (the IPC handler calls
    // validateCsvSources() before reaching here — T-04-03-01 is already done).
    // We trust the shape is a non-empty Record<Algorithm, string> at this point.
    // The only remaining preflight unique to createJob is the per-file 50 MB cap.
    const keys = Object.keys(csvSourcePaths);

    // T-04-03-03 — per-file 50 MB cap (defense-in-depth; D-14 copies each file).
    for (const key of keys) {
      const sourcePath: string | undefined = (csvSourcePaths as Record<string, string>)[key];
      if (sourcePath === undefined) {
        throw new Error(`CSV path for ${key} is missing`);
      }
      try {
        const st = await fs.stat(sourcePath);
        if (!st.isFile()) {
          throw new Error(`CSV path for ${key} is not a file`);
        }
        if (st.size > MAX_CSV_BYTES) {
          throw new Error("File exceeds the 50 MB preflight limit.");
        }
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        // Surface basename only (JOB-07); key is safe (algorithm name).
        const base = sourcePath ? path.basename(sourcePath) : key;
        throw new Error(`CSV file not found or not readable: ${base} (${msg})`);
      }
    }

    // All preflights passed — allocate job dir.
    const jobId = randomUUID();
    if (!UUID_RE.test(jobId)) {
      throw new Error(`Generated jobId failed UUID validation: ${jobId}`);
    }
    const jobDir = resolveJobDir(jobId);
    ensureJobDir(jobId);

    // Copy each CSV in alphabetical key order so the on-disk artifacts match
    // 04-01's normalized algorithm ordering (D-14).
    const sortedAlgos = (Object.keys(csvSourcePaths).sort()) as Algorithm[];
    for (const algo of sortedAlgos) {
      const sourcePath = (csvSourcePaths as Record<Algorithm, string>)[algo];
      await fs.copyFile(sourcePath, inputCsvPathForAlgo(jobId, algo));
    }

    // Rewrite jobJson: csv_path as a record of algo -> in-job path (D-12).
    const csvPathRecord: Partial<Record<Algorithm, string>> = {};
    for (const algo of sortedAlgos) {
      csvPathRecord[algo] = inputCsvPathForAlgo(jobId, algo);
    }

    const normalized: JobJson = {
      ...jobJson,
      input: {
        ...jobJson.input,
        csv_path: csvPathRecord, // JOB-07: in-job paths, never logged
      },
      params: {
        ...jobJson.params,
        algorithm: sortedAlgos,
      },
      output_dir: jobDir,
    };

    await fs.writeFile(
      jobJsonPath(jobId),
      JSON.stringify(normalized, null, 2),
      "utf8",
    );

    // T-04-03-02 / JOB-07 — log only non-PII params + mode discriminator.
    // NEVER include csv_path values or any user-CSV content.
    mainLogger.info("job-created", {
      jobId,
      algorithm: sortedAlgos,
      age_group: jobJson.params.age_group,
      country: jobJson.params.country,
      missmat_type: jobJson.params.missmat_type,
      nMCMC: jobJson.params.nMCMC,
      nBurn: jobJson.params.nBurn,
      nThin: jobJson.params.nThin,
      mode: "ensemble",
    });

    jobs.set(jobId, {
      status: "pending",
      child: null,
      webContents,
      sawTerminalEvent: false,
    });

    return { jobId, jobDir };
  }
}

/**
 * Resolve Rscript, spawn the worker, wire ndjson → renderer, watch for exit.
 * Errors are logged + propagated back to the caller as {ok:false,error}.
 */
function startJob(
  jobId: string,
): { ok: true } | { ok: false; error: string } {
  const entry = jobs.get(jobId);
  if (!entry) return { ok: false, error: `Unknown jobId: ${jobId}` };

  let rscriptPath: string;
  try {
    rscriptPath = resolveRscriptPath();
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    mainLogger.error("rscript-missing", { jobId, message: msg });
    entry.status = "failed";
    return { ok: false, error: msg };
  }

  let child: WorkerChild;
  try {
    child = spawnWorker({
      jobId,
      jobDir: resolveJobDir(jobId),
      rscriptPath,
      onEvent: (event: NdjsonEvent) => {
        if (event.type === "done" || event.type === "error") {
          entry.sawTerminalEvent = true;
        }
        // Forward to renderer scoped by jobId so the renderer can ignore
        // stale events from a previous run after a Cancel-then-restart.
        // JOB-07: do not log event.message — may quote a CSV value.
        mainLogger.info("job-event", {
          jobId,
          type: event.type,
          phase: (event as { phase?: string }).phase,
        });
        if (entry.webContents && !entry.webContents.isDestroyed()) {
          entry.webContents.send(IPC.jobProgress, { jobId, event });
        }
      },
      onExit: (code, signal, stderrTail) => {
        const status: JobStatus =
          code === 0
            ? "done"
            : signal === "SIGTERM" || signal === "SIGKILL"
              ? "cancelled"
              : "failed";
        entry.status = status;
        mainLogger.info("job-exit", { jobId, code, signal, status });

        // If the worker did not emit a terminal ndjson event (e.g., R panic
        // before any event reached stdout), synthesize one so the renderer
        // can leave the "running" state.
        if (!entry.sawTerminalEvent && entry.webContents && !entry.webContents.isDestroyed()) {
          const synthetic: NdjsonEvent =
            code === 0
              ? {
                  type: "done",
                  phase: "done",
                  message: "Calibration complete",
                  timestamp: new Date().toISOString(),
                }
              : {
                  type: "error",
                  phase: "done",
                  message:
                    signal !== null
                      ? `Process terminated by signal ${signal}`
                      : `Process exited with code ${code}${stderrTail.length > 0 ? " — " + stderrTail.slice(-512) : ""}`,
                  timestamp: new Date().toISOString(),
                };
          entry.webContents.send(IPC.jobProgress, { jobId, event: synthetic });
        }

        // Phase 5 D-19 — push history:refetch to the renderer so the History
        // view auto-refreshes on terminal state transitions (done/cancelled/failed).
        // Guarded by isDestroyed() to avoid IPC on a closed window.
        if (
          (status === "done" || status === "cancelled" || status === "failed") &&
          entry.webContents &&
          !entry.webContents.isDestroyed()
        ) {
          entry.webContents.send(IPC.historyRefetch, { jobId });
        }
      },
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    mainLogger.error("worker-spawn-failed", { jobId, message: msg });
    entry.status = "failed";
    return { ok: false, error: msg };
  }

  entry.child = child;
  entry.status = "running";
  mainLogger.info("job-started", { jobId });
  return { ok: true };
}

/**
 * Cancel a running job. SIGTERM → 3 s grace → SIGKILL. Status flips to
 * "cancelled" on the child's exit event (handled by onExit above).
 */
async function cancelJob(
  jobId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const entry = jobs.get(jobId);
  if (!entry) return { ok: false, error: `Unknown jobId: ${jobId}` };
  if (entry.child === null) {
    return { ok: false, error: `No running job with id ${jobId}` };
  }

  mainLogger.info("job-cancel-requested", { jobId, signal: "SIGTERM" });
  // The killWorker promise resolves when 'exit' fires. If grace expires
  // before then, SIGKILL is sent (logged here defensively).
  const escalateLog = setTimeout(() => {
    mainLogger.info("job-cancel-escalated", {
      jobId,
      signal: "SIGKILL",
      forceful: true,
    });
  }, 3000);

  try {
    await killWorker(entry.child, { graceMs: 3000 });
  } finally {
    clearTimeout(escalateLog);
  }

  // Phase 5 D-02a — write cancelled.marker BEFORE the job-cancelled log line.
  // The marker is an empty sidecar file used by history.ts to unambiguously
  // classify this job as "cancelled" (vs "failed") on next list scan.
  // T-05-01-06: marker write failure is caught + logged but does NOT fail the
  // cancel — the SIGTERM/SIGKILL already succeeded; the marker is auxiliary.
  try {
    await fs.writeFile(
      path.join(resolveJobDir(jobId), "cancelled.marker"),
      "",
      "utf8",
    );
  } catch (markerErr: unknown) {
    const markerMsg =
      markerErr instanceof Error ? markerErr.message : String(markerErr);
    mainLogger.warn("cancelled-marker-write-failed", { jobId, reason: markerMsg });
  }

  mainLogger.info("job-cancelled", { jobId });
  return { ok: true };
}

async function getResult(
  jobId: string,
): Promise<
  | { ok: true; result: import("@shared/contracts").ResultJson; files: import("@shared/contracts").ResultFileMeta[] }
  | { ok: false; error: string }
> {
  if (!UUID_RE.test(jobId)) {
    return { ok: false, error: `Invalid jobId: ${jobId}` };
  }
  return readResult(resolveJobDir(jobId));
}

/**
 * Wire ipcMain.handle for jobStart / jobCancel / jobResult. Call from
 * src/main/index.ts after the BrowserWindow is created.
 */
export function registerJobIpc(): void {
  ipcMain.handle(
    IPC.jobStart,
    async (
      e,
      args: { jobJson: JobJson; csvSourcePaths: string | Record<Algorithm, string> },
    ): Promise<
      | { ok: true; jobId: string; jobDir: string }
      | { ok: false; error: string }
    > => {
      // WR-04 — reject invalid csvSourcePaths inputs BEFORE createJob() runs.
      // The unified field replaces the Phase 2 `csvSourcePath` (singular) arg.
      // Legitimate renderer-side producers always emit non-empty absolute paths.
      // JOB-07: log only the reason, not the raw value.
      const validation = validateCsvSources(args?.csvSourcePaths);
      if (!validation.ok) {
        mainLogger.warn("job-start-rejected", { reason: validation.reason });
        return {
          ok: false,
          error: "CSV source path is required and must be an absolute path.",
        };
      }
      try {
        const { jobId, jobDir } = await createJob(
          args.jobJson,
          validation.value,
          e.sender,
        );
        const started = startJob(jobId);
        if (!started.ok) {
          return { ok: false, error: started.error };
        }
        return { ok: true, jobId, jobDir };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        mainLogger.error("job-start-failed", { message: msg });
        return { ok: false, error: msg };
      }
    },
  );

  ipcMain.handle(IPC.jobCancel, async (_e, args: { jobId: string }) =>
    cancelJob(args.jobId),
  );

  ipcMain.handle(IPC.jobResult, async (_e, args: { jobId: string }) =>
    getResult(args.jobId),
  );
}

/**
 * Phase 5 plan 05-01 — return the jobId of the currently-running job, or
 * null if no job is in flight. Imported by history.ts for the deleteJob()
 * running guard (D-14). At most one job can be in "running" state in v1
 * (single-run UI model); this performs a defensive scan over the Map.
 */
export function getRunningJobId(): string | null {
  for (const [id, entry] of jobs) {
    if (entry.status === "running") return id;
  }
  return null;
}

// Internal exports for unit-test use (not part of the IPC surface).
export const _internal = {
  jobs,
  UUID_RE,
  BrowserWindow,
  createJob,
  validateCsvSources,
};
