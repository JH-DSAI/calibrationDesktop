/**
 * LogContainer — scrolling log of parsed ndjson events.
 *
 * Per UI-SPEC §Layout View 2 (Log container) / D-05:
 *
 *   Fixed height 320px, overflow-y auto, white bg, gray-200 border,
 *   radius-md, p-4. Monospace 14px gray-900.
 *
 *   Line format:
 *     {HH:MM:SS}  {type}  {phase}  {message}
 *
 *   - Timestamps parsed from event.timestamp via Date#toTimeString().slice(0,8).
 *     Falls back to "??:??:??" on parse error.
 *   - `type` + `phase` render in gray-500 so the message is the most
 *     prominent token.
 *
 * Auto-scroll behavior:
 *   - When the user is at the bottom (within 24px), each new event scrolls
 *     to the bottom.
 *   - When the user has scrolled up >24px, auto-scroll pauses. A pill at
 *     the top-right of the container reads "Pause auto-scroll" while
 *     auto-scrolling is active, and "Resume auto-scroll" while paused.
 *     Clicking it toggles + jumps to bottom.
 *
 * Cancel-log line (D-08):
 *   - If `cancelLine` is non-null, the literal text "Cancelled by user."
 *     is appended as the final line with an amber-500 ⚠ glyph prefix. The
 *     literal string MUST appear in this file for the W-1a grep gate.
 *
 * T-05-03 mitigation: the rendered list is capped at MAX_LOG_LINES=5000;
 * the oldest entries are discarded on overflow (consistent with the
 * store's PROGRESS_EVENT_CAP).
 *
 * ARIA: role="log", aria-live="polite", aria-atomic="false".
 *
 * No unsafe HTML injection anywhere — React's default text escaping is
 * sufficient (T-05-01 mitigation; we render every event.message inside a
 * plain text node and never construct HTML strings from it).
 */
import { useEffect, useRef, useState } from "react";
import type { NdjsonEvent } from "@shared/contracts";
import { ALGO_DISPLAY } from "@/lib/algo-display";

const MAX_LOG_LINES = 5000;

// Literal anchor for the W-1a grep gate. The string below is also rendered
// at runtime when `cancelLine` is non-null.
//   "Cancelled by user."
const CANCEL_LITERAL = "Cancelled by user.";

/**
 * Format a log-line message with an optional per-algorithm prefix.
 *
 * Per UI-SPEC §Surface 3 / CONTEXT D-09 — when a progress event carries an
 * `algorithm` field (set only on per-algorithm events: data-prep,
 * cause-mapping in ensemble mode), prepend `[<ALGO_UPPERCASE>] ` to the
 * message text:
 *
 *   `[EAVA] Mapping 15 causes to 6 broad causes`
 *   `[INSILICOVA] Mapping 15 causes to 6 broad causes`
 *   `[INTERVA] Mapping 15 causes to 6 broad causes`
 *
 * For single-mode events (no `algorithm` field) the message is returned
 * unchanged (Phase 2 byte-identical behavior).
 *
 * No CSS color differentiation per algorithm (UI-SPEC: "No color difference").
 */
function formatMessageWithAlgoPrefix(event: NdjsonEvent): string {
  // Per UI-SPEC §Surface 3 / CONTEXT D-09 — when a progress event carries an
  // algorithm field, prepend `[<ALGO_UPPERCASE>] ` to the message text.
  if (event.type === "progress" && event.algorithm) {
    const upper = ALGO_DISPLAY[event.algorithm].toUpperCase();
    return "[" + upper + "] " + event.message;
  }
  return event.message;
}

interface LogContainerProps {
  events: NdjsonEvent[];
  /**
   * Optional final line representing the client-side cancel notice (D-08).
   * When present, the literal string "Cancelled by user." is appended as
   * the last log line with an amber warning glyph.
   *
   * The convention: callers pass the literal `"Cancelled by user."` (or
   * `null`). Any non-null value will surface the cancel line; the
   * literal is rendered with the amber glyph.
   */
  cancelLine: string | null;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "??:??:??";
  return d.toTimeString().slice(0, 8);
}

export function LogContainer({
  events,
  cancelLine,
}: LogContainerProps): JSX.Element {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [autoScroll, setAutoScroll] = useState<boolean>(true);

  // Cap rendered events at MAX_LOG_LINES — slice from the end (newest tail).
  const visible =
    events.length > MAX_LOG_LINES
      ? events.slice(events.length - MAX_LOG_LINES)
      : events;

  // Auto-scroll on new events when enabled.
  useEffect(() => {
    if (!autoScroll) return;
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [events.length, cancelLine, autoScroll]);

  function onScroll(e: React.UIEvent<HTMLDivElement>): void {
    const el = e.currentTarget;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    // Threshold per UI-SPEC: 24px from bottom toggles auto-scroll state.
    if (distanceFromBottom > 24 && autoScroll) {
      setAutoScroll(false);
    } else if (distanceFromBottom <= 24 && !autoScroll) {
      setAutoScroll(true);
    }
  }

  function onTogglePill(): void {
    // Clicking the pill always resumes auto-scroll + jumps to bottom.
    setAutoScroll(true);
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="font-display text-base font-semibold text-gray-900">
          Log
        </span>
        <button
          type="button"
          onClick={onTogglePill}
          aria-pressed={!autoScroll}
          className="rounded-full border border-gray-300 bg-white px-3 py-1 font-sans text-xs font-normal text-gray-700 hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage"
        >
          {autoScroll ? "Pause auto-scroll" : "Resume auto-scroll"}
        </button>
      </div>
      <div
        ref={scrollRef}
        onScroll={onScroll}
        role="log"
        aria-live="polite"
        aria-atomic="false"
        aria-label="Calibration log"
        className="h-80 overflow-y-auto rounded-md border border-gray-200 bg-white p-4 font-mono text-sm font-normal text-gray-900"
        style={{ height: 320 }}
      >
        {visible.length === 0 && cancelLine === null ? (
          <div className="text-gray-500">Waiting for worker output…</div>
        ) : null}
        {visible.map((event, i) => (
          <div key={i} className="whitespace-pre-wrap py-0.5">
            <span>{formatTime(event.timestamp)}</span>
            {"  "}
            <span className="text-gray-500">{event.type}</span>
            {"  "}
            <span className="text-gray-500">
              {"phase" in event && event.phase ? event.phase : "-"}
            </span>
            {"  "}
            <span>{formatMessageWithAlgoPrefix(event)}</span>
          </div>
        ))}
        {cancelLine !== null ? (
          <div className="whitespace-pre-wrap py-0.5">
            <span className="text-amber-500" aria-hidden="true">
              ⚠
            </span>
            {"  "}
            {/* W-1a literal: "Cancelled by user." */}
            <span>{CANCEL_LITERAL}</span>
          </div>
        ) : null}
      </div>
    </section>
  );
}

export default LogContainer;
