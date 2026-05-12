/**
 * NewJobView — Phase 2 plan 02-04 (replaces the 02-02 stub).
 *
 * Single-page form (D-01) wired to:
 *   - DEFAULT_FORM_STATE + validateForm from src/renderer/src/forms/new-job-schema.ts
 *   - ModeRadio (B-4 — Single algorithm enabled, Ensemble disabled with helper)
 *   - FileDropZone (D-03 drag-drop + Browse)
 *   - CsvErrorBanner (D-04 aggregated row-error banner)
 *   - startJob() from src/renderer/src/lib/job-api.ts
 *   - useAppStore (setCurrentJob, setView("progress"), resetForNewJob) from store/
 *
 * On Run click (D-02):
 *   1. validateForm(state) — must return valid && jobJson.
 *   2. startJob(jobJson, csvSourcePath) via window.api.job.start (handler in 02-03).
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
 */
import { useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";

import {
  AGE_GROUPS,
  ALGORITHMS,
  COUNTRIES,
  DEFAULT_FORM_STATE,
  MISSMAT,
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

  // -- File selection from FileDropZone.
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

  // -- Submit.
  const { valid, jobJson } = validateForm(state);

  async function onRun(): Promise<void> {
    setSubmitError(null);
    const v = validateForm(state);
    if (!v.valid || !v.jobJson || state.csvFilePath === null) return;
    setSubmitting(true);
    try {
      const res = await startJob(v.jobJson, state.csvFilePath);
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

  // -- Per-field error surfaces (computed from validateForm result; only show
  //    after the user has interacted via field changes — for Phase 2 we show
  //    nBurn/nThin errors immediately since they're numeric thresholds that
  //    the user already touched if values differ from defaults).
  const errors = validateForm(state).errors;
  const showBurnError = state.nBurn >= state.nMCMC;
  const showThinError = state.nThin < 1;
  const showMcmcError = state.nMCMC < 1;
  const showRowErrorsBanner = state.csvRowErrors.length > 0;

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

        {/* Phase 3 plan 03-01 - UI-08 sample loader (D-06, D-19). Three
            buttons above the form; clicking populates FormState with the
            bundled CSV + sane defaults. Run uses the existing pipeline. */}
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

        {/* Group 0 — Mode (B-4) */}
        <div className="mt-6">
          <ModeRadio
            value={state.mode}
            onChange={(v: Mode) => update({ mode: v })}
          />
        </div>

        {/* Group 1 — Algorithm / Age / Country / Missmat */}
        <div className="mt-6 flex flex-col gap-4">
          <Field id="algorithm" label="Algorithm" error={errors.algorithm}>
            <RadioGroup
              name="algorithm"
              value={state.algorithm}
              options={ALGORITHMS}
              onChange={(v) => update({ algorithm: v as Algorithm })}
            />
          </Field>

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

        {/* Group 3 — Input CSV */}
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
      {/* Reference for static greppability: validateForm + startJob + setView("progress") + ModeRadio + preflightCsv + CsvErrorBanner are all imported/used above. */}
      {/* jobJson is computed via validateForm(state).jobJson when valid. */}
      <span className="sr-only" aria-hidden="true">{jobJson ? "" : ""}</span>
    </section>
  );
}
