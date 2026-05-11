/**
 * Select — native <select> styled per UI-SPEC §Component Interaction States.
 *
 * 36px tall (`h-9`), white bg, gray-200 border at rest, focus → border-jhu-heritage.
 * Native <select> is sufficient for Phase 2 (no custom combobox needed).
 */
import type { ChangeEvent } from "react";

export interface SelectOption {
  label: string;
  value: string;
}

interface SelectProps {
  id: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  "aria-describedby"?: string;
  "aria-invalid"?: "true" | "false" | boolean;
}

export function Select({
  id,
  value,
  options,
  onChange,
  disabled = false,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
}: SelectProps): JSX.Element {
  return (
    <select
      id={id}
      value={value}
      disabled={disabled}
      aria-describedby={ariaDescribedBy}
      aria-invalid={ariaInvalid}
      onChange={(e: ChangeEvent<HTMLSelectElement>) => onChange(e.target.value)}
      className={
        "h-9 w-full rounded-sm border border-gray-200 bg-white px-3 font-sans text-sm font-normal text-gray-900 " +
        "focus:border-jhu-heritage focus:outline-none " +
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage " +
        "disabled:bg-gray-100 disabled:text-gray-400 disabled:cursor-not-allowed"
      }
    >
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  );
}

export default Select;
