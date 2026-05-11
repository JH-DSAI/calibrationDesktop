/**
 * Button — variants per UI-SPEC §Component Interaction States Run button +
 * §Layout View 3 Export button + §Component Interaction States Cancel button.
 *
 * Variants:
 *   - primary             — Heritage Blue bg, white text, hover Spirit-mixed bg.
 *                           Min-width 160px when size === "md" (per UI-SPEC Run button).
 *                           Disabled: gray-100 bg, gray-400 text.
 *   - secondary           — white bg, gray-300 border, gray-900 text, hover gray-100.
 *   - destructive         — white bg, red-500 border + text, hover red-50.
 *   - destructive-solid   — red-600 bg, white text (Cancel-confirm in 02-05 modal).
 *   - ghost               — text-only, no bg, hover gray-100.
 *
 * Focus-visible: Heritage Blue 2px outline ring on every variant.
 */
import type { ButtonHTMLAttributes, ReactNode } from "react";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "destructive"
  | "destructive-solid"
  | "ghost";

export type ButtonSize = "sm" | "md";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "btn-primary bg-jhu-heritage text-white hover:bg-[color-mix(in_srgb,#002D72_85%,#68ACE5_15%)] disabled:bg-gray-100 disabled:text-gray-400 disabled:cursor-not-allowed",
  secondary:
    "btn-secondary bg-white border border-gray-300 text-gray-900 hover:bg-gray-100",
  destructive:
    "btn-destructive bg-white border border-red-500 text-red-500 hover:bg-red-50",
  "destructive-solid":
    "btn-destructive-solid bg-red-600 text-white hover:bg-red-700",
  ghost:
    "bg-transparent text-jhu-heritage hover:bg-gray-100",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-sm",
  md: "h-9 px-4 text-sm min-w-[160px]",
};

export function Button({
  variant = "primary",
  size = "md",
  className,
  children,
  type,
  ...rest
}: ButtonProps): JSX.Element {
  const base =
    "inline-flex items-center justify-center rounded-sm font-sans font-normal " +
    "transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage";
  const variantCls = VARIANT_CLASSES[variant];
  const sizeCls = SIZE_CLASSES[size];
  const combined = `${base} ${variantCls} ${sizeCls}${
    className ? " " + className : ""
  }`;
  return (
    <button type={type ?? "button"} className={combined} {...rest}>
      {children}
    </button>
  );
}

export default Button;
