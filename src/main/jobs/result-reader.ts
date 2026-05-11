/**
 * Result reader (JOB-05). Reads `<jobDir>/result.json` and stat()s the six
 * DESIGN.md §3.7 contract files for the Results view's Files tab.
 *
 * Contract:
 *   - Returns `{ ok: true, result, files }` on successful read.
 *   - Returns `{ ok: false, error }` with a verbatim message if result.json
 *     could not be read or parsed.
 *
 * `files` is always returned in the same canonical order so the renderer
 * does not need to sort. Missing files get `bytes: 0, mtime: ""` so the
 * Files tab can render a "missing" badge.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { ResultFileMeta, ResultJson } from "@shared/contracts";

export type ReadResultOk = {
  ok: true;
  result: ResultJson;
  files: ResultFileMeta[];
};
export type ReadResultErr = { ok: false; error: string };

/** Canonical file list — order matches DESIGN.md §3.7 + the input.csv copy. */
const CANONICAL_FILES = [
  "result.json",
  "calibration_summary.csv",
  "misclass_matrix.csv",
  "calibration_plot.pdf",
  "log.ndjson",
  "job.json",
] as const;

async function statOrMissing(absPath: string): Promise<ResultFileMeta> {
  try {
    const s = await fs.stat(absPath);
    return {
      path: absPath,
      bytes: s.size,
      mtime: s.mtime.toISOString(),
    };
  } catch {
    return { path: absPath, bytes: 0, mtime: "" };
  }
}

export async function readResult(
  jobDir: string,
): Promise<ReadResultOk | ReadResultErr> {
  const resultPath = path.join(jobDir, "result.json");

  let raw: string;
  try {
    raw = await fs.readFile(resultPath, "utf8");
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: `Could not read result.json: ${msg}` };
  }

  let parsed: ResultJson;
  try {
    parsed = JSON.parse(raw) as ResultJson;
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: `Could not parse result.json: ${msg}` };
  }

  const files: ResultFileMeta[] = await Promise.all(
    CANONICAL_FILES.map((name) => statOrMissing(path.join(jobDir, name))),
  );

  return { ok: true, result: parsed, files };
}
