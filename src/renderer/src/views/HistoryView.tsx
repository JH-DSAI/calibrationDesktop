/**
 * HistoryView — History tab orchestrator (Phase 5 Plan 02).
 *
 * Responsibilities:
 *   - Fetch history:list on mount + on refetch push events from main
 *   - Compute filtered + sorted entries from store state
 *   - Route to the correct empty-state variant (zero-jobs / zero-filtered /
 *     error / loading)
 *   - Render the filter chip row + history table
 *   - Stub action handlers for Plan 03 (marked // PHASE-5-PLAN-03-WIRE)
 *
 * UI-SPEC §"Surface 2: HistoryView" (Phase 5).
 * Frame: section.px-12.py-8; view header: History heading (left) + Refresh (right).
 */
import { useCallback, useEffect, useMemo, useRef } from "react";
import { RefreshCw } from "lucide-react";
import { useAppStore } from "../store";
import { Button } from "@/components/ui/Button";
import { FilterChips } from "../components/history/FilterChips";
import { HistoryTable } from "../components/history/HistoryTable";
import { EmptyState } from "../components/history/EmptyState";
import type { JobHistoryEntry, JobStatus } from "@shared/contracts";

type SortColumn = "createdAt" | "status" | "mode";

export function HistoryView(): JSX.Element {
  const historyEntries = useAppStore((s) => s.historyEntries);
  const historyFilter = useAppStore((s) => s.historyFilter);
  const historySort = useAppStore((s) => s.historySort);
  const historyLoading = useAppStore((s) => s.historyLoading);
  const historyError = useAppStore((s) => s.historyError);
  const historyErrorJobId = useAppStore((s) => s.historyErrorJobId);
  const setHistoryEntries = useAppStore((s) => s.setHistoryEntries);
  const setHistoryFilter = useAppStore((s) => s.setHistoryFilter);
  const setHistorySort = useAppStore((s) => s.setHistorySort);
  const setHistoryLoading = useAppStore((s) => s.setHistoryLoading);
  const setHistoryError = useAppStore((s) => s.setHistoryError);
  const setHistoryErrorJobId = useAppStore((s) => s.setHistoryErrorJobId);
  const clearHistoryError = useAppStore((s) => s.clearHistoryError);
  const setView = useAppStore((s) => s.setView);
  const currentJob = useAppStore((s) => s.currentJob);

  // Track mount state to avoid setting state after unmount.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Stable fetch function — re-created only when relevant store selectors change.
  const fetchHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const entries = await window.api.history.list({
        liveJobId: currentJob?.id ?? null,
      });
      if (!mounted.current) return;
      setHistoryEntries(entries);
      setHistoryError(null);
    } catch (err: unknown) {
      if (!mounted.current) return;
      const msg =
        err instanceof Error ? err.message : "An unexpected error occurred.";
      setHistoryError(msg);
      // Generic fetch error — no specific jobId known.
      setHistoryErrorJobId(null);
    } finally {
      if (mounted.current) {
        setHistoryLoading(false);
      }
    }
  }, [
    setHistoryEntries,
    setHistoryError,
    setHistoryErrorJobId,
    setHistoryLoading,
    currentJob,
  ]);

  // Fetch on mount; subscribe to the history:refetch push channel (D-19).
  useEffect(() => {
    void fetchHistory();
    const unsubscribe = window.api.history.onRefetch(() => {
      void fetchHistory();
    });
    return unsubscribe;
  }, [fetchHistory]);

  // Compute filtered entries (client-side; server returns the full unfiltered set).
  const filteredEntries = useMemo<JobHistoryEntry[]>(() => {
    if (historyFilter === "all") return historyEntries;
    return historyEntries.filter((e) => e.status === historyFilter);
  }, [historyEntries, historyFilter]);

  // Sort handler: toggle direction if same column; switch to asc if new column.
  function handleSort(column: SortColumn) {
    setHistorySort(
      column === historySort.column
        ? {
            column,
            direction: historySort.direction === "asc" ? "desc" : "asc",
          }
        : { column, direction: "asc" },
    );
  }

  // -- PHASE-5-PLAN-03-WIRE: Reopen action (Plan 03 replaces this stub)
  const handleReopen = useCallback(
    (entry: JobHistoryEntry) => {
      console.warn("[HistoryView] Action wiring deferred to Plan 03", entry.jobId);
    },
    [],
  );

  // -- PHASE-5-PLAN-03-WIRE: Delete action (Plan 03 replaces this stub)
  const handleDelete = useCallback(
    (entry: JobHistoryEntry) => {
      console.warn("[HistoryView] Action wiring deferred to Plan 03", entry.jobId);
    },
    [],
  );

  // -- PHASE-5-PLAN-03-WIRE: Open folder action (Plan 03 replaces this stub)
  const handleOpenFolder = useCallback(
    (entry: JobHistoryEntry) => {
      console.warn("[HistoryView] Action wiring deferred to Plan 03", entry.jobId);
    },
    [],
  );

  // Case C: error state — render error banner, suppress table + chips.
  if (historyError !== null) {
    const openFolderProp =
      historyErrorJobId !== null
        ? async () => {
            const jobId = historyErrorJobId;
            const res = await window.api.history.openFolder(jobId);
            if (!res.ok) {
              setHistoryError(res.error);
              // Keep historyErrorJobId so the user can retry.
            }
          }
        : undefined;

    return (
      <section className="space-y-4 px-12 py-8">
        <header className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold text-gray-900">
            History
          </h2>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void fetchHistory()}
          >
            <RefreshCw
              className={`mr-1.5 h-4 w-4${historyLoading ? " animate-spin" : ""}`}
              aria-hidden="true"
            />
            Refresh
          </Button>
        </header>
        <EmptyState
          variant="error"
          message={historyError}
          onRetry={() => {
            clearHistoryError();
            void fetchHistory();
          }}
          onOpenFolder={openFolderProp}
        />
      </section>
    );
  }

  return (
    <section className="space-y-4 px-12 py-8">
      {/* View header row */}
      <header className="flex items-center justify-between">
        <h2 className="font-display text-lg font-semibold text-gray-900">
          History
        </h2>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => void fetchHistory()}
        >
          <RefreshCw
            className={`mr-1.5 h-4 w-4${historyLoading ? " animate-spin" : ""}`}
            aria-hidden="true"
          />
          Refresh
        </Button>
      </header>

      {/* Case A: zero total jobs and not loading */}
      {historyEntries.length === 0 && !historyLoading ? (
        <EmptyState
          variant="zero-jobs"
          onCreateNewJob={() => setView("new-job")}
        />
      ) : historyLoading && historyEntries.length === 0 ? (
        /* Loading state (first load, no cached entries) */
        <p className="text-center text-sm text-gray-500 py-12">
          Loading history…
        </p>
      ) : (
        <>
          {/* Filter chip row — counts from full unfiltered historyEntries */}
          <FilterChips
            entries={historyEntries}
            active={historyFilter}
            onChange={setHistoryFilter}
          />

          {/* Case B: filter yields zero rows but entries exist */}
          {filteredEntries.length === 0 ? (
            <table className="w-full bg-white border border-gray-200 rounded-md shadow-sm">
              <thead>
                <tr className="border-b border-gray-200">
                  <th scope="col" className="px-4 py-3 text-left font-sans text-xs uppercase tracking-wide text-gray-600 bg-gray-50 w-28">STATUS</th>
                  <th scope="col" className="px-4 py-3 text-left font-sans text-xs uppercase tracking-wide text-gray-600 bg-gray-50 w-36">CREATED</th>
                  <th scope="col" className="px-4 py-3 text-left font-sans text-xs uppercase tracking-wide text-gray-600 bg-gray-50 w-28">MODE</th>
                  <th scope="col" className="px-4 py-3 text-left font-sans text-xs uppercase tracking-wide text-gray-600 bg-gray-50">ALGORITHMS</th>
                  <th scope="col" className="px-4 py-3 text-left font-sans text-xs uppercase tracking-wide text-gray-600 bg-gray-50 w-24">AGE</th>
                  <th scope="col" className="px-4 py-3 text-left font-sans text-xs uppercase tracking-wide text-gray-600 bg-gray-50 w-32">COUNTRY</th>
                  <th scope="col" className="px-4 py-3 text-left font-sans text-xs uppercase tracking-wide text-gray-600 bg-gray-50 w-48">ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                <EmptyState
                  variant="zero-filtered"
                  status={historyFilter as JobStatus}
                  onShowAll={() => setHistoryFilter("all")}
                />
              </tbody>
            </table>
          ) : (
            /* Normal table with rows */
            <HistoryTable
              entries={filteredEntries}
              sort={historySort}
              onSort={handleSort}
              onReopen={handleReopen}
              onDelete={handleDelete}
              onOpenFolder={handleOpenFolder}
              liveJobId={currentJob?.id ?? null}
            />
          )}
        </>
      )}
    </section>
  );
}

export default HistoryView;
