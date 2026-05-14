/**
 * Renderer-side global state — Zustand (D-11).
 *
 * Holds: current job record, current result, the cumulative array of parsed
 * ndjson progress events, latest MCMC progress tick, the optional file-list
 * surface for the Results view, the active top-bar view, and the Phase 5
 * job history surface (D-19).
 *
 * IMPORTANT: form state for the New Job view lives in component-local
 * `useState` per D-11. Do not add form fields here.
 *
 * Bounded buffers:
 *  - `progressEvents` is capped at PROGRESS_EVENT_CAP (5000) entries. New
 *    events past the cap drop the oldest. This keeps long-running jobs from
 *    blowing the renderer heap (forward defense vs T-05-03; the Phase 1
 *    every-500-iter cadence + 6 phase events means 5000 is ~250k iterations
 *    of headroom).
 */
import { create } from "zustand";
import { useShallow } from "zustand/react/shallow";
import type {
  JobHistoryEntry,
  JobRecord,
  JobStatus,
  NdjsonEvent,
  ResultFileMeta,
  ResultJson,
} from "@shared/contracts";

/** The four top-level views — keyed by the literal in `currentView`. */
export type AppView = "new-job" | "progress" | "results" | "history";

/** Latest parsed MCMC progress tick. Updated only when phase === "vacalibration". */
export interface McmcProgress {
  iter: number;
  total: number;
  pct: number;
}

const PROGRESS_EVENT_CAP = 5000;

export interface AppState {
  // ----- state -----
  currentView: AppView;
  currentJob: JobRecord | null;
  progressEvents: NdjsonEvent[];
  result: ResultJson | null;
  /**
   * File-list metadata for the Results view's Files tab. Populated by 02-06
   * after `readResult` returns. Null until then. The store backfill lives
   * here per Phase-2 W-6 coordination so 02-06 does not have to re-edit this
   * file (B-3 fix from the planner review).
   */
  currentResultFiles: ResultFileMeta[] | null;
  mcmcProgress: McmcProgress | null;

  // ----- Phase 5 D-19: History slots -----
  /** Full unfiltered list returned by history:list IPC. */
  historyEntries: JobHistoryEntry[];
  /** Active filter chip. "all" means no filter applied. */
  historyFilter: JobStatus | "all";
  /** Sort column + direction. Default: createdAt desc (newest first) per D-06. */
  historySort: { column: "createdAt" | "status" | "mode"; direction: "asc" | "desc" };
  /** True while history:list IPC is in flight. */
  historyLoading: boolean;
  /**
   * Non-null when a history:list (or history:openFolder inside the error banner)
   * call fails. Cleared by clearHistoryError().
   */
  historyError: string | null;
  /**
   * Paired with historyError per UI-SPEC §"Error Rendering Rules".
   * Set to the jobId that triggered a history:reopen failure so the error banner
   * can offer an "Open folder" ghost button for that specific job. null for
   * generic fetch errors where no jobId is known.
   */
  historyErrorJobId: string | null;

  // ----- Phase 5 Plan 03: Reopen mode slots -----
  /**
   * Discriminant for "is the active view in reopen mode?".
   * Set when the user reopens a past job. null means live/new-job mode.
   * Setting to null also clears reopenedCreatedAt + reopenedTerminalStatus.
   */
  reopenedJobId: string | null;
  /** ISO createdAt of the reopened entry (from JobHistoryEntry.createdAt). */
  reopenedCreatedAt: string | null;
  /**
   * Terminal status of the reopened entry when destination === "progress".
   * null for destination === "results" (done jobs) or when not in reopen mode.
   */
  reopenedTerminalStatus: "cancelled" | "failed" | null;
  /**
   * Absolute job directory path of the reopened entry.
   * Used by ResultsView's ExportMenu when currentJob is null (D-12: reopen
   * does not overwrite currentJob). Rule 2: prevents a null-access crash.
   */
  reopenedJobDir: string | null;

  // ----- actions -----
  setView: (v: AppView) => void;
  setCurrentJob: (j: JobRecord | null) => void;
  appendProgressEvent: (e: NdjsonEvent) => void;
  clearProgressEvents: () => void;
  setResult: (r: ResultJson | null) => void;
  /** B-3 backfill: 02-06 calls this after reading file metadata in main. */
  setResultFiles: (files: ResultFileMeta[] | null) => void;
  setMcmcProgress: (p: McmcProgress | null) => void;
  /** Reset everything that's job-scoped — called before starting a new run. */
  resetForNewJob: () => void;

