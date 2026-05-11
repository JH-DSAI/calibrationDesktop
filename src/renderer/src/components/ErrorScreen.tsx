/**
 * ErrorScreen — full-viewport blocking overlay shown when a startup gate
 * fails before any view can render. Phase 2 uses this only for the Rscript
 * probe failure (D-14). It is NOT used for recoverable runtime errors —
 * those go through <ErrorBoundary>.
 *
 * UI-SPEC: banner palette (red-50 bg, red-300 border, AlertCircle icon),
 * Source Serif 4 18px/600 heading, Inter 14px body, monospace instructions
 * panel. ARIA: role="alertdialog", aria-modal="true", labelledby → heading id.
 *
 * No CTA — Phase 2 does not support live retry; user must restart the app.
 */
import { AlertCircle } from "lucide-react";
import { useId } from "react";

/**
 * Canonical D-14 startup-gate title. Exported so App.tsx can reference the
 * same literal (`title={RSCRIPT_NOT_FOUND_TITLE}`) and so the W-6 acceptance
 * grep matches a real export, not just a JSDoc note. UI-10 (English only).
 */
export const RSCRIPT_NOT_FOUND_TITLE = "Rscript not found";

interface ErrorScreenProps {
  /** Heading text. For the Rscript probe failure pass `RSCRIPT_NOT_FOUND_TITLE`. */
  title: string;
  /** Body paragraph — the human-readable reason. */
  message: string;
  /** Optional remediation block, rendered in monospace inside a gray-50 panel. */
  instructions?: string;
}

export function ErrorScreen({
  title,
  message,
  instructions,
}: ErrorScreenProps): JSX.Element {
  const headingId = useId();
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={headingId}
      className="fixed inset-0 z-50 flex items-center justify-center bg-white p-6"
    >
      <div
        className="w-full max-w-[560px] rounded-md border border-red-300 bg-red-50 p-8 shadow-sm"
      >
        <div className="flex items-start gap-4">
          <AlertCircle
            className="mt-1 h-8 w-8 flex-shrink-0 text-red-500"
            aria-hidden="true"
          />
          <div className="flex-1">
            <h1
              id={headingId}
              className="font-display text-lg font-semibold text-gray-900"
            >
              {title}
            </h1>
            <p className="mt-2 font-sans text-sm text-gray-900">{message}</p>
            {instructions ? (
              <pre
                className="mt-4 whitespace-pre-wrap rounded-md bg-gray-50 p-4 font-mono text-[13px] text-gray-700"
              >
                {instructions}
              </pre>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

export default ErrorScreen;
