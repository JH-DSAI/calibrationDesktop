/**
 * McmcProgressBar — determinate MCMC sampling progress bar.
 *
 * Per UI-SPEC §Layout View 2 / §Component Interaction States "MCMC progress
 * bar" / D-06:
 *
 *   - Visible only when the `vacalibration` phase is active. (Caller hides
 *     by passing `visible={false}` or omitting the component entirely.)
 *   - 8px tall gray-200 track; jhu-heritage fill, `radius-full`.
 *   - CSS-only width transition (no Framer): `transition: width 400ms ease-out`.
 *     Driven by inline `style={{ width: pct + "%" }}` — see §Motion contract
 *     item 3 (avoids React re-render on every progress event from Framer).
 *   - Below the bar: `iter {n} / {total}` left, `{pct}%` right, both
 *     Inter-mono 14px gray-900.
 *   - NO ETA estimate (D-06 — explicitly rejected).
 *
 * ARIA: role="progressbar" with aria-valuenow/min/max.
 */
interface McmcProgressBarProps {
  iter: number;
  total: number;
  visible: boolean;
}

export function McmcProgressBar({
  iter,
  total,
  visible,
}: McmcProgressBarProps): JSX.Element | null {
  if (!visible) return null;

  // pct as integer 0-100, guarded for total === 0.
  const pct =
    total > 0 ? Math.max(0, Math.min(100, Math.floor((iter / total) * 100))) : 0;

  return (
    <section
      aria-label="MCMC sampling progress"
      className="rounded-md border border-gray-200 bg-white p-4"
    >
      <div
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="MCMC sampling progress"
        className="h-2 w-full overflow-hidden rounded-full bg-gray-200"
      >
        <div
          // CSS-only width transition per §Motion contract item 3.
          // `transition-[width] duration-[400ms] ease-out` is the Tailwind
          // shorthand; we also pass an inline-style fallback so the value
          // changes are rendered even if the Tailwind plugin drops the
          // arbitrary utility.
          className="h-full rounded-full bg-jhu-heritage transition-[width] duration-[400ms] ease-out"
          style={{ width: pct + "%", transition: "width 400ms ease-out" }}
        />
      </div>
      <div className="mt-2 flex items-center justify-between font-mono text-sm font-normal text-gray-900">
        <span>
          iter {iter} / {total}
        </span>
        <span>{pct}%</span>
      </div>
    </section>
  );
}

export default McmcProgressBar;
