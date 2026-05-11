/**
 * Field — labeled form-control wrapper (UI-SPEC §Error Rendering Rules inline-under-field).
 *
 * Wraps a single labeled input + (optional) error message + (optional) helper
 * text. When `error` is non-empty, the wrapped child input automatically
 * receives `aria-invalid="true"` and `aria-describedby` linking to the error
 * element's id (via React.cloneElement).
 *
 * Label role: Inter 12px weight 400, tracking-wide uppercase, gray-600.
 * Error role: `.field-error` → font-sans text-xs font-normal text-red-600 mt-1.
 * Helper role: Inter 12px gray-500 (rendered only when no error).
 */
import { cloneElement, isValidElement } from "react";
import type { ReactElement, ReactNode } from "react";

interface FieldProps {
  id: string;
  label: string;
  error?: string;
  helpText?: string;
  children: ReactNode;
  /** If true, omit the <label> (used when the wrapped control is a <fieldset> with its own <legend>). */
  hideLabel?: boolean;
}

export function Field({
  id,
  label,
  error,
  helpText,
  children,
  hideLabel = false,
}: FieldProps): JSX.Element {
  const errorId = `${id}-error`;

  // Clone the child input to wire aria-invalid + aria-describedby — only if
  // it is a single ReactElement (radio groups pass a custom component which
  // accepts these props through its own surface).
  const enhancedChild = isValidElement(children) && error
    ? cloneElement(children as ReactElement<Record<string, unknown>>, {
      "aria-invalid": "true",
      "aria-describedby": errorId,
    })
    : children;

  return (
    <div className="flex flex-col gap-1">
      {!hideLabel
        ? (
          <label
            htmlFor={id}
            className="font-sans text-xs font-normal tracking-wide uppercase text-gray-600"
          >
            {label}
          </label>
        )
        : null}
      {enhancedChild}
      {error
        ? (
          <div
            id={errorId}
            className="field-error font-sans text-xs font-normal text-red-600 mt-1"
            role="alert"
          >
            {error}
          </div>
        )
        : helpText
        ? (
          <div className="font-sans text-xs font-normal text-gray-500 mt-1">
            {helpText}
          </div>
        )
        : null}
    </div>
  );
}

export default Field;
