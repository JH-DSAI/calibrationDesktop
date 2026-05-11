/**
 * MatrixTable — misclassification-matrix rendering as a native HTML
 * `<table>` per UI-SPEC §Component Interaction States "Misclassification
 * matrix table".
 *
 * Layout:
 *   - <thead>: one row of `<th scope="col">` — column headers (VA causes)
 *     on a gray-50 background, sticky-top so they remain visible while
 *     the table is scrolled horizontally.
 *   - <tbody>: each row begins with `<th scope="row">` (CHAMPS cause) on
 *     a gray-50 sticky-left background, followed by `<td>` cells with the
 *     matrix values rendered to 3 decimals (`toFixed(3)`), right-aligned,
 *     monospace.
 *
 * The container has `overflow: auto` because the child age-group matrix is
 * 9×9 and can exceed the viewport's width at 1024 px window default.
 *
 * Below the table, a `<p>` caption renders the verbatim text
 * `Row-normalized; each row sums to 1.` (Inter 12px gray-600,
 * sentence-case caption — the documented exception to the uppercase
 * Label role per UI-SPEC §Typography).
 *
 * Accessibility (UI-SPEC §Accessibility Floor):
 *   - `<caption>` element supplied by callers, visually hidden via
 *     `sr-only` (the visible caption below is for sighted users; SRs
 *     pick up the `<caption>`).
 *   - `<th scope="row">` and `<th scope="col">` give screen readers row
 *     and column context.
 */
interface MatrixTableProps {
  headers: string[];
  rows: { rowLabel: string; cells: number[] }[];
  /**
   * Caption text consumed by both the SR-visible `<caption>` element
   * (visually hidden) and used as the canonical description in the
   * narrow `<p>` below the table when no explicit `belowCaption` is
   * supplied.
   */
  caption: string;
  /**
   * Optional explicit visible caption below the table. If omitted,
   * defaults to the verbatim "Row-normalized; each row sums to 1."
   * sentence per UI-SPEC §Component Interaction States.
   */
  belowCaption?: string;
}

const DEFAULT_BELOW_CAPTION = "Row-normalized; each row sums to 1.";

export function MatrixTable({
  headers,
  rows,
  caption,
  belowCaption,
}: MatrixTableProps): JSX.Element {
  return (
    <div>
      <div className="overflow-auto rounded-md border border-gray-200">
        <table className="w-full border-collapse font-mono text-sm text-gray-900">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              {/* Top-left corner cell — empty but takes up space so the
                  first <th scope="col"> aligns with the first column
                  of cells. */}
              <th
                scope="col"
                className="sticky left-0 top-0 z-20 min-w-[80px] border-b border-r border-gray-200 bg-gray-50 px-2 py-2 text-left font-sans text-xs font-normal uppercase tracking-wide text-gray-600"
              >
                <span className="sr-only">Row label</span>
              </th>
              {headers.map((header) => (
                <th
                  key={header}
                  scope="col"
                  className="sticky top-0 z-10 min-w-[80px] border-b border-gray-200 bg-gray-50 px-2 py-2 text-right font-sans text-xs font-normal uppercase tracking-wide text-gray-600"
                >
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.rowLabel}>
                <th
                  scope="row"
                  className="sticky left-0 z-10 min-w-[80px] border-r border-t border-gray-200 bg-gray-50 px-2 py-2 text-left font-sans text-xs font-normal uppercase tracking-wide text-gray-600"
                >
                  {row.rowLabel}
                </th>
                {row.cells.map((cell, j) => (
                  <td
                    key={`${row.rowLabel}-${j}`}
                    className="min-w-[80px] border-t border-gray-200 px-2 py-2 text-right"
                  >
                    {cell.toFixed(3)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 font-sans text-xs font-normal text-gray-600">
        {belowCaption ?? DEFAULT_BELOW_CAPTION}
      </p>
    </div>
  );
}

export default MatrixTable;
