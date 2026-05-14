/**
 * StatusBadge — compact inline badge showing a job's current status.
 *
 * UI-SPEC §"Status badge color map" (Phase 5):
 *   done      → green-50 / green-700 / green-300 border + CheckCircle2 green-500
 *   running   → jhu-spirit@10% / blue-700 / jhu-spirit border + Loader2 spinning
 *   cancelled → amber-50 / amber-700 / amber-300 border + AlertTriangle amber-500
 *   failed    → red-50 / red-700 / red-300 border + AlertCircle red-500
 *
 * Badge anatomy: [icon 12px] [status label], gap-1 (4px), h-5, px-2 py-1,
 * rounded-full per UI-SPEC §"Badge anatomy".
 *
 * Reduced motion: the Loader2 spin is suppressed when useReducedMotion() is true.
 */
import { useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import type { JobStatus } from "@shared/contracts";

interface StatusBadgeProps {
  status: JobStatus;
}

export function StatusBadge({ status }: StatusBadgeProps): JSX.Element {
  const reduce = useReducedMotion();

  if (status === "done") {
    return (
      <span
        role="status"
        aria-label="done"
        className="inline-flex items-center gap-1 h-5 px-2 py-1 rounded-full border font-sans text-xs bg-green-50 text-green-700 border-green-300"
      >
        <CheckCircle2 className="h-3 w-3 text-green-500" aria-hidden="true" />
        done
      </span>
    );
  }

  if (status === "running") {
    return (
      <span
        role="status"
        aria-label="running"
        className="inline-flex items-center gap-1 h-5 px-2 py-1 rounded-full border font-sans text-xs bg-[#EBF5FC] text-blue-700 border-jhu-spirit"
      >
        <Loader2
          className={`h-3 w-3 text-jhu-spirit${reduce ? "" : " animate-spin"}`}
          aria-hidden="true"
        />
        running
      </span>
    );
  }

  if (status === "cancelled") {
    return (
      <span
        role="status"
        aria-label="cancelled"
        className="inline-flex items-center gap-1 h-5 px-2 py-1 rounded-full border font-sans text-xs bg-amber-50 text-amber-700 border-amber-300"
      >
        <AlertTriangle className="h-3 w-3 text-amber-500" aria-hidden="true" />
        cancelled
      </span>
    );
  }

  // failed (or any unknown status falls through to failed display)
  return (
    <span
      role="status"
      aria-label="failed"
      className="inline-flex items-center gap-1 h-5 px-2 py-1 rounded-full border font-sans text-xs bg-red-50 text-red-700 border-red-300"
    >
      <AlertCircle className="h-3 w-3 text-red-500" aria-hidden="true" />
      failed
    </span>
  );
}

export default StatusBadge;
