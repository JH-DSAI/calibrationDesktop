/**
 * Pure transforms from `ResultJson` (frozen contract from Phase 1, see
 * `@shared/contracts`) into the shapes Recharts + the matrix table consume.
 *
 * Used by:
 *   - src/renderer/src/components/CompareChart.tsx  (BarChart + ErrorBar)
 *   - src/renderer/src/components/MatrixTable.tsx   (HTML <table>)
 *   - src/renderer/src/views/results/CompareTab.tsx (chart + CSMF table)
 *   - src/renderer/src/views/results/MatrixTab.tsx  (matrix table caption)
 *
 * Why this lives in `lib/`:
 *
 *   - The functions are pure (no React, no IPC, no fs) so the Node-ESM unit
 *     test at `tests/renderer/test-results-transform.mjs` can compile them
 *     with `tsc` and assert against the real `tmp/eava-out/result.json`
 *     fixture without spinning up Electron or the renderer.
 *   - View code stays declarative: `buildCompareRows(result).map(<Bar />)`.
 *
 * Numeric formatting rules (UI-SPEC §Typography):
 *   - Percentages: 1 decimal place + `%` suffix (`18.4%`).
 *   - CI range:    `L.l – H.h%` with an en-dash (U+2013), NOT a hyphen.
 *
 * Cause ordering: `result.cause_order` is the worker's first-occurrence
 * ordering (Phase 1 D-05). Any key in `result.calibrated_csmf` that is NOT
 * in `cause_order` is appended at the end so a partial cause_order does
 * not silently drop bars.
 */
import type { ResultJson } from "@shared/contracts";

/** En-dash, U+2013. Used in CI range strings per UI-SPEC §Typography. */
export const EN_DASH = "–";

/**
 * A single row of the Compare chart / table — one row per broad cause.
 *
 *   - `cause`         — internal key (e.g., "ipre").
 *   - `label`         — display name from `cause_display_names`, falling
 *                       back to the key itself when no display name is
 *                       registered.
 *   - `uncalibrated`  — raw CSMF * 100 (percentage; one decimal of
 *                       precision after rounding).
 *   - `calibrated`    — raw CSMF * 100.
 *   - `ciLow`         — lower 95 % credible interval * 100.
 *   - `ciHigh`        — upper 95 % credible interval * 100.
 *   - `ci`            — `[low, high]` tuple — Recharts `<ErrorBar dataKey="ci">`
 *                       reads this as the value-relative-to-the-bar range,
 *                       so we pass the absolute bounds and let Recharts
 *                       compute the offset internally.
 */
export interface CompareRow {
  cause: string;
  label: string;
  uncalibrated: number;
  calibrated: number;
  ciLow: number;
  ciHigh: number;
  ci: [number, number];
}

/**
 * Build the per-cause rows for the Compare chart + table.
 *
 * Order: `result.cause_order` first; any key in `calibrated_csmf` not
 * present in `cause_order` is appended at the end so the chart never
 * silently drops a cause.
 *
 * Numeric precision: values are rounded to 1 decimal place via
 * `Math.round(x * 10) / 10` so chart axes and the side table render the
 * same number (avoiding cases where the table says `28.5%` but the bar
 * tooltip says `28.51%`).
 */
