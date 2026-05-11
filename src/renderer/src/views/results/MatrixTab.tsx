/**
 * MatrixTab — Misclassification matrix table + "Open PDF" button.
 *
 * Per UI-SPEC §Layout View 3 Matrix tab + D-17 (PDF via
 * `shell.openPath`):
 *
 *   - Title row: "Misclassification matrix" (Source Serif 4 18px / 600)
 *     left + secondary "Open PDF" Button right.
 *   - Below: `<MatrixTable headers rows caption=...>` (square table,
 *     scope row/col, 3-decimal monospace cells, sticky row/column
 *     headers).
 *   - Caption combines algo/age/country into the verbatim sentence
 *     "Misclassification matrix for {algorithm}, {age_group},
 *     {country}. Row-normalized; each row sums to 1." (consumed by
 *     the SR-visible `<caption>` element; the visible below-table
 *     caption stays the default "Row-normalized; ...").
 *
 * Phase 2 is single-algorithm so the algo is taken from
 * `result.algorithm[0]` per CONTEXT.md `<code_context>`. Display
 * casing for the caption: "eava" → "EAVA", "insilicova" → "InSilicoVA",
 * "interva" → "InterVA".
 */
import { ExternalLink } from "lucide-react";
import { useAppStore } from "@/store";
import { MatrixTable } from "@/components/MatrixTable";
import { buildMatrixRows } from "@/lib/results-transform";
import { basename, joinUnder } from "@/lib/path-basename";

const ALGO_DISPLAY: Record<string, string> = {
  eava: "EAVA",
  insilicova: "InSilicoVA",
  interva: "InterVA",
};

const AGE_DISPLAY: Record<string, string> = {
  neonate: "Neonate",
  child: "Child",
};

function displayAlgo(algo: string): string {
  return ALGO_DISPLAY[algo] ?? algo;
}

function displayAge(age: string): string {
  return AGE_DISPLAY[age] ?? age;
}

export function MatrixTab(): JSX.Element | null {
  const result = useAppStore((s) => s.result);
  const currentJob = useAppStore((s) => s.currentJob);
  const currentResultFiles = useAppStore((s) => s.currentResultFiles);
  if (!result) return null;

  // Phase 2 single-algorithm: algorithm[0] is the algo key for the matrix.
  const algoKey = result.algorithm[0] ?? "eava";
  const view = buildMatrixRows(result, algoKey);

  const caption =
    "Misclassification matrix for " +
    displayAlgo(algoKey) +
    ", " +
    displayAge(result.age_group) +
    ", " +
    result.country +
    ". Row-normalized; each row sums to 1.";

  // Resolve the absolute path for the PDF. Prefer the metadata from
  // the store's currentResultFiles when present (each entry's `path` is
  // already absolute and set by `readResult` in main); fall back to
  // joining currentJob.jobDir manually when the metadata is missing.
  // WR-04: use separator-agnostic basename so Windows `\` paths match.
  function pdfPath(): string | null {
    const entry = currentResultFiles?.find((f) => basename(f.path) === "calibration_plot.pdf");
    if (entry) return entry.path;
    if (currentJob?.jobDir) return joinUnder(currentJob.jobDir, "calibration_plot.pdf");
    return null;
  }

  async function handleOpenPdf(): Promise<void> {
    const path = pdfPath();
    if (!path) return;
    await window.api.shell.openPath(path);
  }

  return (
    <section className="space-y-4 rounded-md border border-gray-200 bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between gap-4">
        <h3 className="font-display text-lg font-semibold leading-snug text-gray-900">
          Misclassification matrix
        </h3>
        <button
          type="button"
          onClick={() => void handleOpenPdf()}
          className="inline-flex h-9 items-center gap-2 rounded-sm border border-gray-300 bg-white px-3 font-sans text-sm font-normal text-gray-900 hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage"
        >
          <ExternalLink aria-hidden="true" className="h-4 w-4 text-gray-600" />
          <span>Open PDF</span>
        </button>
      </div>
      <MatrixTable
        headers={view.headers}
        rows={view.rows}
        caption={caption}
      />
    </section>
  );
}

export default MatrixTab;
