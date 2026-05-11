/**
 * Line-buffered ndjson parser for worker stdout (D-10 / DESIGN.md §3.6.1).
 *
 * The Phase 1 R worker emits one JSON object per line on stdout. A single
 * `data` chunk from `ChildProcess.stdout` may:
 *   - end mid-line (no trailing `\n`),
 *   - contain multiple complete lines,
 *   - contain a mix (one or more complete lines + a partial trailing line).
 *
 * `createNdjsonParser()` returns a small object that buffers across calls,
 * splits on `\n`, and JSON-parses each terminated line. Malformed lines are
 * dropped silently (counter incremented). Lines that exceed `maxLineBytes`
 * (default 1 MB) cause the buffer to be discarded as a flood-defense
 * (T-03-03). The parser never throws — that is its contract; the spawn
 * layer should never crash because of bad bytes from the child.
 *
 * Event validation:
 *   - `typeof obj.type === "string"` and value in {"progress","done","error"}.
 *   - Anything else is dropped (not surfaced to renderer).
 *
 * Phase 1 produces only ASCII lines, but we treat chunks as UTF-8 strings
 * for forward-compat (some R messages may include non-ASCII text — `toString()`
 * decodes Buffers; raw strings pass through).
 */
import type { NdjsonEvent } from "@shared/contracts";

export interface NdjsonParser {
  /** Feed a raw chunk (Buffer or string). Returns any newly-completed events. */
  feed(chunk: string | Buffer): NdjsonEvent[];
  /**
   * Flush any remaining buffered (terminated) line. Un-newlined trailing
   * bytes are dropped — the worker always emits a `\n` after each event.
   */
  end(): NdjsonEvent[];
  /** Number of lines dropped (parse failure, missing type, oversize). */
  droppedCount(): number;
}

export interface NdjsonParserOptions {
  /** Default 1 MB per-line cap (T-03-03). Buffer is reset if exceeded. */
  maxLineBytes?: number;
}

const VALID_TYPES = new Set(["progress", "done", "error"]);

export function createNdjsonParser(opts: NdjsonParserOptions = {}): NdjsonParser {
  const maxLineBytes = opts.maxLineBytes ?? 1_000_000;
  let buffer = "";
  let dropped = 0;

  function tryParseLine(line: string): NdjsonEvent | null {
    if (line.length === 0) return null; // ignore empty lines (e.g., trailing \n)
    let obj: unknown;
    try {
      obj = JSON.parse(line);
    } catch {
      dropped++;
      return null;
    }
    if (obj === null || typeof obj !== "object" || Array.isArray(obj)) {
      dropped++;
      return null;
    }
    const t = (obj as { type?: unknown }).type;
    if (typeof t !== "string" || !VALID_TYPES.has(t)) {
      dropped++;
      return null;
    }
    return obj as NdjsonEvent;
  }

  return {
    feed(chunk: string | Buffer): NdjsonEvent[] {
      const text = typeof chunk === "string" ? chunk : chunk.toString("utf8");
      buffer += text;

      // Flood defense: if no newline arrives and the buffer balloons past
      // the cap, discard it. Subsequent valid lines still parse.
      if (buffer.length > maxLineBytes) {
        // If the buffer contains a newline, we still want to process complete
        // lines that may be before the overflow. But the canonical reading is
        // "drop the buffer and continue" per T-03-03. We preserve any tail
        // AFTER the last newline so a subsequent valid line can be parsed.
        const lastNewline = buffer.lastIndexOf("\n");
        if (lastNewline === -1) {
          // No complete line at all — drop everything.
          buffer = "";
          dropped++;
          return [];
        }
        // There's at least one complete line: parse those, then drop the
        // (oversize) trailing partial.
        const completeSection = buffer.slice(0, lastNewline + 1);
        buffer = "";
        dropped++; // count the oversize partial we just threw away
        return parseSection(completeSection);
      }

      const lastNewline = buffer.lastIndexOf("\n");
      if (lastNewline === -1) return [];
      const completeSection = buffer.slice(0, lastNewline + 1);
      buffer = buffer.slice(lastNewline + 1);
      return parseSection(completeSection);
    },

    end(): NdjsonEvent[] {
      // Un-newlined trailing bytes are dropped (worker contract — every event
      // ends with `\n` via cat()).
      if (buffer.length > 0) {
        dropped++;
        buffer = "";
      }
      return [];
    },

    droppedCount(): number {
      return dropped;
    },
  };

  function parseSection(section: string): NdjsonEvent[] {
    const out: NdjsonEvent[] = [];
    // Split on \n; the last element is "" because section ends with \n.
    const lines = section.split("\n");
    for (let i = 0; i < lines.length - 1; i++) {
      const raw = lines[i] ?? "";
      const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
      const ev = tryParseLine(line);
      if (ev !== null) out.push(ev);
    }
    return out;
  }
}
