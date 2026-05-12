/**
 * AboutDialog - Phase 3 plan 03-01.
 *
 * Radix Dialog modal triggered from the TopBar's "About" button. On open
 * (re-mount), fetches diagnostics via window.api.shell.getDiagnostics() and
 * renders the result as a two-column key/value table.
 *
 * Per the plan and CONTEXT.md `<specifics>`, the panel surfaces:
 *   - Application version (from package.json via app.getVersion())
 *   - Build commit + timestamp (from build/build-info.json or env vars)
 *   - Platform + Electron version
 *   - Rscript path + R version (best-effort spawnSync)
 *   - JAVA_HOME (read from the user's environment / packaged-mode override)
 *   - vacalibration version (best-effort spawnSync)
 *   - Stan model file sizes + mtimes for seqcalib.rds + seqcalib_mmat.rds
 *
 * Each open re-fetches: the dialog does NOT cache between open/close cycles so
 * a newly-set JAVA_HOME or swapped R reflects immediately on the next view.
 *
 * UI-10: every visible string is English. No i18n table.
 */
import * as Dialog from "@radix-ui/react-dialog";
import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import type { DiagnosticsPayload } from "@/types/window-api";

interface AboutDialogProps {
  open: boolean;
  onClose: () => void;
}

const DECELERATE: [number, number, number, number] = [0, 0, 0.2, 1];

type FetchState =
  | { status: "loading" }
  | { status: "ok"; diagnostics: DiagnosticsPayload }
  | { status: "error"; error: string };

function formatBytes(n: number | null): string {
  if (n === null) return "missing";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function renderStanRow(row: {
  file: string;
  sizeBytes: number | null;
  mtime: string | null;
}): string {
  if (row.sizeBytes === null) return "missing";
  return `${formatBytes(row.sizeBytes)} - ${row.mtime ?? "-"}`;
}

export function AboutDialog({ open, onClose }: AboutDialogProps): JSX.Element {
  const reduce = useReducedMotion();
  const [fetchState, setFetchState] = useState<FetchState>({
    status: "loading",
  });

  // Re-fetch every time the dialog re-opens so a newly-set JAVA_HOME or
  // swapped R reflects on the next view (no persistent cache).
  useEffect(() => {
    if (!open) {
      // Reset state when closed so a re-open shows the loading state first.
      setFetchState({ status: "loading" });
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await window.api.shell.getDiagnostics();
        if (cancelled) return;
        if (res.ok) {
          setFetchState({ status: "ok", diagnostics: res.diagnostics });
        } else {
          setFetchState({ status: "error", error: res.error });
        }
      } catch (err: unknown) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        setFetchState({ status: "error", error: msg });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  const backdropAnim = reduce
    ? {
        initial: { opacity: 0.5 },
        animate: { opacity: 0.5 },
        transition: { duration: 0 },
      }
    : {
        initial: { opacity: 0 },
        animate: { opacity: 0.5 },
        transition: { duration: 0.15 },
      };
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

  const d =
    fetchState.status === "ok" ? fetchState.diagnostics : null;

  const rows: Array<{ label: string; value: string; mono?: boolean }> = d
    ? [
        { label: "Application version", value: d.appVersion },
        { label: "Build commit", value: d.commitSha ?? "-", mono: true },
        { label: "Build timestamp", value: d.buildTimestamp ?? "-", mono: true },
        { label: "Platform", value: d.platform },
        { label: "Electron", value: d.electronVersion ?? "-" },
        { label: "Rscript path", value: d.rscriptPath ?? "-", mono: true },
        { label: "R version", value: d.rVersion ?? "-" },
        { label: "JAVA_HOME", value: d.javaHome ?? "-", mono: true },
        {
          label: "vacalibration version",
          value: d.vacalibrationVersion ?? "-",
        },
        {
          label: "Stan: seqcalib.rds",
          value: renderStanRow(d.stanModels[0] ?? {
            file: "seqcalib.rds",
            sizeBytes: null,
            mtime: null,
          }),
          mono: true,
        },
        {
          label: "Stan: seqcalib_mmat.rds",
          value: renderStanRow(d.stanModels[1] ?? {
            file: "seqcalib_mmat.rds",
            sizeBytes: null,
            mtime: null,
          }),
          mono: true,
        },
      ]
    : [];

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay asChild>
          {/* WR-02: do NOT set inline style.opacity — it pins the initial
              render at 0.5 and breaks framer-motion's fade-in. The
              `animate={{ opacity: 0.5 }}` prop drives the final value. */}
          <motion.div
            initial={backdropAnim.initial}
            animate={backdropAnim.animate}
            transition={backdropAnim.transition}
            className="fixed inset-0 z-50 bg-gray-900"
          />
        </Dialog.Overlay>
        <Dialog.Content asChild>
          <motion.div
            initial={dialogAnim.initial}
            animate={dialogAnim.animate}
            transition={dialogAnim.transition}
            className="fixed left-1/2 top-1/2 z-50 max-h-[80vh] w-[560px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg bg-white p-6 shadow-lg"
          >
            <Dialog.Title className="font-display text-lg font-semibold leading-snug text-gray-900">
              About VA-Calibration Desktop
            </Dialog.Title>
            <Dialog.Description className="mt-2 font-sans text-sm font-normal text-gray-600">
              These details help support diagnose installation issues.
            </Dialog.Description>

            {fetchState.status === "loading" ? (
              <p className="mt-6 font-sans text-sm text-gray-700">
                Loading diagnostics...
              </p>
            ) : null}

            {fetchState.status === "error" ? (
              <p
                role="alert"
                className="mt-6 rounded-md border border-red-300 bg-red-50 p-3 font-sans text-sm text-gray-900"
              >
                Could not load diagnostics: {fetchState.error}
              </p>
            ) : null}

            {fetchState.status === "ok" ? (
              <table className="mt-6 w-full border-collapse">
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.label} className="border-b border-gray-100">
                      <th
                        scope="row"
                        className="py-2 pr-4 text-left align-top font-sans text-xs font-normal uppercase tracking-wide text-gray-600"
                      >
                        {r.label}
                      </th>
                      <td
                        className={
                          "py-2 align-top text-sm text-gray-900 " +
                          (r.mono ? "font-mono break-all" : "font-sans")
                        }
                      >
                        {r.value}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}

            <div className="mt-6 flex justify-end">
              <Button
                variant="secondary"
                size="sm"
                onClick={onClose}
              >
                Close
              </Button>
            </div>
          </motion.div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export default AboutDialog;
