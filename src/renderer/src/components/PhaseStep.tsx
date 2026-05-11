/**
 * PhaseStep — a single phase-strip step pill.
 *
 * Renders a 32px circle (UI-SPEC §Phase strip step) with a Lucide icon swap
 * by state (pending=Circle gray, active=Loader2 spinning + scale pulse,
 * complete=CheckCircle2 green, failed=XCircle red) and a label below in the
 * Label role (Inter 12px, weight 400, tracking-wide uppercase).
 *
 * The `label` prop is rendered as-is — the caller controls W-7 dynamic
 * "STAN COMPILE" / "STAN LOAD" labeling for the stan step.
 *
 * Motion (UI-SPEC §Motion contract item 2):
 *   - Loader2 has CSS `animate-spin` while active.
 *   - The circle wrapper does a 1 → 1.08 → 1 scale pulse (1200ms, repeat
 *     Infinity) ONLY while `state === "active"`. Suppressed under
 *     `useReducedMotion()`.
 *
 * Accessibility:
 *   - role="listitem" — the parent PhaseStrip is role="list".
 *   - aria-label="{label}: {state}" so screen readers announce e.g.
 *     "MCMC: active".
 *   - The decorative icons carry aria-hidden="true"; state is conveyed
 *     through the aria-label and visually through shape+color (the icon
 *     SHAPE itself distinguishes states per UI-SPEC §Distinguishable
 *     without color).
 */
import { CheckCircle2, Circle, Loader2, XCircle } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import type { StepState } from "../lib/phase-mapping";

interface PhaseStepProps {
  id: string;
  label: string;
  state: StepState;
  /** Position in the strip — used for stable React keys / aria-posinset. */
  index: number;
}

interface StateStyles {
  bg: string;
  border: string;
  iconColor: string;
}

function stylesFor(state: StepState): StateStyles {
  switch (state) {
    case "pending":
      return {
        bg: "bg-white",
        border: "border border-gray-300",
        iconColor: "text-gray-400",
      };
    case "active":
      // jhu-heritage @ 6% alpha = #F2F5FA per UI-SPEC; using arbitrary value.
      return {
        bg: "bg-[#F2F5FA]",
        border: "border-[1.5px] border-jhu-spirit",
        iconColor: "text-jhu-heritage",
      };
    case "complete":
      return {
        bg: "bg-green-50",
        border: "border-[1.5px] border-green-300",
        iconColor: "text-green-500",
      };
    case "failed":
      return {
        bg: "bg-red-50",
        border: "border-[1.5px] border-red-300",
        iconColor: "text-red-500",
      };
  }
}

function IconFor({
  state,
  className,
}: {
  state: StepState;
  className: string;
}): JSX.Element {
  // Each icon carries aria-hidden=true — state info is on the parent's
  // aria-label so SR users still hear it.
  if (state === "pending") {
    return <Circle aria-hidden="true" className={className} />;
  }
  if (state === "active") {
    return <Loader2 aria-hidden="true" className={className + " animate-spin"} />;
  }
  if (state === "complete") {
    return <CheckCircle2 aria-hidden="true" className={className} />;
  }
  return <XCircle aria-hidden="true" className={className} />;
}

export function PhaseStep({
  id,
  label,
  state,
  index,
}: PhaseStepProps): JSX.Element {
  const reduce = useReducedMotion();
  const s = stylesFor(state);

  // Active-step pulse (UI-SPEC §Motion contract item 2). Suppressed under
  // reduced motion — collapses to scale 1 with zero-duration transition.
  const pulseAnimate = state === "active" && !reduce ? { scale: [1, 1.08, 1] } : { scale: 1 };
  const pulseTransition =
    state === "active" && !reduce
      ? {
          duration: 1.2,
          repeat: Infinity,
          ease: "easeInOut" as const,
        }
      : { duration: 0 };

  // Label color: gray-600 for pending, gray-900 otherwise (UI-SPEC §Layout
  // View 2 phase strip).
  const labelColor = state === "pending" ? "text-gray-600" : "text-gray-900";

  return (
    <div
      role="listitem"
      aria-label={label + ": " + state}
      aria-posinset={index + 1}
      data-step-id={id}
      data-step-state={state}
      className="flex flex-col items-center gap-2"
    >
      <motion.div
        animate={pulseAnimate}
        transition={pulseTransition}
        className={
          "flex h-8 w-8 items-center justify-center rounded-full " +
          s.bg +
          " " +
          s.border
        }
      >
        <IconFor state={state} className={"h-4 w-4 " + s.iconColor} />
      </motion.div>
      <span
        className={
          "font-sans text-xs font-normal uppercase tracking-wide " + labelColor
        }
      >
        {label}
      </span>
    </div>
  );
}

export default PhaseStep;
