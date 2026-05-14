/**
 * MatrixSubTabs — second-level tab bar inside the Matrix tab for ensemble mode.
 *
 * Per UI-SPEC §Matrix tab Ensemble mode / CONTEXT D-06:
 *
 *   - 40px tall ARIA tablist (role="tablist", aria-label).
 *   - One tab per algorithm in the job (already alphabetical from caller).
 *   - Active: gray-900 text + 2px Heritage Blue bottom underline animated via
 *     Framer Motion layoutId="matrix-subtab-underline" (DISTINCT from the
 *     parent ResultsView tabs' "results-tab-underline" so the two motion
 *     contexts do not collide — CONTEXT.md D-06 / 02-06 decision).
 *   - Inactive: gray-500 text; hover: gray-100 bg + gray-900 text.
 *   - Keyboard: ArrowLeft/ArrowRight cycle, Home/End jump (ARIA tabs pattern).
 *   - Under useReducedMotion(): no layoutId on the underline — snaps to position.
 *
 * The parent (MatrixTab) owns the activeId state and passes it down.
 * This component is presentational only.
 */
import { useRef } from "react";
import type { KeyboardEvent } from "react";
import { motion, useReducedMotion } from "framer-motion";

import type { Algorithm } from "@shared/contracts";
import { ALGO_DISPLAY } from "@/lib/algo-display";

interface MatrixSubTabsProps {
  algos: Algorithm[]; // already alphabetical
  activeId: Algorithm;
  onChange: (id: Algorithm) => void;
}

const STANDARD_EASE: [number, number, number, number] = [0.4, 0, 0.2, 1];

export function MatrixSubTabs({
  algos,
  activeId,
  onChange,
}: MatrixSubTabsProps): JSX.Element {
  const reduce = useReducedMotion();
  const buttonsRef = useRef<Array<HTMLButtonElement | null>>([]);

  function focusTab(index: number): void {
    const clamped = Math.max(0, Math.min(algos.length - 1, index));
    const algo = algos[clamped];
    if (!algo) return;
    onChange(algo);
    buttonsRef.current[clamped]?.focus();
  }

  function onKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ): void {
    switch (event.key) {
      case "ArrowLeft": {
        event.preventDefault();
        focusTab(index === 0 ? algos.length - 1 : index - 1);
        break;
      }
      case "ArrowRight": {
        event.preventDefault();
        focusTab(index === algos.length - 1 ? 0 : index + 1);
        break;
      }
      case "Home": {
        event.preventDefault();
        focusTab(0);
        break;
      }
      case "End": {
        event.preventDefault();
        focusTab(algos.length - 1);
        break;
      }
      default:
        break;
    }
  }

  return (
    <div
      role="tablist"
      aria-label="Per-algorithm misclassification matrices"
      className="flex items-stretch border-b border-gray-200"
    >
      {algos.map((algo, i) => {
        const active = algo === activeId;
        const baseClasses =
          "relative inline-flex h-10 items-center px-4 font-sans text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage";
        const stateClasses = active
          ? "text-gray-900"
          : "text-gray-500 hover:bg-gray-100 hover:text-gray-900";

        return (
          <button
            key={algo}
            ref={(el) => {
              buttonsRef.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`matrix-subtab-tab-${algo}`}
            aria-selected={active}
            aria-controls={`matrix-subtab-panel-${algo}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(algo)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={`${baseClasses} ${stateClasses}`}
          >
            {ALGO_DISPLAY[algo]}
            {active
              ? reduce
                ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2px] bg-jhu-heritage"
                  />
                )
                : (
                  <motion.span
                    aria-hidden="true"
                    layoutId="matrix-subtab-underline"
                    transition={{ duration: 0.25, ease: STANDARD_EASE }}
                    className="absolute inset-x-0 bottom-0 h-[2px] bg-jhu-heritage"
                  />
                )
              : null}
          </button>
        );
      })}
    </div>
  );
}

export default MatrixSubTabs;