  // ----- Phase 5 D-19: History actions -----
  setHistoryEntries: (entries: JobHistoryEntry[]) => void;
  setHistoryFilter: (filter: JobStatus | "all") => void;
  setHistorySort: (sort: { column: "createdAt" | "status" | "mode"; direction: "asc" | "desc" }) => void;
  setHistoryLoading: (loading: boolean) => void;
  setHistoryError: (error: string | null) => void;
  setHistoryErrorJobId: (jobId: string | null) => void;
  /**
   * Clears BOTH historyError and historyErrorJobId to null in a single update.
   * Always use this for the "Try again" / "Show all" reset paths so the paired
   * slots stay consistent (UI-SPEC §"Error Rendering Rules").
   */
  clearHistoryError: () => void;

  // ----- Phase 5 Plan 03: Reopen mode setters -----
  /**
   * Set when navigating to a past job's view. Setting to null also clears
   * reopenedCreatedAt, reopenedTerminalStatus, and reopenedJobDir (keeps
   * invariants tight).
   */
  setReopenedJobId: (id: string | null) => void;
  setReopenedCreatedAt: (createdAt: string | null) => void;
  setReopenedTerminalStatus: (status: "cancelled" | "failed" | null) => void;
  setReopenedJobDir: (dir: string | null) => void;
}

export const useAppStore = create<AppState>()((set) => ({
  currentView: "new-job",
  currentJob: null,
  progressEvents: [],
  result: null,
  currentResultFiles: null,
  mcmcProgress: null,

  // Phase 5 D-19 history slot defaults
  historyEntries: [],
  historyFilter: "all",
  historySort: { column: "createdAt", direction: "desc" },
  historyLoading: false,
  historyError: null,
  historyErrorJobId: null,

  // Phase 5 Plan 03: Reopen mode slot defaults
  reopenedJobId: null,
  reopenedCreatedAt: null,
  reopenedTerminalStatus: null,
  reopenedJobDir: null,

  setView: (v) => set({ currentView: v }),
  setCurrentJob: (j) => set({ currentJob: j }),
  appendProgressEvent: (e) =>
    set((s) => {
      const next = s.progressEvents.length >= PROGRESS_EVENT_CAP
        ? [...s.progressEvents.slice(-(PROGRESS_EVENT_CAP - 1)), e]
        : [...s.progressEvents, e];
      return { progressEvents: next };
    }),
  clearProgressEvents: () => set({ progressEvents: [] }),
  setResult: (r) => set({ result: r }),
  setResultFiles: (files) => set({ currentResultFiles: files }),
  setMcmcProgress: (p) => set({ mcmcProgress: p }),
  resetForNewJob: () =>
    set({
      currentJob: null,
      progressEvents: [],
      result: null,
      currentResultFiles: null,
      mcmcProgress: null,
      // Phase 5 D-24 — history slots persist across new jobs.
      // Phase 5 Plan 03 — reopen mode is cleared when starting a new run.
      reopenedJobId: null,
      reopenedCreatedAt: null,
      reopenedTerminalStatus: null,
      reopenedJobDir: null,
    }),

  // Phase 5 D-19 history setters
  setHistoryEntries: (entries) => set({ historyEntries: entries }),
  setHistoryFilter: (filter) => set({ historyFilter: filter }),
  setHistorySort: (sort) => set({ historySort: sort }),
  setHistoryLoading: (loading) => set({ historyLoading: loading }),
  setHistoryError: (error) => set({ historyError: error }),
  setHistoryErrorJobId: (jobId) => set({ historyErrorJobId: jobId }),
  clearHistoryError: () => set({ historyError: null, historyErrorJobId: null }),

  // Phase 5 Plan 03: Reopen mode setters
  setReopenedJobId: (id) =>
    set(
      id === null
        ? {
            reopenedJobId: null,
            reopenedCreatedAt: null,
            reopenedTerminalStatus: null,
            reopenedJobDir: null,
          }
        : { reopenedJobId: id },
    ),
  setReopenedCreatedAt: (createdAt) => set({ reopenedCreatedAt: createdAt }),
  setReopenedTerminalStatus: (status) => set({ reopenedTerminalStatus: status }),
  setReopenedJobDir: (dir) => set({ reopenedJobDir: dir }),
}));

/**
 * Convenience selector for the top bar.
 *
 *   - new-job  is always enabled.
 *   - progress is enabled iff a job has been started (`currentJob !== null`).
 *   - results  is enabled iff `result.json` has been loaded (`result !== null`).
 *   - history  is always enabled (no enablement gate — the empty state handles zero-jobs).
 */
export const useTabsEnabled = (): {
  newJob: boolean;
  progress: boolean;
  results: boolean;
} =>
  useAppStore(
    useShallow((s) => ({
      newJob: true,
      progress: s.currentJob !== null,
      results: s.result !== null,
    })),
  );
