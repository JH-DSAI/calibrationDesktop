/**
 * FilesTab — list of job-directory artifacts with Open buttons + the Campus
 * Gold horizontal rule (UI-SPEC's second of the two allowed gold uses per view).
 *
 * Per UI-SPEC §Layout View 3 Files tab + §Color (gold budget = 2 per view:
 * top-bar app-title rule + this tab's pre-list rule) + D-17:
 *
 *   - A 1px Campus Gold (`border-jhu-gold`) horizontal rule sits ABOVE the list.
 *   - The list iterates `currentResultFiles` in the canonical order maintained
 *     by 04-03's result-reader. For single-mode runs the order is:
 *       result.json, calibration_summary.csv, misclass_matrix.csv,
 *       calibration_plot.pdf, log.ndjson, job.json
 *     For ensemble runs (D-16) the reader inserts per-algo misclass files:
 *       result.json, calibration_summary.csv,
 *       misclass_matrix_eava.csv (if present),
 *       misclass_matrix_insilicova.csv (if present),
 *       misclass_matrix_interva.csv (if present),
 *       calibration_plot.pdf, log.ndjson, job.json
 *   - Each row shows filename (monospace 14px gray-900) + file size + mtime
 *     (Inter 12px gray-600 caption-exception, sentence-case), with a secondary
 *     "Open" button on the right that calls window.api.shell.openPath.
 *
 * Data source: `useAppStore.currentResultFiles` — the store field is populated
 * by 04-03's result-reader when the worker emits `done`. The array is already
 * in canonical order — FilesTab simply iterates it.
 *
 * If `currentResultFiles` is null (defensive — parent ResultsView normally
 * guards), renders a loading placeholder.
 */
import { ExternalLink } from "lucide-react";
import { useAppStore } from "@/store";
import { basename } from "@/lib/path-basename";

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
  const currentResultFiles = useAppStore((s) => s.currentResultFiles);

  async function handleOpen(absolutePath: string): Promise<void> {
    if (!absolutePath) return;
    await window.api.shell.openPath(absolutePath);
  }

  // Defensive: parent ResultsView normally guards, but be explicit.
  if (!currentResultFiles) {
    return (
      <section className="rounded-md border border-gray-200 bg-white p-6 shadow-sm">
        <p className="font-sans text-sm text-gray-500">Loading files…</p>
      </section>
    );
  }

  return (
    <section className="rounded-md border border-gray-200 bg-white p-6 shadow-sm">
      {/* The second of the two allowed Campus Gold uses per view. */}
      <hr className="mb-4 border-0 border-t border-jhu-gold" />
      <ul className="divide-y divide-gray-200">
        {currentResultFiles.map((file) => {
          const name = basename(file.path);
          return (
            <li
              key={file.path}
              className="flex items-center justify-between gap-4 py-3"
            >
              <div className="min-w-0 flex-1">
                <p className="font-mono text-sm text-gray-900">{name}</p>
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
                <ExternalLink
                  aria-hidden="true"
                  className="h-4 w-4 text-gray-600"
                />
                <span>Open</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default FilesTab;
