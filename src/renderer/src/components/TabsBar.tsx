/**
 * TabsBar — local tab bar for the Results view (Compare / Matrix /
 * Files).
 *
 * Per UI-SPEC §Layout View 3 + §Component Interaction States "Tabs" +
 * §Motion contract item 4:
 *
 *   - 40px tall row, gray-200 1px bottom border separating tabs from
 *     content.
 *   - Inactive: gray-500 text, hover gray-100 bg + gray-900 text.
 *   - Active:   gray-900 text + a 2px Heritage Blue bottom underline
 *               rendered as a `<motion.span layoutId="results-tab-underline">`
 *               so it slides between tabs.
 *   - layoutId is intentionally DIFFERENT from the top-bar tabs'
 *     `tab-underline` (in `components/Tab.tsx`) so the two motion
 *     contexts don't fight over a shared shared-element id.
 *   - Reduced motion: underline still renders for the active tab but
 *     without layoutId (no slide).
 *
 * Keyboard navigation (UI-SPEC §Accessibility Floor): ArrowLeft /
 * ArrowRight cycle, Home / End jump to first / last (ARIA tabs
 * pattern). Click also works.
 *
 * Accessibility: container is `role="tablist"`; each button is
 * `role="tab"` with `aria-selected` / `aria-controls`. Owning view
 * (ResultsView) renders the corresponding `role="tabpanel"`.
 */
import { motion, useReducedMotion } from "framer-motion";
import { useRef } from "react";
import type { KeyboardEvent } from "react";

export interface TabDef {
  id: string;
  label: string;
}

interface TabsBarProps {
  tabs: TabDef[];
  activeId: string;
  onChange: (id: string) => void;
  /** aria-label for the tablist. Default: "Results tabs". */
  ariaLabel?: string;
}

const STANDARD_EASE: [number, number, number, number] = [0.4, 0, 0.2, 1];

export function TabsBar({
  tabs,
  activeId,
  onChange,
  ariaLabel = "Results tabs",
}: TabsBarProps): JSX.Element {
  const reduce = useReducedMotion();
  const buttonsRef = useRef<Array<HTMLButtonElement | null>>([]);

  function focusTab(index: number): void {
    const clamped = Math.max(0, Math.min(tabs.length - 1, index));
    const tab = tabs[clamped];
    if (!tab) return;
    onChange(tab.id);
    buttonsRef.current[clamped]?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    switch (event.key) {
      case "ArrowLeft": {
        event.preventDefault();
        focusTab(index === 0 ? tabs.length - 1 : index - 1);
        break;
      }
      case "ArrowRight": {
        event.preventDefault();
        focusTab(index === tabs.length - 1 ? 0 : index + 1);
        break;
      }
      case "Home": {
        event.preventDefault();
        focusTab(0);
        break;
      }
      case "End": {
        event.preventDefault();
        focusTab(tabs.length - 1);
        break;
      }
      default:
        break;
    }
  }

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="flex items-stretch border-b border-gray-200"
    >
      {tabs.map((tab, i) => {
        const active = tab.id === activeId;
        const baseClasses =
          "relative inline-flex h-10 items-center px-4 font-sans text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage";
        const stateClasses = active
          ? "text-gray-900"
          : "text-gray-500 hover:bg-gray-100 hover:text-gray-900";

        return (
          <button
            key={tab.id}
            ref={(el) => {
              buttonsRef.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`results-tab-${tab.id}`}
            aria-selected={active}
            aria-controls={`results-tabpanel-${tab.id}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(tab.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={`${baseClasses} ${stateClasses}`}
          >
            {tab.label}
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
                    layoutId="results-tab-underline"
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

export default TabsBar;
