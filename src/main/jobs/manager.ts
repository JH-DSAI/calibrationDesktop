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
 */
import { ipcMain, BrowserWindow, type WebContents } from "electron";
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { WorkerChild } from "./spawn";

import { mainLogger } from "../logging";
import { IPC } from "@shared/ipc-channels";
import type {
  JobJson,
  JobStatus,
  NdjsonEvent,
} from "@shared/contracts";

import {
  ensureJobDir,
  inputCsvPath,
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

interface JobEntry {
  status: JobStatus;
  child: WorkerChild | null;
  webContents: WebContents | null;
  /** True once we've seen a `done` or `error` event from the worker. */
  sawTerminalEvent: boolean;
}

const jobs = new Map<string, JobEntry>();

/**
 * Allocate a new job: validate the CSV source, copy it into the job dir,
 * rewrite jobJson.input.csv_path + jobJson.output_dir, write job.json, and  // JOB-07
 * record an in-memory entry. Does NOT spawn the worker (startJob does).
 *
 * Throws on validation failure — IPC handler translates to {ok:false,error}.
 */
async function createJob(
  jobJson: JobJson,
  csvSourcePath: string,
  webContents: WebContents | null,
): Promise<{ jobId: string; jobDir: string }> {
  // T-03-01 — generate jobId server-side; renderer never provides it.
  const jobId = randomUUID();
  if (!UUID_RE.test(jobId)) {
    // This should never trip — crypto.randomUUID is v4.
    throw new Error(`Generated jobId failed UUID validation: ${jobId}`);
  }

  const jobDir = resolveJobDir(jobId);
  ensureJobDir(jobId);

  // T-03-04 — verify the source CSV is a real, readable file before copy.
  // WR-13: also enforce the 50 MB size cap. The renderer-side preflight only
  // covers drag-drop; Browse-selected files would otherwise bypass the limit.
  try {
    const st = await fs.stat(csvSourcePath);
    if (!st.isFile()) {
      throw new Error("CSV path is not a file");
    }
    if (st.size > MAX_CSV_BYTES) {
      // Frozen English message — matches the renderer preflight wording style.
      throw new Error("File exceeds the 50 MB preflight limit.");
    }
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    // Surface the basename only — not the absolute path (JOB-07).
    // Note: we do NOT log csv_path to mainLogger here — we surface the user-  // JOB-07
    // facing message in the thrown error string only.
    throw new Error(`CSV file not found or not readable: ${msg}`);
  }

  await fs.copyFile(csvSourcePath, inputCsvPath(jobId));

  // Rewrite the job-json shape to point at the in-job CSV copy and write
  // the canonical job.json. The worker (Phase 1) re-reads csv_path from   // JOB-07
  // this file — never from any other source.
  const normalized: JobJson = {
    ...jobJson,
    input: {
      ...jobJson.input,
      csv_path: inputCsvPath(jobId), // JOB-07: this is the in-job CSV copy, never logged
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
      args: { jobJson: JobJson; csvSourcePath: string },
    ): Promise<
      | { ok: true; jobId: string; jobDir: string }
      | { ok: false; error: string }
    > => {
      // WR-04 — reject non-string / empty / relative csvSourcePath inputs
      // BEFORE createJob() runs. The legitimate renderer-side producers
      // (shell:resolve-sample-path, shell:show-open-dialog) always emit
      // non-empty absolute strings. JOB-07: log only the reason, not the
      // raw value (which could be user-CSV-derived in a regressed renderer).
      const csvSourcePath = validateCsvSourcePath(args?.csvSourcePath);
      if (csvSourcePath === null) {
        mainLogger.warn("job-start-rejected", {
          reason: "csvSourcePath must be a non-empty absolute path string",
        });
        return {
          ok: false,
          error: "CSV source path is required and must be an absolute path.",
        };
      }
      try {
        const { jobId, jobDir } = await createJob(
          args.jobJson,
          csvSourcePath,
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

// Internal exports for unit-test use (not part of the IPC surface).
export const _internal = {
  jobs,
  UUID_RE,
  BrowserWindow,
};
