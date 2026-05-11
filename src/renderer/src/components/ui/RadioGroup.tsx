/**
 * RadioGroup — horizontal radio set per UI-SPEC §Layout View 1 (e.g.,
 * "○ InterVA   ○ InSilicoVA   ○ EAVA"). Hand-rolled native <input
 * type="radio"> elements grouped by `name` so arrow-key cycling falls back
 * to the browser's native radio behavior.
 *
 * Per-option `disabled` is honored — a disabled option renders with
 * `text-gray-400 cursor-not-allowed`, its <input> carries `disabled`, and
 * its helperText (when provided) renders below the option label in 12px
 * gray-500.
 *
 * Focus-visible: Heritage Blue outline ring on each radio.
 */
import type { ReactElement } from "react";

export interface RadioOption {
  label: string;
  value: string;
  disabled?: boolean;
  helperText?: string;
}

interface RadioGroupProps {
  name: string;
  value: string | null;
  options: RadioOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  /** Optional aria-describedby (e.g., points to a Field error element id). */
  "aria-describedby"?: string;
  "aria-invalid"?: "true" | "false" | boolean;
}

export function RadioGroup({
  name,
  value,
  options,
  onChange,
  disabled = false,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
}: RadioGroupProps): JSX.Element {
  return (
    <div
      role="radiogroup"
      aria-describedby={ariaDescribedBy}
      aria-invalid={ariaInvalid}
      className="flex flex-wrap items-start gap-6"
    >
      {options.map((opt, idx): ReactElement => {
        const optionDisabled = disabled || !!opt.disabled;
        const checked = value === opt.value;
        const inputId = `${name}-${opt.value}`;
        // WR-07 — when no value is selected, native radio groups give no
        // member focus on Tab and arrow-key cycling does nothing. Hoist the
        // first non-disabled option to tabIndex=0 so keyboard users can
        // enter the group and arrow between options. When `value !== null`
        // the browser handles tabIndex correctly on its own (the checked
        // member is tabbable, others are not), so we leave tabIndex unset.
        const isFirstEnabled =
          value === null
          && !optionDisabled
          && options.findIndex((o) => !(disabled || !!o.disabled)) === idx;
        return (
          <div key={opt.value} className="flex flex-col gap-1">
            <label
              htmlFor={inputId}
              className={
                "inline-flex items-center gap-2 font-sans text-sm font-normal " +
                (optionDisabled
                  ? "text-gray-400 cursor-not-allowed"
                  : "text-gray-900 cursor-pointer")
              }
            >
              <input
                type="radio"
                id={inputId}
                name={name}
                value={opt.value}
                checked={checked}
                disabled={optionDisabled}
                tabIndex={isFirstEnabled ? 0 : undefined}
                onChange={() => {
                  if (!optionDisabled) onChange(opt.value);
                }}
                className="h-4 w-4 accent-jhu-heritage focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage"
              />
              <span>{opt.label}</span>
            </label>
            {opt.helperText
              ? (
                <span
                  className={
                    "font-sans text-xs font-normal " +
                    (optionDisabled ? "text-gray-500" : "text-gray-600")
                  }
                >
                  {opt.helperText}
                </span>
              )
              : null}
          </div>
        );
      })}
    </div>
  );
}

export default RadioGroup;
