/**
 * Shared algorithm display-name map.
 *
 * Keyed by the lowercase `Algorithm` value from `@shared/contracts`.
 * Used by CompareTab, MatrixTab, LogContainer, ProgressView, ResultsView,
 * and any other module that needs to render "EAVA" / "InSilicoVA" / "InterVA"
 * from the internal lowercase key.
 *
 * Single source of truth — avoids the 3-entry map being copy-pasted into
 * every file that renders algorithm names (UI-10: English only; no i18n).
 */
import type { Algorithm } from "@shared/contracts";

export type AlgoDisplayName = "EAVA" | "InSilicoVA" | "InterVA";

export const ALGO_DISPLAY: Record<Algorithm, AlgoDisplayName> = {
  eava: "EAVA",
  insilicova: "InSilicoVA",
  interva: "InterVA",
};
