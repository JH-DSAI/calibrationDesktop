/**
 * New-Job form schema — Phase 2 plan 02-04, extended in Phase 4 plan 04-04.
 *
 * Pure schema (no DOM dependency) so the validator is unit-testable from
 * `tests/renderer/test-new-job-schema.mjs` via tsc → CommonJS.
 *
 * Inline error wording MUST be VERBATIM from DESIGN.md §5 (UI-09). The
 * verification grep gates depend on these literal strings:
 *
 *   - "Burn-in must be smaller than total MCMC iterations."   (nBurn >= nMCMC)
 *   - "Thinning interval must be at least 1."                 (nThin < 1)
 *   - "Please select InterVA, InSilicoVA, or EAVA."           (algorithm null)
 *
 * Phase 4 ensemble guard wording from DESIGN.md §8.2 (VERBATIM):
 *
 *   - "Ensemble calibration requires at least two algorithms."
 *   - "Ensemble mode requires one file per algorithm."
 *
 * The 8 country values come from DESIGN.md §3.4.1 exactly:
 *   Bangladesh, Ethiopia, Kenya, Mali, Mozambique, Sierra Leone,
 *   South Africa, other.
 *
 * B-4 (Mode seam): FormState includes a `mode: "single" | "ensemble"` field
 * defaulting to "single". In Phase 4 both modes are valid.
 * `mode` is NEVER serialized into JobJson — the Phase 1 D-03 contract has no
 * `mode` key.
 */
import type {
  AgeGroup,
  Algorithm,
  Country,
  JobJson,
  MissmatType,
} from "@shared/contracts";

// ---------------------------------------------------------------------------
// Public option constants — consumed by the view (NewJobView.tsx).
// ---------------------------------------------------------------------------

export type Mode = "single" | "ensemble";

export const ALGORITHMS: { label: string; value: Algorithm }[] = [
  { label: "InterVA", value: "interva" },
  { label: "InSilicoVA", value: "insilicova" },
  { label: "EAVA", value: "eava" },
];

export const AGE_GROUPS: { label: string; value: AgeGroup }[] = [
  { label: "Neonate (0–27 days)", value: "neonate" },
  { label: "Child (1–59 months)", value: "child" },
];

/**
 * 8 country values per DESIGN.md §3.4.1. The last option's UI label is
 * "Other / Not listed" but its R value is the literal `"other"` from the
 * Country union. Labels for the other 7 match their R values 1:1 except
 * "Sierra Leone" (R value carries the space) — kept verbatim.
 */
export const COUNTRIES: { label: string; value: Country }[] = [
  { label: "Bangladesh", value: "Bangladesh" },
  { label: "Ethiopia", value: "Ethiopia" },
  { label: "Kenya", value: "Kenya" },
  { label: "Mali", value: "Mali" },
  { label: "Mozambique", value: "Mozambique" },
  { label: "Sierra Leone", value: "Sierra Leone" },
  { label: "South Africa", value: "South Africa" },
  { label: "Other / Not listed", value: "other" },
];

export const MISSMAT: { label: string; value: MissmatType }[] = [
  { label: "Prior (recommended)", value: "prior" },
  { label: "Fixed", value: "fixed" },
];

// ---------------------------------------------------------------------------
// FormState — B-4: `mode` field at the top.
// Phase 4 (04-04): extended with ensemble fields (D-02).
// ---------------------------------------------------------------------------

export interface FormState {
  mode: Mode;
  // SINGLE mode (Phase 2):
  algorithm: Algorithm | null;
  csvFilename: string | null;
  csvFilePath: string | null;
  csvRowErrors: string[];
  /**
   * WR-12: case-preserved CSV column names. Populated by preflightCsv when
   * the user drag-drops a File. Null when only Browse was used (the worker
   * preflights the CSV itself; the JobJson default ID/cause keys still
   * flow as a best-effort).
   */
  csvIdColumn: string | null;
  csvCauseColumn: string | null;
  // ENSEMBLE mode (Phase 4 — D-02):
  /** Checked algorithms (length 2-or-3 in ensemble mode); empty in single mode. */
  algorithms: Algorithm[];
  /** Absolute path per checked algorithm. */
  csvPaths: Partial<Record<Algorithm, string>>;
  /** Basename per checked algorithm (for FileDropZone.file). */
  csvFilenames: Partial<Record<Algorithm, string>>;
  csvRowErrorsByAlgo: Partial<Record<Algorithm, string[]>>;
  csvIdColumnsByAlgo: Partial<Record<Algorithm, string>>;
  csvCauseColumnsByAlgo: Partial<Record<Algorithm, string>>;
  // Shared:
  age_group: AgeGroup | null;
  country: Country | null;
  missmat_type: MissmatType | null;
  nMCMC: number;
  nBurn: number;
  nThin: number;
}

