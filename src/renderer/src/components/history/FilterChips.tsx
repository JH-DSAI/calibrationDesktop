/**
 * FilterChips — horizontal row of chip-style filter buttons for the History view.
 *
 * UI-SPEC §"Surface 3: Filter Chip Row" (Phase 5):
 *   - Fixed order: All | Done | Running | Failed | Cancelled
 *   - Counts derived from the full unfiltered `entries` array (not the filtered subset)
 *   - Active chip: Heritage Blue @ 6% alpha bg (#F2F5FA), jhu-spirit border, Heritage Blue text
 *   - Inactive chip: white bg, gray-200 border, gray-600 text
 *   - Chip height: 28px (h-7); padding: px-3 py-1; rounded-full
 *   - ARIA: role="group" on container; aria-pressed on each chip
 *   - Transition: 150ms ease-out for color changes
 */
import { useMemo } from "react";
import type { JobHistoryEntry, JobStatus } from "@shared/contracts";

interface FilterChipsProps {
  entries: JobHistoryEntry[];
  active: JobStatus | "all";
  onChange: (next: JobStatus | "all") => void;
}

const CHIPS: ReadonlyArray<{ id: JobStatus | "all"; label: string }> = [
  { id: "all", label: "All" },
  { id: "done", label: "Done" },
  { id: "running", label: "Running" },
  { id: "failed", label: "Failed" },
  { id: "cancelled", label: "Cancelled" },
];

export function FilterChips({
  entries,
  active,
  onChange,
}: FilterChipsProps): JSX.Element {
  const counts = useMemo<Record<string, number>>(
    () => ({
      all: entries.length,
      done: entries.filter((e) => e.status === "done").length,
      running: entries.filter((e) => e.status === "running").length,
      failed: entries.filter((e) => e.status === "failed").length,
      cancelled: entries.filter((e) => e.status === "cancelled").length,
    }),
    [entries],
  );

  return (
    <div
      role="group"
      aria-label="Filter jobs by status"
      className="flex items-center gap-4 py-3 border-b border-gray-200"
    >
      {CHIPS.map((chip) => {
        const isActive = active === chip.id;
        return (
          <button
            key={chip.id}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(chip.id)}
            className={[
              "h-7 px-3 py-1 rounded-full font-sans text-xs uppercase tracking-wide",
              "transition-colors duration-150 ease-out",
              "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage",
              isActive
                ? "bg-[#F2F5FA] border border-jhu-spirit text-jhu-heritage"
                : "bg-white border border-gray-200 text-gray-600 hover:bg-gray-50 hover:border-gray-300 hover:text-gray-700",
            ].join(" ")}
          >
            {chip.label} {counts[chip.id]}
          </button>
        );
      })}
    </div>
  );
}

export default FilterChips;
