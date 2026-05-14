/**
 * CompareTab — Uncalibrated-vs-Calibrated CSMF chart + side table.
 *
 * SINGLE mode (result.ensemble === false — Phase 2, unchanged):
 *   - Card title "Uncalibrated vs Calibrated CSMF".
 *   - Recharts grouped BarChart with 95% CI error bars.
 *   - Data table: CAUSE / UNCALIB / CALIB / 95% CI.
 *
 * ENSEMBLE mode (result.ensemble === true — Phase 4, D-04):
 *   - Section heading "Overall Ensemble CSMF" + 320px primary chart.
 *   - Ensemble CSMF table below it.
 *   - N accordion rows (one per algorithm, alphabetical, all collapsed by
 *     default) below the table. Each expands to a 200px sub-chart +
 *     per-algo CSMF table (via EnsembleAccordionRow).
 *
 * Reads `result` from the Zustand store. If `result === null` (defensive
 * — the parent ResultsView guards), renders nothing.
 */
import type { Algorithm } from "@shared/contracts";
import { useAppStore } from "@/store";
import { CompareChart } from "@/components/CompareChart";
import { EnsembleAccordionRow } from "@/components/EnsembleAccordionRow";
import {
  buildCompareRows,
  formatCiFromPercent,
  formatPctFromPercent,
  type CompareRow,
} from "@/lib/results-transform";
import { ALGO_DISPLAY } from "@/lib/algo-display";

/** Shared CSMF table used by both single-mode and ensemble overall rows. */
function CsmfTable({ rows }: { rows: CompareRow[] }): JSX.Element {
  return (
    <table className="w-full border-collapse">
      <thead>
        <tr className="bg-gray-50">
          <th
            scope="col"
            className="px-4 py-2 text-left font-sans text-xs font-normal uppercase tracking-wide text-gray-600"
          >
            Cause
          </th>
          <th
            scope="col"
            className="px-4 py-2 text-right font-sans text-xs font-normal uppercase tracking-wide text-gray-600"
          >
            Uncalib
          </th>
          <th
            scope="col"
            className="px-4 py-2 text-right font-sans text-xs font-normal uppercase tracking-wide text-gray-600"
          >
            Calib
          </th>
          <th
            scope="col"
            className="px-4 py-2 text-right font-sans text-xs font-normal uppercase tracking-wide text-gray-600"
          >
            95% CI
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr
            key={row.cause}
            className={i === 0 ? "" : "border-t border-gray-200"}
          >
            <td className="h-9 px-4 font-sans text-sm text-gray-900">
              {row.label}
            </td>
            <td className="h-9 px-4 text-right font-mono text-sm text-gray-900">
              {formatPctFromPercent(row.uncalibrated)}
            </td>
            <td className="h-9 px-4 text-right font-mono text-sm text-gray-900">
              {formatPctFromPercent(row.calibrated)}
            </td>
            <td className="h-9 px-4 text-right font-mono text-sm text-gray-700">
              {formatCiFromPercent(row.ciLow, row.ciHigh)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function CompareTab(): JSX.Element | null {
  const result = useAppStore((s) => s.result);
  if (!result) return null;

  const rows = buildCompareRows(result);

  // --- SINGLE mode (Phase 2 — unchanged) ---
  if (!result.ensemble) {
    return (
      <div className="space-y-6">
        <section className="rounded-md border border-gray-200 bg-white p-6 shadow-sm">
          <h3 className="font-display text-lg font-semibold leading-snug text-gray-900">
            Uncalibrated vs Calibrated CSMF
          </h3>
          <div className="mt-4">
            <CompareChart rows={rows} />
          </div>
        </section>

        <section className="overflow-hidden rounded-md border border-gray-200 bg-white shadow-sm">
          <CsmfTable rows={rows} />
        </section>
      </div>
    );
  }

  // --- ENSEMBLE mode (Phase 4 — D-04) ---
  const algos = (result.algorithm as Algorithm[]).slice().sort();

  return (
    <div className="space-y-6">
      {/* Overall ensemble CSMF — primary panel */}
      <section className="rounded-md border border-gray-200 bg-white p-6 shadow-sm">
        <h3 className="font-display text-lg font-semibold leading-snug text-gray-900">
          Overall Ensemble CSMF
        </h3>
        <div className="mt-4">
          <CompareChart rows={rows} height={320} />
        </div>
      </section>

      {/* Ensemble overall CSMF table */}
      <section className="overflow-hidden rounded-md border border-gray-200 bg-white shadow-sm">
        <CsmfTable rows={rows} />
      </section>

      {/* Per-algorithm accordion rows — all collapsed by default (D-04) */}
      <div className="overflow-hidden rounded-md border border-gray-200 bg-white shadow-sm">
        {algos.map((algo) => (
          <EnsembleAccordionRow
            key={algo}
            algo={algo}
            displayName={ALGO_DISPLAY[algo]}
          />
        ))}
      </div>
    </div>
  );
}

export default CompareTab;
