/**
 * HistoryTable — semantic <table> rendering of JobHistoryEntry[].
 *
 * UI-SPEC §"Surface 4: History Table" (Phase 5):
 *   7 columns: STATUS | CREATED | MODE | ALGORITHMS | AGE | COUNTRY | ACTIONS
 *   Sortable: CREATED / STATUS / MODE
 *   Row height: 48px minimum; row separator: 1px gray-200
 *   Action buttons: Reopen / Delete / Open folder (28px height, h-7)
 *   Delete disabled on running rows with frozen tooltip wording.
 *
 * T-05-02-04: entry.jobId.slice(0,8) used in aria-labels — never the full UUID.
 *
 * ACTIONS column: stubs for Plan 03 wiring are marked // PHASE-5-PLAN-03-WIRE.
 */
import { ChevronsUpDown, ChevronDown, ChevronUp, FolderOpen, RotateCcw, Trash2 } from "lucide-react";
import type { JobHistoryEntry } from "@shared/contracts";
import { FROZEN_STRINGS } from "@shared/frozen-strings";
import {
  formatAbsoluteTime,
  formatAge,
  formatAlgorithms,
  formatCountry,
  formatMode,
  formatRelativeTime,
} from "../../lib/history-format";
import { StatusBadge } from "./StatusBadge";
import { EmptyState } from "./EmptyState";

type SortColumn = "createdAt" | "status" | "mode";
type SortDirection = "asc" | "desc";

interface HistoryTableProps {
  entries: JobHistoryEntry[];
  sort: { column: SortColumn; direction: SortDirection };
  onSort: (column: SortColumn) => void;
  onReopen: (entry: JobHistoryEntry) => void;
  onDelete: (entry: JobHistoryEntry) => void;
  onOpenFolder: (entry: JobHistoryEntry) => void;
  liveJobId: string | null;
  /** When true and entries is empty, render the zero-filtered empty state. */
  showZeroFiltered?: boolean;
  zeroFilteredStatus?: import("@shared/contracts").JobStatus;
  onShowAll?: () => void;
}

/** Status sort order (asc = most urgent first): running > failed > cancelled > done */
const STATUS_ORDER: Record<string, number> = {
  running: 0,
  failed: 1,
  cancelled: 2,
  done: 3,
  pending: 4,
};

function sortEntries(
  entries: JobHistoryEntry[],
  column: SortColumn,
  direction: SortDirection,
): JobHistoryEntry[] {
  const sorted = [...entries].sort((a, b) => {
    if (column === "createdAt") {
      return String(a.createdAt).localeCompare(String(b.createdAt));
    }
    if (column === "status") {
      const aOrd = STATUS_ORDER[a.status] ?? 99;
      const bOrd = STATUS_ORDER[b.status] ?? 99;
      return aOrd - bOrd;
    }
    // mode: alphabetical
    return a.mode.localeCompare(b.mode);
  });
  return direction === "asc" ? sorted : sorted.reverse();
}

function SortIcon({
  column,
  active,
  direction,
}: {
  column: SortColumn;
  active: boolean;
  direction: SortDirection;
}): JSX.Element {
  if (!active) {
    return (
      <ChevronsUpDown
        className="ml-1 inline-block h-3 w-3 text-gray-300 opacity-0 group-hover:opacity-100 transition-opacity"
        aria-hidden="true"
      />
    );
  }
  return direction === "asc"
    ? <ChevronUp className="ml-1 inline-block h-3 w-3 text-gray-400" aria-hidden="true" />
    : <ChevronDown className="ml-1 inline-block h-3 w-3 text-gray-400" aria-hidden="true" />;
}

function ariaSortValue(
  column: SortColumn,
  activeColumn: SortColumn,
  direction: SortDirection,
): "ascending" | "descending" | "none" {
  if (column !== activeColumn) return "none";
  return direction === "asc" ? "ascending" : "descending";
}

