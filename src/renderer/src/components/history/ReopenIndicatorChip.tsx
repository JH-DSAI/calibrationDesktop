/**
 * ReopenIndicatorChip — Inline chip signalling reopen mode in Results /
 * Progress views (Phase 5 Plan 03).
 *
 * Per UI-SPEC §"Surface 7: Reopen Indicator Chip" and CONTEXT.md D-12:
 *
 *   - Results view variant: "Viewing past result — {jobId.slice(0,8)} • {date}"
 *   - Progress view variant: "Viewing past log — {jobId.slice(0,8)} • {date}"
 *   - Pill anatomy: gray-100 bg, gray-200 border, rounded-full, 28px height.
 *   - Gray-400 dot prefix (6px, rounded-full, aria-hidden).
 *   - Text: Inter 14px weight 400 gray-500 (Muted role).
 *   - aria-live="polite" for screen-reader announcement on first render.
 *   - NOT dismissable — disappears when parent unsets reopen mode.
 *   - No motion animation in this component — parent AnimatePresence handles
 *     entrance if desired.
 */
import { formatAbsoluteTime } from "@/lib/history-format";

interface ReopenIndicatorChipProps {
  variant: "result" | "log";
  jobId: string;
  createdAt: string;
}

export function ReopenIndicatorChip({
  variant,
  jobId,
  createdAt,
}: ReopenIndicatorChipProps): JSX.Element {
  const label =
    variant === "result" ? "Viewing past result" : "Viewing past log";
  const jobIdShort = jobId.slice(0, 8);
  const formattedDate = formatAbsoluteTime(createdAt);

  return (
    <div
      role="status"
      aria-live="polite"
      className="inline-flex h-7 items-center rounded-full border border-gray-200 bg-gray-100 px-3 py-1 text-sm font-normal text-gray-500"
    >
      <span
        aria-hidden="true"
        className="mr-2 inline-block h-1.5 w-1.5 rounded-full bg-gray-400"
      />
      {label} — {jobIdShort} • {formattedDate}
    </div>
  );
}

export default ReopenIndicatorChip;
