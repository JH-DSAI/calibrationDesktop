/**
 * CancelModal — Radix Dialog "Cancel calibration?" confirmation.
 *
 * Per UI-SPEC §Component Interaction States "Cancel confirmation modal" +
 * §Copywriting Contract + §Motion contract item 5:
 *
 *   - Heading: "Cancel calibration?" (Source Serif 4 18px weight 600).
 *   - Body:    "The R worker will be stopped and partial results discarded."
 *              (Inter 14px gray-900).
 *   - Buttons (right-aligned): "Keep running" (secondary) + "Cancel job"
 *                              (destructive bg-red-600).
 *   - "Keep running" gets initial focus.
 *   - Escape closes the modal but does NOT cancel the job (per UI-SPEC).
 *   - Backdrop fades opacity 0 → 0.5 over 150ms standard.
 *   - Dialog opacity 0 → 1 + scale 0.96 → 1 over 200ms decelerate.
 *   - Reduced motion → instant.
 *
 * Built on `@radix-ui/react-dialog` for the focus trap + ARIA wiring.
 */
import * as Dialog from "@radix-ui/react-dialog";
import { motion, useReducedMotion } from "framer-motion";

interface CancelModalProps {
  open: boolean;
  onCancel: () => void;
  onKeepRunning: () => void;
}

const DECELERATE: [number, number, number, number] = [0, 0, 0.2, 1];

export function CancelModal({
  open,
  onCancel,
  onKeepRunning,
}: CancelModalProps): JSX.Element {
  const reduce = useReducedMotion();

  // Backdrop fade 0 → 0.5 / 150ms standard, dialog opacity 0 → 1 + scale
  // 0.96 → 1 / 200ms decelerate.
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
      // Escape / outside-click closes the modal but does NOT cancel the job
      // — onOpenChange runs both paths; the renderer keeps the job running.
      onOpenChange={(next) => {
        if (!next) onKeepRunning();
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
          // Auto-focus "Keep running" per UI-SPEC — Radix runs onOpenAutoFocus
          // before our custom logic, so we override by focusing in onOpenAutoFocus.
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            const btn = document.querySelector<HTMLButtonElement>(
              'button[data-cancel-modal="keep-running"]',
            );
            btn?.focus();
          }}
        >
          <motion.div
            initial={dialogAnim.initial}
            animate={dialogAnim.animate}
            transition={dialogAnim.transition}
            className="fixed left-1/2 top-1/2 z-50 w-[400px] -translate-x-1/2 -translate-y-1/2 rounded-lg bg-white p-6 shadow-lg"
          >
            <Dialog.Title className="font-display text-lg font-semibold leading-snug text-gray-900">
              Cancel calibration?
            </Dialog.Title>
            <Dialog.Description className="mt-2 font-sans text-sm font-normal text-gray-900">
              The R worker will be stopped and partial results discarded.
            </Dialog.Description>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                data-cancel-modal="keep-running"
                onClick={onKeepRunning}
                className="inline-flex h-10 items-center rounded-sm border border-gray-300 bg-white px-4 font-sans text-sm font-normal text-gray-900 hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage"
              >
                Keep running
              </button>
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex h-10 items-center rounded-sm bg-red-600 px-4 font-sans text-sm font-normal text-white hover:bg-red-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage"
              >
                Cancel job
              </button>
            </div>
          </motion.div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export default CancelModal;
