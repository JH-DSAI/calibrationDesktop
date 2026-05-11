/**
 * FailedBanner — terminal "Calibration failed" banner for the Progress view.
 *
 * Per UI-SPEC §Layout View 2 Failed banner + §Copywriting Contract + UI-09:
 *
 *   red-50 bg, red-300 border, p-6, radius-md.
 *   Icon AlertCircle red-500 + heading "Calibration failed" + body =
 *   {worker error message} verbatim + primary button "Start new job".
 *
 * W-1b verbatim pass-through contract:
 *   The body MUST render `props.message` literally via the JSX expression
 *   `{props.message}`. No string transformation, no truncation, no
 *   localization. UI-09 frozen-error contract. The grep gate
 *
 *     grep -E "\{(props\.)?message\}" src/renderer/src/components/FailedBanner.tsx
 *
 *   verifies this in CI.
 *
 * T-05-01 mitigation: rendered inside a `<p>` text node — React escapes
 * untrusted strings by default; we never construct HTML from the message.
 */
import { AlertCircle } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";

interface FailedBannerProps {
  /** The worker's error event message. Rendered verbatim (UI-09 / W-1b). */
  message: string;
  onStartNewJob: () => void;
}

const DECELERATE: [number, number, number, number] = [0, 0, 0.2, 1];

export function FailedBanner(props: FailedBannerProps): JSX.Element {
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
      role="alert"
      aria-live="assertive"
      className="rounded-md border border-red-300 bg-red-50 p-6"
    >
      <div className="flex items-start gap-3">
        <AlertCircle
          aria-hidden="true"
          className="mt-1 h-6 w-6 shrink-0 text-red-500"
        />
        <div className="flex-1">
          <h3 className="font-display text-lg font-semibold leading-snug text-gray-900">
            Calibration failed
          </h3>
          {/* W-1b: render `props.message` verbatim inside a plain text node. */}
          <p className="mt-1 whitespace-pre-wrap font-sans text-sm font-normal text-gray-900">
            {props.message}
          </p>
        </div>
        <button
          type="button"
          onClick={props.onStartNewJob}
          className="inline-flex h-10 shrink-0 items-center rounded-sm bg-jhu-heritage px-4 font-sans text-sm font-normal text-white hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage"
        >
          Start new job
        </button>
      </div>
    </motion.section>
  );
}

export default FailedBanner;
