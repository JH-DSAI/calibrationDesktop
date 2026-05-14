/**
 * NewJobView — Phase 2 plan 02-04 (replaces the 02-02 stub); Phase 4 plan
 * 04-04 adds ensemble mode (UI-06 / D-01, D-02, D-03, D-17).
 *
 * Single-page form (D-01) wired to:
 *   - DEFAULT_FORM_STATE + validateForm from src/renderer/src/forms/new-job-schema.ts
 *   - ModeRadio (B-4 — Single algorithm enabled, Ensemble ENABLED in Phase 4)
 *   - FileDropZone (D-03 drag-drop + Browse) — rendered N times in ensemble mode (D-01)
 *   - CsvErrorBanner (D-04 aggregated row-error banner) — per-zone in ensemble mode
 *   - startJob() from src/renderer/src/lib/job-api.ts
 *   - useAppStore (setCurrentJob, setView("progress"), resetForNewJob) from store/
 *
 * On Run click (D-02):
 *   1. validateForm(state) — must return valid && jobJson.
 *   2. startJob(jobJson, csvSourcePaths) via window.api.job.start (handler in 02-03/04-03).
 *   3. resetForNewJob() to clear stale state from any previous run.
 *   4. setCurrentJob({...}); setView("progress").
 *   5. On failure: render an inline FailedBanner (top of card) with verbatim
 *      worker error (UI-09).
 *
 * Parallel-safety (B-2): this file is the ONLY file this plan modifies under
 * src/renderer/src/views/ — ViewSwitcher.tsx is FROZEN by 02-02 contract.
 *
 * UI-10 (English only): every visible string is English (UI-SPEC Copywriting
 * Contract or DESIGN.md §5).
 *
 * Tab order matches UI-SPEC §Accessibility Floor "Keyboard navigation order
 * (New Job form)" — Mode radios are at the top.
 *
 * Sample-load buttons (UI-08, Phase 3) remain single-mode only — ensemble
 * sample load is deferred to v2 per CONTEXT.md D-13.
 */
import { useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";

import {
  AGE_GROUPS,
  ALGORITHMS,
  COUNTRIES,
  DEFAULT_FORM_STATE,
  MISSMAT,
  ensembleDefaultAlgorithms,
  sampleFormState,
  validateForm,
} from "@/forms/new-job-schema";
import type { FormState, Mode } from "@/forms/new-job-schema";
import { ModeRadio } from "@/forms/ModeRadio";
import { preflightCsv } from "@/forms/csv-preflight";

import { Field } from "@/components/ui/Field";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { Select } from "@/components/ui/Select";
import { NumberInput } from "@/components/ui/NumberInput";
import { Button } from "@/components/ui/Button";

import { FileDropZone } from "@/components/FileDropZone";
import type { SelectedFile } from "@/components/FileDropZone";
import { CsvErrorBanner } from "@/components/CsvErrorBanner";
import { SampleLoadRow } from "@/components/SampleLoadRow";

import { useAppStore } from "@/store";
import { startJob } from "@/lib/job-api";
import { IDLE_TITLE, setWindowTitle } from "@/lib/title";

import type {
  AgeGroup,
  Algorithm,
  Country,
  JobRecord,
  MissmatType,
} from "@shared/contracts";

// ---------------------------------------------------------------------------
// Algorithm display names (DESIGN.md §3.4.1) — used in the ensemble checkbox
// group and per-zone drop zone labels.
// ---------------------------------------------------------------------------

const ALGO_DISPLAY: Record<Algorithm, string> = {
  eava: "EAVA",
  insilicova: "InSilicoVA",
  interva: "InterVA",
};

// Alphabetical order for ensemble zones (UI-SPEC Surface 1).
const ENSEMBLE_ALGO_ORDER: Algorithm[] = ["eava", "insilicova", "interva"];

export default function NewJobView(): JSX.Element {
  const [state, setState] = useState<FormState>(DEFAULT_FORM_STATE);
  // Inline submit-failure banner — set if startJob returns {ok:false}.
  const [submitError, setSubmitError] = useState<string | null>(null);
  // Submission spinner / disable-during-flight.
  const [submitting, setSubmitting] = useState(false);

  // UI-SPEC: set IDLE_TITLE while this view is mounted.
  useEffect(() => {
    setWindowTitle(IDLE_TITLE);
  }, []);

  function update(partial: Partial<FormState>): void {
    setState((prev) => ({ ...prev, ...partial }));
  }

  // ---------------------------------------------------------------------------
  // Mode switch handler (UI-SPEC Mode toggle behavior).
  // Switching modes resets file state but preserves algorithm selection,
  // age group, country, missmat type, and MCMC params.
  // ---------------------------------------------------------------------------

  function onModeChange(newMode: Mode): void {
    if (newMode === "ensemble") {
      // single -> ensemble: derive default algorithm selection from current single
      // algorithm, clear single-mode file state, reset ensemble file state.
      update({
        mode: "ensemble",
        algorithms: ensembleDefaultAlgorithms(state.algorithm),
        // Clear single-mode CSV slot.
        csvFilename: null,
        csvFilePath: null,
        csvRowErrors: [],
        csvIdColumn: null,
        csvCauseColumn: null,
        // Clear ensemble file slots (fresh start).
        csvPaths: {},
        csvFilenames: {},
        csvRowErrorsByAlgo: {},
        csvIdColumnsByAlgo: {},
        csvCauseColumnsByAlgo: {},
      });
    } else {
      // ensemble -> single: first checked algorithm becomes single selection.
      update({
        mode: "single",
        algorithm: state.algorithms[0] ?? null,
        // Clear ensemble file slots.
        csvPaths: {},
        csvFilenames: {},
        csvRowErrorsByAlgo: {},
        csvIdColumnsByAlgo: {},
        csvCauseColumnsByAlgo: {},
        algorithms: [],
        // Clear single-mode CSV slot (fresh start after switching back).
        csvFilename: null,
        csvFilePath: null,
        csvRowErrors: [],
        csvIdColumn: null,
        csvCauseColumn: null,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Ensemble: toggle a single algorithm checkbox.
  // Unchecking removes the corresponding file slots per D-01.
  // ---------------------------------------------------------------------------

  function toggleAlgorithm(algo: Algorithm, checked: boolean): void {
    setState((prev) => {
      const current = prev.algorithms;
      let next: Algorithm[];
      if (checked) {
        next = [...current, algo].sort() as Algorithm[];
      } else {
        next = current.filter((a) => a !== algo);
      }

      // When unchecking, clear that algorithm's file slot (D-01).
      const newCsvPaths = { ...prev.csvPaths };
      const newCsvFilenames = { ...prev.csvFilenames };
      const newCsvRowErrorsByAlgo = { ...prev.csvRowErrorsByAlgo };
      const newCsvIdColumnsByAlgo = { ...prev.csvIdColumnsByAlgo };
      const newCsvCauseColumnsByAlgo = { ...prev.csvCauseColumnsByAlgo };

      if (!checked) {
        delete newCsvPaths[algo];
        delete newCsvFilenames[algo];
        delete newCsvRowErrorsByAlgo[algo];
        delete newCsvIdColumnsByAlgo[algo];
        delete newCsvCauseColumnsByAlgo[algo];
      }

      return {
        ...prev,
        algorithms: next,
        csvPaths: newCsvPaths,
        csvFilenames: newCsvFilenames,
        csvRowErrorsByAlgo: newCsvRowErrorsByAlgo,
        csvIdColumnsByAlgo: newCsvIdColumnsByAlgo,
        csvCauseColumnsByAlgo: newCsvCauseColumnsByAlgo,
      };
    });
  }

  // ---------------------------------------------------------------------------
  // Single-mode file selection (Phase 2 path, unchanged).
  // ---------------------------------------------------------------------------

  async function onFileSelected(sel: SelectedFile): Promise<void> {
    // Optimistically reflect the chosen file. Clear any stale header names
    // from a previous CSV (WR-12) — they'll be re-populated by preflight on
    // the drag-drop path, or left null on the Browse path.
    update({
      csvFilename: sel.name,
      csvFilePath: sel.path,
      csvRowErrors: [],
      csvIdColumn: null,
      csvCauseColumn: null,
    });
    setSubmitError(null);

    // Renderer-side preflight only when the drag-drop path delivered a File
    // object (Browse-selected files come from the OS dialog and don't yield a
    // File — worker will preflight per Phase 1 D-06).
    if (sel.raw !== null) {
      try {
        const res = await preflightCsv(sel.raw);
        if ("headerError" in res) {
          // Header-level rejection: clear the file path so Run stays disabled
          // and surface the header message as a row-error-style banner line.
          update({
            csvFilename: sel.name,
            csvFilePath: null,
            csvRowErrors: [res.headerError],
          });
        } else if ("rowErrors" in res) {
          // WR-12: preserve the headers even when row errors are present —
          // the user may fix them and rerun without re-uploading.
          update({
            csvRowErrors: res.rowErrors,
            csvIdColumn: res.headers.idColumn,
            csvCauseColumn: res.headers.causeColumn,
          });
        } else {
          // res.ok === true → leave csvRowErrors as []; capture headers (WR-12).
          update({
            csvIdColumn: res.headers.idColumn,
            csvCauseColumn: res.headers.causeColumn,
          });
        }
      } catch {
        // Preflight threw — surface as a single banner line; keep file
        // metadata so the user sees what was rejected.
        update({
          csvRowErrors: ["Could not read the CSV file."],
        });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Ensemble-mode file selection: per-algorithm slot (D-03).
  // Same preflight logic as single mode, but writes to per-algo slots.
  // ---------------------------------------------------------------------------

  async function onFileSelectedForAlgo(
    algo: Algorithm,
    sel: SelectedFile,
  ): Promise<void> {
    // Optimistically reflect the chosen file for this algorithm.
    setState((prev) => ({
      ...prev,
      csvFilenames: { ...prev.csvFilenames, [algo]: sel.name },
      csvPaths: { ...prev.csvPaths, [algo]: sel.path },
      csvRowErrorsByAlgo: { ...prev.csvRowErrorsByAlgo, [algo]: [] },
      // Clear stale per-algo header names — repopulated by preflight below.
      csvIdColumnsByAlgo: (() => {
        const next = { ...prev.csvIdColumnsByAlgo };
        delete next[algo];
        return next;
      })(),
      csvCauseColumnsByAlgo: (() => {
        const next = { ...prev.csvCauseColumnsByAlgo };
        delete next[algo];
        return next;
      })(),
    }));
    setSubmitError(null);

    if (sel.raw !== null) {
      try {
        const res = await preflightCsv(sel.raw);
        if ("headerError" in res) {
          // Header-level rejection: clear the file path so Run stays disabled.
          setState((prev) => ({
            ...prev,
            csvFilenames: { ...prev.csvFilenames, [algo]: sel.name },
            csvPaths: (() => {
              const next = { ...prev.csvPaths };
              delete next[algo];
              return next;
            })(),
            csvRowErrorsByAlgo: {
              ...prev.csvRowErrorsByAlgo,
              [algo]: [res.headerError],
            },
          }));
        } else if ("rowErrors" in res) {
          setState((prev) => ({
            ...prev,
            csvRowErrorsByAlgo: {
              ...prev.csvRowErrorsByAlgo,
              [algo]: res.rowErrors,
            },
            csvIdColumnsByAlgo: {
              ...prev.csvIdColumnsByAlgo,
              [algo]: res.headers.idColumn,
            },
            csvCauseColumnsByAlgo: {
              ...prev.csvCauseColumnsByAlgo,
              [algo]: res.headers.causeColumn,
            },
          }));
        } else {
          setState((prev) => ({
            ...prev,
            csvIdColumnsByAlgo: {
              ...prev.csvIdColumnsByAlgo,
              [algo]: res.headers.idColumn,
            },
            csvCauseColumnsByAlgo: {
              ...prev.csvCauseColumnsByAlgo,
              [algo]: res.headers.causeColumn,
            },
          }));
        }
      } catch {
        setState((prev) => ({
          ...prev,
          csvRowErrorsByAlgo: {
            ...prev.csvRowErrorsByAlgo,
            [algo]: ["Could not read the CSV file."],
          },
        }));
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Submit.
  // ---------------------------------------------------------------------------

  const { valid } = validateForm(state);

  async function onRun(): Promise<void> {
    setSubmitError(null);
    const v = validateForm(state);
    if (!v.valid || !v.jobJson || !v.csvSourcePaths) return;
    setSubmitting(true);
    try {
      const res = await startJob(v.jobJson, v.csvSourcePaths);
      if (!res.ok) {
        setSubmitError(res.error);
        return;
      }
      const store = useAppStore.getState();
      // Clear stale state from any previous run BEFORE setting currentJob.
      store.resetForNewJob();
      const record: JobRecord = {
        id: res.jobId,
        jobDir: res.jobDir,
        jobJson: v.jobJson,
        status: "running",
        startedAt: new Date().toISOString(),
      };
      store.setCurrentJob(record);
      store.setView("progress");
    } finally {
      setSubmitting(false);
    }
  }

  // ---------------------------------------------------------------------------
  // Per-field error surfaces.
  // ---------------------------------------------------------------------------

  const errors = validateForm(state).errors;
  const showBurnError = state.nBurn >= state.nMCMC;
  const showThinError = state.nThin < 1;
  const showMcmcError = state.nMCMC < 1;
  const showRowErrorsBanner = state.csvRowErrors.length > 0;

  // Ensemble: zones ordered alphabetically.
  const ensembleZoneAlgos = ENSEMBLE_ALGO_ORDER.filter((a) =>
    state.algorithms.includes(a),
  );

  return (
    <section className="mx-auto max-w-[720px] p-12 pb-8">
      <article className="rounded-md bg-white p-8 shadow-sm">
        <h2 className="font-display text-lg font-semibold leading-snug text-gray-900">
          New job
        </h2>

        {submitError
          ? (
            <div
              role="alert"
              className="mt-4 rounded-md border border-red-300 bg-red-50 p-4"
            >
              <div className="flex items-center gap-2">
                <AlertCircle aria-hidden="true" className="h-[18px] w-[18px] text-red-500" />
                <h3 className="font-display text-lg font-semibold leading-snug text-gray-900">
                  Could not start calibration
                </h3>
              </div>
              <p className="mt-2 font-sans text-sm font-normal text-gray-900">
                {submitError}
              </p>
            </div>
          )
          : null}

        {/* Phase 3 plan 03-01 - UI-08 sample loader (D-06, D-19).
            Single mode only — ensemble sample load deferred to v2 (CONTEXT.md D-13). */}
        {state.mode === "single"
          ? (
            <SampleLoadRow
              disabled={submitting}
              onSampleSelected={({ algorithm, absolutePath, fileName }) => {
                setSubmitError(null);
                setState(sampleFormState(algorithm, absolutePath, fileName));
              }}
              onError={(msg) => {
                setSubmitError(msg);
              }}
            />
          )
          : null}

        {/* Group 0 — Mode (B-4) */}
        <div className="mt-6">
          <ModeRadio
            value={state.mode}
            onChange={(v: Mode) => onModeChange(v)}
          />
        </div>

        {/* Group 1 — Algorithm(s) / Age / Country / Missmat */}
        <div className="mt-6 flex flex-col gap-4">
          {/* Algorithm field — branches on mode (UI-SPEC Surface 1). */}
          {state.mode === "single"
            ? (
              <Field id="algorithm" label="Algorithm" error={errors.algorithm}>
                <RadioGroup
                  name="algorithm"
                  value={state.algorithm}
                  options={ALGORITHMS}
                  onChange={(v) => update({ algorithm: v as Algorithm })}
                />
              </Field>
            )
            : (
              /* Ensemble: checkbox group (UI-SPEC Surface 1 §Algorithm field). */
              <Field id="algorithms" label="Algorithms" error={errors.algorithms}>
                <fieldset
                  role="group"
                  aria-labelledby="algorithms-label"
                  className="flex flex-row gap-4 border-0 p-0"
                >
                  {ENSEMBLE_ALGO_ORDER.map((algo) => (
                    <label
                      key={algo}
                      className="inline-flex items-center gap-2 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={state.algorithms.includes(algo)}
                        onChange={(e) => toggleAlgorithm(algo, e.target.checked)}
                        className="h-4 w-4 accent-jhu-heritage"
                      />
                      <span className="font-sans text-sm text-gray-900">
                        {ALGO_DISPLAY[algo]}
                      </span>
                    </label>
                  ))}
                </fieldset>
                {/* Inline guard: < 2 algorithms (DESIGN.md §8.2 verbatim, D-17). */}
                {errors.algorithms
                  ? (
                    <p className="mt-1 font-sans text-xs text-red-600">
                      {errors.algorithms}
                    </p>
                  )
                  : null}
              </Field>
            )}

          <Field id="age_group" label="Age group" error={errors.age_group}>
            <RadioGroup
              name="age_group"
              value={state.age_group}
              options={AGE_GROUPS}
              onChange={(v) => update({ age_group: v as AgeGroup })}
            />
          </Field>

          <Field id="country" label="Country">
            <Select
              id="country"
              value={state.country ?? ""}
              options={[
                { label: "Select a country…", value: "" },
                ...COUNTRIES,
              ]}
              onChange={(v) =>
                update({ country: v === "" ? null : (v as Country) })}
            />
          </Field>

          <Field
            id="missmat_type"
            label="Misclassification matrix type"
            error={errors.missmat_type}
          >
            <RadioGroup
              name="missmat_type"
              value={state.missmat_type}
              options={MISSMAT}
              onChange={(v) => update({ missmat_type: v as MissmatType })}
            />
          </Field>
        </div>

        <hr className="my-6 border-t border-gray-200" />

        {/* Group 2 — MCMC */}
        <div className="flex flex-col gap-4">
          <Field
            id="nMCMC"
            label="MCMC iterations"
            error={showMcmcError ? errors.nMCMC : undefined}
          >
            <NumberInput
              id="nMCMC"
              value={state.nMCMC}
              min={1}
              onChange={(v) => update({ nMCMC: v })}
            />
          </Field>

          <Field
            id="nBurn"
            label="Burn-in"
            error={showBurnError ? errors.nBurn : undefined}
          >
            <NumberInput
              id="nBurn"
              value={state.nBurn}
              min={0}
              onChange={(v) => update({ nBurn: v })}
            />
          </Field>

          <Field
            id="nThin"
            label="Thinning"
            error={showThinError ? errors.nThin : undefined}
          >
            <NumberInput
              id="nThin"
              value={state.nThin}
              min={1}
              onChange={(v) => update({ nThin: v })}
            />
          </Field>
        </div>

        <hr className="my-6 border-t border-gray-200" />

        {/* Group 3 — Input CSV (single) / Input Files (ensemble). */}
        {state.mode === "single"
          ? (
            /* Single mode: Phase 2 path, unchanged. */
            <div className="flex flex-col gap-3">
              <span className="font-sans text-xs font-normal tracking-wide uppercase text-gray-600">
                Input CSV
              </span>
              {showRowErrorsBanner ? <CsvErrorBanner errors={state.csvRowErrors} /> : null}
              <FileDropZone
                file={state.csvFilename && state.csvFilePath
                  ? {
                    name: state.csvFilename,
                    size: -1,
                    path: state.csvFilePath,
                  }
                  : null}
                hasError={showRowErrorsBanner}
                onFileSelected={(sel) => {
                  void onFileSelected(sel);
                }}
              />
            </div>
          )
          : (
            /* Ensemble mode: per-algorithm labeled drop zones (D-01, UI-SPEC Surface 1). */
            <div className="flex flex-col gap-4">
              <span className="font-sans text-xs font-normal tracking-wide uppercase text-gray-600">
                Input Files
              </span>
              {ensembleZoneAlgos.map((algo) => {
                const zoneRowErrors = state.csvRowErrorsByAlgo[algo] ?? [];
                const hasZoneError = zoneRowErrors.length > 0;
                const hasPath = Boolean(state.csvPaths[algo]);
                const showMissingFileError = Boolean(errors.csvPaths) && !hasPath;
                return (
                  <div key={algo} className="flex flex-col gap-2">
                    {/* Zone label: uppercase via CSS convention (Label role). */}
                    <span className="font-sans text-xs font-normal tracking-wide uppercase text-gray-600">
                      {algo.toUpperCase() + " CSV"}
                    </span>
                    {/* Per-zone row-error banner (D-03). */}
                    {hasZoneError
                      ? <CsvErrorBanner errors={zoneRowErrors} />
                      : null}
                    <FileDropZone
                      file={state.csvFilenames[algo] && state.csvPaths[algo]
                        ? {
                          name: state.csvFilenames[algo]!,
                          size: -1,
                          path: state.csvPaths[algo]!,
                        }
                        : null}
                      hasError={hasZoneError}
                      onFileSelected={(sel) => {
                        void onFileSelectedForAlgo(algo, sel);
                      }}
                    />
                    {/* Per-zone inline guard (DESIGN.md §8.2 verbatim, D-17). */}
                    {showMissingFileError
                      ? (
                        <p className="mt-1 font-sans text-xs text-red-600" aria-live="polite">
                          Ensemble mode requires one file per algorithm.
                        </p>
                      )
                      : null}
                  </div>
                );
              })}
            </div>
          )}

        {/* Group 4 — Run */}
        <div className="mt-6 flex justify-end">
          <Button
            variant="primary"
            size="md"
            disabled={!valid || submitting}
            onClick={() => {
              void onRun();
            }}
          >
            {submitting ? "Starting…" : "Run calibration"}
          </Button>
        </div>
      </article>
      {/*
        UI-SPEC §Accessibility Floor — tab order (Mode → Algorithm → Age →
        Country → Missmat → nMCMC → nBurn → nThin → FileDropZone → Run) is
        implicit in source order; native tab navigation honors that order
        because we do not assign explicit tabIndex values that would re-order it.
      */}
      {/* Reference for static greppability: validateForm + startJob + setView("progress") + ModeRadio + preflightCsv + CsvErrorBanner + csvPaths + csvSourcePaths are all used above. */}
    </section>
  );
}
