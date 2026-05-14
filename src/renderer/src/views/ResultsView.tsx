/**
 * ResultsView — Compare / Matrix / Files tabbed layout for completed
 * jobs, plus Cancelled / Failed fallback cards.
 *
 * Replaces the 02-02 stub in place. Per the wiring contract documented
 * in `02-02-SUMMARY.md`:
 *
 *   - Default export name stays `ResultsView` so `ViewSwitcher.tsx`
 *     (FROZEN) does not need to be edited (B-2 parallel-safety).
 *   - This file ONLY reads from `useAppStore`; it does NOT add fields.
 *     `currentResultFiles` + `setResultFiles` were backfilled in 02-02
 *     for this plan (B-3); 02-05's `done` handler populates them.
 *
 * Per UI-SPEC §Layout View 3:
 *
 *   - Title "Results" (Source Serif 4 18px / 600) left, `<ExportMenu>`
 *     right.
 *   - Param breadcrumb below the title:
 *     `{ALGO} · {Age} · {country} · {n_records} records` (Inter 14px
 *     gray-500). ALGO is uppercase ("EAVA" / "InSilicoVA" / "InterVA");
 *     Age is title-case ("Neonate" / "Child").
 *   - TabsBar with three tabs (Compare / Matrix / Files), activeId
 *     stored in local `useState` (default "compare").
 *   - Active tab content rendered inside an `<AnimatePresence>` for
 *     fade transitions between tabs (UI-SPEC §Motion contract).
 *
 * Per UI-SPEC §Empty / Loading / Cancelled States (Results view):
 *
 *   - No `currentJob` (direct nav, not in reopen mode) → "No results
 *     yet. Run a calibration to see results here." (verbatim).
 *   - `currentJob.status === "cancelled"` → AlertTriangle amber-500
 *     card + heading "Calibration was cancelled" + body "Partial
 *     results were discarded. The job directory has been preserved for
 *     diagnostics." + Start new job button.
 *   - `currentJob.status === "failed"` → AlertCircle red-500 card +
 *     heading "Calibration failed" + body = last error event's message
 *     verbatim + secondary "Open log" button.
 *   - Otherwise: tabbed layout.
 *
 * Phase 5 Plan 03 additions:
 *   - Reopen mode: when reopenedJobId is set, currentJob may be null
 *     (D-12 LOCKED: reopen does NOT overwrite currentJob). The tabbed
 *     layout renders from `result` directly. ReopenIndicatorChip shows
 *     below the breadcrumb line.
 */
import { useState } from "react";
import { AlertCircle, AlertTriangle } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

import { useAppStore } from "@/store";
import { TabsBar } from "@/components/TabsBar";
import type { TabDef } from "@/components/TabsBar";
import { ExportMenu } from "@/components/ExportMenu";
import { CompareTab } from "./results/CompareTab";
import { MatrixTab } from "./results/MatrixTab";
import { FilesTab } from "./results/FilesTab";
import { ReopenIndicatorChip } from "@/components/history/ReopenIndicatorChip";
import { joinUnder } from "@/lib/path-basename";
import type { Algorithm } from "@shared/contracts";

const TABS: TabDef[] = [
  { id: "compare", label: "Compare" },
  { id: "matrix", label: "Matrix" },
  { id: "files", label: "Files" },
];

const STANDARD_EASE: [number, number, number, number] = [0.4, 0, 0.2, 1];

const ALGO_DISPLAY: Record<string, string> = {
  eava: "EAVA",
  insilicova: "InSilicoVA",
  interva: "InterVA",
};

const AGE_DISPLAY: Record<string, string> = {
  neonate: "Neonate",
  child: "Child",
};

function displayAlgo(algo: string): string {
  return ALGO_DISPLAY[algo] ?? algo;
}

function displayAge(age: string): string {
  return AGE_DISPLAY[age] ?? age;
}

