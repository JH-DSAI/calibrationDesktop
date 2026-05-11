/**
 * ModeRadio — the first form control on the New Job view (B-4 fix).
 *
 * Two options:
 *   - "Single algorithm" (default, value="single", enabled).
 *   - "Ensemble"         (value="ensemble", DISABLED in Phase 2, with helper
 *                          text "Available in a future release.").
 *
 * Rationale: CONTEXT.md `<deferred>` says the Phase-2 form should keep the
 * Ensemble seam visible (greyed) so Phase 4 can light it up by removing the
 * disabled attribute and wiring multi-file upload — no schema restructuring
 * is required.
 *
 * UI-10: every literal here is English.
 *
 * Grep contract (B-4 acceptance gates):
 *   grep -q '"Single algorithm"' src/renderer/src/forms/ModeRadio.tsx
 *   grep -q 'disabled' src/renderer/src/forms/ModeRadio.tsx
 */
import { RadioGroup } from "@/components/ui/RadioGroup";
import type { Mode } from "@/forms/new-job-schema";

interface ModeRadioProps {
  value: Mode;
  onChange: (value: Mode) => void;
}

export function ModeRadio({ value, onChange }: ModeRadioProps): JSX.Element {
  return (
    <fieldset className="flex flex-col gap-1 border-0 p-0">
      <legend className="font-sans text-xs font-normal tracking-wide uppercase text-gray-600 mb-1">
        Mode
      </legend>
      <RadioGroup
        name="mode"
        value={value}
        onChange={(v) => onChange(v as Mode)}
        options={[
          { label: "Single algorithm", value: "single" },
          {
            label: "Ensemble",
            value: "ensemble",
            disabled: true,
            helperText: "Available in a future release.",
          },
        ]}
      />
    </fieldset>
  );
}

export default ModeRadio;
