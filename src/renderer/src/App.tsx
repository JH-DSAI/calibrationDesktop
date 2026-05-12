/**
 * App - application root.
 *
 * Startup sequence (D-14 + W-6 + Phase 3 plan 03-01 PKG-03 / D-13):
 *   1. On mount, call `window.api.shell.probeRscript()`.
 *   2. If main reports `{ ok: false }`, render <ErrorScreen> as a blocking
 *      overlay with title "Rscript not found" and install instructions -
 *      NO view renders below it. The user must restart the app after
 *      installing R or setting VACAL_RSCRIPT.
 *   3. If Rscript probe passes, call `window.api.shell.probeStanModels()`.
 *   4. If main reports `{ ok: false }` for Stan, render <ErrorScreen> with
 *      the frozen DESIGN.md section 5 message "The bundled calibration model
 *      failed to load. Please reinstall or run diagnostics." - the shell
 *      does NOT render. On dev hosts without bundled .rds the main handler
 *      returns `{ ok: true, dev_skipped: true }` and the shell renders.
 *   5. If both probes pass, render the normal shell:
 *      <ErrorBoundary><TopBar /><ViewSwitcher /></ErrorBoundary>.
 *
 * UI-10: every visible string is English.
 */
import { useEffect, useState } from "react";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { ErrorScreen, RSCRIPT_NOT_FOUND_TITLE } from "./components/ErrorScreen";
import { TopBar } from "./components/TopBar";
import { ViewSwitcher } from "./components/ViewSwitcher";

const RSCRIPT_INSTALL_INSTRUCTIONS =
  "Install R 4.4+ from https://cran.r-project.org/, or set the VACAL_RSCRIPT environment variable to your Rscript executable, then restart the app.";

/**
 * Frozen title for the Stan probe failure ErrorScreen overlay. The message
 * body is the verbatim DESIGN.md section 5 wording at STAN_LOAD_FAILURE_MSG
 * below; this title is UI authorship (not in section 5) but kept exported
 * as a top-level const for greppability of the PKG-03 acceptance gate.
 */
export const STAN_NOT_AVAILABLE_TITLE = "Stan model not available";

/**
 * VERBATIM DESIGN.md section 5 frozen wording - mirrors
 * worker/pipeline/cli.R line 21 (`stan_load_failure`). Must NEVER be
 * paraphrased here; the grep gate in the plan asserts byte-equality.
 */
const STAN_LOAD_FAILURE_MSG =
  "The bundled calibration model failed to load. Please reinstall or run diagnostics.";

const STAN_INSTRUCTIONS =
  "If you installed from an .exe, try reinstalling. Otherwise, contact support with the About dialog details.";

type ProbeState =
  | { status: "pending"; step: "rscript" | "stan" }
  | { status: "ok" }
  | {
      status: "error";
      title: string;
      message: string;
      instructions?: string;
    };

export default function App(): JSX.Element {
  const [probe, setProbe] = useState<ProbeState>({
    status: "pending",
    step: "rscript",
  });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      // Step 1: Rscript probe.
      try {
        const rscriptRes = await window.api.shell.probeRscript();
        if (cancelled) return;
        if (!rscriptRes.ok) {
          setProbe({
            status: "error",
            title: RSCRIPT_NOT_FOUND_TITLE,
            message: rscriptRes.error || "Rscript probe failed.",
            instructions: RSCRIPT_INSTALL_INSTRUCTIONS,
          });
          return;
        }
      } catch (err: unknown) {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : String(err);
        setProbe({
          status: "error",
          title: RSCRIPT_NOT_FOUND_TITLE,
          message,
          instructions: RSCRIPT_INSTALL_INSTRUCTIONS,
        });
        return;
      }

      // Advance to step 2.
      if (cancelled) return;
      setProbe({ status: "pending", step: "stan" });

      // Step 2: Stan-models probe (PKG-03 / D-13).
      try {
        const stanRes = await window.api.shell.probeStanModels();
        if (cancelled) return;
        if (stanRes.ok) {
          // Includes dev_skipped:true - both render the shell.
          setProbe({ status: "ok" });
        } else {
          setProbe({
            status: "error",
            title: STAN_NOT_AVAILABLE_TITLE,
            message: STAN_LOAD_FAILURE_MSG,
            instructions: STAN_INSTRUCTIONS,
          });
        }
      } catch (err: unknown) {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : String(err);
        setProbe({
          status: "error",
          title: STAN_NOT_AVAILABLE_TITLE,
          // Even on an unexpected throw the user-facing wording stays frozen.
          message: STAN_LOAD_FAILURE_MSG,
          instructions: `${STAN_INSTRUCTIONS} (Reason: ${message})`,
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (probe.status === "error") {
    return (
      <ErrorScreen
        title={probe.title}
        message={probe.message}
        instructions={probe.instructions}
      />
    );
  }

  // Pending and OK both render the shell. During the (very brief) `pending`
  // window the TopBar shows correctly disabled tabs and NewJobView's stub -
  // there is no flash because the IPC calls resolve synchronously in
  // production (handlers are local). No spinner needed.
  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-gray-50 font-sans text-gray-900">
        <TopBar />
        <main>
          <ViewSwitcher />
        </main>
      </div>
    </ErrorBoundary>
  );
}