export default function ResultsView(): JSX.Element {
  const result = useAppStore((s) => s.result);
  const currentJob = useAppStore((s) => s.currentJob);
  const progressEvents = useAppStore((s) => s.progressEvents);
  const setView = useAppStore((s) => s.setView);
  const reopenedJobId = useAppStore((s) => s.reopenedJobId);
  const reopenedCreatedAt = useAppStore((s) => s.reopenedCreatedAt);
  const reopenedJobDir = useAppStore((s) => s.reopenedJobDir);
  const [activeTab, setActiveTab] = useState<string>("compare");
  const reduce = useReducedMotion();

  // ----- Empty / Cancelled / Failed states (per UI-SPEC §Empty / Loading /
  // Cancelled States — Results view section). -----

  // Empty: no job at all AND not in reopen mode → direct-nav placeholder.
  // In reopen mode (reopenedJobId !== null), currentJob may be null (D-12) —
  // skip this early return so the tabbed layout can render from `result`.
  if (!currentJob && reopenedJobId === null) {
    return (
      <section className="mx-auto max-w-[720px] p-12 text-center">
        <h2 className="font-display text-lg font-semibold text-gray-900">
          Results
        </h2>
        <p className="mt-2 font-sans text-sm text-gray-500">
          No results yet. Run a calibration to see results here.
        </p>
      </section>
    );
  }

  // Cancelled: a run was cancelled before result.json was written.
  // Only relevant for the live currentJob (not reopen mode).
  if (currentJob?.status === "cancelled" && reopenedJobId === null) {
    return (
      <section className="mx-auto max-w-[560px] p-12 text-center">
        <div className="mx-auto inline-flex h-8 w-8 items-center justify-center">
          <AlertTriangle
            aria-hidden="true"
            className="h-8 w-8 text-amber-500"
          />
        </div>
        <h2 className="mt-4 font-display text-lg font-semibold leading-snug text-gray-900">
          Calibration was cancelled
        </h2>
        <p className="mt-2 font-sans text-sm font-normal text-gray-700">
          Partial results were discarded. The job directory has been preserved
          for diagnostics.
        </p>
        <div className="mt-6">
          <button
            type="button"
            onClick={() => setView("new-job")}
            className="inline-flex h-9 min-w-[160px] items-center justify-center rounded-sm bg-jhu-heritage px-4 font-sans text-sm font-normal text-white hover:bg-[color-mix(in_srgb,#002D72_85%,#68ACE5_15%)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage"
          >
            Start new job
          </button>
        </div>
      </section>
    );
  }

  // Failed: worker exited non-zero. Surface the last `error` event's message.
  // Only relevant for the live currentJob (not reopen mode).
  if (currentJob?.status === "failed" && reopenedJobId === null) {
    const lastError = [...progressEvents]
      .reverse()
      .find((e) => e.type === "error");
    const errorMessage = lastError?.message ?? "";

    async function openLog(): Promise<void> {
      // WR-04: use separator-agnostic join so Windows `\` paths stay consistent.
      const logPath = joinUnder(currentJob!.jobDir, "log.ndjson");
      await window.api.shell.openPath(logPath);
    }

    return (
      <section className="mx-auto max-w-[560px] p-12 text-center">
        <div className="mx-auto inline-flex h-8 w-8 items-center justify-center">
          <AlertCircle aria-hidden="true" className="h-8 w-8 text-red-500" />
        </div>
        <h2 className="mt-4 font-display text-lg font-semibold leading-snug text-gray-900">
          Calibration failed
        </h2>
        <p className="mt-2 font-sans text-sm font-normal text-gray-700">
          {errorMessage}
        </p>
        <div className="mt-6">
          <button
            type="button"
            onClick={() => void openLog()}
            className="inline-flex h-9 items-center gap-2 rounded-sm border border-gray-300 bg-white px-3 font-sans text-sm font-normal text-gray-900 hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage"
          >
            <span>Open log</span>
          </button>
        </div>
      </section>
    );
  }

  // Tab content renderer — used inside AnimatePresence.
  function renderActiveTab(): JSX.Element | null {
    switch (activeTab) {
      case "compare":
        return <CompareTab />;
      case "matrix":
        return <MatrixTab />;
      case "files":
        return <FilesTab />;
      default:
        return null;
    }
  }

  // Without a populated result, fall through to a placeholder. Should be
  // rare in practice — 02-05's `done` handler always populates `result`
  // before flipping currentJob.status to "done".
  if (!result) {
    return (
      <section className="mx-auto max-w-[720px] p-12 text-center">
        <h2 className="font-display text-lg font-semibold text-gray-900">
          Results
        </h2>
        <p className="mt-2 font-sans text-sm text-gray-500">
          Loading results…
        </p>
      </section>
    );
  }

  // ----- Loaded state — tabbed layout. -----

  // In reopen mode, use the reopened job's id/dir for the ExportMenu;
  // in live mode, use the currentJob's (currentJob is always non-null here).
  const exportJobId = reopenedJobId ?? currentJob!.id;
  const exportJobDir = reopenedJobDir ?? currentJob!.jobDir;

  // Build breadcrumb per mode:
  //   Single: `EAVA · Neonate · Mozambique · 1190 records` (Phase 2)
  //   Ensemble: `Ensemble · EAVA + InSilicoVA + InterVA · Neonate · Mozambique · 1190 records` (D-18)
  let breadcrumb: string;
  if (result.ensemble) {
    const algos = (result.algorithm as Algorithm[]).slice().sort();
    const joined = algos.map((a) => displayAlgo(a)).join(" + ");
    breadcrumb =
      "Ensemble · " +
      joined +
      " · " +
      displayAge(result.age_group) +
      " · " +
      result.country +
      " · " +
      result.n_records +
      " records";
  } else {
    const algoKey = result.algorithm[0] ?? "eava";
    breadcrumb =
      displayAlgo(algoKey) +
      " · " +
      displayAge(result.age_group) +
      " · " +
      result.country +
      " · " +
      result.n_records +
      " records";
  }

  const tabPanelInitial = reduce ? { opacity: 0 } : { opacity: 0, y: 6 };
  const tabPanelAnimate = reduce ? { opacity: 1 } : { opacity: 1, y: 0 };
  const tabPanelTransition = reduce
    ? { duration: 0 }
    : { duration: 0.2, ease: STANDARD_EASE };

  return (
    <section className="space-y-6 px-12 py-8">
      <header className="space-y-1">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-display text-lg font-semibold leading-snug text-gray-900">
            Results
          </h2>
          <ExportMenu jobId={exportJobId} jobDir={exportJobDir} />
        </div>
        <p className="font-sans text-sm text-gray-500">{breadcrumb}</p>
        {/* Reopen indicator chip — shown when viewing a past result (D-12) */}
        {reopenedJobId !== null && reopenedCreatedAt !== null ? (
          <div className="mt-2">
            <ReopenIndicatorChip
              variant="result"
              jobId={reopenedJobId}
              createdAt={reopenedCreatedAt}
            />
          </div>
        ) : null}
      </header>

      <TabsBar
        tabs={TABS}
        activeId={activeTab}
        onChange={setActiveTab}
        ariaLabel="Results tabs"
      />

      <AnimatePresence mode="wait">
        <motion.div
          key={activeTab}
          role="tabpanel"
          id={`results-tabpanel-${activeTab}`}
          aria-labelledby={`results-tab-${activeTab}`}
          initial={tabPanelInitial}
          animate={tabPanelAnimate}
          transition={tabPanelTransition}
        >
          {renderActiveTab()}
        </motion.div>
      </AnimatePresence>
    </section>
  );
}
