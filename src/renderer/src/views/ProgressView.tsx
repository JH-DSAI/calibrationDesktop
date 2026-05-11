/**
 * ProgressView — STUB for plan 02-02.
 *
 * Real layout (phase strip + MCMC progress bar + scrolling log + Cancel
 * button) is implemented in plan 02-05. 02-05 replaces THIS file's body
 * but keeps the default export name `ProgressView` so ViewSwitcher does
 * not need to be edited.
 *
 * Stub copy is the UI-SPEC §Empty / Loading / Cancelled States verbatim
 * empty-state copy for "Before any job started" — so the stub is also
 * the correct empty-state fallback when a user navigates to the
 * Progress tab without a job (which can't happen via the top bar — tab
 * is disabled — but is the right behavior if 02-05 ships this view as
 * an empty container before wiring the active path).
 */
import { useAppStore } from "../store";

export default function ProgressView(): JSX.Element {
  const setView = useAppStore((s) => s.setView);
  return (
    <section className="mx-auto max-w-[720px] p-12 text-center">
      <h2 className="font-display text-lg font-semibold text-gray-900">
        Progress
      </h2>
      <p className="mt-2 font-sans text-sm text-gray-500">
        No job in progress. Start one from the New job tab.
      </p>
      <button
        type="button"
        onClick={() => setView("new-job")}
        className="mt-4 inline-flex h-10 items-center rounded-sm border border-gray-300 bg-white px-4 font-sans text-sm text-gray-900 hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage"
      >
        Go to New job
      </button>
    </section>
  );
}
