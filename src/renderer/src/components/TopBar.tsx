/**
 * TopBar — 48px white bar at the top of the application window.
 *
 * UI-SPEC §Window Chrome + §Color (Brand decorative): app title is rendered
 * in Source Serif 4 18px/600 with a 2px Campus Gold (`#CFB87C`) bottom
 * border under just the title text — the first of the only two allowed gold
 * uses in Phase 2. The three tabs on the right are wired to `useAppStore`
 * for view selection; Progress is disabled when no job is in flight (per
 * `useTabsEnabled`), Results is disabled when no result.json has loaded.
 *
 * ARIA: role="tablist" with an aria-label so screen readers can identify
 * the navigation surface (UI-SPEC §Accessibility / ARIA labels).
 */
import { useAppStore, useTabsEnabled, type AppView } from "../store";
import { Tab } from "./Tab";

const TABS: ReadonlyArray<{ id: string; key: AppView; label: string }> = [
  { id: "tab-new-job", key: "new-job", label: "New job" },
  { id: "tab-progress", key: "progress", label: "Progress" },
  { id: "tab-results", key: "results", label: "Results" },
];

export function TopBar(): JSX.Element {
  const currentView = useAppStore((s) => s.currentView);
  const setView = useAppStore((s) => s.setView);
  const enabled = useTabsEnabled();

  return (
    <header className="flex h-12 items-center justify-between border-b border-gray-200 bg-white px-6">
      <div>
        <span className="border-b-2 border-jhu-gold pb-[2px] font-display text-lg font-semibold text-gray-900">
          VA-Calibration Desktop
        </span>
      </div>
      <nav
        role="tablist"
        aria-label="App views"
        className="flex h-12 items-stretch"
      >
        {TABS.map((t) => (
          <Tab
            key={t.key}
            id={t.id}
            active={currentView === t.key}
            disabled={
              (t.key === "progress" && !enabled.progress) ||
              (t.key === "results" && !enabled.results)
            }
            onClick={() => setView(t.key)}
          >
            {t.label}
          </Tab>
        ))}
      </nav>
    </header>
  );
}

export default TopBar;
