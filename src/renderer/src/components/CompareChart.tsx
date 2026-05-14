/**
 * CompareChart — Recharts grouped BarChart with two bars per cause
 * (Uncalibrated gray-400 + Calibrated Heritage Blue) and an `<ErrorBar>`
 * in Spirit Blue rendering the 95 % credible interval on the Calibrated
 * bar.
 *
 * Implements UI-SPEC §Component Interaction States "Recharts bar chart"
 * and §Motion contract item 7 (entrance animation, reduced-motion
 * guard). Pure-React + declarative — all data preparation happens in
 * `lib/results-transform.ts` so the test fixture exercises the data
 * path without needing to mount Recharts.
 *
 * Accessibility (UI-SPEC §Accessibility Floor): wrapped in `<figure>`
 * with a visually-hidden `<figcaption>` describing the chart for screen
 * readers. The Compare tab additionally renders the same data as an
 * HTML table immediately below (handled by `CompareTab.tsx`), which is
 * the canonical SR-accessible alternative.
 */
import {
  Bar,
  BarChart,
  CartesianGrid,
  ErrorBar,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { TooltipProps } from "recharts";
import { useReducedMotion } from "framer-motion";

import type { CompareRow } from "@/lib/results-transform";
import { formatCiFromPercent, formatPctFromPercent } from "@/lib/results-transform";

interface CompareChartProps {
  rows: CompareRow[];
  /**
   * Chart container height in pixels. Default 320 (Phase 2 primary chart).
   * EnsembleAccordionRow passes height={200} for the per-algo sub-charts
   * (UI-SPEC §Compare tab Ensemble mode layout — 320px primary vs 200px sub).
   */
  height?: number;
}

const HERITAGE_BLUE = "#002D72";
const SPIRIT_BLUE = "#68ACE5";
const GRAY_400 = "#9CA3AF";
const GRAY_200 = "#E5E7EB";
const GRAY_600 = "#4B5563";

// Recharts XAxis tickFormatter — truncate long labels at 14 chars.
function truncateLabel(label: string): string {
  return label.length > 14 ? label.slice(0, 13) + "…" : label;
}

// Recharts YAxis tickFormatter — append `%` to percentage ticks.
function formatYTick(value: number): string {
  return `${value}%`;
}

/**
 * Custom Recharts tooltip body. Renders a small card with a Heritage Blue
 * header (cause name) + a body listing Uncalibrated, Calibrated, and the
 * 95 % CI range. Per UI-SPEC §Recharts bar chart "Custom Tooltip component".
 *
 * Recharts passes `payload` as an array of one entry per `<Bar>` series
 * for the hovered category. We pull the original `CompareRow` out of
 * `payload[0].payload` so we don't have to re-look-up by label.
 */
function CompareTooltip(
  props: TooltipProps<number, string>,
): JSX.Element | null {
  const { active, payload } = props;
  if (!active || !payload || payload.length === 0) return null;
  const first = payload[0];
  if (!first || !first.payload) return null;
  const row = first.payload as CompareRow;

  return (
    <div
      role="tooltip"
      className="min-w-[200px] overflow-hidden rounded-md border border-gray-200 bg-white shadow-md"
    >
      <div className="bg-jhu-heritage px-3 py-2 font-sans text-sm font-normal text-white">
        {row.label}
      </div>
      <div className="space-y-1 p-3">
        <div className="flex items-baseline justify-between gap-4">
          <span className="font-sans text-xs uppercase tracking-wide text-gray-600">
            Uncalibrated
          </span>
          <span className="font-mono text-sm text-gray-900">
            {formatPctFromPercent(row.uncalibrated)}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-4">
          <span className="font-sans text-xs uppercase tracking-wide text-gray-600">
            Calibrated
          </span>
          <span className="font-mono text-sm text-gray-900">
            {formatPctFromPercent(row.calibrated)}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-4">
          <span className="font-sans text-xs uppercase tracking-wide text-gray-600">
            95% CI
          </span>
          <span className="font-mono text-sm text-gray-700">
            {formatCiFromPercent(row.ciLow, row.ciHigh)}
          </span>
        </div>
      </div>
    </div>
  );
}

export function CompareChart({ rows, height = 320 }: CompareChartProps): JSX.Element {
  const reduce = useReducedMotion();
  // UI-SPEC §Motion contract item 7: animation enabled by default; flipped
  // off when prefers-reduced-motion is set.
  const animationActive = !reduce;

  // Recharts wants an axis label formatter at the chart level — but we want
  // a per-tick fontFamily / color too. The `tick` prop is declarative; we
  // also pass `tickFormatter` for the label truncation.
  const tickStyle = {
    fontSize: 12,
    fill: GRAY_600,
    fontFamily: "var(--font-sans)",
  };

  // Build the data array Recharts consumes. Recharts identifies categories
  // by `dataKey` on XAxis, so we feed it `label` directly (the display
  // name) — XAxis still applies our `truncateLabel` formatter on top.
  const data = rows.map((row) => ({
    ...row,
    // row.ci is already [errorBelow, errorAbove] offset tuple (Recharts semantics):
    // ci[0] = calibrated - ciLow, ci[1] = ciHigh - calibrated.
    // Built in results-transform.ts buildCompareRows / buildPerAlgoCompareRows.
    // Do NOT convert to absolute bounds here — Recharts ErrorBar expects offsets.
  }));

  return (
    <figure aria-label="Uncalibrated vs Calibrated CSMF chart">
      <figcaption className="sr-only">
        Bar chart comparing uncalibrated and calibrated CSMF for {rows.length}{" "}
        causes. Calibrated bars include 95% credible interval error bars.
      </figcaption>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart
          data={data}
          margin={{ top: 16, right: 16, bottom: 48, left: 56 }}
        >
          <CartesianGrid
            strokeDasharray="3 3"
            stroke={GRAY_200}
            vertical={false}
          />
          <XAxis
            dataKey="label"
            tick={tickStyle}
            tickFormatter={truncateLabel}
            interval={0}
          />
          <YAxis
            tick={tickStyle}
            tickFormatter={formatYTick}
            domain={[0, "dataMax + 5"]}
          />
          <Tooltip content={<CompareTooltip />} cursor={{ fill: "transparent" }} />
          <Legend
            verticalAlign="bottom"
            iconType="square"
            wrapperStyle={{
              fontSize: 12,
              fill: GRAY_600,
              fontFamily: "var(--font-sans)",
            }}
          />
          <Bar
            name="Uncalibrated"
            dataKey="uncalibrated"
            fill={GRAY_400}
            radius={[2, 2, 0, 0]}
            isAnimationActive={animationActive}
            animationDuration={400}
            animationEasing="ease-out"
            animationBegin={0}
          />
          <Bar
            name="Calibrated"
            dataKey="calibrated"
            fill={HERITAGE_BLUE}
            radius={[2, 2, 0, 0]}
            isAnimationActive={animationActive}
            animationDuration={400}
            animationEasing="ease-out"
            animationBegin={0}
          >
            <ErrorBar
              dataKey="ci"
              stroke={SPIRIT_BLUE}
              strokeWidth={1.5}
              width={6}
              direction="y"
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </figure>
  );
}

export default CompareChart;
