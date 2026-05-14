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
 *
 * Phase 4 (D-09, D-12, D-16): JobJson widens algorithm + csv_path; NdjsonEvent gains
 * optional `algorithm` field; ResultJson.per_algorithm widens null -> Record. Phase 2
 * single-algorithm JSON shapes remain valid at every widened type.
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
  /**
   * SINGLE mode: absolute path string.
   * ENSEMBLE mode (D-12): named map keyed by lowercased algorithm. EVERY entry in
   * `params.algorithm` (when it is an array) MUST have a corresponding entry here.
   */
  csv_path: string | Partial<Record<Algorithm, string>>;
  id_column: string;
  cause_column: string;
}

export interface JobParams {
  /**
   * SINGLE mode: a single Algorithm (Phase 2 form writes a scalar).
   * ENSEMBLE mode (D-12): a length-2-or-3 sorted-alphabetical array of unique Algorithms.
   */
  algorithm: Algorithm | Algorithm[];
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
  /** Set only on per-algorithm events (data-prep, cause-mapping) in ensemble mode. */
  algorithm?: Algorithm;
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
  /** Set only on per-algorithm error events (csv-validation, vacalibration matrix miss) in ensemble mode. */
  algorithm?: Algorithm;
}

/**
 * Non-fatal warning event emitted by the R worker (e.g., plot_vacalib fallback
 * warnings in calibration.R). These are forwarded to the renderer via job:progress.
 * The R worker's NDJSON_VALID_TYPES allowlist includes "warn" (ndjson.R line 7).
 */
export interface WarnEvent {
  type: "warn";
  phase: NdjsonPhase;
  message: string;
  timestamp: string;
  /** Set only on per-algorithm warn events in ensemble mode. */
  algorithm?: Algorithm;
}

/** Discriminated union — narrow on `event.type`. */
export type NdjsonEvent = ProgressEvent | DoneEvent | ErrorEvent | WarnEvent;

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

/**
 * Per-algorithm CSMF block, populated only when `ensemble: true`. Each map
 * is keyed by broad cause and mirrors the top-level Phase-1 CSMF fields.
 */
export interface EnsemblePerAlgoEntry {
  uncalibrated_csmf:   Record<string, number>;
  calibrated_csmf:     Record<string, number>;
  calibrated_ci_lower: Record<string, number>;
  calibrated_ci_upper: Record<string, number>;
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
  /**
   * `null` in single mode (Phase 2 invariant). In ensemble mode, a Record keyed
   * by `Algorithm` containing the per-algorithm CSMF block (D-04). The renderer
   * narrows on `result.ensemble` to choose the layout (accordion vs single chart).
   */
  per_algorithm: null | Record<Algorithm, EnsemblePerAlgoEntry>;
  /** Keyed by algorithm name (lowercase). One entry per algorithm in `algorithm[]`. */
  misclassification_matrix: Record<string, MisclassMatrixEntry>;
  cause_display_names: Record<string, string>;
  cause_order: string[];
  /**
   * Map of artifact role → filename inside the job dir. Single-mode keys:
   * `summary`, `plot`, `misclass_<algo>` (one entry). Ensemble keys (D-16):
   * `summary`, `plot`, plus one `misclass_<algo>` per algorithm in the job.
   */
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

// ---------------------------------------------------------------------------
// Phase 5 — Job History types (D-03, D-10, D-20, D-21).
// Added to the end of contracts.ts; existing exports are unchanged.
// ---------------------------------------------------------------------------

/**
 * One row in the History view's table. Derived entirely from filesystem
 * inspection (job.json + fs.stat) per D-01 — no separate index file.
 *
 * D-03: typed entry surface built from job.json + filesystem stats.
 * D-20: createdAt prefers fs.stat birthtimeMs; falls back to mtimeMs when
 *       birthtimeMs is 0 (common on some Linux FS; irrelevant on Windows/macOS).
 * D-21: sizeBytes sums file sizes inside the job directory (single-level).
 */
export interface JobHistoryEntry {
  /** UUIDv4 job identifier — matches the subdirectory name under jobsRoot(). */
  jobId: string;
  /** Absolute path to the job directory (jobsRoot()/<jobId>). */
  jobDir: string;
  /** Derived status per D-02 derivation order. */
  status: JobStatus;
  /**
   * ISO-8601 string for when the job was created.
   * Source per D-20: fs.stat(jobDir).birthtimeMs when > 0, otherwise mtimeMs.
   */
  createdAt: string;
  /**
   * ISO-8601 string for when the job reached a terminal state, or null for
   * running/orphan jobs. Source varies by status (per D-20):
   *   done      → result.json mtime
   *   cancelled → cancelled.marker mtime
   *   failed    → log.ndjson mtime (when present), otherwise null
   *   running   → null
   */
  finishedAt: string | null;
  /** "single" for one-algorithm jobs; "ensemble" for multi-algorithm. */
  mode: "single" | "ensemble";
  /**
   * Always an array (length >= 1). Single mode: length 1. Ensemble: length 2-3.
   * Values are sorted alphabetically (D-14 normalized ordering per Phase 4).
   * Per D-21: renderer displays these with canonical mixed-case names from
   * DESIGN.md §3.4.1.
   */
  algorithms: Algorithm[];
  ageGroup: AgeGroup;
  country: Country;
  /**
   * Total bytes of all files inside the job directory (single-level scan; no
   * recursion into subdirectories since none exist in the v1 layout). Per D-21:
   * displayed as "X.X MB" in the Delete confirmation modal's job size line.
   */
  sizeBytes: number;
}

/**
 * Return type for `history:reopen` IPC. Discriminated union on `destination`
 * (when ok: true) per D-10 (status-aware navigation).
 *
 * D-10: destination determines which view the renderer navigates to after a
 *   successful reopen. "results" -> Results view; "progress" -> Progress view
 *   in terminal-state replay mode.
 * D-22: corrupted-dir error path — when neither result.json nor log.ndjson
 *   are readable, main returns ok: false with the frozen wording key so the
 *   renderer can surface it without paraphrasing.
 */
export type ReopenResult =
  | {
      ok: true;
      destination: "results";
      jobId: string;
      jobDir: string;
      result: ResultJson;
      files: ResultFileMeta[];
    }
  | {
      ok: true;
      destination: "progress";
      jobId: string;
      jobDir: string;
      events: NdjsonEvent[];
      terminalStatus: "cancelled" | "failed";
    }
  | { ok: false; error: string };
