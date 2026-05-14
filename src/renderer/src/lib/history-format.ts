/**
 * Pure formatters for the History view (Phase 5 Plan 02).
 *
 * No side effects, no React, no DOM — safe for Node-ESM unit testing via
 * `tests/renderer/test-history-format.mjs`.
 *
 * Naming rules (UI-SPEC §Typography, §Algorithms cell rendering):
 *   - Algorithms: display-case from DESIGN.md §3.4.1:
 *       eava       → "EAVA"
 *       insilicova → "InSilicoVA"
 *       interva    → "InterVA"
 *   - AgeGroup: capitalize first letter only: neonate → "Neonate", child → "Child"
 *   - Mode: capitalize first letter: single → "Single", ensemble → "Ensemble"
 *   - Country: passed through as-is (already display-ready values from contracts.ts)
 *   - sizeBytes: X.X MB with one decimal place
 */
import type { AgeGroup, Algorithm, Country } from "@shared/contracts";

// ---------------------------------------------------------------------------
// Display-name lookup tables (frozen per UI-SPEC)
// ---------------------------------------------------------------------------

const ALGORITHM_DISPLAY: Record<Algorithm, string> = {
  eava: "EAVA",
  insilicova: "InSilicoVA",
  interva: "InterVA",
};

// ---------------------------------------------------------------------------
// Relative time formatter (Intl.RelativeTimeFormat)
// ---------------------------------------------------------------------------

const RTF = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

/**
 * Formats a timestamp (ISO string or epoch ms) as a human-readable relative
 * time string, e.g. "2 hours ago", "3 days ago", "just now".
 *
 * The `now` parameter defaults to `Date.now()` and is exposed for test
 * determinism.
 *
 * Unit selection:
 *   - diff < 60s  → seconds
 *   - diff < 60m  → minutes
 *   - diff < 24h  → hours
 *   - diff < 30d  → days
 *   - otherwise   → months
 */
export function formatRelativeTime(
  isoOrEpochMs: string | number,
  now: number = Date.now(),
): string {
  const ts =
    typeof isoOrEpochMs === "number"
      ? isoOrEpochMs
      : new Date(isoOrEpochMs).getTime();
  const diffMs = ts - now; // negative = past
  const diffSec = diffMs / 1000;
  const absSec = Math.abs(diffSec);

  if (absSec < 60) {
    return RTF.format(Math.round(diffSec), "second");
  } else if (absSec < 60 * 60) {
    return RTF.format(Math.round(diffSec / 60), "minute");
  } else if (absSec < 60 * 60 * 24) {
    return RTF.format(Math.round(diffSec / (60 * 60)), "hour");
  } else if (absSec < 60 * 60 * 24 * 30) {
    return RTF.format(Math.round(diffSec / (60 * 60 * 24)), "day");
  } else {
    return RTF.format(Math.round(diffSec / (60 * 60 * 24 * 30)), "month");
  }
}

// ---------------------------------------------------------------------------
// Absolute time formatter (Intl.DateTimeFormat)
// ---------------------------------------------------------------------------

const DTF = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

/**
 * Formats an ISO-8601 string as a human-readable absolute datetime,
 * e.g. "May 13, 2026, 2:22 PM". Used for the `title` tooltip on the CREATED
 * column cell (UI-SPEC §Typography — timestamp rules).
 */
export function formatAbsoluteTime(iso: string): string {
  return DTF.format(new Date(iso));
}

// ---------------------------------------------------------------------------
// Algorithm list formatter
// ---------------------------------------------------------------------------

/**
 * Formats an array of Algorithm values as a comma-separated display string,
 * sorted alphabetically and mapped to mixed-case display names from
 * DESIGN.md §3.4.1. Sorting is defensive — Plan 01 guarantees the input is
 * already sorted, but the formatter normalises any misordered input so display
 * is never corrupted.
 *
 * Examples:
 *   ["eava"]                        → "EAVA"
 *   ["eava", "insilicova"]          → "EAVA, InSilicoVA"
 *   ["interva", "eava", "insilicova"] → "EAVA, InSilicoVA, InterVA"
 */
export function formatAlgorithms(algorithms: Algorithm[]): string {
  return [...algorithms]
    .sort()
    .map((a) => ALGORITHM_DISPLAY[a])
    .join(", ");
}

// ---------------------------------------------------------------------------
// Age group formatter
// ---------------------------------------------------------------------------

/**
 * Formats an AgeGroup enum value as a display string.
 *   neonate → "Neonate"
 *   child   → "Child"
 */
export function formatAge(age: AgeGroup): string {
  const map: Record<AgeGroup, string> = {
    neonate: "Neonate",
    child: "Child",
  };
  return map[age];
}

// ---------------------------------------------------------------------------
// Country formatter
// ---------------------------------------------------------------------------

/**
 * Country values in contracts.ts are already the display-ready form from
 * DESIGN.md §3.4.1, so this is a pass-through. Exposed as a named function
 * for symmetry with the other formatters and to allow future normalisation.
 */
export function formatCountry(country: Country): string {
  return country;
}

// ---------------------------------------------------------------------------
// Mode formatter
// ---------------------------------------------------------------------------

/**
 * Formats the job mode as a display string.
 *   single   → "Single"
 *   ensemble → "Ensemble"
 */
export function formatMode(mode: "single" | "ensemble"): string {
  return mode === "single" ? "Single" : "Ensemble";
}

// ---------------------------------------------------------------------------
// File size formatter
// ---------------------------------------------------------------------------

/**
 * Formats a byte count as "X.X MB" with one decimal place.
 * Uses SI megabytes (1,000,000 bytes) per the plan's test assertions.
 * Special case: bytes === 0 → "0.0 MB" (avoids the -0 display surprise).
 *
 * Used in the Delete confirmation modal's "Job size: X.X MB" line (D-21).
 */
export function formatSizeMB(bytes: number): string {
  if (bytes === 0) return "0.0 MB";
  return (bytes / 1_000_000).toFixed(1) + " MB";
}

// ---------------------------------------------------------------------------
// Status display passthrough
// ---------------------------------------------------------------------------

/**
 * Returns the display string for a JobStatus value. For v1 historical entries
 * the values are lowercase and already match the badge labels. `pending` is
 * mapped to `"failed"` as a defensive fallback (the v1 scanner never emits
 * pending for historical jobs per Plan 01 D-02).
 */
export function displayStatus(
  status: "pending" | "running" | "done" | "cancelled" | "failed",
): string {
  if (status === "pending") return "failed";
  return status;
}
