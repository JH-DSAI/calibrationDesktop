/**
 * ProgressView — Phase 2 live calibration screen.
 *
 * Replaces the 02-02 stub. Subscribes to `job:progress` ndjson events,
 * renders a 6-step phase strip + determinate MCMC bar + scrolling log +
 * Cancel button. On terminal events shows a Done / Failed / Cancelled
 * banner.
 *
 * Wiring (per UI-SPEC §Layout View 2 + 02-CONTEXT D-05..D-08):
 *
 *   1. On mount with `currentJob`:
 *      - Call `driveStoreFromProgress(jobId)` so the store stays in sync
 *        (progressEvents + mcmcProgress).
 *      - Subscribe again locally for side-effects that don't belong in
 *        the store: window-title updates, status transitions, error
 *        message capture, fetchResult on done.
 *   2. On each `vacalibration` MCMC progress event: setWindowTitle(
 *      formatRunningTitle(displayAlgo, iter, total)).
 *   3. On `done`: status → "done"; setWindowTitle(formatDoneTitle());
 *      fetchResult(jobId) → setResult(result), setResultFiles(files).
 *      Do NOT auto-navigate to Results (D-07 — the user clicks "View
 *      Results" on the banner).
 *   4. On `error`: status → "failed"; setWindowTitle(formatFailedTitle());
 *      store `event.message` so FailedBanner can render it verbatim.
 *   5. Cancel button opens CancelModal. Confirm → cancelJob(jobId) +
 *      status → "cancelled" + setWindowTitle(formatCancelledTitle()).
 *      LogContainer gets `cancelLine` so the literal "Cancelled by user."
 *      line is appended (W-1a anchor — the literal also lives in this
 *      file via the CANCEL_LOG_LINE constant for the grep gate).
 *   6. Empty state ("No job in progress.") — defense in depth; the
 *      Progress tab is disabled when currentJob is null, but a navigation
 *      bug shouldn't crash the renderer.
 *
 * Phase 5 Plan 03 additions (D-10 reopen mode — terminal log replay):
 *
 *   - When reopenedJobId is set, HistoryView's onReopen has hydrated
 *     progressEvents with events from log.ndjson before navigating here.
 *   - The IPC subscription useEffect short-circuits in reopen mode.
 *   - Status is derived from reopenedTerminalStatus (cancelled / failed).
 *   - lastErrorMessage for FailedBanner is derived by scanning the
 *     pre-hydrated progressEvents backwards (same existing logic).
 *   - ReopenIndicatorChip is shown above the PhaseStrip.
 *   - currentJob may be null in reopen mode (D-12 LOCKED): the early-
 *     return guard is refined to `if (!currentJob && !reopenedJobId)`.
 *   - Cancel button is hidden (status is never "running" in reopen mode).
 *   - NOTE on running-row Reopen (D-10 BRANCH 1): when HistoryView's
 *     onReopen short-circuits for a running row via setView("progress"),
 *     reopenedJobId remains null and currentJob is the live run. The
 *     existing live-progress path runs completely unchanged.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAppStore } from "../store";
import {
  cancelJob,
  driveStoreFromProgress,
  fetchResult,
  subscribeProgress,
} from "../lib/job-api";
import {
  formatCancelledTitle,
  formatDoneTitle,
  formatFailedTitle,
  formatRunningTitle,
  runningEnsembleTitle,        // NEW — D-18 ensemble running title
  setWindowTitle,
  type AlgoDisplay,
} from "../lib/title";
import { useElapsedSince } from "../lib/elapsed";
import { parseMcmcProgress } from "../lib/mcmc-parse";
import type { Algorithm } from "@shared/contracts";
import { PhaseStrip } from "../components/PhaseStrip";
import { McmcProgressBar } from "../components/McmcProgressBar";
import { LogContainer } from "../components/LogContainer";
import { CancelModal } from "../components/CancelModal";
import { DoneBanner } from "../components/DoneBanner";
import { FailedBanner } from "../components/FailedBanner";
import { CancelledBanner } from "../components/CancelledBanner";
import { ReopenIndicatorChip } from "../components/history/ReopenIndicatorChip";

// View-local terminal status. Independent of the store (we don't want to
// touch the store's append-only contract from this plan; the store's
// JobRecord.status is set by NewJobView at startup and isn't a setter).
type ViewStatus = "running" | "done" | "cancelled" | "failed";

// W-1a literal anchor — the rendered cancel log line. Passed to LogContainer
// as the `cancelLine` prop when the run is cancelled.
//   "Cancelled by user."
const CANCEL_LOG_LINE = "Cancelled by user.";

const ALGO_DISPLAY: Record<Algorithm, AlgoDisplay> = {
  eava: "EAVA",
  insilicova: "InSilicoVA",
  interva: "InterVA",
};

export default function ProgressView(): JSX.Element {
  const currentJob = useAppStore((s) => s.currentJob);
  const progressEvents = useAppStore((s) => s.progressEvents);
  const mcmcProgress = useAppStore((s) => s.mcmcProgress);
  const setView = useAppStore((s) => s.setView);
  const setResult = useAppStore((s) => s.setResult);
  const setResultFiles = useAppStore((s) => s.setResultFiles);
  const resetForNewJob = useAppStore((s) => s.resetForNewJob);
  const reopenedJobId = useAppStore((s) => s.reopenedJobId);
  const reopenedCreatedAt = useAppStore((s) => s.reopenedCreatedAt);
  const reopenedTerminalStatus = useAppStore((s) => s.reopenedTerminalStatus);

  const [status, setStatus] = useState<ViewStatus>("running");
  const [cancelModalOpen, setCancelModalOpen] = useState<boolean>(false);
  const fetchingResult = useRef<boolean>(false);

  const displayAlgo: AlgoDisplay = useMemo(() => {
    if (!currentJob) return "EAVA";
    const algo = currentJob.jobJson.params.algorithm;
    // Post-04-03: JobParams.algorithm widens to Algorithm | Algorithm[]. The
    // displayAlgo slot is single-mode-only (Phase 2 single-mode running title).
    // For ensemble (array), fall back to the first algorithm's display name;
    // the title call-site routes to runningEnsembleTitle instead so this
    // fallback is never actually rendered as the title.
    if (Array.isArray(algo)) {
      const first = algo[0];
      return first != null ? ALGO_DISPLAY[first] : "EAVA";
    }
    return ALGO_DISPLAY[algo];
  }, [currentJob]);

  // Re-derive the active phase from the latest progress event so we know
  // whether to show the MCMC bar.
  // WR-10: cap the backward scan to the last 64 entries. With ~10 events/sec
  // and a 5000-entry cap on the store, the unbounded scan walks the full
  // array on each tick (50k iterations/sec at steady state). 64 is large
  // enough to skip any plausible run of trailing non-progress events
  // (mostly `done` is the only non-progress terminator) while keeping the
  // re-render cost O(1) per tick.
  const latestPhase = useMemo(() => {
    const start = progressEvents.length - 1;
    const end = Math.max(0, start - 64);
    for (let i = start; i >= end; i--) {
      const e = progressEvents[i];
      if (e && e.type === "progress") return e.phase;
    }
    return null;
  }, [progressEvents]);

  // Live-mode error message captured imperatively from the subscribeProgress
  // handler (see useEffect below). Unused in reopen mode.
  const [liveErrorMessage, setLiveErrorMessage] = useState<string>("");

  // Derive lastErrorMessage in the render path to avoid the stale-closure
  // problem that arises when reading `progressEvents` inside a useEffect whose
  // dependency array does not include `progressEvents` (CR-01 fix).
  // In reopen mode: scan pre-hydrated progressEvents for the last error event.
  // In live mode: use the imperatively-captured liveErrorMessage from the IPC handler.
  const lastErrorMessage = useMemo(() => {
    if (reopenedJobId !== null) {
      const lastErr = [...progressEvents].reverse().find((e) => e.type === "error");
      return lastErr?.message ?? "";
    }
    return liveErrorMessage;
  }, [reopenedJobId, progressEvents, liveErrorMessage]);

  // Subscribe to the IPC stream on mount. Two subscribers:
  //   1. driveStoreFromProgress — keeps progressEvents + mcmcProgress in sync.
  //   2. local handler — window title, status transitions, fetchResult, error msg.
  // BL-01 — Reset view-local state when currentJob changes (consecutive runs).
  // `status` and `fetchingResult` are component-local; if the view stays mounted
  // across a Run→Progress→Done→New-job→Run loop, stale values from the previous
  // run would leak into the new one (banner shown until first event; fetchResult
  // silently blocked because `fetchingResult` is still true).
  //
  // Phase 5 Plan 03: In reopen mode (reopenedJobId !== null), skip IPC
  // subscription and derive status from reopenedTerminalStatus instead.
  useEffect(() => {
    // Reopen mode — terminal log replay, no IPC subscription needed.
    if (reopenedJobId !== null) {
      setStatus(reopenedTerminalStatus === "failed" ? "failed" : "cancelled");
      // lastErrorMessage is now derived in the render path (useMemo above),
      // so no setLastErrorMessage call is needed here.
      return;
    }

    if (!currentJob) return;
    setStatus("running");
    setLiveErrorMessage("");
    fetchingResult.current = false;
    const unsubscribeStore = driveStoreFromProgress(currentJob.id);

    // Compute stable isEnsemble flag to route title formatter (D-18).
    const isEnsemble = Array.isArray(currentJob.jobJson.params.algorithm);

    const unsubscribeLocal = subscribeProgress(currentJob.id, (event) => {
      if (event.type === "progress") {
        if (event.phase === "vacalibration") {
          const parsed = parseMcmcProgress(event);
          if (parsed) {
            if (isEnsemble) {
              setWindowTitle(
                runningEnsembleTitle({ iter: parsed.iter, total: parsed.total }),
              );
            } else {
              setWindowTitle(
                formatRunningTitle(displayAlgo, parsed.iter, parsed.total),
              );
            }
          }
        }
        return;
      }
      if (event.type === "done") {
        setStatus("done");
        setWindowTitle(formatDoneTitle());
        // Pull result.json + file metadata into the store so the Results
        // view can render without re-fetching. D-07: do NOT auto-navigate.
        if (!fetchingResult.current) {
          fetchingResult.current = true;
          void fetchResult(currentJob.id).then((res) => {
            if (res.ok) {
              setResult(res.result);
              setResultFiles(res.files);
            }
          });
        }
        return;
      }
      // type === "error"
      setStatus("failed");
      setLiveErrorMessage(event.message);
      setWindowTitle(formatFailedTitle());
    });

    return () => {
      unsubscribeStore();
      unsubscribeLocal();
    };
  }, [currentJob, displayAlgo, setResult, setResultFiles, reopenedJobId, reopenedTerminalStatus]);

  const onCancelClick = useCallback((): void => {
    setCancelModalOpen(true);
  }, []);

  const onConfirmCancel = useCallback(async (): Promise<void> => {
    setCancelModalOpen(false);
    if (!currentJob) return;
    const res = await cancelJob(currentJob.id);
    // Flip status regardless of the response — the main process owns the
    // actual SIGTERM/SIGKILL escalation; if the cancel call failed (e.g.,
    // the worker already exited), the renderer should still reflect the
    // user's intent.
    setStatus("cancelled");
    setWindowTitle(formatCancelledTitle());
    if (!res.ok) {
      // We surface this through the log line — full diagnostics live in
      // the main log file (electron-log).
      // (No banner change; CancelledBanner is correct UX for cancel-intent.)
    }
  }, [currentJob]);

  const onKeepRunning = useCallback((): void => {
    setCancelModalOpen(false);
  }, []);

  const onViewResults = useCallback((): void => {
    setView("results");
  }, [setView]);

  const onStartNewJob = useCallback((): void => {
    resetForNewJob();
    setView("new-job");
  }, [resetForNewJob, setView]);

  // Hooks must run unconditionally — call them BEFORE the empty-state
  // early return below (React Rules of Hooks).
  const elapsed = useElapsedSince(
    currentJob ? currentJob.startedAt : null,
    status === "running",
  );

  // ---------- Empty state (defense in depth) ----------
  // In reopen mode (reopenedJobId !== null), currentJob may be null (D-12).
  // Only show the empty state when BOTH currentJob is null AND not in reopen mode.
  if (!currentJob && reopenedJobId === null) {
    return (
      <section className="mx-auto max-w-[720px] p-12 text-center">
        <h2 className="font-display text-lg font-semibold text-gray-900">
          No job in progress.
        </h2>
        <p className="mt-2 font-sans text-sm text-gray-500">
          Start one from the New job tab.
        </p>
        <button
          type="button"
          onClick={() => setView("new-job")}
          className="mt-4 inline-flex h-10 items-center rounded-sm border border-gray-300 bg-white px-4 font-sans text-sm text-gray-900 hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage"
        >
          Go to New job
        </button>
      </section>
    );
  }

  const showMcmcBar =
    status === "running" && latestPhase === "vacalibration" && mcmcProgress !== null;
  const showCancelLogLine = status === "cancelled" ? CANCEL_LOG_LINE : null;

  return (
    <section className="space-y-6 p-8">
      <header className="flex items-center justify-between">
        <h2 className="font-display text-lg font-semibold leading-snug text-gray-900">
          Progress
        </h2>
        <span className="font-sans text-sm text-gray-700">
          Elapsed: <span className="font-mono">{elapsed}</span>
        </span>
      </header>

      {/* Reopen indicator chip — shown when replaying a past terminal log (D-12) */}
      {reopenedJobId !== null && reopenedCreatedAt !== null ? (
        <div className="mb-2">
          <ReopenIndicatorChip
            variant="log"
            jobId={reopenedJobId}
            createdAt={reopenedCreatedAt}
          />
        </div>
      ) : null}

      <PhaseStrip events={progressEvents} />

      <McmcProgressBar
        iter={mcmcProgress?.iter ?? 0}
        total={mcmcProgress?.total ?? 0}
        visible={showMcmcBar}
      />

      <LogContainer events={progressEvents} cancelLine={showCancelLogLine} />

      <div className="flex justify-end">
        {/* Cancel button is automatically hidden in reopen mode since
            status is "cancelled" or "failed" (never "running") */}
        {status === "running" ? (
          <button
            type="button"
            onClick={onCancelClick}
            className="inline-flex h-10 items-center rounded-sm border border-red-500 bg-white px-4 font-sans text-sm font-normal text-red-500 hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage"
          >
            Cancel
          </button>
        ) : null}
      </div>

      {status === "done" ? <DoneBanner onViewResults={onViewResults} /> : null}
      {status === "failed" ? (
        <FailedBanner
          message={lastErrorMessage}
          onStartNewJob={onStartNewJob}
        />
      ) : null}
      {status === "cancelled" ? (
        <CancelledBanner onStartNewJob={onStartNewJob} />
      ) : null}

      <CancelModal
        open={cancelModalOpen}
        onCancel={onConfirmCancel}
        onKeepRunning={onKeepRunning}
      />
    </section>
  );
}
