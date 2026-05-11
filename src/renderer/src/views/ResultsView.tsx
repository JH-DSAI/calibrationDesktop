/**
 * ResultsView — STUB for plan 02-02.
 *
 * Real Compare / Matrix / Files tab layout is implemented in plan 02-06.
 * 02-06 replaces THIS file's body but keeps the default export name
 * `ResultsView` so ViewSwitcher does not need to be edited.
 *
 * Stub copy is the UI-SPEC §Empty / Loading / Cancelled States verbatim
 * empty-state copy: "No results yet. Run a calibration to see results here."
 */
export default function ResultsView(): JSX.Element {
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
