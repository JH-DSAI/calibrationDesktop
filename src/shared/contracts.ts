/**
 * Shared TypeScript contracts between Electron main + renderer + R worker boundary.
 *
 * Per Phase 2 D-12, these are HAND-WRITTEN interfaces that mirror the **frozen** Phase 1
 * on-disk shapes. There is NO runtime validation — the contract is closed; if a field is
 * missing in worker output, that is a bug to fix in the worker, not a fallback in the UI.
 *
 * Sources of truth:
 *   - JobJson shape:      resources/samples/sample-jobs/*.json + Phase 1 01-CONTEXT.md D-03
 *   - NdjsonEvent shape:  tmp/eava-out/log.ndjson + DESIGN.md §3.6.1
 *   - ResultJson shape:   tmp/eava-out/result.json + DESIGN.md §3.7 + Phase 1 01-05-SUMMARY
 *
 * Do not add `unknown` fallbacks, optional escape hatches, or `Record<string, unknown>` here.
 * If a worker contract changes, raise it as a Phase 1 deviation and re-plan.
 */

// ---------------------------------------------------------------------------
// JobJson — request shape Phase 2 writes to disk and the worker consumes.
// ---------------------------------------------------------------------------

/** Algorithm name — lowercase per Phase 1 D-04. UI labels render as `EAVA` / `InSilicoVA` / `InterVA`. */
export type Algorithm = "eava" | "insilicova" | "interva";

/** Age group bucket for misclassification matrix lookup. */
export type AgeGroup = "neonate" | "child";

/** 8 country values per DESIGN.md §3.4.1. `other` is the catch-all for non-CHAMPS sites. */
export type Country =
  | "Bangladesh"
  | "Ethiopia"
  | "Kenya"
  | "Mali"
  | "Mozambique"
  | "Sierra Leone"
  | "South Africa"
  | "other";

/** Misclassification matrix flavor — D-03 in Phase 1. */
export type MissmatType = "prior" | "fixed";

export interface JobInput {
  csv_path: string;
  id_column: string;
  cause_column: string;
}

export interface JobParams {
  algorithm: Algorithm;
  age_group: AgeGroup;
  country: Country;
  missmat_type: MissmatType;
  nMCMC: number;
  nBurn: number;
  nThin: number;
}

export interface JobJson {
  input: JobInput;
  params: JobParams;
  output_dir: string;
}

// ---------------------------------------------------------------------------
// NdjsonEvent — streaming worker→main events. Discriminated union on `type`.
// ---------------------------------------------------------------------------

/**
 * Phases observed in production output (tmp/eava-out/log.ndjson) plus the
 * DESIGN.md §3.6.2 contract phases. `stan-compile` and `stan-load` are mutually
 * exclusive per Phase 1 D-06 (first run vs subsequent runs).
 */
export type NdjsonPhase =
  | "data-prep"
  | "csv-validation"
  | "cause-mapping"
  | "stan-compile"
  | "stan-load"
  | "vacalibration"
  | "post-processing"
  | "done";

export interface ProgressEvent {
  type: "progress";
  phase: NdjsonPhase;
  message: string;
  timestamp: string;
  /** Forward-compat: structured MCMC counter (preferred over regex on `message`). */
  iter?: number;
  /** Forward-compat: total MCMC iterations for the current run. */
  total_iter?: number;
}

export interface DoneEvent {
  type: "done";
  phase: "done";
  message: string;
  timestamp: string;
}

export interface ErrorEvent {
  type: "error";
  /** `phase` is optional on error events — worker may fail before any phase event was emitted. */
  phase?: NdjsonPhase;
  message: string;
  timestamp: string;
}

/** Discriminated union — narrow on `event.type`. */
export type NdjsonEvent = ProgressEvent | DoneEvent | ErrorEvent;

// ---------------------------------------------------------------------------
// ResultJson — output contract from worker. Exactly 14 keys; per Phase 1 D-12,
// NO runtime validation. Phase 2 single-algorithm runs have:
//   - `algorithm`: length-1 array
//   - `ensemble`: false
//   - `per_algorithm`: null
// ---------------------------------------------------------------------------

export interface MisclassMatrixEntry {
  matrix: number[][];
  champs_causes: string[];
  va_causes: string[];
}

export interface ResultJson {
  n_records: number;
  /** Always an array, even at length 1 (Phase 4 ensemble populates length ≥ 2). */
  algorithm: string[];
  age_group: AgeGroup;
  country: string;
  /** Phase 2 single-algorithm: `false`. Phase 4 ensemble: `true`. */
  ensemble: boolean;
  uncalibrated_csmf: Record<string, number>;
  calibrated_csmf: Record<string, number>;
  calibrated_ci_lower: Record<string, number>;
  calibrated_ci_upper: Record<string, number>;
  /** `null` in Phase 2; populated by Phase 4 ensemble. */
  per_algorithm: null;
  /** Keyed by algorithm name (lowercase). One entry per algorithm in `algorithm[]`. */
  misclassification_matrix: Record<string, MisclassMatrixEntry>;
  cause_display_names: Record<string, string>;
  cause_order: string[];
  /** Map of artifact role → filename inside the job dir. Keys: `summary`, `plot`, `misclass_<algo>`. */
  files: Record<string, string>;
}

// ---------------------------------------------------------------------------
// Renderer-side state types — used by Plans 02-02 (Zustand store) and 02-03
// (main-process job tracking). Not present on disk.
// ---------------------------------------------------------------------------

export type JobStatus = "pending" | "running" | "done" | "cancelled" | "failed";

export interface JobRecord {
  id: string;
  jobDir: string;
  jobJson: JobJson;
  status: JobStatus;
  startedAt: string;
  finishedAt?: string;
}

/**
 * File-list entry surfaced to the Results view's Files tab.
 *
 * Populated by `readResult` in main (plan 02-03) by stat'ing each artifact
 * listed in `ResultJson.files` plus `input.csv` + `log.ndjson`. The renderer
 * stores the array in `useAppStore().currentResultFiles` (plan 02-02).
 */
export interface ResultFileMeta {
  /** Absolute path on disk (jobDir + filename). */
  path: string;
  /** File size in bytes from fs.stat. */
  bytes: number;
  /** ISO-8601 mtime from fs.stat. */
  mtime: string;
}
