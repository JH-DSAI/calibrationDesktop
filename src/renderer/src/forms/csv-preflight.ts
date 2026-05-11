/**
 * preflightCsv — renderer-side CSV header + empty-ID structural check.
 *
 * Defense purpose (T-04-02): reads only the file header line + a row-index
 * scan for empty `ID` cells. Does NOT store, log, or transmit row contents
 * to any persistence layer; the result is a structural error list (row
 * numbers + frozen messages), not the row data.
 *
 * Defense purpose (T-04-03): caps reads at 50 MB; files exceeding the cap
 * fail fast with a size-limit error before any parse work happens.
 *
 * Frozen messages (DESIGN.md §5, VERBATIM):
 *   - "CSV must contain an ID column."
 *   - "Calibration input must contain a cause or cause1 column."
 *   - "Row {n} has an empty ID."
 */

const MAX_PREFLIGHT_BYTES = 50 * 1024 * 1024;

export type PreflightResult =
  | { ok: true }
  | { headerError: string }
  | { rowErrors: string[] };

/**
 * Minimal CSV field splitter — handles simple quoted fields with embedded
 * commas. Not a full RFC 4180 parser; sufficient for header inspection +
 * single-column-value scan.
 */
function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        // Escaped quote inside quoted field.
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        out.push(cur);
        cur = "";
      } else {
        cur += ch;
      }
    }
  }
  out.push(cur);
  return out;
}

/** Trim whitespace and surrounding double-quotes from a header cell. */
function normalizeHeaderCell(s: string): string {
  return s.trim().replace(/^"(.*)"$/, "$1").trim();
}

export async function preflightCsv(file: File): Promise<PreflightResult> {
  // T-04-03: size cap.
  if (file.size > MAX_PREFLIGHT_BYTES) {
    // UI authorship — not in DESIGN.md §5; flagged for §5 amendment in v2.
    return { headerError: "File exceeds the 50 MB preflight limit." };
  }

  // Read up to MAX_PREFLIGHT_BYTES bytes. Files smaller than the cap are
  // read in full.
  const slice = file.size > MAX_PREFLIGHT_BYTES
    ? file.slice(0, MAX_PREFLIGHT_BYTES)
    : file;
  const text = await slice.text();

  // Tolerate CRLF.
  const lines = text.split(/\r?\n/);
  if (lines.length === 0 || (lines[0] ?? "").trim() === "") {
    return { headerError: "CSV must contain an ID column." };
  }

  const headerCells = splitCsvLine(lines[0] ?? "").map(normalizeHeaderCell);
  const headerLower = headerCells.map((c) => c.toLowerCase());

  // Header check 1: ID column required (case-insensitive match).
  const idIdx = headerLower.indexOf("id");
  if (idIdx === -1) {
    return { headerError: "CSV must contain an ID column." };
  }

  // Header check 2: cause OR cause1 column required.
  const hasCause = headerLower.includes("cause");
  const hasCause1 = headerLower.includes("cause1");
  if (!hasCause && !hasCause1) {
    return {
      headerError:
        "Calibration input must contain a cause or cause1 column.",
    };
  }

  // Body check: scan each non-empty row, record empty-ID rows. Aggregate
  // every offender (DESIGN.md §3.3.2 + Phase 1 D-06 contract — no fail-fast).
  const rowErrors: string[] = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (line.trim() === "") continue; // skip blank lines
    const cells = splitCsvLine(line);
    const idCell = (cells[idIdx] ?? "").trim().replace(/^"(.*)"$/, "$1").trim();
    if (idCell === "") {
      // 1-based row number in the user's CSV (line 1 was the header).
      rowErrors.push(`Row ${i + 1} has an empty ID.`);
    }
  }

  if (rowErrors.length > 0) {
    return { rowErrors };
  }

  return { ok: true };
}
