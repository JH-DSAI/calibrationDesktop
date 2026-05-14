/**
 * Result reader (JOB-05). Reads `<jobDir>/result.json` and stat()s artifact
 * files for the Results view's Files tab.
 *
 * Contract:
 *   - Returns `{ ok: true, result, files }` on successful read.
 *   - Returns `{ ok: false, error }` with a verbatim message if result.json
 *     could not be read or parsed.
 *
 * Phase 4 (D-16): file order is driven by `result.files` (worker source-of-truth)
 * so the renderer's Files tab does not need to know per-algorithm filenames in
 * advance. Single-mode runs continue to surface the same 6 files. Ensemble runs
 * surface 6 + (N-1) extra per-algo misclass CSVs.
 *
 * `files` is always returned in the canonical order below so the renderer
 * does not need to sort. Missing files get `bytes: 0, mtime: ""` so the
 * Files tab can render a "missing" badge.
 *
 * Canonical order (UI-SPEC "Canonical file order for ensemble jobs"):
 *   1. result.json
 *   2. calibration_summary.csv   (from result.files.summary)
 *   3. misclass_<algo>.csv(s)    (from result.files keys starting with "misclass_", sorted)
 *   4. calibration_plot.pdf      (from result.files.plot)
 *   5. log.ndjson
 *   6. job.json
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

/**
 * Reference list for single-mode jobs (Phase 2 canonical order, 6 files).
 * Kept for documentation purposes — the live enumeration is driven by result.files.
 * @deprecated Use the result.files-driven enumeration in readResult() instead.
 */
const _REFERENCE_FILES = [
  "result.json",
  "calibration_summary.csv",
  "misclass_matrix.csv",
  "calibration_plot.pdf",
  "log.ndjson",
  "job.json",
] as const;

// Suppress unused-variable warning — _REFERENCE_FILES is documentation only.
void _REFERENCE_FILES;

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

/**
 * Build the ordered artifact filename list from a parsed ResultJson.
 * Order follows the UI-SPEC canonical order (see file header).
 */
function buildFileList(parsed: ResultJson): string[] {
  const filesMap = parsed.files ?? {};
  const names: string[] = [];

  // 1. result.json always first.
  names.push("result.json");

  // 2. calibration_summary.csv — use the worker-provided filename or literal fallback.
  names.push(filesMap["summary"] ?? "calibration_summary.csv");

  // 3. Per-algo misclass CSVs — keys starting with "misclass_", sorted alphabetically
  //    so misclass_eava < misclass_insilicova < misclass_interva.
  const misclassKeys = Object.keys(filesMap)
    .filter((k) => k.startsWith("misclass_"))
    .sort();
  for (const key of misclassKeys) {
    const misclassFile = filesMap[key];
    if (misclassFile !== undefined) {
      names.push(misclassFile);
    }
  }

  // 4. calibration_plot.pdf.
  names.push(filesMap["plot"] ?? "calibration_plot.pdf");

  // 5. log.ndjson.
  names.push("log.ndjson");

  // 6. job.json.
  names.push("job.json");

  return names;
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

  // Phase 4 (D-16): enumerate files from result.files map rather than a
  // hardcoded CANONICAL_FILES constant. Single-mode: produces the same 6
  // files as Phase 2 (no regression). Ensemble: picks up N misclass CSVs.
  const fileNames = buildFileList(parsed);
  const files: ResultFileMeta[] = await Promise.all(
    fileNames.map((name) => statOrMissing(path.join(jobDir, name))),
  );

  return { ok: true, result: parsed, files };
}
