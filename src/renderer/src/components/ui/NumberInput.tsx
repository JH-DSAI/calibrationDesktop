/**
 * NumberInput — `<input type="number">` styled per UI-SPEC §Component Interaction States.
 *
 * 36px tall (`h-9`), gray-200 border at rest, focus → border-jhu-heritage,
 * monospace numeric value (`font-mono`) per UI-SPEC §Typography.
 */
import type { ChangeEvent } from "react";

interface NumberInputProps {
  id: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  "aria-describedby"?: string;
  "aria-invalid"?: "true" | "false" | boolean;
}

export function NumberInput({
  id,
  value,
  onChange,
  min,
  max,
  step,
  disabled = false,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
}: NumberInputProps): JSX.Element {
  return (
    <input
      type="number"
      id={id}
      value={Number.isFinite(value) ? value : 0}
      min={min}
      max={max}
      step={step ?? 1}
      disabled={disabled}
      aria-describedby={ariaDescribedBy}
      aria-invalid={ariaInvalid}
      onChange={(e: ChangeEvent<HTMLInputElement>) => {
        // Allow empty -> 0 fallback; otherwise parseInt the value.
        // WR-11: integer-only — nMCMC/nBurn/nThin are integer parameters
        // passed to the R worker. `Number("5000.5")` would silently coerce
        // to a float and pass schema validation (validateForm uses `>=`
        // comparisons that work with floats), then poison job.json.
        const raw = e.target.value;
        if (raw === "") {
          onChange(0);
          return;
        }
        const parsed = parseInt(raw, 10);
        onChange(Number.isFinite(parsed) ? parsed : 0);
      }}
      className={
        "h-9 w-32 rounded-sm border border-gray-200 bg-white px-3 font-mono text-sm font-normal text-gray-900 " +
        "focus:border-jhu-heritage focus:outline-none " +
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage " +
        "disabled:bg-gray-100 disabled:text-gray-400 disabled:cursor-not-allowed"
      }
    />
  );
}

export default NumberInput;
