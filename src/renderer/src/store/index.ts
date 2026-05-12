/**
 * Renderer-side global state — Zustand (D-11).
 *
 * Holds: current job record, current result, the cumulative array of parsed
 * ndjson progress events, latest MCMC progress tick, the optional file-list
 * surface for the Results view, and the active top-bar view.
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
  JobRecord,
  NdjsonEvent,
  ResultFileMeta,
  ResultJson,
} from "@shared/contracts";

/** The three top-level views — keyed by the literal in `currentView`. */
export type AppView = "new-job" | "progress" | "results";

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
}

export const useAppStore = create<AppState>()((set) => ({
  currentView: "new-job",
  currentJob: null,
  progressEvents: [],
  result: null,
  currentResultFiles: null,
  mcmcProgress: null,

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
    }),
}));

/**
 * Convenience selector for the top bar.
 *
 *   - new-job  is always enabled.
 *   - progress is enabled iff a job has been started (`currentJob !== null`).
 *   - results  is enabled iff `result.json` has been loaded (`result !== null`).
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
