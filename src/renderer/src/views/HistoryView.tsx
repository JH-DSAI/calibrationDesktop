/**
 * HistoryView — History tab orchestrator (Phase 5 Plan 02 + Plan 03).
 *
 * Responsibilities:
 *   - Fetch history:list on mount + on refetch push events from main
 *   - Compute filtered + sorted entries from store state
 *   - Route to the correct empty-state variant (zero-jobs / zero-filtered /
 *     error / loading)
 *   - Render the filter chip row + history table
 *   - onReopen: D-10 LOCKED four-branch reopen flow (running short-circuit first)
 *   - onDelete: DeleteConfirmModal + optimistic row removal + IPC
 *   - onOpenFolder: history:openFolder IPC + error banner
 *
 * UI-SPEC §"Surface 2: HistoryView" (Phase 5).
 * Frame: section.px-12.py-8; view header: History heading (left) + Refresh (right).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useAppStore } from "../store";
import { Button } from "@/components/ui/Button";
import { FilterChips } from "../components/history/FilterChips";
import { HistoryTable } from "../components/history/HistoryTable";
import { EmptyState } from "../components/history/EmptyState";
import { DeleteConfirmModal } from "../components/history/DeleteConfirmModal";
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
  const currentView = useAppStore((s) => s.currentView);
  const reopenedJobId = useAppStore((s) => s.reopenedJobId);

  // Plan 03 reopen + delete store setters
  const setResult = useAppStore((s) => s.setResult);
  const setResultFiles = useAppStore((s) => s.setResultFiles);
  const clearProgressEvents = useAppStore((s) => s.clearProgressEvents);
  const appendProgressEvent = useAppStore((s) => s.appendProgressEvent);
  const setReopenedJobId = useAppStore((s) => s.setReopenedJobId);
  const setReopenedCreatedAt = useAppStore((s) => s.setReopenedCreatedAt);
  const setReopenedTerminalStatus = useAppStore((s) => s.setReopenedTerminalStatus);
  const setReopenedJobDir = useAppStore((s) => s.setReopenedJobDir);

  // Local state: which entry is pending deletion (drives modal visibility).
  const [deleteCandidate, setDeleteCandidate] = useState<JobHistoryEntry | null>(null);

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
  // Wrapped in useCallback so that wrapping HistoryTable in React.memo in the
  // future does not immediately defeat memoization (WR-05 fix; consistent with
  // all other action handlers in this component).
  const handleSort = useCallback(
    (column: SortColumn) => {
      setHistorySort(
        column === historySort.column
          ? {
              column,
              direction: historySort.direction === "asc" ? "desc" : "asc",
            }
          : { column, direction: "asc" },
      );
    },
    [historySort, setHistorySort],
  );

  // -- Reopen action (D-10 LOCKED four-branch flow)
  const handleReopen = useCallback(
    async (entry: JobHistoryEntry) => {
      // BRANCH 1 — Running row (pre-IPC short-circuit, D-10 LOCKED):
      // currentJob is already the live run — no IPC needed.
      // This MUST be the first statement, BEFORE any IPC call.
      if (entry.status === "running") {
        setView("progress");
        return;
      }

      // Branches 2–4 require an IPC roundtrip.
      setHistoryLoading(true);
      try {
        const res = await window.api.history.reopen(entry.jobId);

        if (res.ok && res.destination === "results") {
          // BRANCH 2 — done job → Results view.
          // D-12 LOCKED: do NOT call setCurrentJob — currentJob stays as the
          // live run (if any). The Results view reads `result`, not currentJob.
          setResult(res.result);
          setResultFiles(res.files);
          setReopenedJobId(entry.jobId);
          setReopenedCreatedAt(entry.createdAt);
          setReopenedTerminalStatus(null);
          setReopenedJobDir(res.jobDir);
          setView("results");
        } else if (res.ok && res.destination === "progress") {
          // BRANCH 3 — cancelled/failed job → Progress terminal-replay.
          clearProgressEvents();
          for (const ev of res.events) appendProgressEvent(ev);
          setReopenedJobId(entry.jobId);
          setReopenedCreatedAt(entry.createdAt);
          setReopenedTerminalStatus(res.terminalStatus);
          setView("progress");
        } else if (!res.ok) {
          // BRANCH 4 — corrupted/unreadable job directory.
          // Set BOTH banner slots so the EmptyState error variant renders the
          // LOCKED "Open folder" ghost button (UI-SPEC §"Error Rendering Rules").
          setHistoryError(res.error);
          setHistoryErrorJobId(entry.jobId);
        }
      } finally {
        setHistoryLoading(false);
      }
    },
    [
      setView,
      setHistoryLoading,
      setResult,
      setResultFiles,
      setReopenedJobId,
      setReopenedCreatedAt,
      setReopenedTerminalStatus,
      setReopenedJobDir,
      clearProgressEvents,
      appendProgressEvent,
      setHistoryError,
      setHistoryErrorJobId,
    ],
  );

  // -- Delete action: show confirmation modal.
  const handleDelete = useCallback((entry: JobHistoryEntry) => {
    setDeleteCandidate(entry);
  }, []);

  // Modal cancel: close without action.
  const onCancelDelete = useCallback(() => {
    setDeleteCandidate(null);
  }, []);

  // Modal confirm: optimistic remove + IPC delete.
  const onConfirmDelete = useCallback(async () => {
    const entry = deleteCandidate;
    if (!entry) return;

    // Close modal immediately (before IPC roundtrip).
    setDeleteCandidate(null);

    // Optimistic UI: remove row before IPC resolves (T-05-03-04 mitigation).
    // Use the store's current value at dispatch time to avoid a stale-closure
    // race where a concurrent history:refetch push has already replaced the
    // historyEntries snapshot captured by this useCallback (WR-02 fix).
    const currentEntries = useAppStore.getState().historyEntries;
    setHistoryEntries(currentEntries.filter((e) => e.jobId !== entry.jobId));

    const res = await window.api.history.delete(entry.jobId);

    if (!res.ok) {
      // IPC failed — surface error banner and restore rows from disk.
      setHistoryError(res.error);
      // Delete failure doesn't anchor to a jobId for the Open folder affordance
      // (the directory may be gone or partially removed).
      setHistoryErrorJobId(null);
      // Re-fetch to restore the row if the directory still exists.
      void fetchHistory();
    }

    // D-14: if the deleted entry was the currently-reopened job, clear reopen mode.
    if (entry.jobId === reopenedJobId) {
      setResult(null);
      setResultFiles(null);
      // setReopenedJobId(null) cascades to clear reopenedCreatedAt/TerminalStatus/JobDir
      setReopenedJobId(null);
      clearProgressEvents();
      if (currentView !== "history") setView("new-job");
    }
  }, [
    deleteCandidate,
    setHistoryEntries,
    setHistoryError,
    setHistoryErrorJobId,
    fetchHistory,
    reopenedJobId,
    setResult,
    setResultFiles,
    setReopenedJobId,
    clearProgressEvents,
    currentView,
    setView,
  ]);

  // -- Open folder action: direct IPC call + error banner on failure.
  const handleOpenFolder = useCallback(
    async (entry: JobHistoryEntry) => {
      const res = await window.api.history.openFolder(entry.jobId);
      if (!res.ok) {
        setHistoryError(res.error);
        // Open-folder failure has no meaningful "Open folder" affordance
        // (the directory is likely gone); leave banner as a generic banner.
        setHistoryErrorJobId(null);
      }
      // No success-side action — the OS dialog is the success indicator.
    },
    [setHistoryError, setHistoryErrorJobId],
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

          {/* Case B: filter yields zero rows but entries exist.
              Guard historyFilter !== "all" so TypeScript narrows the type
              to JobStatus before passing it to EmptyState (WR-04 fix). */}
          {filteredEntries.length === 0 && historyFilter !== "all" ? (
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
                  status={historyFilter}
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

      {/* Delete confirmation modal — portal renders outside the section */}
      <DeleteConfirmModal
        open={deleteCandidate !== null}
        sizeBytes={deleteCandidate?.sizeBytes ?? 0}
        jobIdShort={deleteCandidate?.jobId.slice(0, 8) ?? ""}
        onCancel={onCancelDelete}
        onConfirm={() => void onConfirmDelete()}
      />
    </section>
  );
}

export default HistoryView;
