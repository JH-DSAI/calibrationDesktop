/**
 * DoneBanner — terminal "Calibration complete" banner for the Progress view.
 *
 * Per UI-SPEC §Layout View 2 Done banner + §Copywriting Contract + §Motion
 * contract item 6 + D-07:
 *
 *   green-50 bg, green-300 border, p-6, radius-md.
 *   Icon CheckCircle2 green-500 + heading "Calibration complete" + body
 *   "All output files are ready in the job directory." +
 *   primary button "View Results" (bg-jhu-heritage).
 *
 *   D-07: Clicking "View Results" navigates to Results — does NOT auto-
 *   navigate on done. The button click is the user's explicit intent.
 *
 *   Animates in via Framer Motion: y -8 → 0 + opacity 0 → 1 over 200ms
 *   decelerate. Suppressed under useReducedMotion().
 */
import { CheckCircle2 } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";

interface DoneBannerProps {
  onViewResults: () => void;
}

const DECELERATE: [number, number, number, number] = [0, 0, 0.2, 1];

export function DoneBanner({ onViewResults }: DoneBannerProps): JSX.Element {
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
      className="rounded-md border border-green-300 bg-green-50 p-6"
    >
      <div className="flex items-start gap-3">
        <CheckCircle2
          aria-hidden="true"
          className="mt-1 h-6 w-6 shrink-0 text-green-500"
        />
        <div className="flex-1">
          <h3 className="font-display text-lg font-semibold leading-snug text-gray-900">
            Calibration complete
          </h3>
          <p className="mt-1 font-sans text-sm font-normal text-gray-900">
            All output files are ready in the job directory.
          </p>
        </div>
        <button
          type="button"
          onClick={onViewResults}
          className="inline-flex h-10 shrink-0 items-center rounded-sm bg-jhu-heritage px-4 font-sans text-sm font-normal text-white hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage"
        >
          View Results
        </button>
      </div>
    </motion.section>
  );
}

export default DoneBanner;
