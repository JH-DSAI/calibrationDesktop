/**
 * App -- application root.
 *
 * Phase 3 rc6 quick plan 260515-kju: the startup probe chain (Rscript +
 * Stan models) was moved into the main process (see src/main/splash.ts).
 * The main shell BrowserWindow does not become visible until all probes
 * resolve OK; on probe failure the user sees a frameless fatal-error
 * window instead of this shell. So by the time this component mounts in
 * packaged mode, probes have already passed -- no renderer-side gate is
 * needed.
 *
 * In dev mode (`npm run dev`) the splash is bypassed entirely (see
 * src/main/index.ts whenReady), so this component also mounts directly
 * with no probe overhead -- byte-identical dev workflow to Phase 2.
 *
 * UI-10: every visible string is English.
 */
import { ErrorBoundary } from "./components/ErrorBoundary";
import { TopBar } from "./components/TopBar";
import { ViewSwitcher } from "./components/ViewSwitcher";

export default function App(): JSX.Element {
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