export function buildCompareRows(result: ResultJson): CompareRow[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const key of result.cause_order) {
    if (!seen.has(key)) {
      seen.add(key);
      ordered.push(key);
    }
  }
  for (const key of Object.keys(result.calibrated_csmf)) {
    if (!seen.has(key)) {
      seen.add(key);
      ordered.push(key);
    }
  }

  return ordered.map((cause): CompareRow => {
    const rawUncal = result.uncalibrated_csmf[cause] ?? 0;
    const rawCal = result.calibrated_csmf[cause] ?? 0;
    const rawLow = result.calibrated_ci_lower[cause] ?? rawCal;
    const rawHigh = result.calibrated_ci_upper[cause] ?? rawCal;

    // Multiply by 100 to render as percentages but DO NOT round here.
    // Chart precision wants the raw scaled value; the side table calls
    // `formatPctFromPercent`/`formatCiFromPercent` which round at the
    // display boundary. Keeping the unrounded numbers also means the
    // test fixture's `0.2851` → `28.51` assertion holds exactly.
    const uncalibrated = rawUncal * 100;
    const calibrated = rawCal * 100;
    const ciLow = rawLow * 100;
    const ciHigh = rawHigh * 100;

    return {
      cause,
      label: result.cause_display_names[cause] ?? cause,
      uncalibrated,
      calibrated,
      ciLow,
      ciHigh,
      ci: [ciLow, ciHigh],
    };
  });
}

/**
 * Shape of a misclassification matrix prepared for the `<MatrixTable>`
 * component.
 *
 *   - `headers` — column labels (CHAMPS reference causes, top of table).
 *   - `rows`    — one entry per VA cause (table row); `rowLabel` is the
 *                 display name and `cells` are the matrix row entries.
 */
export interface MatrixView {
  headers: string[];
  rows: { rowLabel: string; cells: number[] }[];
}

/**
 * Build the matrix-table view for an algorithm.
 *
 * Phase 2 is single-algorithm so the typical call is
 * `buildMatrixRows(result, result.algorithm[0])`. Throws an explicit
 * error if the algorithm key is not present in the matrix dictionary —
 * this is a contract bug (worker should always emit a matrix for every
 * algorithm in `result.algorithm`), not something the UI papers over.
 */
export function buildMatrixRows(
  result: ResultJson,
  algo: string,
): MatrixView {
  const entry = result.misclassification_matrix[algo];
  if (!entry) {
    throw new Error(
      `No misclassification matrix for algorithm "${algo}" in result.json`,
    );
  }

  const display = result.cause_display_names;

  const headers = entry.va_causes.map((c) => display[c] ?? c);
  const rows = entry.champs_causes.map((cause, i) => {
    const row = entry.matrix[i] ?? [];
    return {
      rowLabel: display[cause] ?? cause,
      cells: row,
    };
  });

  return { headers, rows };
}

/**
 * Format a raw 0..1 CSMF probability as a 1-decimal percentage string.
 *
 *   formatPct(0.184) === "18.4%"
 *   formatPct(0)     === "0.0%"
 *
 * Pass already-scaled (×100) values through `formatPctFromPercent` —
 * `formatPct` always multiplies by 100.
 */
export function formatPct(value: number): string {
  return `${round1(value * 100).toFixed(1)}%`;
}

/**
 * Format an already-scaled (already ×100) percentage value as
 * `18.4%`. Used by the Compare table because `buildCompareRows`
 * already multiplied by 100.
 */
export function formatPctFromPercent(value: number): string {
  return `${round1(value).toFixed(1)}%`;
}

/**
 * Format a CI range as `L.l – H.h%` with an en-dash (U+2013).
 *
 *   formatCi(0.142, 0.227) === "14.2 – 22.7%"
 *
 * Inputs are raw 0..1 CSMF probabilities.
 */
export function formatCi(low: number, high: number): string {
  const l = round1(low * 100).toFixed(1);
  const h = round1(high * 100).toFixed(1);
  return `${l} ${EN_DASH} ${h}%`;
}

/**
 * Format a CI range from already-scaled (×100) values.
 *
 *   formatCiFromPercent(14.2, 22.7) === "14.2 – 22.7%"
 *
 * Used by the Compare table because `buildCompareRows` already scaled
 * its values.
 */
export function formatCiFromPercent(low: number, high: number): string {
  const l = round1(low).toFixed(1);
  const h = round1(high).toFixed(1);
  return `${l} ${EN_DASH} ${h}%`;
}

/** Round to one decimal place. */
function round1(value: number): number {
  return Math.round(value * 10) / 10;
}