/**
 * DEFAULT_FORM_STATE — UI loads this on mount.
 *
 * MCMC defaults match DESIGN.md §3.4.1: nMCMC=5000, nBurn=2000, nThin=1.
 * `mode: "single"` is the B-4 default.
 */
export const DEFAULT_FORM_STATE: FormState = {
  mode: "single",
  algorithm: null,
  age_group: null,
  country: null,
  missmat_type: null,
  nMCMC: 5000,
  nBurn: 2000,
  nThin: 1,
  csvFilename: null,
  csvFilePath: null,
  csvRowErrors: [],
  csvIdColumn: null,
  csvCauseColumn: null,
  // Ensemble fields (Phase 4):
  algorithms: [],
  csvPaths: {},
  csvFilenames: {},
  csvRowErrorsByAlgo: {},
  csvIdColumnsByAlgo: {},
  csvCauseColumnsByAlgo: {},
};

// ---------------------------------------------------------------------------
// ensembleDefaultAlgorithms — Phase 4 helper (UI-SPEC §Algorithm field).
//
// Returns the default algorithm pair to pre-check when switching to ensemble
// mode, based on the currently selected single algorithm.
//
// Rules (UI-SPEC Surface 1):
//   - null or EAVA or InSilicoVA -> ["eava","insilicova"]
//   - InterVA -> ["eava","interva"]
// Result is always sorted alphabetically.
// ---------------------------------------------------------------------------

export function ensembleDefaultAlgorithms(
  currentSingle: Algorithm | null,
): Algorithm[] {
  if (currentSingle === "interva") {
    return ["eava", "interva"];
  }
  return ["eava", "insilicova"];
}

// ---------------------------------------------------------------------------
// Validator — pure function, no DOM/IPC dependencies.
// ---------------------------------------------------------------------------

export interface ValidationResult {
  valid: boolean;
  errors: Partial<Record<keyof FormState, string>>;
  jobJson?: JobJson;
  /**
   * Convenience: in ensemble mode this is csvPaths (Record); in single mode
   * the scalar string. Present on the success path only.
   */
  csvSourcePaths?: string | Record<Algorithm, string>;
}

// Private helpers — shared field validation factored out to avoid duplication.

function validateSharedFields(
  state: FormState,
  errors: Partial<Record<keyof FormState, string>>,
): void {
  // -- age_group (UI authorship — not in §5; Run disabled handles user-facing UX).
  if (state.age_group === null) {
    errors.age_group = "Please select an age group.";
  }

  // -- country (UI authorship — not in §5).
  if (state.country === null) {
    errors.country = "Please select a country.";
  }

  // -- missmat_type (UI authorship — not in §5).
  if (state.missmat_type === null) {
    errors.missmat_type = "Please select a misclassification matrix type.";
  }

  // -- nMCMC (UI authorship — not in §5; documented in summary).
  // WR-11: enforce integer (NumberInput now uses parseInt, but a non-NumberInput
  // caller could still pass a float; the schema is the contract boundary).
  if (
    !Number.isFinite(state.nMCMC)
    || !Number.isInteger(state.nMCMC)
    || state.nMCMC < 1
  ) {
    errors.nMCMC = "MCMC iterations must be at least 1.";
  }

  // -- nBurn (DESIGN.md §5 verbatim).
  if (!Number.isInteger(state.nBurn) || state.nBurn >= state.nMCMC) {
    errors.nBurn = "Burn-in must be smaller than total MCMC iterations.";
  }

  // -- nThin (DESIGN.md §5 verbatim).
  if (!Number.isInteger(state.nThin) || state.nThin < 1) {
    errors.nThin = "Thinning interval must be at least 1.";
  }
}

