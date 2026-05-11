/**
 * elapsed — MM:SS elapsed-time formatter + React hook for live elapsed display.
 *
 * Per UI-SPEC §Layout View 2 (Progress): `Elapsed: 02:14` right-aligned in
 * the view title row, updated every second while running, paused on done /
 * cancelled / failed.
 *
 * No hours rollover for Phase 2 — `formatElapsed(3661_000)` → `"61:01"`.
 */
import { useEffect, useState } from "react";

/**
 * Format a millisecond duration as `MM:SS`.
 *
 * Examples:
 *   formatElapsed(0)       → "00:00"
 *   formatElapsed(74_000)  → "01:14"
 *   formatElapsed(3_661_000) → "61:01"  (no hours rollover, matches plan spec)
 *
 * Negative durations clamp to 0.
 */
export function formatElapsed(ms: number): string {
  const safe = Number.isFinite(ms) && ms > 0 ? ms : 0;
  const totalSeconds = Math.floor(safe / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return pad2(minutes) + ":" + pad2(seconds);
}

function pad2(n: number): string {
  return n < 10 ? "0" + String(n) : String(n);
}

/**
 * Live elapsed-time hook — returns a `MM:SS` string that updates every second
 * while `isRunning && startedAt` is truthy. Pauses immediately on terminal
 * states (done / cancelled / failed) by leaving the last value frozen.
 *
 * `startedAt` is an ISO-8601 timestamp (JobRecord.startedAt). Pass `null`
 * before a job exists.
 */
export function useElapsedSince(
  startedAt: string | null,
  isRunning: boolean,
): string {
  const [now, setNow] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!isRunning || !startedAt) return;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [isRunning, startedAt]);

  if (!startedAt) return "00:00";
  const startMs = Date.parse(startedAt);
  if (!Number.isFinite(startMs)) return "00:00";
  return formatElapsed(now - startMs);
}
