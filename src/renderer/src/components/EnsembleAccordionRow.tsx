/**
 * EnsembleAccordionRow — a single collapsible row in the ensemble Compare
 * tab, showing one algorithm's CSMF breakdown.
 *
 * Per UI-SPEC §Compare tab Ensemble mode layout / Surface 2:
 *
 *   - Header: 48px tall, white bg, gray-200 1px bottom border, full width.
 *     role="button", aria-expanded, aria-controls.
 *   - ChevronRight icon (16px, gray-600) rotates 90deg when open — CSS
 *     transition, NOT Framer Motion (UI-SPEC motion contract).
 *   - Panel: CSS max-height transition (0 ↔ 600px), overflow hidden.
 *   - Panel content: p-6 + 3px Heritage Blue @ 30% alpha left border.
 *   - Inside panel: 200px sub-chart + CAUSE/UNCALIB/CALIB/95% CI table.
 *   - All rows start collapsed (D-04); multiple rows can be open at once.
 *
 * Reduced-motion: chevron rotation instant (no CSS transition);
 * max-height transition removed.
 *
 * Accessibility (UI-SPEC §Accessibility Floor):
 *   - role="button", aria-expanded, aria-controls on the header.
 *   - Keyboard: Enter/Space toggle; focus-visible ring.
 */
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { useReducedMotion } from "framer-motion";
import type { KeyboardEvent } from "react";

import type { Algorithm } from "@shared/contracts";
import { useAppStore } from "@/store";
import { CompareChart } from "@/components/CompareChart";
import {
  buildPerAlgoCompareRows,
  formatCiFromPercent,
  formatPctFromPercent,
  type CompareRow,
} from "@/lib/results-transform";

interface EnsembleAccordionRowProps {
  algo: Algorithm;
  displayName: string; // "EAVA" | "InSilicoVA" | "InterVA" — passed by parent
}

/** Inline CSMF table — same column structure as CompareTab's single-mode table. */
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

export function EnsembleAccordionRow({
  algo,
  displayName,
}: EnsembleAccordionRowProps): JSX.Element {
  const [open, setOpen] = useState(false);
  const result = useAppStore((s) => s.result);
  const reduce = useReducedMotion();

  const panelId = `accordion-panel-${algo}`;
  const headerId = `accordion-header-${algo}`;

  function toggle(): void {
    setOpen((prev) => !prev);
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>): void {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggle();
    }
  }

  // Build per-algo rows only when we have a result (defensive: the parent
  // ResultsView always guards, but be safe). Guard against missing/null
  // per_algorithm data (e.g., older worker build or partial result) — a throw
  // here would crash the whole React render tree.
  let rows: CompareRow[] = [];
  if (result) {
    try {
      rows = buildPerAlgoCompareRows(result, algo);
    } catch {
      // per_algorithm data missing for this algo — render empty chart
    }
  }

  // Chevron rotation: CSS transform, not Framer Motion (UI-SPEC motion contract).
  const chevronStyle: React.CSSProperties = {
    transform: open ? "rotate(90deg)" : "rotate(0deg)",
    transition: reduce ? "none" : "transform 200ms ease-out",
    flexShrink: 0,
  };

  // Panel max-height: CSS transition (UI-SPEC — not Framer Motion).
  const panelStyle: React.CSSProperties = {
    maxHeight: open ? "600px" : "0px",
    overflow: "hidden",
    transition: reduce ? "none" : "max-height 250ms ease-out",
  };

  return (
    <div>
      {/* Header row — 48px, cursor-pointer, accessible */}
      <div
        id={headerId}
        role="button"
        tabIndex={0}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`${displayName} breakdown`}
        onClick={toggle}
        onKeyDown={onKeyDown}
        className="flex h-12 w-full cursor-pointer items-center gap-2 border-b border-gray-200 bg-white px-4 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage"
      >
        <ChevronRight
          aria-hidden="true"
          className="h-4 w-4 text-gray-600"
          style={chevronStyle}
        />
        <span className="font-sans text-sm text-gray-900">
          {displayName} breakdown
        </span>
      </div>

      {/* Panel — CSS max-height transition */}
      <div id={panelId} role="region" aria-labelledby={headerId} style={panelStyle}>
        <div
          className="p-6"
          style={{ borderLeft: "3px solid color-mix(in srgb, #002D72 30%, white)" }}
        >
          <div className="space-y-4">
            <CompareChart rows={rows} height={200} />
            <div className="overflow-hidden rounded-md border border-gray-200 bg-white shadow-sm">
              <CsmfTable rows={rows} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default EnsembleAccordionRow;
