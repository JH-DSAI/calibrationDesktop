/**
 * Job history scanner and IPC handlers (Phase 5 plan 05-01).
 *
 * Provides filesystem-based discovery of past calibration runs accumulated
 * under `<userData>/jobs/<jobId>/`. Each subdirectory is projected into a
 * typed `JobHistoryEntry` by reading job.json + filesystem stats — no
 * separate index file (D-01).
 *
 * Threat-model anchors:
 *   - T-05-01-01 — UUIDv4 regex validation on all caller-supplied jobIds
 *     before resolving any filesystem path.
 *   - T-05-01-02 — reopenJob reads log.ndjson through createNdjsonParser()
 *     which has the T-03-03 1 MB per-line flood defense.
 *   - T-05-01-03 — openJobFolder uses jobDir(jobId) after UUID validation;
 *     no raw renderer-supplied path enters shell.openPath.
 *   - T-05-01-04 / JOB-07 — mainLogger calls MUST NEVER include csv_path,
 *     event.message, or job.json contents. Log only { jobId, destination,
 *     mode } shapes.
 *   - T-05-01-07 — listJobs() filters by UUIDv4 regex; non-matching dirs
 *     are skipped silently.
 *
 * Status derivation order (D-02):
 *   (a) liveJobId match → "running"
 *   (b) cancelled.marker exists → "cancelled"
 *   (c) result.json exists AND parses → "done"
 *   (d) log.ndjson tail event {"type":"error",...} → "failed"
 *   (e) orphan (none of the above) → "failed"
 */
import { ipcMain, shell } from "electron";
import fs from "node:fs/promises";
import path from "node:path";

import { mainLogger } from "../logging";
import { IPC } from "@shared/ipc-channels";
import { FROZEN_STRINGS } from "@shared/frozen-strings";
import type {
  Algorithm,
  JobHistoryEntry,
  JobJson,
  JobStatus,
  ReopenResult,
} from "@shared/contracts";

import {
  jobDir,
  jobJsonPath,
  jobsRoot,
  logNdjsonPath,
  resultJsonPath,
} from "./paths";
import { readResult } from "./result-reader";
import { createNdjsonParser } from "./ndjson";
import { getRunningJobId } from "./manager";

// ---------------------------------------------------------------------------
// UUIDv4 validation (T-05-01-01)
// ---------------------------------------------------------------------------

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function isValidUuid(id: unknown): id is string {
  return typeof id === "string" && UUID_RE.test(id);
}

// ---------------------------------------------------------------------------
// listJobs
// ---------------------------------------------------------------------------

/**
 * Enumerate all job directories under `<userData>/jobs/` and return a typed
 * `JobHistoryEntry[]` sorted by `createdAt desc` (newest first, D-06).
 *
 * JOB-07 safety: never reads or logs CSV content; reads only job.json
 * (parameter metadata) and filesystem stat values.
 *
 * @param opts.liveJobId  The jobId currently running (from the in-memory job
 *   map), or null/undefined if no job is in flight. Entries matching this id
 *   are classified as "running" regardless of on-disk signals (D-02 priority a).
 */
