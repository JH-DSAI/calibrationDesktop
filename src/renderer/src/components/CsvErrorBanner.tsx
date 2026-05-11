/**
 * CsvErrorBanner — aggregated row-error banner (UI-SPEC §Error Rendering Rules
 * "Top-of-section banner"; CONTEXT.md D-04).
 *
 * Renders above the file drop zone inside the File section of the New Job
 * card. Lists every aggregated row-error line verbatim from DESIGN.md §5
 * wording ("Row {n} has an empty ID." pattern). Animated in per UI-SPEC
 * Motion contract item 6: y: -8 → 0 + opacity 0 → 1 over 200ms decelerate.
 * Suppressed under `useReducedMotion()`.
 *
 * Styling:
 *   - red-50 bg, red-300 1px border, radius-md, p-4.
 *   - Header: AlertCircle red-500 18px + "{N} row errors" (Source Serif 4 18px / 600).
 *   - Body: scrollable list, max-h-[200px] overflow-y-auto, monospace 14px gray-900.
 */
import { AlertCircle } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";

interface CsvErrorBannerProps {
  errors: string[];
}

export function CsvErrorBanner({ errors }: CsvErrorBannerProps): JSX.Element | null {
  const reduce = useReducedMotion();
  if (errors.length === 0) return null;

  const initial = reduce ? { opacity: 0 } : { opacity: 0, y: -8 };
  const animate = reduce ? { opacity: 1 } : { opacity: 1, y: 0 };
  const transition = reduce
    ? { duration: 0 }
    : { duration: 0.2, ease: [0, 0, 0.2, 1] as [number, number, number, number] };

  return (
    <motion.div
      initial={initial}
      animate={animate}
      transition={transition}
      role="alert"
      aria-live="polite"
      className="rounded-md border border-red-300 bg-red-50 p-4"
    >
      <div className="flex items-center gap-2">
        <AlertCircle aria-hidden="true" className="h-[18px] w-[18px] text-red-500" />
        <h3 className="font-display text-lg font-semibold leading-snug text-gray-900">
          {errors.length} row errors
        </h3>
      </div>
      <ul
        className="mt-3 max-h-[200px] overflow-y-auto font-mono text-sm font-normal text-gray-900"
        aria-label="CSV row errors"
      >
        {errors.map((line, i) => (
          <li key={i} className="py-0.5">
            {line}
          </li>
        ))}
      </ul>
    </motion.div>
  );
}

export default CsvErrorBanner;
