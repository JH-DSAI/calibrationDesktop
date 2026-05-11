/**
 * Tab — a single button in the top-bar tablist. UI-SPEC §Tabs + §Window
 * Chrome (top bar): 40px height, gray-500 inactive, gray-900 active, hover
 * gray-100. Active tab carries a 2px Heritage Blue bottom border rendered
 * as a Framer Motion <motion.div layoutId="tab-underline"> so it slides
 * between siblings (Motion contract item 4). Disabled tabs are gray-400
 * with no underline and ignore clicks.
 *
 * Reduced motion: when `useReducedMotion()` is true, the underline still
 * renders for the active tab but without `layoutId` (no shared-element
 * animation — snaps).
 *
 * Accessibility:
 *   role="tab" on the <button>, aria-selected, aria-disabled per ARIA tabs.
 *   The parent <TopBar> owns role="tablist".
 */
import { motion, useReducedMotion } from "framer-motion";
import type { ReactNode } from "react";

interface TabProps {
  id: string;
  active: boolean;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}

export function Tab({
  id,
  active,
  disabled,
  onClick,
  children,
}: TabProps): JSX.Element {
  const reduce = useReducedMotion();

  const baseClasses =
    "relative inline-flex h-10 items-center px-4 font-sans text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage";

  let stateClasses: string;
  if (disabled) {
    stateClasses = "text-gray-400 cursor-not-allowed";
  } else if (active) {
    stateClasses = "text-gray-900";
  } else {
    stateClasses = "text-gray-500 hover:bg-gray-100 hover:text-gray-900";
  }

  return (
    <button
      type="button"
      id={id}
      role="tab"
      aria-selected={active}
      aria-disabled={disabled}
      tabIndex={disabled ? -1 : 0}
      onClick={() => {
        if (!disabled) onClick();
      }}
      className={`${baseClasses} ${stateClasses}`}
    >
      {children}
      {active && !disabled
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
              layoutId="tab-underline"
              transition={{ duration: 0.25, ease: [0.4, 0, 0.2, 1] }}
              className="absolute inset-x-0 bottom-0 h-[2px] bg-jhu-heritage"
            />
          )
        : null}
    </button>
  );
}

export default Tab;
