/**
 * MatrixTab — Misclassification matrix table + "Open PDF" button.
 *
 * SINGLE mode (result.ensemble === false — Phase 2, unchanged):
 *   Per UI-SPEC §Layout View 3 Matrix tab + D-17 (PDF via shell.openPath):
 *   - Title row: "Misclassification matrix" left + "Open PDF" button right.
 *   - MatrixTable with algo/age/country caption.
 *
 * ENSEMBLE mode (result.ensemble === true — Phase 4, D-06):
 *   - MatrixSubTabs second-level tab bar with one tab per algorithm (algos
 *     in alphabetical order; first tab active by default).
 *   - Each sub-tab panel renders the MatrixTable for that algorithm.
 *   - Heading reads "Misclassification matrix — {AlgoDisplay}" (D-06).
 *   - Single "Open PDF" button shared across sub-tabs — one PDF per ensemble
 *     run (D-08).
 *   - Sub-tab animation uses Framer Motion layoutId="matrix-subtab-underline"
 *     (distinct from parent tabs' "results-tab-underline" — CONTEXT D-06).
 *
 * Reads `result` from Zustand store. If `result === null` (defensive),
 * renders nothing.
 */
import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { useAppStore } from "@/store";
import { MatrixTable } from "@/components/MatrixTable";
import { MatrixSubTabs } from "@/components/MatrixSubTabs";
import { buildMatrixRows } from "@/lib/results-transform";
import { ALGO_DISPLAY } from "@/lib/algo-display";
import { basename, joinUnder } from "@/lib/path-basename";
import type { Algorithm } from "@shared/contracts";

const AGE_DISPLAY: Record<string, string> = {
  neonate: "Neonate",
  child: "Child",
};

function displayAlgo(algo: string): string {
  return ALGO_DISPLAY[algo as Algorithm] ?? algo;
}

function displayAge(age: string): string {
  return AGE_DISPLAY[age] ?? age;
}

export function MatrixTab(): JSX.Element | null {
  const result = useAppStore((s) => s.result);
  const currentJob = useAppStore((s) => s.currentJob);
  const currentResultFiles = useAppStore((s) => s.currentResultFiles);

  // Ensemble sub-tab state — first algo alphabetically is the default.
  // We must call useState unconditionally (Rules of Hooks) but we derive
  // the initial algo inside the hook call via a function; the actual value
  // is only meaningful when result.ensemble is true.
  const [activeAlgo, setActiveAlgo] = useState<Algorithm | null>(null);

  if (!result) return null;

  // Resolve the absolute path for the PDF. Prefer the metadata from
  // the store's currentResultFiles when present; fall back to joining
  // currentJob.jobDir manually when the metadata is missing.
  // WR-04: separator-agnostic basename so Windows `\` paths match.
  function pdfPath(): string | null {
    const entry = currentResultFiles?.find(
      (f) => basename(f.path) === "calibration_plot.pdf",
    );
    if (entry) return entry.path;
    if (currentJob?.jobDir)
      return joinUnder(currentJob.jobDir, "calibration_plot.pdf");
    return null;
  }

  async function handleOpenPdf(): Promise<void> {
    const path = pdfPath();
    if (!path) return;
    await window.api.shell.openPath(path);
  }

  // --- SINGLE mode (Phase 2 — unchanged) ---
  if (!result.ensemble) {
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
        <MatrixTable headers={view.headers} rows={view.rows} caption={caption} />
      </section>
    );
  }

  // --- ENSEMBLE mode (Phase 4 — D-06) ---
  const algos = (result.algorithm as Algorithm[]).slice().sort();
  // Defensive: algos should never be empty in ensemble mode, but if result
  // is corrupted, render nothing instead of falling back to a hardcoded "eava"
  // which would throw buildMatrixRows (crash the render tree).
  if (algos.length === 0) return null;
  // Determine the active sub-tab: use state if set, otherwise the first algo.
  const currentAlgo: Algorithm = activeAlgo ?? algos[0]!;

  const view = buildMatrixRows(result, currentAlgo);
  const caption =
    "Misclassification matrix for " +
    displayAlgo(currentAlgo) +
    ", " +
    displayAge(result.age_group) +
    ", " +
    result.country +
    ". Row-normalized; each row sums to 1.";

  return (
    <div className="space-y-4">
      <MatrixSubTabs
        algos={algos}
        activeId={currentAlgo}
        onChange={(algo) => setActiveAlgo(algo)}
      />
      <section
        className="space-y-4 rounded-md border border-gray-200 bg-white p-6 shadow-sm"
        role="tabpanel"
        id={`matrix-subtab-panel-${currentAlgo}`}
        aria-labelledby={`matrix-subtab-tab-${currentAlgo}`}
      >
        <div className="flex items-center justify-between gap-4">
          <h3 className="font-display text-lg font-semibold leading-snug text-gray-900">
            Misclassification matrix — {displayAlgo(currentAlgo)}
          </h3>
          {/* Single PDF button shared across sub-tabs — one PDF per ensemble (D-08) */}
          <button
            type="button"
            onClick={() => void handleOpenPdf()}
            className="inline-flex h-9 items-center gap-2 rounded-sm border border-gray-300 bg-white px-3 font-sans text-sm font-normal text-gray-900 hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage"
          >
            <ExternalLink aria-hidden="true" className="h-4 w-4 text-gray-600" />
            <span>Open PDF</span>
          </button>
        </div>
        <MatrixTable headers={view.headers} rows={view.rows} caption={caption} />
      </section>
    </div>
  );
}

export default MatrixTab;