export async function listJobs(opts: {
  liveJobId?: string | null;
}): Promise<JobHistoryEntry[]> {
  const root = jobsRoot();

  let entries: string[];
  try {
    const dirents = await fs.readdir(root, { withFileTypes: true });
    entries = dirents
      .filter((d) => d.isDirectory() && UUID_RE.test(d.name))
      .map((d) => d.name);
  } catch {
    // jobsRoot() may not exist on first launch — return empty list.
    return [];
  }

  const results: JobHistoryEntry[] = [];

  for (const jobId of entries) {
    // -----------------------------------------------------------------------
    // job.json is REQUIRED — skip the directory if missing or malformed.
    // -----------------------------------------------------------------------
    let jobJson: JobJson;
    try {
      const raw = await fs.readFile(jobJsonPath(jobId), "utf8");
      jobJson = JSON.parse(raw) as JobJson;
    } catch {
      // Skip — corrupt or missing job.json
      continue;
    }

    const jDir = jobDir(jobId);

    // -----------------------------------------------------------------------
    // Parallel stat calls for classification signals
    // -----------------------------------------------------------------------
    const [dirStat, cancelledMarkerResult, resultAccessResult, logStatResult] =
      await Promise.allSettled([
        fs.stat(jDir),
        fs.access(path.join(jDir, "cancelled.marker")),
        fs.access(resultJsonPath(jobId)),
        fs.stat(logNdjsonPath(jobId)),
      ]);

    const dirStatOk =
      dirStat.status === "fulfilled" ? dirStat.value : null;
    const cancelledExists = cancelledMarkerResult.status === "fulfilled";
    const resultExists = resultAccessResult.status === "fulfilled";
    const logStat =
      logStatResult.status === "fulfilled" ? logStatResult.value : null;

    // -----------------------------------------------------------------------
    // createdAt — prefer birthtimeMs > 0 (D-20)
    // -----------------------------------------------------------------------
    let createdAt: string;
    if (dirStatOk !== null) {
      const btime = dirStatOk.birthtimeMs;
      createdAt =
        btime > 0
          ? new Date(btime).toISOString()
          : new Date(dirStatOk.mtimeMs).toISOString();
    } else {
      createdAt = new Date().toISOString(); // defensive fallback
    }

    // -----------------------------------------------------------------------
    // Status derivation (D-02)
    // -----------------------------------------------------------------------
    let status: JobStatus;

    if (opts.liveJobId != null && jobId === opts.liveJobId) {
      // (a) running
      status = "running";
    } else if (cancelledExists) {
      // (b) cancelled.marker present
      status = "cancelled";
    } else if (resultExists) {
      // (c) result.json accessible — verify it parses
      try {
        const rRaw = await fs.readFile(resultJsonPath(jobId), "utf8");
        JSON.parse(rRaw);
        status = "done";
      } catch {
        // Unparseable result.json → treated as failed
        status = "failed";
      }
    } else if (logStat !== null) {
      // (d) check log.ndjson tail event
      status = await classifyByLogTail(logNdjsonPath(jobId));
    } else {
      // (e) orphan
      status = "failed";
    }

    // -----------------------------------------------------------------------
    // finishedAt
    // -----------------------------------------------------------------------
    let finishedAt: string | null = null;
    if (status === "done" && resultExists) {
      try {
        const rStat = await fs.stat(resultJsonPath(jobId));
        finishedAt = rStat.mtime.toISOString();
      } catch {
        finishedAt = null;
      }
    } else if (status === "cancelled") {
      try {
        const mStat = await fs.stat(path.join(jDir, "cancelled.marker"));
        finishedAt = mStat.mtime.toISOString();
      } catch {
        finishedAt = null;
      }
    } else if (status === "failed" && logStat !== null) {
      finishedAt = logStat.mtime.toISOString();
    }

    // -----------------------------------------------------------------------
    // Mode + algorithms (D-03 / D-21 normalization)
    // -----------------------------------------------------------------------
    const rawAlgo = jobJson.params.algorithm;
    let algorithms: Algorithm[];
    let mode: "single" | "ensemble";
    if (Array.isArray(rawAlgo)) {
      algorithms = ([...rawAlgo] as Algorithm[]).sort();
      mode = "ensemble";
    } else {
      algorithms = [rawAlgo as Algorithm];
      mode = "single";
    }

    // -----------------------------------------------------------------------
    // sizeBytes — sum of file sizes in the job dir (single-level, D-21)
    // -----------------------------------------------------------------------
    let sizeBytes = 0;
    try {
      const fileDirents = await fs.readdir(jDir, { withFileTypes: true });
      await Promise.all(
        fileDirents
          .filter((d) => d.isFile())
          .map(async (d) => {
            try {
              const fStat = await fs.stat(path.join(jDir, d.name));
              sizeBytes += fStat.size;
            } catch {
              // Skip unreadable file
            }
          }),
      );
    } catch {
      sizeBytes = 0;
    }

    results.push({
      jobId,
      jobDir: jDir,
      status,
      createdAt,
      finishedAt,
      mode,
      algorithms,
      ageGroup: jobJson.params.age_group,
      country: jobJson.params.country,
      sizeBytes,
    });
  }

  // Newest first (D-06)
  results.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return results;
}

/**
 * Read the tail of log.ndjson to determine terminal status.
 * Returns "failed" by default (orphan path, D-02e).
 * JOB-07: only inspects event.type — never logs event.message.
 */
async function classifyByLogTail(logPath: string): Promise<JobStatus> {
  try {
    const raw = await fs.readFile(logPath, "utf8");
    const parser = createNdjsonParser();
    const events = parser.feed(raw);
    parser.end();
    // Find the last terminal event. A "done" event without a result.json
    // (this function is only called when resultExists is false) indicates
    // a job that wrote a done event but never produced result.json — treat
    // it as failed rather than returning "done" without a result (WR-01).
    for (let i = events.length - 1; i >= 0; i--) {
      const ev = events[i];
      if (ev !== undefined && ev.type === "error") return "failed";
      if (ev !== undefined && ev.type === "done") return "failed";
    }
  } catch {
    // Can't read log → treat as orphan
  }
  return "failed";
}

// ---------------------------------------------------------------------------
// reopenJob
// ---------------------------------------------------------------------------

/**
 * Load the artifacts for a past job so the renderer can navigate to the
 * appropriate view (D-10 status-aware navigation).
 *
 * JOB-07: logs only { jobId, destination } — never event.message or csv_path.
 */
