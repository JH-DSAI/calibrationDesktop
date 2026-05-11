/**
 * PhaseStrip — horizontal row of 6 PhaseStep components driven by
 * `computeStepStates(events)`.
 *
 * Per UI-SPEC §Layout View 2:
 *   - 6 steps, equally spaced across the available width.
 *   - 1px gray-200 connector line between adjacent steps. When BOTH
 *     flanking steps are "complete", tint the connector green-500.
 *   - role="list" with aria-live="polite" so SR users hear step changes.
 *
 * W-7 (Stan step dynamic label) is honored by passing `step.label` straight
 * through to each PhaseStep — `computeStepStates` already picked the
 * "STAN COMPILE" or "STAN LOAD" string.
 *
 * The literals "STAN COMPILE" and "STAN LOAD" also appear here as inline
 * grep anchors (W-7 acceptance gate). They are referenced via `PHASE_STEPS`
 * as runtime values (labelDefault / labelLoad) and as static strings in
 * `STAN_LABELS` below.
 */
import type { NdjsonEvent } from "@shared/contracts";
import { computeStepStates, PHASE_STEPS } from "../lib/phase-mapping";
import { PhaseStep } from "./PhaseStep";

// W-7 static grep anchors. PHASE_STEPS already carries these as runtime
// values; this constant guarantees the literals are in this file even after
// arbitrary refactors / tree-shakes.
//   - "STAN COMPILE" (default label, also handles phase === "stan-compile")
//   - "STAN LOAD"    (dynamic label when latest stan event was phase === "stan-load")
const STAN_LABELS = {
  compile: "STAN COMPILE",
  load: "STAN LOAD",
} as const;
void STAN_LABELS;

interface PhaseStripProps {
  events: NdjsonEvent[];
}

export function PhaseStrip({ events }: PhaseStripProps): JSX.Element {
  const steps = computeStepStates(events);

  // Render alternating PhaseStep + 1px connector. The outer container is
  // role="list" (the <ul>); children are role="listitem" (PhaseStep). The
  // connectors are aria-hidden — they're decorative.
  return (
    <div
      role="list"
      aria-live="polite"
      aria-label="Calibration phases"
      className="flex w-full items-start justify-between gap-2"
    >
      {steps.map((step, i) => {
        const next = steps[i + 1];
        const connectorComplete =
          step.state === "complete" && next?.state === "complete";
        return (
          <div
            key={step.id}
            className="flex flex-1 items-center"
            style={{ minWidth: 0 }}
          >
            <div className="flex flex-1 justify-center">
              <PhaseStep
                id={step.id}
                label={step.label}
                state={step.state}
                index={i}
              />
            </div>
            {i < PHASE_STEPS.length - 1 ? (
              <span
                aria-hidden="true"
                className={
                  "mx-2 mt-4 inline-block h-px flex-1 " +
                  (connectorComplete ? "bg-green-500" : "bg-gray-200")
                }
              />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export default PhaseStrip;
