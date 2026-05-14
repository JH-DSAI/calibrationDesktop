/**
 * Renderer-side thin wrapper over `window.api.job.*`.
 *
 * Phase 2 view plans (02-04 / 02-05 / 02-06) call these functions instead
 * of reaching into `window.api` directly, so:
 *
 *   1. View code reads as `startJob(jobJson, csvPath)` not
 *      `window.api.job.start(jobJson, csvPath)` — shorter, less likely to
 *      typo into a stale shape during refactors.
 *   2. `subscribeProgress(jobId, handler)` filters events to a single
 *      jobId so a stale subscriber from a cancelled run cannot leak events
 *      into the new run's view.
 *   3. The Zustand store integration (driveStoreFromProgress) lives here
 *      next to the IPC plumbing, so each view does not re-implement the
 *      same `setMcmcProgress` / `appendProgressEvent` plumbing.
 *
 * Types are re-exported from `@shared/contracts` so view code can import
 * everything from one place.
 */
import type {
  Algorithm,
  JobJson,
  NdjsonEvent,
  ResultFileMeta,
  ResultJson,
} from "@shared/contracts";

import { useAppStore } from "@/store";

export type {
  JobJson,
  NdjsonEvent,
  ResultFileMeta,
  ResultJson,
};

export type StartJobResult =
  | { ok: true; jobId: string; jobDir: string }
  | { ok: false; error: string };

export type CancelJobResult = { ok: true } | { ok: false; error: string };

export type FetchResultResult =
  | { ok: true; result: ResultJson; files: ResultFileMeta[] }
  | { ok: false; error: string };

export interface JobProgressPayload {
  jobId: string;
  event: NdjsonEvent;
}

/**
 * Kick off a calibration job. Main copies the CSV(s) and spawns the worker.
 * Single mode: pass a string path. Ensemble mode (Phase 4): pass a
 * Record<Algorithm, string> mapping each selected algorithm to its CSV path.
 */
export async function startJob(
  jobJson: JobJson,
  csvSourcePaths: string | Record<Algorithm, string>,
): Promise<StartJobResult> {
  return window.api.job.start(jobJson, csvSourcePaths);
}

/** Cancel a running job (SIGTERM → 3 s grace → SIGKILL). */
export async function cancelJob(jobId: string): Promise<CancelJobResult> {
  return window.api.job.cancel(jobId);
}

/** Read result.json + file metadata after a job completes. */
export async function fetchResult(jobId: string): Promise<FetchResultResult> {
  return window.api.job.result(jobId);
}

/**
 * Subscribe to ndjson progress events for a specific jobId. Returns an
 * unsubscribe function. Events from other jobIds (stale subscribers from a
 * cancelled run) are dropped before reaching `handler`.
 */
export function subscribeProgress(
  jobId: string,
  handler: (event: NdjsonEvent) => void,
): () => void {
  return window.api.job.onProgress((payload) => {
    if (payload.jobId !== jobId) return;
    handler(payload.event);
  });
}

/**
 * Plumb every progress event for `jobId` into the Zustand store:
 *   - appends every event into `progressEvents`,
 *   - extracts MCMC iter/total (structured fields first, message regex fallback).
 *
 * View code may also attach its own `subscribeProgress` for non-store side
 * effects (e.g., scrolling the log, updating window title).
 *
 * Returns an unsubscribe — call on component unmount.
 */
export function driveStoreFromProgress(jobId: string): () => void {
  const { appendProgressEvent, setMcmcProgress } = useAppStore.getState();
  return subscribeProgress(jobId, (event) => {
    appendProgressEvent(event);

    if (event.type !== "progress") return;
    if (event.phase !== "vacalibration") return;

    // Forward-compat structured fields first.
    if (
      typeof event.iter === "number" &&
      typeof event.total_iter === "number" &&
      event.total_iter > 0
    ) {
      setMcmcProgress({
        iter: event.iter,
        total: event.total_iter,
        pct: Math.min(1, event.iter / event.total_iter),
      });
      return;
    }

    // Regex fallback on `message` — D-05/D-06 cadence:
    //   "Sampling: 2500 / 3000"
    const m = /Sampling:\s*(\d+)\s*\/\s*(\d+)/.exec(event.message);
    if (m && m[1] !== undefined && m[2] !== undefined) {
      const iter = parseInt(m[1], 10);
      const total = parseInt(m[2], 10);
      if (Number.isFinite(iter) && Number.isFinite(total) && total > 0) {
        setMcmcProgress({
          iter,
          total,
          pct: Math.min(1, iter / total),
        });
      }
    }
  });
}
