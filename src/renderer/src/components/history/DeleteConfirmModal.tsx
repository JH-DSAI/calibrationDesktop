/**
 * DeleteConfirmModal — Radix Dialog confirmation for history row deletion.
 *
 * Per UI-SPEC §"Surface 6: Delete Confirm Modal" (Phase 5) and
 * CONTEXT.md D-13 (delete UX) + D-21 (job size line):
 *
 *   - Heading: "Delete this job?" (from FROZEN_STRINGS.history_delete_confirm)
 *   - Body: "This will permanently remove the job directory and all of its files."
 *   - Job size line: "Job size: {X.X} MB" (only when sizeBytes > 0)
 *   - Buttons: Cancel (secondary, gets initial focus per WCAG destructive-dialog
 *     best practice) + Delete (destructive-solid red-600).
 *   - Backdrop: opacity 0 → 0.5 / 150ms standard.
 *   - Dialog: opacity 0 → 1 + scale 0.96 → 1 / 200ms decelerate.
 *   - Reduced motion: instant.
 *   - ESC / outside-click closes without action (Radix default via onOpenChange).
 *
 * T-05-03-01 mitigation: Cancel button receives initial focus, ESC closes,
 * backdrop click closes — only an explicit Delete click commits the action.
 *
 * Pattern mirrors CancelModal.tsx (Phase 2) exactly for structure and animation.
 */
import { useRef } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { motion, useReducedMotion } from "framer-motion";
import { formatSizeMB } from "@/lib/history-format";
import { FROZEN_STRINGS } from "@shared/frozen-strings";

// Split the frozen string into Dialog.Title (first sentence) and
// Dialog.Description (second sentence). The registry value is the
// canonical source of truth for this wording (D-15).
// The two sentences are separated by "? " (question mark-space), so we
// split on that boundary and restore the "?" on the heading half.
const [DELETE_HEADING, DELETE_BODY] = (() => {
  const parts = FROZEN_STRINGS.history_delete_confirm.split("? ", 2);
  // Restore the "?" stripped by split (split on "? " removes the "?" from segment 0).
  return [
    parts[0] !== undefined && parts[1] !== undefined
      ? parts[0] + "?"
      : (parts[0] ?? ""),
    parts[1] ?? "",
  ] as [string, string];
})();

interface DeleteConfirmModalProps {
  open: boolean;
  sizeBytes: number;
  jobIdShort: string;
  onCancel: () => void;
  onConfirm: () => void;
}

const DECELERATE: [number, number, number, number] = [0, 0, 0.2, 1];

export function DeleteConfirmModal({
  open,
  sizeBytes,
  jobIdShort,
  onCancel,
  onConfirm,
}: DeleteConfirmModalProps): JSX.Element {
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const reduce = useReducedMotion();

  const backdropAnim = reduce
    ? { initial: { opacity: 0.5 }, animate: { opacity: 0.5 }, transition: { duration: 0 } }
    : { initial: { opacity: 0 }, animate: { opacity: 0.5 }, transition: { duration: 0.15 } };

  const dialogAnim = reduce
    ? {
        initial: { opacity: 1, scale: 1 },
        animate: { opacity: 1, scale: 1 },
        transition: { duration: 0 },
      }
    : {
        initial: { opacity: 0, scale: 0.96 },
        animate: { opacity: 1, scale: 1 },
        transition: { duration: 0.2, ease: DECELERATE },
      };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onCancel();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay asChild>
          <motion.div
            initial={backdropAnim.initial}
            animate={backdropAnim.animate}
            transition={backdropAnim.transition}
            className="fixed inset-0 z-50 bg-gray-900"
            style={{ opacity: 0.5 }}
          />
        </Dialog.Overlay>
        <Dialog.Content
          asChild
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            cancelBtnRef.current?.focus();
          }}
        >
          <motion.div
            initial={dialogAnim.initial}
            animate={dialogAnim.animate}
            transition={dialogAnim.transition}
            className="fixed left-1/2 top-1/2 z-50 w-[440px] -translate-x-1/2 -translate-y-1/2 rounded-lg bg-white p-8 shadow-lg"
          >
            <Dialog.Title className="font-display text-lg font-semibold leading-snug text-gray-900">
              {DELETE_HEADING}
            </Dialog.Title>
            <Dialog.Description className="mt-2 font-sans text-sm font-normal text-gray-700">
              {DELETE_BODY}
            </Dialog.Description>
            {sizeBytes > 0 ? (
              <p className="mt-2 text-xs text-gray-500">
                Job size: {formatSizeMB(sizeBytes)}
              </p>
            ) : null}
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                ref={cancelBtnRef}
                type="button"
                data-delete-modal="cancel"
                onClick={onCancel}
                className="inline-flex h-10 items-center rounded-sm border border-gray-300 bg-white px-4 font-sans text-sm font-normal text-gray-900 hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage"
                aria-label={`Cancel deletion of job ${jobIdShort}`}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onConfirm}
                className="inline-flex h-10 items-center rounded-sm bg-red-600 px-4 font-sans text-sm font-normal text-white hover:bg-red-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage"
                aria-label={`Confirm deletion of job ${jobIdShort}`}
              >
                Delete
              </button>
            </div>
          </motion.div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export default DeleteConfirmModal;