/**
 * Validate the form. When `valid === true`, returns a `jobJson` matching the
 * Phase 1 D-03 contract (single mode) or Phase 4 D-12 ensemble contract.
 * No `mode` key in JobJson — mode lives only in FormState.
 *
 * Branches on `state.mode`:
 *   - "single": Phase 2 behavior preserved byte-for-byte.
 *   - "ensemble": Phase 4 ensemble branch (D-02, D-12, D-17).
 *
 * Empty `output_dir` is overwritten by main on createJob (per the 02-03
 * contract: main rewrites `input.csv_path` and `output_dir` to the in-job
 * paths before spawning the worker).
 */
export function validateForm(state: FormState): ValidationResult {
  const errors: Partial<Record<keyof FormState, string>> = {};

  if (state.mode === "single") {
    // -- algorithm (DESIGN.md §5 verbatim).
    if (state.algorithm === null) {
      errors.algorithm = "Please select InterVA, InSilicoVA, or EAVA.";
    }

    validateSharedFields(state, errors);

    // -- csv (no message — drop-zone surface displays the prompt itself).
    if (state.csvFilePath === null) {
      errors.csvFilePath = "Please choose a CSV file.";
    }

    // -- aggregated row errors block submission (D-04).
    if (state.csvRowErrors.length > 0) {
      errors.csvRowErrors = `${state.csvRowErrors.length} row errors must be resolved.`;
    }

    const valid = Object.keys(errors).length === 0;
    if (!valid) {
      return { valid, errors };
    }

    // Narrowed locals — all checked above.
    const algorithm = state.algorithm as Algorithm;
    const age_group = state.age_group as AgeGroup;
    const country = state.country as Country;
    const missmat_type = state.missmat_type as MissmatType;
    const csvFilePath = state.csvFilePath as string;

    // WR-12 — pass the user's actual case-preserved header names when the
    // preflight extracted them; otherwise fall back to the conventional
    // "ID" / "cause" defaults (Browse path: no preflight).
    const id_column = state.csvIdColumn ?? "ID";
    const cause_column = state.csvCauseColumn ?? "cause";

    // Phase 1 D-03 shape EXACTLY — no `mode` field (Phase 1 contract).
    const jobJson: JobJson = {
      input: {
        csv_path: csvFilePath,
        id_column,
        cause_column,
      },
      params: {
        algorithm,
        age_group,
        country,
        missmat_type,
        nMCMC: state.nMCMC,
        nBurn: state.nBurn,
        nThin: state.nThin,
      },
      output_dir: "",
    };

    return { valid: true, errors: {}, jobJson, csvSourcePaths: csvFilePath };
  } else {
    // ENSEMBLE branch (Phase 4 — D-02, D-12, D-17).

    // 1. Algorithms: minimum 2 required (DESIGN.md §8.2 verbatim).
    if (state.algorithms.length < 2) {
      errors.algorithms =
        "Ensemble calibration requires at least two algorithms.";
    }

    // 2. Every selected algorithm must have a CSV path (DESIGN.md §8.2 verbatim).
    const missingCsv = state.algorithms.some(
      (algo) => !state.csvPaths[algo],
    );
    if (missingCsv) {
      errors.csvPaths = "Ensemble mode requires one file per algorithm.";
    }

    // 3. Per-zone row errors: any non-empty error array blocks submission.
    const rowErrEntries = Object.entries(state.csvRowErrorsByAlgo) as [
      Algorithm,
      string[],
    ][];
    const zoneErrs = rowErrEntries.filter(([, errs]) => errs.length > 0);
    if (zoneErrs.length > 0) {
      const totalErrors = zoneErrs.reduce(
        (sum, [, errs]) => sum + errs.length,
        0,
      );
      errors.csvRowErrorsByAlgo = `${totalErrors} row error${totalErrors === 1 ? "" : "s"} across ${zoneErrs.length} file${zoneErrs.length === 1 ? "" : "s"} must be resolved.`;
    }

    // 4. Shared fields (age_group, country, missmat_type, MCMC params).
    validateSharedFields(state, errors);

    // 5. Column name consistency: all uploaded CSVs must share the same
    // id_column and cause_column. The worker uses a single pair for every
    // CSV read (job.input.id_column / cause_column), so differing column
    // names across algorithm CSVs will cause the worker to error on the
    // second file. Surface this at validation time with a clear message.
    const algosWithHeaders = state.algorithms.filter(
      (a) => state.csvIdColumnsByAlgo[a] !== undefined,
    );
    if (algosWithHeaders.length >= 2) {
      const firstAlgoForCheck = algosWithHeaders[0]!;
      const refId = state.csvIdColumnsByAlgo[firstAlgoForCheck] ?? "ID";
      const refCause = state.csvCauseColumnsByAlgo[firstAlgoForCheck] ?? "cause";
      const mismatch = algosWithHeaders.slice(1).some(
        (a) =>
          (state.csvIdColumnsByAlgo[a] ?? "ID") !== refId ||
          (state.csvCauseColumnsByAlgo[a] ?? "cause") !== refCause,
      );
      if (mismatch) {
        errors.csvPaths =
          "All algorithm CSV files must use the same ID and cause column names.";
      }
    }

    const valid = Object.keys(errors).length === 0;
    if (!valid) {
      return { valid, errors };
    }

    // Build ensemble JobJson — D-12 shape.
    const sortedAlgos: Algorithm[] = [...state.algorithms].sort() as Algorithm[];
    const csvPathRecord: Partial<Record<Algorithm, string>> = {};
    for (const a of sortedAlgos) {
      csvPathRecord[a] = state.csvPaths[a]!;
    }

    // Use the first algorithm's preflight-derived header names.
    // The worker re-validates each CSV's header independently.
    const firstAlgo = sortedAlgos[0]!;
    const id_column = state.csvIdColumnsByAlgo[firstAlgo] ?? "ID";
    const cause_column = state.csvCauseColumnsByAlgo[firstAlgo] ?? "cause";

    const age_group = state.age_group as AgeGroup;
    const country = state.country as Country;
    const missmat_type = state.missmat_type as MissmatType;

    const jobJson: JobJson = {
      input: {
        csv_path: csvPathRecord as Record<Algorithm, string>,
        id_column,
        cause_column,
      },
      params: {
        algorithm: sortedAlgos,
        age_group,
        country,
        missmat_type,
        nMCMC: state.nMCMC,
        nBurn: state.nBurn,
        nThin: state.nThin,
      },
      output_dir: "",
    };

    return {
      valid: true,
      errors: {},
      jobJson,
      csvSourcePaths: csvPathRecord as Record<Algorithm, string>,
    };
  }
}