export async function reopenJob(jobId: string): Promise<ReopenResult> {
  if (!isValidUuid(jobId)) {
    return {
      ok: false,
      error: FROZEN_STRINGS.history_reopen_failed,
    };
  }

  const jDir = jobDir(jobId);

  // (1) Try result.json → destination: "results"
  const resultRead = await readResult(jDir);
  if (resultRead.ok) {
    mainLogger.info("history-reopen", { jobId, destination: "results" });
    return {
      ok: true,
      destination: "results",
      jobId,
      jobDir: jDir,
      result: resultRead.result,
      files: resultRead.files,
    };
  }

  // (2) Try cancelled.marker or log.ndjson → destination: "progress"
  const cancelledMarkerPath = path.join(jDir, "cancelled.marker");
  let cancelledExists = false;
  try {
    await fs.access(cancelledMarkerPath);
    cancelledExists = true;
  } catch {
    cancelledExists = false;
  }

  const logPath = logNdjsonPath(jobId);
  let logExists = false;
  try {
    await fs.access(logPath);
    logExists = true;
  } catch {
    logExists = false;
  }

  if (cancelledExists || logExists) {
    // Read log.ndjson events
    const allEvents = await (async () => {
      if (!logExists) return [];
      try {
        const raw = await fs.readFile(logPath, "utf8");
        const parser = createNdjsonParser();
        const evs = parser.feed(raw);
        parser.end();
        return evs;
      } catch {
        return [];
      }
    })();

    const terminalStatus: "cancelled" | "failed" = cancelledExists
      ? "cancelled"
      : "failed";

    // JOB-07: log only jobId + destination, never events content
    mainLogger.info("history-reopen", { jobId, destination: "progress" });

    return {
      ok: true,
      destination: "progress",
      jobId,
      jobDir: jDir,
      events: allEvents,
      terminalStatus,
    };
  }

  // (3) Corrupted dir — neither result.json nor any terminal signal
  mainLogger.warn("history-reopen-failed", { jobId });
  return {
    ok: false,
    error: FROZEN_STRINGS.history_reopen_failed,
  };
}

// ---------------------------------------------------------------------------
// deleteJob
// ---------------------------------------------------------------------------

/**
 * Permanently remove the job directory (D-23 — no Recycle Bin).
 *
 * Refuses if the job is currently running (D-14 delete guard). The check uses
 * both the liveJobId arg (from the IPC caller) and getRunningJobId() from the
 * in-memory jobs Map — belt-and-suspenders per plan 05-01.
 *
 * T-05-01-01: UUID validated before fs.rm.
 */
export async function deleteJob(
  jobId: string,
  opts: { liveJobId?: string | null },
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isValidUuid(jobId)) {
    return { ok: false, error: FROZEN_STRINGS.history_delete_failed };
  }

  // Running guard (D-14): refuse deletion of a live job.
  if (
    (opts.liveJobId != null && jobId === opts.liveJobId) ||
    getRunningJobId() === jobId
  ) {
    return {
      ok: false,
      error: FROZEN_STRINGS.history_running_cannot_delete,
    };
  }

  try {
    await fs.rm(jobDir(jobId), { recursive: true, force: true });
    mainLogger.info("history-job-deleted", { jobId });
    return { ok: true };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    mainLogger.warn("history-delete-failed", { jobId, reason: msg });
    return { ok: false, error: FROZEN_STRINGS.history_delete_failed };
  }
}

// ---------------------------------------------------------------------------
// openJobFolder
// ---------------------------------------------------------------------------

/**
 * Open the job directory in the OS file manager (D-16 — shell.openPath).
 *
 * T-05-01-03: UUID is validated before constructing the path, so no
 * renderer-supplied arbitrary path enters shell.openPath.
 */
export async function openJobFolder(
  jobId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isValidUuid(jobId)) {
    return { ok: false, error: FROZEN_STRINGS.history_open_folder_failed };
  }

  const result = await shell.openPath(jobDir(jobId));
  if (result === "") {
    return { ok: true };
  }
  mainLogger.warn("history-open-folder-failed", { jobId });
  return { ok: false, error: FROZEN_STRINGS.history_open_folder_failed };
}

// ---------------------------------------------------------------------------
// registerHistoryIpc
// ---------------------------------------------------------------------------

/**
 * Register the four history:* ipcMain.handle channels.
 *
 * Called once from `app.whenReady().then(...)` in src/main/index.ts,
 * immediately after registerJobIpc() (D-17).
 */
export function registerHistoryIpc(): void {
  ipcMain.handle(
    IPC.historyList,
    async (_e, args: { liveJobId?: string | null }) =>
      listJobs(args ?? {}),
  );

  ipcMain.handle(
    IPC.historyReopen,
    async (_e, args: { jobId?: string } | null | undefined) =>
      reopenJob(args?.jobId ?? ""),
  );

  ipcMain.handle(
    IPC.historyDelete,
    async (_e, args: { jobId?: string } | null | undefined) =>
      deleteJob(args?.jobId ?? "", { liveJobId: getRunningJobId() }),
  );

  ipcMain.handle(
    IPC.historyOpenFolder,
    async (_e, args: { jobId?: string } | null | undefined) =>
      openJobFolder(args?.jobId ?? ""),
  );
}
