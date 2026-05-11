/**
 * FilesTab — list of the six job-directory artifacts with Open buttons
 * + the Campus Gold horizontal rule (UI-SPEC's second of the two
 * allowed gold uses in Phase 2).
 *
 * Per UI-SPEC §Layout View 3 Files tab + §Color (gold budget = 2 per
 * view: top-bar app-title rule + this tab's pre-list rule) + D-17:
 *
 *   - A 1px Campus Gold (`border-jhu-gold`) horizontal rule sits ABOVE
 *     the list.
 *   - The list iterates the six contract files in the canonical order:
 *       result.json
 *       calibration_summary.csv
 *       misclass_matrix.csv
 *       calibration_plot.pdf
 *       log.ndjson
 *       job.json
 *   - Each row shows filename (monospace 14px gray-900) + file size +
 *     mtime (Inter 12px gray-600 caption-exception, sentence-case),
 *     with a secondary "Open" button on the right that calls
 *     `window.api.shell.openPath(file.path)`.
 *
 * Data source: `useAppStore.currentResultFiles` — the store field is
 * already populated in plan 02-05 when the worker emits `done`. If the
 * store value is `null` (defensive — the parent ResultsView normally
 * guards), fall back to a hardcoded row per filename with "—" for size
 * and an Open button that joins `currentJob.jobDir`.
 */
import { ExternalLink } from "lucide-react";
import { useAppStore } from "@/store";
import { basename, joinUnder } from "@/lib/path-basename";

/**
 * Canonical filename list (UI-SPEC §Layout View 3 Files tab). Order
 * matters — render in this exact sequence regardless of the order the
 * store's `currentResultFiles` array uses.
 */
const FILE_ORDER = [
  "result.json",
  "calibration_summary.csv",
  "misclass_matrix.csv",
  "calibration_plot.pdf",
  "log.ndjson",
  "job.json",
] as const;

type CanonicalFile = (typeof FILE_ORDER)[number];

interface ResolvedFile {
  name: CanonicalFile;
  path: string;
  bytes: number;
  mtime: string;
}

/** Format bytes as KB / MB / B, one decimal, sentence-case caption per UI-SPEC. */
function formatBytes(bytes: number): string {
  if (bytes < 0) return "—";
  if (bytes === 0) return "0 B";
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) {
    return (bytes / 1024).toFixed(1) + " KB";
  }
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

/** Format an ISO-8601 mtime as "YYYY-MM-DD HH:MM" (local). Falls back to empty. */
function formatMtime(mtime: string): string {
  if (!mtime) return "";
  const d = new Date(mtime);
  // IN-05 — Number.isNaN (no coercion); matches LogContainer.tsx convention.
  if (Number.isNaN(d.getTime())) return "";
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}`;
}

export function FilesTab(): JSX.Element {
  const currentJob = useAppStore((s) => s.currentJob);
  const currentResultFiles = useAppStore((s) => s.currentResultFiles);

  // Build the resolved list in canonical order. Cross-reference each
  // canonical filename against currentResultFiles (matched by basename;
  // WR-04: separator-agnostic so Windows `\` paths match too) and fall
  // back to a hardcoded "—" row when the metadata is not in the store.
  const resolved: ResolvedFile[] = FILE_ORDER.map((name): ResolvedFile => {
    const found = currentResultFiles?.find((f) => basename(f.path) === name);
    if (found) {
      return { name, path: found.path, bytes: found.bytes, mtime: found.mtime };
    }
    return {
      name,
      path: currentJob?.jobDir ? joinUnder(currentJob.jobDir, name) : "",
      bytes: -1,
      mtime: "",
    };
  });

  async function handleOpen(absolutePath: string): Promise<void> {
    if (!absolutePath) return;
    await window.api.shell.openPath(absolutePath);
  }

  return (
    <section className="rounded-md border border-gray-200 bg-white p-6 shadow-sm">
      {/* The second of the two allowed Campus Gold uses in Phase 2. */}
      <hr className="mb-4 border-0 border-t border-jhu-gold" />
      <ul className="divide-y divide-gray-200">
        {resolved.map((file) => (
          <li key={file.name} className="flex items-center justify-between gap-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="font-mono text-sm text-gray-900">{file.name}</p>
              <p className="mt-1 font-sans text-xs font-normal text-gray-600">
                {formatBytes(file.bytes)}
                {file.mtime ? ` · ${formatMtime(file.mtime)}` : ""}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleOpen(file.path)}
              disabled={!file.path}
              className="inline-flex h-9 items-center gap-2 rounded-sm border border-gray-300 bg-white px-3 font-sans text-sm font-normal text-gray-900 hover:bg-gray-100 disabled:cursor-not-allowed disabled:text-gray-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage"
            >
              <ExternalLink aria-hidden="true" className="h-4 w-4 text-gray-600" />
              <span>Open</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default FilesTab;
