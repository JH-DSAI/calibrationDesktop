/**
 * Window-title helpers — UI-SPEC §Window Chrome.
 *
 * Renderer code calls `setWindowTitle(formatXxx(...))` to ask the main process
 * to update the BrowserWindow title via `shell:set-title`. Centralizing the
 * format strings here keeps every Progress-view tick from re-paraphrasing.
 *
 * UI-10 (English only): all strings here are English literals.
 *
 * JOB-07: titles MUST NOT contain CSV row content, the user's input filename,
 * the absolute path of any file, or any value derived from a row. Algorithm
 * names, iteration counts, and frozen state words ("Calibration complete",
 * "Cancelled", "Error") are the only allowed dynamic fragments.
 */

/** Idle title — also reverts to this on view change away from Progress. */
export const IDLE_TITLE = "VA-Calibration Desktop";

/**
 * Display token used in the running window title.
 * Single-mode: one of the three capitalized algorithm labels.
 * Ensemble mode (D-18): see {@link runningEnsembleTitle} — the literal word
 * "ensemble" is used in the title rather than algorithm names.
 */
export type AlgoDisplay = "EAVA" | "InSilicoVA" | "InterVA" | "ensemble";

/**
 * `VA-Calibration Desktop — Running InSilicoVA (iter 2500 / 5000)`
 *
 * Per UI-SPEC §Window Chrome row 2.
 */
export function formatRunningTitle(
  algo: AlgoDisplay,
  iter: number,
  total: number,
): string {
  return (
    "VA-Calibration Desktop — Running " +
    algo +
    " (iter " +
    String(iter) +
    " / " +
    String(total) +
    ")"
  );
}

/**
 * `VA-Calibration Desktop — Running ensemble (iter 2500 / 5000)`
 *
 * Per UI-SPEC §Surface 3 / CONTEXT D-18. "ensemble" is lowercase —
 * the algorithm names are intentionally NOT enumerated in the title
 * because 3 algorithm names plus iter count exceeds reasonable title
 * length on Windows taskbar tooltips.
 */
export function runningEnsembleTitle({
  iter,
  total,
}: {
  iter: number;
  total: number;
}): string {
  return (
    "VA-Calibration Desktop — Running ensemble (iter " +
    String(iter) +
    " / " +
    String(total) +
    ")"
  );
}

/** `VA-Calibration Desktop — Calibration complete` */
export function formatDoneTitle(): string {
  return "VA-Calibration Desktop — Calibration complete";
}

/** `VA-Calibration Desktop — Cancelled` */
export function formatCancelledTitle(): string {
  return "VA-Calibration Desktop — Cancelled";
}

/** `VA-Calibration Desktop — Error` */
export function formatFailedTitle(): string {
  return "VA-Calibration Desktop — Error";
}

/**
 * Ask the main process to update the window title. Safe to call before the
 * preload bridge is ready — falls back to a silent no-op.
 */
export function setWindowTitle(title: string): void {
  if (typeof window !== "undefined" && window.api?.shell?.setTitle) {
    window.api.shell.setTitle(title);
  }
}
