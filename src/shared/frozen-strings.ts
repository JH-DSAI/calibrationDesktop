/**
 * Frozen user-facing string registry for Phase 5 Job History (D-15 + D-22).
 *
 * Phase 5 introduces 5 new keys. These strings are:
 *   (a) renderer-side only — they are NOT emitted by the R worker or included
 *       in log.ndjson. The R worker's frozen_error registry (worker/pipeline/cli.R)
 *       is separate and unaffected.
 *   (b) verbatim from UI-SPEC §"Frozen strings — Phase 5" and CONTEXT.md D-15
 *       + D-22. No paraphrasing — these exact bytes must appear in the rendered UI.
 *
 * Do NOT change wording without a planning deviation. Downstream grep gates in
 * plan 05-01 and plan 05-02 acceptance criteria verify these keys exist.
 *
 * To add keys in future phases: append at the end of the object (never reorder
 * existing keys so grep gates remain stable).
 */
export const FROZEN_STRINGS = {
  /**
   * D-15 key 1: DeleteConfirmModal heading + body wording.
   * Rendered verbatim in the modal triggered by the "Delete" button on a
   * non-running History row.
   */
  history_delete_confirm:
    "Delete this job? This will permanently remove the job directory and all of its files.",

  /**
   * D-15 key 2: Error banner shown when history:delete IPC returns ok: false.
   * Displayed at the top of HistoryView above the filter chip row.
   */
  history_delete_failed:
    "Could not delete the job directory. Check that no other program has the folder open.",

  /**
   * D-15 key 3: Tooltip on the disabled Delete button for a running-status row.
   * Also used as the error return value from deleteJob() when the job is live.
   * Surface: `title` attribute on the disabled button (native browser tooltip).
   */
  history_running_cannot_delete: "Cancel the job before deleting.",

  /**
   * D-15 key 4: Error banner shown when history:openFolder IPC returns ok: false.
   * Displayed at the top of HistoryView.
   */
  history_open_folder_failed:
    "Could not open the job folder. The job directory may have been moved or removed outside the app.",

  /**
   * D-22 key 5: Error banner shown when history:reopen IPC returns ok: false
   * (corrupted job directory — neither result.json nor log.ndjson is readable).
   * The banner includes an inline "Open folder" ghost button so the user can
   * inspect the directory manually.
   */
  history_reopen_failed:
    "Could not read this job's files. The job directory may be corrupted.",
} as const;

/** Typed union of all frozen string keys — use to annotate key parameters. */
export type FrozenStringKey = keyof typeof FROZEN_STRINGS;
