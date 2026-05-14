/**
 * ViewSwitcher — renders the currently-selected view (new-job / progress /
 * results / history) from `useAppStore`, wrapped in Framer Motion
 * `<AnimatePresence>` for the cross-view transition (UI-SPEC §Motion Contract
 * item 1: opacity + y 6, 250ms standard).
 *
 * Phase 5 (D-18): Added `view === "history"` branch rendering `<HistoryView />`.
 *
 * ============================================================================
 *  FROZEN AFTER PLAN 02-02 (B-2 parallel-safety contract).
 *
 *  Plans 02-04 / 02-05 / 02-06 each replace ONLY their own view file
 *  (NewJobView / ProgressView / ResultsView) in place. They must NOT edit
 *  this file. Re-imports remain stable because each view exports the same
 *  default export name across the stub → real swap.
 * ============================================================================
 *
 * Reduced-motion: the y-translation collapses to 0 under
 * `prefers-reduced-motion: reduce`; opacity remains.
 */
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useAppStore } from "../store";
import NewJobView from "../views/NewJobView";
import ProgressView from "../views/ProgressView";
import ResultsView from "../views/ResultsView";
import HistoryView from "../views/HistoryView";

export function ViewSwitcher(): JSX.Element {
  const view = useAppStore((s) => s.currentView);
  const reduce = useReducedMotion();

  const yIn = reduce ? 0 : 6;
  const duration = reduce ? 0 : 0.25;
  const ease: [number, number, number, number] = [0.4, 0, 0.2, 1];

  return (
    <AnimatePresence mode="wait">
      {view === "new-job" ? (
        <motion.div
          key="new-job"
          initial={{ opacity: 0, y: yIn }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: yIn }}
          transition={{ duration, ease }}
          role="tabpanel"
          aria-labelledby="tab-new-job"
        >
          <NewJobView />
        </motion.div>
      ) : null}
      {view === "progress" ? (
        <motion.div
          key="progress"
          initial={{ opacity: 0, y: yIn }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: yIn }}
          transition={{ duration, ease }}
          role="tabpanel"
          aria-labelledby="tab-progress"
        >
          <ProgressView />
        </motion.div>
      ) : null}
      {view === "results" ? (
        <motion.div
          key="results"
          initial={{ opacity: 0, y: yIn }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: yIn }}
          transition={{ duration, ease }}
          role="tabpanel"
          aria-labelledby="tab-results"
        >
          <ResultsView />
        </motion.div>
      ) : null}
      {view === "history" ? (
        <motion.div
          key="history"
          initial={{ opacity: 0, y: yIn }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: yIn }}
          transition={{ duration, ease }}
          role="tabpanel"
          aria-labelledby="tab-history"
        >
          <HistoryView />
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

export default ViewSwitcher;
