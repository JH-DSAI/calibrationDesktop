/**
 * CompareTab — Uncalibrated-vs-Calibrated CSMF chart + side table.
 *
 * Per UI-SPEC §Layout View 3 Compare tab:
 *
 *   - Card title "Uncalibrated vs Calibrated CSMF" in Source Serif 4
 *     18px / 600 (Heading role).
 *   - Recharts grouped BarChart with 95% CI error bars (see
 *     `components/CompareChart.tsx`).
 *   - Data table below the chart with columns: CAUSE / UNCALIB / CALIB
 *     / 95% CI. Header row uses the Label role (Inter 12px uppercase
 *     gray-600 on gray-50). Body rows 36px tall, 1px gray-200
 *     horizontal dividers, right-aligned monospace for numerics.
 *
 * Reads `result` from the Zustand store. If `result === null` (defensive
 * — the parent ResultsView guards), renders nothing.
 */
import { useAppStore } from "@/store";
import { CompareChart } from "@/components/CompareChart";
import {
  buildCompareRows,
  formatCiFromPercent,
  formatPctFromPercent,
} from "@/lib/results-transform";

export function CompareTab(): JSX.Element | null {
  const result = useAppStore((s) => s.result);
  if (!result) return null;

  const rows = buildCompareRows(result);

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
      </section>
    </div>
  );
}

export default CompareTab;
