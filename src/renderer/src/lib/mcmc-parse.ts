/**
 * mcmc-parse — extract `{iter, total}` from an MCMC progress NdjsonEvent.
 *
 * Per CONTEXT.md <specifics> + UI-SPEC §Layout View 2 MCMC bar:
 *
 *   1. Prefer structured `event.iter` + `event.total_iter` fields (forward
 *      compatible with worker upgrades).
 *   2. Fall back to a regex on `event.message`:
 *
 *          /Sampling:\s*(\d+)\s*\/\s*(\d+)/
 *
 *      The literal token "Sampling:" is what the Phase 1 R worker emits
 *      (see tmp/eava-out/log.ndjson).
 *   3. Otherwise return null.
 *
 * The result `pct` is `iter / total` clamped to [0, 1] — UI code multiplies
 * by 100 for display.
 *
 * Only `phase === "vacalibration"` progress events should be passed here;
 * the caller filters before calling. (The parser does not re-check the
 * phase — its job is just to extract numbers.)
 */
import type { NdjsonEvent } from "@shared/contracts";

export interface McmcProgressTick {
  iter: number;
  total: number;
  pct: number; // [0, 1]
}

const SAMPLING_RE = /Sampling:\s*(\d+)\s*\/\s*(\d+)/;

export function parseMcmcProgress(event: NdjsonEvent): McmcProgressTick | null {
  if (event.type !== "progress") return null;

  // 1. Structured fields take priority.
  if (
    typeof event.iter === "number" &&
    typeof event.total_iter === "number" &&
    event.total_iter > 0 &&
    Number.isFinite(event.iter) &&
    Number.isFinite(event.total_iter)
  ) {
    return {
      iter: event.iter,
      total: event.total_iter,
      pct: Math.min(1, Math.max(0, event.iter / event.total_iter)),
    };
  }

  // 2. Regex fallback on `event.message`.
  const m = SAMPLING_RE.exec(event.message);
  if (!m || m[1] === undefined || m[2] === undefined) return null;
  const iter = parseInt(m[1], 10);
  const total = parseInt(m[2], 10);
  if (!Number.isFinite(iter) || !Number.isFinite(total) || total <= 0) {
    return null;
  }
  return {
    iter,
    total,
    pct: Math.min(1, Math.max(0, iter / total)),
  };
}
