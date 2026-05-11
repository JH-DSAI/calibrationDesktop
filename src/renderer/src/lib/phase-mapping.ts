/**
 * phase-mapping — maps NdjsonEvent.phase to a 6-step phase-strip step + state.
 *
 * Per UI-SPEC §Layout View 2 (phase strip) and CONTEXT.md <specifics>:
 *
 *   data-prep + csv-validation → step "data-prep"
 *   cause-mapping              → step "cause-mapping"
 *   stan-compile / stan-load   → step "stan"
 *   vacalibration              → step "mcmc"
 *   post-processing            → step "post-processing"
 *   done                       → step "done"
 *
 * W-7 dynamic STAN label rule:
 *   The "stan" step's label is rendered dynamically:
 *     - "STAN LOAD"   when the latest stan-* event has phase === "stan-load".
 *     - "STAN COMPILE" otherwise (including stan-compile, or no event yet).
 *   For grepability the literal strings "STAN COMPILE" and "STAN LOAD" both
 *   appear below.
 *
 * Defense:
 *   - If a `phase` doesn't map to any step, fall through (keep previous active
 *     per CONTEXT.md `<specifics>` — never crash).
 *   - Once an `error` event is seen, the matching step becomes "failed" and
 *     all later steps stay "pending" (do NOT cascade-fail downstream steps).
 *   - On a `done` terminal event, all 6 steps become "complete".
 */
import type { NdjsonEvent, NdjsonPhase } from "@shared/contracts";

export type StepState = "pending" | "active" | "complete" | "failed";

export interface PhaseStepDef {
  /** Stable id used by React keys + tests. */
  id: string;
  /** Default label shown for this step. */
  labelDefault: string;
  /**
   * Alternate label, used only by the "stan" step when the latest stan-* event
   * was phase === "stan-load" (W-7).
   */
  labelLoad?: string;
  /** Ndjson phase values that map onto this step. */
  ndjsonPhases: NdjsonPhase[];
}

/**
 * 6 fixed steps (UI-SPEC §Layout View 2 / CONTEXT.md <specifics>).
 *
 * The "stan" step carries BOTH literals "STAN COMPILE" and "STAN LOAD" so the
 * W-7 grep gate `grep -E "(stan-load|STAN LOAD|stan-compile|STAN COMPILE)"`
 * finds them in this file.
 */
export const PHASE_STEPS: readonly PhaseStepDef[] = [
  {
    id: "data-prep",
    labelDefault: "DATA PREP",
    ndjsonPhases: ["data-prep", "csv-validation"],
  },
  {
    id: "cause-mapping",
    labelDefault: "CAUSE MAP",
    ndjsonPhases: ["cause-mapping"],
  },
  {
    id: "stan",
    labelDefault: "STAN COMPILE",
    labelLoad: "STAN LOAD",
    ndjsonPhases: ["stan-compile", "stan-load"],
  },
  {
    id: "mcmc",
    labelDefault: "MCMC",
    ndjsonPhases: ["vacalibration"],
  },
  {
    id: "post-processing",
    labelDefault: "POST-PROCESS",
    ndjsonPhases: ["post-processing"],
  },
  {
    id: "done",
    labelDefault: "DONE",
    ndjsonPhases: ["done"],
  },
] as const;

export interface ComputedStep {
  id: string;
  label: string;
  state: StepState;
}

/** Find which step (by index) a given ndjson phase belongs to, or -1. */
function stepIndexForPhase(phase: NdjsonPhase | undefined): number {
  if (!phase) return -1;
  for (let i = 0; i < PHASE_STEPS.length; i++) {
    const step = PHASE_STEPS[i];
    if (step && (step.ndjsonPhases as readonly NdjsonPhase[]).includes(phase)) {
      return i;
    }
  }
  return -1;
}

/**
 * Compute the rendered state of each phase-strip step from the cumulative
 * NdjsonEvent stream.
 *
 * Algorithm (per the plan's <action>):
 *   1. Walk events in order; track the LAST event whose phase maps to a step.
 *      That step is the current "active" step.
 *   2. W-7: track the latest stan-* phase separately so the "stan" step's
 *      label can be "STAN LOAD" vs "STAN COMPILE" without affecting state.
 *   3. If any `type === "error"` event was seen, mark its matching step as
 *      "failed" and leave later steps "pending".
 *   4. If any `type === "done"` event was seen, mark all 6 steps "complete".
 *   5. Otherwise: steps before the active index → "complete"; active → "active";
 *      steps after → "pending".
 */
export function computeStepStates(events: NdjsonEvent[]): ComputedStep[] {
  let activeIdx = -1;
  let errorIdx = -1;
  let doneSeen = false;
  // W-7: latest stan-* phase ("stan-compile" or "stan-load"). Tracks the *most
  // recent* stan event so the label flips immediately when the worker emits
  // its first stan-load (or stan-compile) message.
  let latestStanPhase: NdjsonPhase | null = null;

  for (const e of events) {
    if (e.type === "done") {
      doneSeen = true;
      // Done counts as touching the "done" step.
      activeIdx = stepIndexForPhase("done");
      continue;
    }
    if (e.type === "error") {
      // Error step is determined by event.phase if present; otherwise the
      // current active step is "failed" (worker died with no phase context).
      const idx = stepIndexForPhase(e.phase);
      errorIdx = idx >= 0 ? idx : activeIdx;
      // Stop processing further events; "error is terminal".
      break;
    }
    // type === "progress"
    const idx = stepIndexForPhase(e.phase);
    if (idx >= 0) {
      activeIdx = idx;
      if (e.phase === "stan-compile" || e.phase === "stan-load") {
        latestStanPhase = e.phase;
      }
    }
    // Unknown phase: keep activeIdx unchanged (CONTEXT.md "never crash").
  }

  return PHASE_STEPS.map((step, i): ComputedStep => {
    // --- label (W-7 dynamic for the "stan" step) ---
    let label = step.labelDefault;
    if (step.id === "stan" && latestStanPhase === "stan-load" && step.labelLoad) {
      label = step.labelLoad;
    }

    // --- state ---
    let state: StepState;
    if (doneSeen) {
      state = "complete";
    } else if (errorIdx >= 0) {
      if (i === errorIdx) state = "failed";
      else if (i < errorIdx) state = "complete";
      else state = "pending";
    } else if (activeIdx === -1) {
      // No events at all → all pending.
      state = "pending";
    } else if (i < activeIdx) {
      state = "complete";
    } else if (i === activeIdx) {
      state = "active";
    } else {
      state = "pending";
    }

    return { id: step.id, label, state };
  });
}
