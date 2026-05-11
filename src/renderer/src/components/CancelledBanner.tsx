/**
 * CancelledBanner — terminal "Cancelled" banner for the Progress view.
 *
 * Per UI-SPEC §Layout View 2 Cancelled banner + §Copywriting Contract:
 *
 *   amber-50 bg, amber-300 border, p-6, radius-md.
 *   Icon AlertTriangle amber-500 + heading "Cancelled" + body
 *   "This calibration was cancelled. Partial results have been discarded."
 *   + primary button "Start new job".
 */
import { AlertTriangle } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";

interface CancelledBannerProps {
  onStartNewJob: () => void;
}

const DECELERATE: [number, number, number, number] = [0, 0, 0.2, 1];

export function CancelledBanner({
  onStartNewJob,
}: CancelledBannerProps): JSX.Element {
  const reduce = useReducedMotion();
  const initial = reduce ? { opacity: 0 } : { opacity: 0, y: -8 };
  const animate = reduce ? { opacity: 1 } : { opacity: 1, y: 0 };
  const transition = reduce
    ? { duration: 0 }
    : { duration: 0.2, ease: DECELERATE };

  return (
    <motion.section
      initial={initial}
      animate={animate}
      transition={transition}
      role="status"
      aria-live="polite"
      className="rounded-md border border-amber-300 bg-amber-50 p-6"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle
          aria-hidden="true"
          className="mt-1 h-6 w-6 shrink-0 text-amber-500"
        />
        <div className="flex-1">
          <h3 className="font-display text-lg font-semibold leading-snug text-gray-900">
            Cancelled
          </h3>
          <p className="mt-1 font-sans text-sm font-normal text-gray-900">
            This calibration was cancelled. Partial results have been discarded.
          </p>
        </div>
        <button
          type="button"
          onClick={onStartNewJob}
          className="inline-flex h-10 shrink-0 items-center rounded-sm bg-jhu-heritage px-4 font-sans text-sm font-normal text-white hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage"
        >
          Start new job
        </button>
      </div>
    </motion.section>
  );
}

export default CancelledBanner;
