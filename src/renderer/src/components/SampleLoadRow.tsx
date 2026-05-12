/**
 * SampleLoadRow - Phase 3 plan 03-01, UI-08 (D-06, D-19).
 *
 * Three "Load sample" buttons rendered above the New-job form. Each click
 * calls `window.api.shell.resolveSamplePath(algorithm)` to obtain the
 * absolute path to the bundled CSV (eava/insilicova/interva), then bubbles
 * the result to NewJobView via `onSampleSelected`. The parent merges the
 * payload into FormState via `sampleFormState(...)`.
 *
 * Per D-06 the Run path is byte-identical to a drag-dropped CSV: the form
 * receives `{ csvFilePath, csvFilename }` and the existing onRun/startJob
 * pipeline copies the file into the job dir exactly as the Browse path does.
 *
 * UI-10: every visible string is English; no i18n table.
 */
import { Button } from "@/components/ui/Button";
import type { Algorithm } from "@shared/contracts";

export interface SampleLoadRowProps {
  /** Called when the user clicks a "Load sample" button and the main
   *  process resolves the bundled CSV path successfully. */
  onSampleSelected: (sel: {
    algorithm: Algorithm;
    absolutePath: string;
    fileName: string;
  }) => void;
  /** Called when resolveSamplePath returns `{ok:false}`. The parent surfaces
   *  this verbatim as a submit-error banner (UI-09 - never paraphrase). */
  onError: (message: string) => void;
  /** Disable all three buttons while a job submit is in flight. */
  disabled?: boolean;
}

const BUTTONS: ReadonlyArray<{ algorithm: Algorithm; label: string }> = [
  { algorithm: "eava", label: "Load EAVA sample" },
  { algorithm: "insilicova", label: "Load InSilicoVA sample" },
  { algorithm: "interva", label: "Load InterVA sample" },
];

export function SampleLoadRow({
  onSampleSelected,
  onError,
  disabled = false,
}: SampleLoadRowProps): JSX.Element {
  async function handleClick(algorithm: Algorithm): Promise<void> {
    const res = await window.api.shell.resolveSamplePath(algorithm);
    if (!res.ok) {
      onError(res.error);
      return;
    }
    const base = res.absolutePath.split(/[/\\]/).pop() ?? res.absolutePath;
    onSampleSelected({
      algorithm,
      absolutePath: res.absolutePath,
      fileName: base,
    });
  }

  return (
    <section aria-label="Sample datasets" className="mt-4 flex flex-col gap-2">
      <span className="font-sans text-xs font-normal tracking-wide uppercase text-gray-600">
        Try a sample dataset
      </span>
      <div className="flex flex-wrap gap-2">
        {BUTTONS.map((b) => (
          <Button
            key={b.algorithm}
            variant="secondary"
            size="sm"
            disabled={disabled}
            onClick={() => {
              void handleClick(b.algorithm);
            }}
          >
            {b.label}
          </Button>
        ))}
      </div>
    </section>
  );
}

export default SampleLoadRow;
