/**
 * App — application root.
 *
 * Startup sequence (D-14 + W-6):
 *   1. On mount, call `window.api.shell.probeRscript()`.
 *   2. If main reports `{ ok: false }`, render <ErrorScreen> as a blocking
 *      overlay with title "Rscript not found" and install instructions —
 *      NO view renders below it. The user must restart the app after
 *      installing R or setting VACAL_RSCRIPT.
 *   3. If main reports `{ ok: true }`, render the normal shell:
 *      <ErrorBoundary><TopBar /><ViewSwitcher /></ErrorBoundary>.
 *
 * Note: until plan 02-03 lands the `shell:probe-rscript` HANDLER in main,
 * the preload bridge catches the "No handler registered" rejection and
 * returns `{ ok: false, error: "Rscript probe handler not available" }`.
 * That means today the app will show the ErrorScreen during dev — by
 * design. After 02-03 ships the handler, the success path lights up.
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

type ProbeState =
  | { status: "pending" }
  | { status: "ok" }
  | { status: "error"; message: string };

export default function App(): JSX.Element {
  const [probe, setProbe] = useState<ProbeState>({ status: "pending" });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await window.api.shell.probeRscript();
        if (cancelled) return;
        if (res.ok) {
          setProbe({ status: "ok" });
        } else {
          setProbe({
            status: "error",
            message: res.error || "Rscript probe failed.",
          });
        }
      } catch (err: unknown) {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : String(err);
        setProbe({ status: "error", message });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (probe.status === "error") {
    return (
      <ErrorScreen
        title={RSCRIPT_NOT_FOUND_TITLE}
        message={probe.message}
        instructions={RSCRIPT_INSTALL_INSTRUCTIONS}
      />
    );
  }

  // Pending and OK both render the shell. During the (very brief) `pending`
  // window the TopBar shows correctly disabled tabs and NewJobView's stub —
  // there is no flash because the IPC call resolves synchronously in
  // production (handler is local). No spinner needed.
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