export function HistoryTable({
  entries,
  sort,
  onSort,
  onReopen,
  onDelete,
  onOpenFolder,
  liveJobId,
  showZeroFiltered,
  zeroFilteredStatus,
  onShowAll,
}: HistoryTableProps): JSX.Element {
  const sorted = sortEntries(entries, sort.column, sort.direction);

  const thBase =
    "px-4 py-3 text-left font-sans text-xs font-normal uppercase tracking-wide text-gray-600 bg-gray-50";
  const thSortable = "group cursor-pointer select-none hover:bg-gray-100 transition-colors duration-150";

  function handleSortClick(col: SortColumn) {
    onSort(col);
  }

  return (
    <table className="w-full bg-white border border-gray-200 rounded-md shadow-sm">
      <thead>
        <tr className="border-b border-gray-200">
          {/* STATUS */}
          <th
            scope="col"
            aria-sort={ariaSortValue("status", sort.column, sort.direction)}
            className={`${thBase} w-28 ${thSortable}`}
            onClick={() => handleSortClick("status")}
          >
            <button type="button" className="inline-flex items-center" tabIndex={-1}>
              STATUS
              <SortIcon column="status" active={sort.column === "status"} direction={sort.direction} />
            </button>
          </th>
          {/* CREATED */}
          <th
            scope="col"
            aria-sort={ariaSortValue("createdAt", sort.column, sort.direction)}
            className={`${thBase} w-36 ${thSortable}`}
            onClick={() => handleSortClick("createdAt")}
          >
            <button type="button" className="inline-flex items-center" tabIndex={-1}>
              CREATED
              <SortIcon column="createdAt" active={sort.column === "createdAt"} direction={sort.direction} />
            </button>
          </th>
          {/* MODE */}
          <th
            scope="col"
            aria-sort={ariaSortValue("mode", sort.column, sort.direction)}
            className={`${thBase} w-28 ${thSortable}`}
            onClick={() => handleSortClick("mode")}
          >
            <button type="button" className="inline-flex items-center" tabIndex={-1}>
              MODE
              <SortIcon column="mode" active={sort.column === "mode"} direction={sort.direction} />
            </button>
          </th>
          {/* ALGORITHMS (not sortable) */}
          <th scope="col" className={`${thBase} flex-1`}>
            ALGORITHMS
          </th>
          {/* AGE */}
          <th scope="col" className={`${thBase} w-24`}>
            AGE
          </th>
          {/* COUNTRY */}
          <th scope="col" className={`${thBase} w-32`}>
            COUNTRY
          </th>
          {/* ACTIONS */}
          <th scope="col" className={`${thBase} w-48`}>
            ACTIONS
          </th>
        </tr>
      </thead>
      <tbody>
        {showZeroFiltered && entries.length === 0 && zeroFilteredStatus !== undefined ? (
          <EmptyState
            variant="zero-filtered"
            status={zeroFilteredStatus}
            onShowAll={onShowAll ?? (() => void 0)}
          />
        ) : (
          sorted.map((entry) => {
            const isRunning =
              entry.status === "running" || liveJobId === entry.jobId;
            const shortId = entry.jobId.slice(0, 8);

            return (
              <tr
                key={entry.jobId}
                className="border-b border-gray-200 hover:bg-gray-50 transition-colors duration-150 ease-out align-middle"
                style={{ minHeight: 48 }}
              >
                {/* STATUS */}
                <td className="px-4 py-3 w-28">
                  <StatusBadge status={entry.status} />
                </td>
                {/* CREATED */}
                <td className="px-4 py-3 w-36">
                  <span
                    title={formatAbsoluteTime(entry.createdAt)}
                    className="font-sans text-sm text-gray-900"
                  >
                    {formatRelativeTime(entry.createdAt)}
                  </span>
                </td>
                {/* MODE */}
                <td className="px-4 py-3 w-28 font-sans text-sm text-gray-900">
                  {formatMode(entry.mode)}
                </td>
                {/* ALGORITHMS */}
                <td className="px-4 py-3 font-sans text-sm text-gray-900">
                  {formatAlgorithms(entry.algorithms)}
                </td>
                {/* AGE */}
                <td className="px-4 py-3 w-24 font-sans text-sm text-gray-900">
                  {formatAge(entry.ageGroup)}
                </td>
                {/* COUNTRY */}
                <td className="px-4 py-3 w-32 font-sans text-sm text-gray-900">
                  {formatCountry(entry.country)}
                </td>
                {/* ACTIONS */}
                <td className="px-4 py-3 w-48">
                  <div className="flex items-center gap-2">
                    {/* Reopen */}
                    <button
                      type="button"
                      aria-label={`Reopen job ${shortId}`}
                      onClick={() => onReopen(entry)}
                      className={[
                        "inline-flex items-center gap-1 h-7 px-2 rounded-sm",
                        "font-sans text-xs border",
                        "bg-transparent border-gray-200 text-gray-700",
                        "hover:bg-gray-50 hover:border-gray-300",
                        "transition-colors duration-150 ease-out",
                        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage",
                      ].join(" ")}
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      Reopen
                    </button>
                    {/* Delete */}
                    <button
                      type="button"
                      aria-label={
                        isRunning
                          ? `Delete job ${shortId} — disabled, cancel the job first`
                          : `Delete job ${shortId}`
                      }
                      aria-disabled={isRunning ? true : undefined}
                      disabled={isRunning}
                      title={isRunning ? FROZEN_STRINGS.history_running_cannot_delete : undefined}
                      onClick={() => {
                        if (!isRunning) onDelete(entry);
                      }}
                      className={[
                        "inline-flex items-center gap-1 h-7 px-2 rounded-sm",
                        "font-sans text-xs border",
                        "transition-colors duration-150 ease-out",
                        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage",
                        isRunning
                          ? "bg-gray-100 border-gray-200 text-gray-400 cursor-not-allowed"
                          : "bg-transparent border-red-500 text-red-600 hover:bg-red-50",
                      ].join(" ")}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Delete
                    </button>
                    {/* Open folder */}
                    <button
                      type="button"
                      aria-label={`Open folder for job ${shortId}`}
                      onClick={() => onOpenFolder(entry)}
                      className={[
                        "inline-flex items-center gap-1 h-7 px-2 rounded-sm",
                        "font-sans text-xs border",
                        "bg-transparent border-gray-200 text-gray-700",
                        "hover:bg-gray-50 hover:border-gray-300",
                        "transition-colors duration-150 ease-out",
                        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage",
                      ].join(" ")}
                    >
                      <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      Open folder
                    </button>
                  </div>
                </td>
              </tr>
            );
          })
        )}
      </tbody>
    </table>
  );
}

export default HistoryTable;
