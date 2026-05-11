// Motion tokens (UI-SPEC §Motion Contract). Consumed by view plans 02-04 / 02-05 / 02-06
// via Framer Motion `transition={{ duration, ease }}` and `spring` props.
// Every consumer MUST also call `useReducedMotion()` and emit `{ duration: 0 }` when reduced
// motion is requested — see UI-SPEC §Reduced-motion guard.
export const motion = {
  durations: { fast: 150, base: 250, slow: 400 }, // ms
  easings: {
    standard:   [0.4, 0, 0.2, 1],
    accelerate: [0.4, 0, 1, 1],
    decelerate: [0, 0, 0.2, 1],
  },
  spring: { stiffness: 280, damping: 24, mass: 0.8 },
} as const;

export type MotionDuration = keyof typeof motion.durations;
export type MotionEasing = keyof typeof motion.easings;