// ---------------------------------------------------------------------------
// Phase 3 plan 03-01 - UI-08 sample-load helper (D-06, D-19).
// ---------------------------------------------------------------------------

/**
 * Build a FormState pre-filled for the bundled sample CSV for the chosen
 * algorithm. Per D-06 defaults: algorithm matches button, age_group="neonate",
 * country="Mozambique", missmat_type="prior", nMCMC=2000, nBurn=1000, nThin=1,
 * mode="single".
 *
 * `validateForm(sampleFormState(algo, path, name)).valid === true` - there is
 * no field the user needs to touch before Run. The Run path is byte-identical
 * to the Browse path (csvIdColumn=null - worker preflights the bundled CSV's
 * "ID" column with the default conventional name).
 */
export function sampleFormState(
  algorithm: Algorithm,
  absolutePath: string,
  fileName: string,
): FormState {
  return {
    ...DEFAULT_FORM_STATE,
    mode: "single",
    algorithm,
    age_group: "neonate",
    country: "Mozambique",
    missmat_type: "prior",
    nMCMC: 2000,
    nBurn: 1000,
    nThin: 1,
    csvFilename: fileName,
    csvFilePath: absolutePath,
    csvRowErrors: [],
    csvIdColumn: null,
    csvCauseColumn: null,
  };
}
