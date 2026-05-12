/**
 * New-Job form schema — Phase 2 plan 02-04.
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
 * The 8 country values come from DESIGN.md §3.4.1 exactly:
 *   Bangladesh, Ethiopia, Kenya, Mali, Mozambique, Sierra Leone,
 *   South Africa, other.
 *
 * B-4 (Mode seam): FormState includes a `mode: "single" | "ensemble"` field
 * defaulting to "single". `mode === "ensemble"` is currently invalid (UI gates
 * it via the disabled radio; the validator surfaces it defensively too).
 * `mode` is NEVER serialized into JobJson — the Phase 1 D-03 contract has no
 * `mode` key. The seam is preserved for Phase 4 ensemble.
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
// ---------------------------------------------------------------------------

export interface FormState {
  mode: Mode;
  algorithm: Algorithm | null;
  age_group: AgeGroup | null;
  country: Country | null;
  missmat_type: MissmatType | null;
  nMCMC: number;
  nBurn: number;
  nThin: number;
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
}

/**
 * DEFAULT_FORM_STATE — UI loads this on mount.
 *
 * MCMC defaults match DESIGN.md §3.4.1: nMCMC=5000, nBurn=2000, nThin=1.
 * `mode: "single"` is the B-4 default; Ensemble seam is reserved for Phase 4.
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
};

// ---------------------------------------------------------------------------
// Validator — pure function, no DOM/IPC dependencies.
// ---------------------------------------------------------------------------

export interface ValidationResult {
  valid: boolean;
  errors: Partial<Record<keyof FormState, string>>;
  jobJson?: JobJson;
}

/**
 * Validate the form. When `valid === true`, returns a `jobJson` matching the
 * Phase 1 D-03 contract EXACTLY — no `mode` key (mode lives only in
 * FormState during Phase 2).
 *
 * Empty `output_dir` is overwritten by main on createJob (per the 02-03
 * contract: main rewrites `input.csv_path` and `output_dir` to the in-job
 * paths before spawning the worker).
 */
export function validateForm(state: FormState): ValidationResult {
  const errors: Partial<Record<keyof FormState, string>> = {};

  // -- mode (defense in depth; UI gates via the disabled Ensemble radio).
  if (state.mode !== "single") {
    errors.mode = "Ensemble mode is not yet available.";
  }

  // -- algorithm (DESIGN.md §5 verbatim).
  if (state.algorithm === null) {
    errors.algorithm = "Please select InterVA, InSilicoVA, or EAVA.";
  }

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

  return { valid: true, errors: {}, jobJson };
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
