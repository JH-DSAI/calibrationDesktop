/**
 * EmptyState — three-variant empty-state primitive for the History view.
 *
 * UI-SPEC §"Surface 5: Empty States" (Phase 5):
 *
 * Case A ("zero-jobs"):
 *   Centered block — Clock icon (48px gray-300) + heading "No jobs yet" +
 *   body "Start a new calibration job to see it here." + primary "New job" CTA.
 *   Replaces the table area entirely (filter chip row is NOT rendered).
 *
 * Case B ("zero-filtered"):
 *   In-table single full-width row — "No {status} jobs." + secondary ghost
 *   "Show all" button that resets historyFilter to "all".
 *
 * Case C ("error"):
 *   Top-of-view banner (red-50 / red-300 / AlertCircle) — "Could not load job
 *   history" heading + {message} body + "Try again" secondary button. When
 *   `onOpenFolder` is defined, also renders an "Open folder" ghost button
 *   (LOCKED per UI-SPEC §"Error Rendering Rules" — required for the
 *   history_reopen_failed path where a specific jobId is known).
 */
import { AlertCircle, Clock } from "lucide-react";
import type { JobStatus } from "@shared/contracts";
import { Button } from "@/components/ui/Button";

type EmptyStateProps =
  | {
      variant: "zero-jobs";
      onCreateNewJob: () => void;
    }
  | {
      variant: "zero-filtered";
      status: JobStatus;
      onShowAll: () => void;
    }
  | {
      variant: "error";
      message: string;
      onRetry: () => void;
      /**
       * When supplied, renders an "Open folder" ghost button so the user can
       * inspect the directory manually. LOCKED by UI-SPEC §"Error Rendering
       * Rules" — exposed even though only Plan 03's reopen-failed path
       * supplies it. Omit when no specific jobId is known (generic fetch errors).
       */
      onOpenFolder?: () => void;
    };

export function EmptyState(props: EmptyStateProps): JSX.Element {
  if (props.variant === "zero-jobs") {
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-16 text-center">
        <Clock className="h-12 w-12 text-gray-300" aria-hidden="true" />
        <h3 className="font-display text-lg font-semibold text-gray-900">
          No jobs yet
        </h3>
        <p className="font-sans text-sm font-normal text-gray-500">
          Start a new calibration job to see it here.
        </p>
        <Button variant="primary" size="sm" onClick={props.onCreateNewJob}>
          New job
        </Button>
      </div>
    );
  }

  if (props.variant === "zero-filtered") {
    return (
      <tr>
        <td colSpan={7}>
          <div className="flex items-center gap-4 px-4 py-5" style={{ minHeight: 64 }}>
            <span className="font-sans text-sm text-gray-500">
              No {props.status} jobs.
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={props.onShowAll}
              className="text-gray-600 underline-offset-2 hover:underline"
            >
              Show all
            </Button>
          </div>
        </td>
      </tr>
    );
  }

  // variant === "error"
  return (
    <div
      className="flex flex-col gap-3 rounded-md border border-red-300 bg-red-50 p-4"
      role="alert"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 flex-shrink-0 text-red-500" aria-hidden="true" />
        <div className="flex flex-col gap-1">
          <p className="font-sans text-sm font-semibold text-gray-900">
            Could not load job history
          </p>
          <p className="font-sans text-sm text-gray-700">{props.message}</p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Button variant="secondary" size="sm" onClick={props.onRetry}>
          Try again
        </Button>
        {props.onOpenFolder !== undefined && (
          <button
            type="button"
            onClick={props.onOpenFolder}
            className={[
              "inline-flex items-center justify-center rounded-sm",
              "h-8 px-3 text-sm font-sans font-normal",
              "bg-transparent border border-gray-300 text-gray-700",
              "hover:bg-gray-50 transition-colors duration-150 ease-out",
              "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage",
            ].join(" ")}
          >
            Open folder
          </button>
        )}
      </div>
    </div>
  );
}

export default EmptyState;
