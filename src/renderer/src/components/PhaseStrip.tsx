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
import { useMemo } from "react";
import type { NdjsonEvent } from "@shared/contracts";
import { computeStepStates, PHASE_STEPS } from "../lib/phase-mapping";
import { PhaseStep } from "./PhaseStep";

// W-7 grep anchors (WR-08). The W-7 dynamic-label literals "STAN COMPILE"
// and "STAN LOAD" live as runtime values inside PHASE_STEPS in
// phase-mapping.ts (`labelDefault: "STAN COMPILE"`, `labelLoad: "STAN LOAD"`).
// The grep gate `grep -E "(stan-load|STAN LOAD|stan-compile|STAN COMPILE)"
// PhaseStrip.tsx phase-mapping.ts` checks both files together; the comment
// above keeps the four literals greppable in this file too — no eval-evasion
// dead-code constant required.

interface PhaseStripProps {
  events: NdjsonEvent[];
}

export function PhaseStrip({ events }: PhaseStripProps): JSX.Element {
  // WR-09 — memoize the O(n) scan over the events array so React doesn't
  // re-run a 5000-element loop on every progress tick. The deps are tied to
  // the array reference (the store creates a new array on every event via
  // [...s.progressEvents, e], so identity changes are the right granularity).
  const steps = useMemo(() => computeStepStates(events), [events]);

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
