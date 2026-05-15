---
phase: quick
plan: 260515-kju
type: execute
wave: 1
depends_on: []
files_modified:
  - build/splash.html
  - src/main/splash.ts
  - src/main/index.ts
  - electron-builder.yml
  - src/renderer/src/App.tsx
  - .planning/todos/pending/2026-05-14-add-startup-loading-screen-until-probes-settle.md
  - .planning/todos/completed/2026-05-14-add-startup-loading-screen-until-probes-settle.md
autonomous: true
requirements: []
tags:
  - electron
  - main-process
  - splash-window
  - startup-probe
  - pkg-03
  - ux
  - rc6
  - quick

must_haves:
  truths:
    - "On packaged-mode launch, the FIRST pixels the user sees are the splash window (frameless, small, static HTML in Heritage Blue) — NOT the main shell with empty form."
    - "The main shell BrowserWindow does not call `show()` until ALL three probes have resolved OK: bundled Rscript present (resolveRscriptPath()), Stan .rds files load (probe-stan.R via spawnSync), bundled JRE path resolves (packagedJavaHomePath() returns non-null)."
    - "On any probe failure in packaged mode, the main shell window is destroyed/never-shown; the splash closes and a fatal-error window (frameless, same size class, red banner) renders the verbatim DESIGN.md §5 wording 'The bundled calibration model failed to load. Please reinstall or run diagnostics.' (Stan branch) or the existing Rscript-not-found wording (Rscript branch)."
    - "In dev mode (!app.isPackaged) the splash is bypassed entirely — `npm run dev` shows the main shell immediately as today; no splash flicker, no probe orchestration in main beyond what exists for IPC handlers."
    - "App.tsx no longer runs the two-step probe chain — main-process gate is now authoritative. The renderer mounts in the `{status: 'ok'}` state and never sees `{status: 'pending'}` or `{status: 'error'}` at first paint."
    - "Splash window renders its first paint in <100ms — single static HTML file, no preload script, inline CSS, no remote fonts or images."
    - "electron-builder.yml bundles build/splash.html into the installer (the `build/` extraResources entry's filter is extended to include `splash.html` alongside the existing `**/*.R` + `build-info.json`)."
    - "The existing window.api.shell.probeStanModels IPC handler remains registered (defense-in-depth for any caller; the diagnostics flow + future re-probe could still use it) but App.tsx no longer invokes it on startup."
  artifacts:
    - path: "build/splash.html"
      provides: "Static splash screen — Heritage Blue (#002D72) background, white 'VA-Calibration Desktop' title (Source Serif fallback to system serif), 'Checking bundled runtime…' subtitle, no remote assets. Inline CSS only."
      contains: "VA-Calibration Desktop"
    - path: "src/main/splash.ts"
      provides: "createSplashWindow() factory + runStartupProbes() orchestrator + createFatalErrorWindow(title, message) factory. Single-purpose module that owns the splash lifecycle and the main-process probe gate."
      contains: "createSplashWindow"
    - path: "src/main/index.ts"
      provides: "App startup wires splash → probes → main-shell. The createWindow() call in whenReady is replaced with: if packaged, await runStartupProbes(); on ok, close splash + createWindow() + show; on fail, close splash + createFatalErrorWindow(...). Dev mode skips the splash + probe orchestration and calls createWindow() directly (today's behavior)."
      contains: "createSplashWindow"
    - path: "electron-builder.yml"
      provides: "build/ extraResources filter list extended with 'splash.html' so the file ships in the installer under <install>/resources/build/splash.html."
      contains: "splash.html"
    - path: "src/renderer/src/App.tsx"
      provides: "Simplified App — removes the two-step probe chain since the gate moved to main. The renderer assumes probes already passed (the shell window does not become visible otherwise). Still imports ErrorBoundary for runtime-error catches."
      contains: "ErrorBoundary"
    - path: ".planning/todos/completed/2026-05-14-add-startup-loading-screen-until-probes-settle.md"
      provides: "Pending todo moved to completed once the splash gate lands."
      contains: "Add startup loading screen"
  key_links:
    - from: "src/main/index.ts app.whenReady"
      to: "src/main/splash.ts createSplashWindow + runStartupProbes"
      via: "named imports + sequential await"
      pattern: "createSplashWindow|runStartupProbes"
    - from: "src/main/splash.ts runStartupProbes"
      to: "src/main/jobs/rscript.ts resolveRscriptPath + src/main/jobs/spawn.ts packagedJavaHomePath"
      via: "named imports — main-process probe orchestration reuses the existing resolvers (no IPC round-trip)"
      pattern: "resolveRscriptPath|packagedJavaHomePath"
    - from: "src/main/splash.ts runStartupProbes Stan branch"
      to: "build/probe-stan.R via spawnSync"
      via: "Internal refactor of the existing IPC handler logic from src/main/index.ts:280-350 into an exported probeStanModelsInternal() — the ipcMain.handle entry now wraps the internal function (preserved for diagnostics/future re-probe callers)."
      pattern: "probeStanModelsInternal|probe-stan.R"
    - from: "electron-builder.yml extraResources build/"
      to: "build/splash.html"
      via: "filter array entry 'splash.html'"
      pattern: "splash.html"
    - from: "build/splash.html"
      to: "src/main/splash.ts createSplashWindow"
      via: "loadFile(path.join(process.resourcesPath, 'build', 'splash.html')) in packaged; loadFile(path.resolve(__dirname, '..', '..', 'build', 'splash.html')) in dev (dev path unused — splash bypassed in dev, but the resolver is symmetric to existing build/probe-stan.R + build-info.json patterns)."
      pattern: "loadFile.*splash.html"
---

<objective>
Gate the main shell BrowserWindow on the bundled-runtime probes by inserting a native splash window between Electron's `ready` event and the shell render. In packaged mode the user sees a frameless Heritage Blue splash with "VA-Calibration Desktop / Checking bundled runtime…" while the main process runs the three probes (Rscript, Stan .rds via build/probe-stan.R, bundled JRE path); only on all-OK does the shell window become visible. Any probe failure closes the splash and shows a frameless fatal-error window with the frozen DESIGN.md §5 wording — the shell never renders, the user never clicks an empty New-job form before the probe verdict is in.

Purpose: Phase 3 rc5 clean-VM smoke (calib-cleanvm, 2026-05-14, Test 6) flagged a UX gap — the Electron shell renders the empty New-job form for ~0.5–2 s while the main process is still settling its probes. If probes ultimately fail, the user has already started clicking before the error replaces the shell. The current 03-01 App.tsx two-step probe runs in the renderer; the renderer can only block AFTER its own first paint. The fix moves the gate up one process boundary so the main shell BrowserWindow never `show()`s until probes pass. Documented in STATE.md as rc6 backlog #22.

Output: New `build/splash.html` (~1 KB static HTML, no preload, no remote fetch). New `src/main/splash.ts` module owning the splash lifecycle + probe orchestration + fatal-error window factory. `src/main/index.ts` wires the splash before `createWindow()` and gates the main-shell `show()` on all-probes-ok. The Stan-probe handler in index.ts is refactored to expose a `probeStanModelsInternal()` function so main can call it without an IPC round-trip; the existing `ipcMain.handle(IPC.shellProbeStanModels)` wrapper remains for diagnostics-pane callers. `electron-builder.yml` extends the `build/` extraResources filter to include `splash.html`. `src/renderer/src/App.tsx` drops the two-step probe chain — the main-process gate is now authoritative. The pending todo is moved to completed.
</objective>

<execution_context>
@/Users/ericliu/projects5/calibrationDesktop3/.claude/get-shit-done/workflows/execute-plan.md
@/Users/ericliu/projects5/calibrationDesktop3/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@CLAUDE.md
@.planning/STATE.md
@.planning/todos/pending/2026-05-14-add-startup-loading-screen-until-probes-settle.md
@DESIGN.md
@.planning/milestones/v1.0-phases/03-windows-installer-offline-bundle/03-01-PLAN.md
@.planning/milestones/v1.0-phases/03-windows-installer-offline-bundle/03-01-SUMMARY.md
@.planning/milestones/v1.0-phases/03-windows-installer-offline-bundle/03-02-SUMMARY.md
@.planning/todos/completed/2026-05-14-fix-java-home-diagnostics-fallback.md
@.planning/quick/260515-kd3-fix-java-home-diagnostics-fallback/260515-kd3-PLAN.md
@src/main/index.ts
@src/main/jobs/rscript.ts
@src/main/jobs/spawn.ts
@src/renderer/src/App.tsx
@src/renderer/src/components/ErrorScreen.tsx
@electron-builder.yml
@electron.vite.config.ts

<interfaces>
Key contracts the executor MUST use as-given. Do not re-explore the codebase to find these.

ARCHITECTURAL CHOICE (LOCKED): Option 1 — native splash window. Main process owns the gate; renderer never sees a half-loaded shell. Recommend (a) from the todo body — App.tsx's two-step probe is REMOVED, not left as a defense-in-depth no-op. The main gate is authoritative.

DEV-MODE BEHAVIOR (LOCKED): Bypass the splash entirely in dev (`!app.isPackaged`). The dev workflow today is: `npm run dev` shows the shell with no probe latency on Mac. Adding a splash to the dev path would degrade the inner loop without changing what we can verify (Mac has no bundled R/JRE/.rds). Production-only gate; dev path unchanged.

Existing resolvers reused by the new probe orchestrator (no new packaging paths invented):
- src/main/jobs/rscript.ts → `export function resolveRscriptPath(env?): string` — throws on missing. Used by current shellProbeStanModels handler.
- src/main/jobs/spawn.ts → `export function packagedJavaHomePath(): string | null` — returns bundled JRE path in packaged mode (resources/runtime/jdk-17-jre), null otherwise. Just-shipped by quick plan 260515-kd3 (commit 1539865, 2026-05-15).
- src/main/index.ts lines 280–350 contain the EXISTING shellProbeStanModels handler logic — spawns Rscript on build/probe-stan.R with a 30 s timeout, looks for "OK" in stdout, returns the verbatim DESIGN.md §5 wording on any failure. This logic is REFACTORED into an internal function (next bullet) — the behavior is preserved byte-identical, only the call path changes.

Refactor target — `probeStanModelsInternal()`:
The existing IPC handler at src/main/index.ts:280-350 should be extracted into an exported function with this signature:
  type StanProbeResult = { ok: true } | { ok: true; dev_skipped: true } | { ok: false; error: string };
  export async function probeStanModelsInternal(): Promise<StanProbeResult>;
The ipcMain.handle(IPC.shellProbeStanModels) wrapper then becomes a one-liner that returns the result of probeStanModelsInternal() — the IPC surface is preserved (the renderer's window.api.shell.probeStanModels still works) but the diagnostics handler and the new splash orchestrator can also call it directly without going through Electron's IPC bus.

Where probeStanModelsInternal lives:
Option A — keep it inline in src/main/index.ts (one extracted function, then the ipcMain.handle wraps it).
Option B — move it into a new src/main/probes.ts module.
LOCKED: Option A — keep the helper inline in index.ts. This plan adds src/main/splash.ts; adding probes.ts in the same change adds a second new file for ambiguous benefit. The probe surface is small (one function); extracting it later is cheap.

Frozen messages (DESIGN.md §5 line 433 + worker/pipeline/cli.R line 21):
  STAN_LOAD_FAILURE_MSG = "The bundled calibration model failed to load. Please reinstall or run diagnostics."
This message is ALREADY in src/main/index.ts (twice — handler return + truncated stderr branch) and src/renderer/src/App.tsx (STAN_LOAD_FAILURE_MSG const). After this plan, App.tsx's copy is REMOVED (along with the rest of the probe chain). The main-side copies stay (they're what splash.ts will read into the fatal-error window via a shared const). The grep gate in <verify> below asserts `grep -F | wc -l == 2` across src/main + worker (not 3 anymore, since App.tsx loses its copy).

Existing src/main/index.ts createWindow() signature:
  function createWindow(): void
After this plan, createWindow becomes `function createWindow(): BrowserWindow` (returns the window so the caller can await the `ready-to-show` event and call `win.show()` manually, instead of `win.once("ready-to-show", () => win.show())` inside createWindow). The lifecycle reversal:
  TODAY: createWindow registers a ready-to-show handler that calls show() unconditionally.
  AFTER: createWindow returns the window. main.ts (whenReady) awaits both `ready-to-show` AND `probesOk` before calling show(). On probe fail, calls win.destroy() without show().

Splash HTML contract (build/splash.html):
- DOCTYPE html, <meta charset>, no <script>, no remote <link>, all CSS inline in <style>.
- Background: solid #002D72 (Heritage Blue, matches the placeholder icons).
- Two centered lines: "VA-Calibration Desktop" (Source Serif fallback: `font-family: 'Source Serif 4', 'Source Serif Pro', Georgia, serif`, 22px, white), and "Checking bundled runtime…" (Inter fallback: `font-family: 'Inter', -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif`, 14px, white with 0.8 opacity).
- The literal "Checking bundled runtime…" uses an ellipsis CHARACTER (U+2026). DESIGN.md §5 / UI-10 allows the en-dash; the ellipsis is outside the en-dash allowance, so use three ASCII dots ("Checking bundled runtime...") to keep the file pure-ASCII and avoid touching the UI-10 grep allowance. (The splash file is not in the src/renderer/src tree where the UI-10 grep runs, but defensive minimalism keeps the surface auditable.)
- No animation; no spinner. The splash is shown for ~0.5–2 s and animation/sprinkles would be visual noise. Frameless window means no titlebar text; the splash IS the chrome.

Splash BrowserWindow options:
  new BrowserWindow({
    width: 480, height: 280,
    frame: false,
    resizable: false,
    movable: true,           // user can drag it if it lands somewhere annoying
    skipTaskbar: false,      // visible in taskbar so user sees the app is launching
    show: false,             // shown on did-finish-load
    backgroundColor: "#002D72",
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      // No preload — the splash is read-only HTML, never calls IPC.
    },
  });
The splash window is shown via splashWin.once("ready-to-show", () => splashWin.show()) AFTER loadFile resolves. T-quick-01 / T-quick-02 in the threat model below cover the sandbox + contextIsolation contract.

Fatal-error window options (same as splash, different size + content):
  new BrowserWindow({
    width: 560, height: 360,
    frame: false,
    resizable: false,
    movable: true,
    show: false,
    backgroundColor: "#fff5f5",  // red-50 to match ErrorScreen.tsx palette
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
The fatal window loads an HTML data URL constructed inline in splash.ts — no separate file (the content is two strings: title + body — building it inline is simpler than shipping a second static asset). The HTML uses the same Heritage Blue / red-50 / Source Serif fallback palette as ErrorScreen.tsx so the visual identity stays consistent. Includes a "Close" button that calls `window.close()` (allowed via `app.on("before-quit")` — frameless window's only escape; without the button the user has to kill the process).

probe-stan timeout: 30000 ms (current). Already calibrated for cold-start Rscript on calib-cleanvm. Plan preserves it.

probes execute order:
  1. resolveRscriptPath() → throws → fatal window with title "Rscript not found" + existing RSCRIPT_INSTALL_INSTRUCTIONS (copy from App.tsx const before App.tsx is simplified — paste into splash.ts as a top-level const).
  2. probeStanModelsInternal() → ok / ok+dev_skipped (impossible in packaged) / error → fatal window with title "Stan model not available" + STAN_LOAD_FAILURE_MSG.
  3. packagedJavaHomePath() === null → fatal window with title "Java runtime not available" + message "The bundled Java runtime could not be located. Please reinstall the application." (UI authorship — DESIGN.md §5 does not list a JAVA_HOME error; this string matches the §5 cadence and is in scope for v2 amendment. Defense-in-depth — in practice if the JRE is missing rJava fails inside calibration, so the user would see this surface only if the installer is corrupt.)

NEW FILE listing summary (matches files_modified frontmatter):
- build/splash.html — NEW, static HTML.
- src/main/splash.ts — NEW, module factory + orchestrator.

MODIFIED files:
- src/main/index.ts — refactor probeStanModelsInternal extraction + wire splash in whenReady + change createWindow to return BrowserWindow.
- electron-builder.yml — extend build/ extraResources filter with 'splash.html'.
- src/renderer/src/App.tsx — remove the two-step probe chain; simplify to shell-only render.

Todo lifecycle (final step):
git mv .planning/todos/pending/2026-05-14-add-startup-loading-screen-until-probes-settle.md \
       .planning/todos/completed/2026-05-14-add-startup-loading-screen-until-probes-settle.md
Append a "## Resolution" section to the moved file citing the commit SHA + the rc6 #22 marker + the architectural choice (Option 1, splash window, dev bypassed).
</interfaces>
</context>

<tasks>

<task type="auto" tdd="false">
  <name>Task 1: build/splash.html + src/main/splash.ts + index.ts gate wiring + electron-builder.yml extraResources</name>
  <files>build/splash.html, src/main/splash.ts, src/main/index.ts, electron-builder.yml</files>
  <read_first>
    - src/main/index.ts (full file — refactoring the shellProbeStanModels handler at lines ~280-350 into an internal function; changing createWindow to return the BrowserWindow; wiring splash before createWindow in app.whenReady)
    - src/main/jobs/rscript.ts (resolveRscriptPath signature + FROZEN_BUNDLED_NOT_FOUND_MESSAGE — splash.ts imports and uses these)
    - src/main/jobs/spawn.ts (packagedJavaHomePath signature)
    - src/renderer/src/App.tsx (RSCRIPT_INSTALL_INSTRUCTIONS const at line 27 + STAN_LOAD_FAILURE_MSG at line 43 + STAN_INSTRUCTIONS at line 46 — copy these literal strings into splash.ts as top-level consts so the renderer can be stripped in Task 2)
    - src/renderer/src/components/ErrorScreen.tsx (RSCRIPT_NOT_FOUND_TITLE export at line 21 — splash.ts uses this as the title for the Rscript-failure fatal window; import it from the renderer? NO — main cannot import from renderer src due to electron-vite build boundaries. Copy the literal "Rscript not found" into splash.ts as a top-level const. Document the duplication with a comment citing the source.)
    - electron-builder.yml (extraResources block at lines 45-68 — extending the build/ filter list)
    - DESIGN.md §5 (frozen wording table at line 423-444 — verifying the splash + fatal-error window strings match)
  </read_first>
  <action>
Implement the splash-window startup gate in three coordinated edits. Use Write tool for the two new files and Edit tool for the existing ones (no heredoc).

(A) `build/splash.html` — NEW file. ~1 KB static HTML, no scripts, no remote assets, inline CSS only. Renders centered Heritage Blue (#002D72) screen with two lines of white text:
  - Line 1 (Source Serif fallback, 22px): "VA-Calibration Desktop"
  - Line 2 (Inter fallback, 14px, 0.8 opacity): "Checking bundled runtime..."

Use three ASCII dots for the ellipsis (NOT U+2026) to keep the file pure-ASCII. Use `font-family` stacks with system serif/sans fallbacks so the file works without bundled fonts (the splash never has time to download web fonts and we ship none for it). Body should be `display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; background: #002D72; color: white;`. Wrap the two lines in a `<div style="text-align: center;">`. Add `<!-- VA-Calibration Desktop splash (Phase 3 rc6 #22 — quick plan 260515-kju). Static HTML; no scripts, no remote fetch. -->` comment at the top of the body.

(B) `src/main/splash.ts` — NEW file. Single module that exports three things:

  1. `export function createSplashWindow(): BrowserWindow` — Creates the frameless 480×280 Heritage Blue BrowserWindow with the locked webPreferences (sandbox:true, contextIsolation:true, nodeIntegration:false, NO preload). Resolves `build/splash.html` via the same packaged/dev pattern as the existing `resolveProbeStanScriptPath()` helper in src/main/index.ts: in packaged mode `path.join(process.resourcesPath, "build", "splash.html")`; in dev `path.resolve(__dirname, "..", "..", "build", "splash.html")` (the dev path is unused — see (D) below — but symmetry with sibling resolvers is the maintainable shape). Calls `splashWin.loadFile(splashHtmlPath)` and registers `splashWin.once("ready-to-show", () => splashWin.show())`. Logs `mainLogger.info("splash-shown")` once shown. Returns the BrowserWindow handle (the caller closes it when probes settle).

  2. `export async function runStartupProbes(): Promise<{ ok: true } | { ok: false; title: string; message: string; instructions?: string }>` — Runs the three probes sequentially:

     **Probe 1: Rscript.** Call `resolveRscriptPath()` from src/main/jobs/rscript.ts inside try/catch. On throw, return `{ ok: false, title: RSCRIPT_NOT_FOUND_TITLE, message: <thrown message>, instructions: RSCRIPT_INSTALL_INSTRUCTIONS }`. (RSCRIPT_NOT_FOUND_TITLE = "Rscript not found" — local const in this file with a comment `// Duplicated from src/renderer/src/components/ErrorScreen.tsx export — main cannot import from renderer.`. RSCRIPT_INSTALL_INSTRUCTIONS = the literal string copied verbatim from src/renderer/src/App.tsx line 27-28: "Install R 4.4+ from https://cran.r-project.org/, or set the VACAL_RSCRIPT environment variable to your Rscript executable, then restart the app.")

     **Probe 2: Stan models.** Call `probeStanModelsInternal()` (imported from src/main/index.ts — see (C) below). On `{ ok: false }`, return `{ ok: false, title: STAN_NOT_AVAILABLE_TITLE, message: STAN_LOAD_FAILURE_MSG, instructions: STAN_INSTRUCTIONS }`. The three constants:
       - STAN_NOT_AVAILABLE_TITLE = "Stan model not available" (matches src/renderer/src/App.tsx:36 export).
       - STAN_LOAD_FAILURE_MSG = "The bundled calibration model failed to load. Please reinstall or run diagnostics." (FROZEN DESIGN.md §5).
       - STAN_INSTRUCTIONS = the literal from src/renderer/src/App.tsx line 46-47: "If you installed from an .exe, try reinstalling. Otherwise, contact support with the About dialog details."

     **Probe 3: Bundled JRE.** Call `packagedJavaHomePath()` from src/main/jobs/spawn.ts. If the return is null AND we're in packaged mode, return `{ ok: false, title: "Java runtime not available", message: "The bundled Java runtime could not be located. Please reinstall the application." }`. (No instructions — the message says reinstall, that IS the remediation.)

     On all three probes OK, return `{ ok: true }`. Log via `mainLogger.info("startup-probes-ok")` on success and `mainLogger.warn("startup-probes-failed", { probe: "rscript"|"stan"|"jre" })` on failure. JOB-07 safe — never log the resolved paths or the thrown error messages (the user-visible strings go to the fatal window only).

  3. `export function createFatalErrorWindow(arg: { title: string; message: string; instructions?: string }): BrowserWindow` — Creates a frameless 560×360 red-50 (#fff5f5) BrowserWindow with the same sandbox/contextIsolation/nodeIntegration:false webPreferences. Loads an inline HTML via `loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html))` where `html` is constructed in-function from a template literal:

     ```
     <!DOCTYPE html>
     <html lang="en">
     <head><meta charset="UTF-8" /><title>${escapeHtml(arg.title)}</title>
     <style>
       body { font-family: 'Source Serif 4', 'Source Serif Pro', Georgia, serif; background: #fff5f5; color: #1f2937; margin: 0; padding: 32px; }
       h1 { font-size: 18px; font-weight: 600; color: #1f2937; margin: 0 0 12px; }
       p { font-family: 'Inter', -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif; font-size: 14px; margin: 0 0 16px; }
       pre { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 13px; background: #f9fafb; padding: 16px; border-radius: 6px; white-space: pre-wrap; color: #374151; }
       button { font-family: 'Inter', system-ui, sans-serif; font-size: 14px; background: #002D72; color: white; border: 0; border-radius: 6px; padding: 8px 16px; cursor: pointer; }
     </style>
     </head>
     <body>
       <h1>${escapeHtml(arg.title)}</h1>
       <p>${escapeHtml(arg.message)}</p>
       ${arg.instructions ? "<pre>" + escapeHtml(arg.instructions) + "</pre>" : ""}
       <button onclick="window.close()">Close</button>
     </body>
     </html>
     ```

     Where `escapeHtml(s)` is a local helper: `s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")`. T-quick-03 in the threat model below covers this — even though title/message/instructions come from main-side constants today, escapeHtml defends against any future code path that lets renderer-supplied text reach the fatal window. Registers `win.once("ready-to-show", () => win.show())`. Returns the BrowserWindow. (T-quick-04: sandbox:true means the inline `onclick="window.close()"` runs in the sandboxed renderer — that's fine; window.close is allowed there per Electron's sandbox semantics. If the executor finds that sandbox blocks window.close, fall back to a `<button id="close-btn">` + a `<script>document.getElementById("close-btn").addEventListener("click",()=>window.close())</script>` block. Sandbox:true still allows page-local scripts; it only blocks Node API access. NO Node API is used here.)

  Add a file-level JSDoc:
  ```
  /**
   * src/main/splash.ts — Phase 3 rc6 #22 (quick plan 260515-kju).
   *
   * Native splash window + startup probe orchestrator. Owns the main-shell
   * render gate: the main shell BrowserWindow does NOT show() until
   * runStartupProbes() resolves OK.
   *
   * Architectural choice: Option 1 (native splash) — main owns the gate;
   * renderer never sees a half-loaded shell. Dev mode bypasses the splash
   * entirely (see src/main/index.ts whenReady — splash + probes are inside
   * the `if (app.isPackaged) { ... }` branch).
   */
  ```

(C) `src/main/index.ts` — three coordinated edits:

  C.1: Extract the existing `ipcMain.handle(IPC.shellProbeStanModels, ...)` handler at lines ~280-350 into an exported async function. Move the body (everything after the arrow `() =>` to before the closing `});` of the handler) into a new top-level `export async function probeStanModelsInternal(): Promise<...>` defined ABOVE the `createWindow` function. Adjust signature: drop the (_e) param; promote any synchronous body to an async-but-no-await body if needed (spawnSync returns synchronously; the function can be `async` for symmetry with future async work but use no `await` inside). Then rewrite the ipcMain.handle wrapper to a one-liner that returns the result:
  ```
  ipcMain.handle(IPC.shellProbeStanModels, () => probeStanModelsInternal());
  ```
  The behavior is byte-identical for the renderer caller; the new export is the call point for splash.ts.

  C.2: Change `function createWindow(): void` → `function createWindow(): BrowserWindow`. Move the `win.once("ready-to-show", () => { win.show(); })` registration OUT of createWindow and INTO the caller (the whenReady block — see C.3). createWindow now just constructs the BrowserWindow, calls `void win.loadURL/loadFile` as today, and `return win;` at the end. The `win.on("closed", ...)` registration STAYS inside createWindow.

  C.3: In `app.whenReady().then(() => { ... })`, wire the splash gate. Add `import { createSplashWindow, runStartupProbes, createFatalErrorWindow } from "./splash";` at the top of the file. Replace the bare `createWindow();` near the end of the whenReady block with:
  ```
  if (app.isPackaged) {
    const splash = createSplashWindow();
    const probeResult = await runStartupProbes();
    if (!probeResult.ok) {
      splash.close();
      createFatalErrorWindow({
        title: probeResult.title,
        message: probeResult.message,
        instructions: probeResult.instructions,
      });
      return;
    }
    // Probes passed — render the main shell.
    const mainWin = createWindow();
    await new Promise<void>((resolve) => {
      if (!mainWin.isDestroyed() && mainWin.webContents.isLoadingMainFrame() === false) {
        resolve();
      } else {
        mainWin.once("ready-to-show", () => resolve());
      }
    });
    splash.close();
    mainWin.show();
  } else {
    // Dev mode: bypass splash + probes. createWindow + show today's behavior.
    const mainWin = createWindow();
    mainWin.once("ready-to-show", () => mainWin.show());
  }
  ```
  IMPORTANT: the surrounding `.then((cb) => { ... })` must become `async` for the `await` to compile. The pattern is: change `app.whenReady().then(() => {` to `app.whenReady().then(async () => {`. The existing `.catch((e: unknown) => { ... })` IN-02 handler is preserved (it still catches rejections).

  Also update the `app.on("activate", ...)` handler near the bottom of whenReady — the current shape is `if (BrowserWindow.getAllWindows().length === 0) { createWindow(); }`. After this plan, `createWindow()` returns a window that needs explicit `show()`. The activate path is for macOS dock-click; this app is Windows-only per CLAUDE.md (D-01 — no macOS in v1). Update to:
  ```
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      const w = createWindow();
      w.once("ready-to-show", () => w.show());
    }
  });
  ```
  (Defense-in-depth — activate is reachable on dev Mac via `npm run dev`; without this fix, the recreated window would never show after all windows close.)

(D) `electron-builder.yml` — extend the existing `build/` extraResources entry's filter list (lines 62-66 of the current file) to include `splash.html` alongside `**/*.R` and `build-info.json`. The block becomes:
  ```
  - from: build
    to: build
    filter:
      - "**/*.R"
      - "build-info.json"
      - "splash.html"
  ```
The filter is a strict allow-list (per the established pattern), so adding `splash.html` is the only line change. No other extraResources block changes.

JOB-07 reminder: every new mainLogger.* call in splash.ts MUST log only static keys ("splash-shown", "startup-probes-ok", "startup-probes-failed" with `probe` field being the string literal "rscript"/"stan"/"jre"). Never log the resolved paths or the thrown error messages — those go to the fatal window only. Add `// JOB-07` markers on borderline log call-sites.

UI-10 self-check (Defense-in-depth — splash + fatal window content): the user-visible strings in splash.html and splash.ts are ASCII only. No em-dashes, no ellipses, no curly quotes. Use three ASCII dots, straight quotes, and hyphens. The DESIGN.md §5 frozen wording is already pure ASCII.
  </action>
  <verify>
    <automated>
test -f build/splash.html && \
test -f src/main/splash.ts && \
grep -F "VA-Calibration Desktop" build/splash.html >/dev/null && \
grep -F "Checking bundled runtime" build/splash.html >/dev/null && \
grep -F "#002D72" build/splash.html >/dev/null && \
grep -vE '^[[:space:]]*(<!--|//|/\*|\*)' build/splash.html | LC_ALL=C grep -P '[^\x00-\x7F]' >/dev/null && echo "FAIL: non-ASCII in splash.html" && exit 1 || true && \
grep -cE "export function createSplashWindow" src/main/splash.ts | awk '$1>=1{exit 0}{exit 1}' && \
grep -cE "export async function runStartupProbes" src/main/splash.ts | awk '$1>=1{exit 0}{exit 1}' && \
grep -cE "export function createFatalErrorWindow" src/main/splash.ts | awk '$1>=1{exit 0}{exit 1}' && \
grep -F "The bundled calibration model failed to load. Please reinstall or run diagnostics." src/main/splash.ts >/dev/null && \
grep -F "Rscript not found" src/main/splash.ts >/dev/null && \
grep -F "Stan model not available" src/main/splash.ts >/dev/null && \
grep -c "resolveRscriptPath" src/main/splash.ts | awk '$1>=1{exit 0}{exit 1}' && \
grep -c "probeStanModelsInternal" src/main/splash.ts | awk '$1>=1{exit 0}{exit 1}' && \
grep -c "packagedJavaHomePath" src/main/splash.ts | awk '$1>=1{exit 0}{exit 1}' && \
grep -cE "export async function probeStanModelsInternal" src/main/index.ts | awk '$1>=1{exit 0}{exit 1}' && \
grep -cE "ipcMain.handle\(IPC\.shellProbeStanModels.*probeStanModelsInternal" src/main/index.ts | awk '$1>=1{exit 0}{exit 1}' && \
grep -c "createSplashWindow" src/main/index.ts | awk '$1>=1{exit 0}{exit 1}' && \
grep -c "runStartupProbes" src/main/index.ts | awk '$1>=1{exit 0}{exit 1}' && \
grep -c "createFatalErrorWindow" src/main/index.ts | awk '$1>=1{exit 0}{exit 1}' && \
grep -E "function createWindow\(\): BrowserWindow" src/main/index.ts >/dev/null && \
grep -E "app\.whenReady\(\)\.then\(async " src/main/index.ts >/dev/null && \
grep -F "splash.html" electron-builder.yml >/dev/null && \
awk '/^extraResources:/,/^[a-z]/' electron-builder.yml | grep -F '"splash.html"' >/dev/null && \
grep -F "The bundled calibration model failed to load. Please reinstall or run diagnostics." src/main/index.ts src/main/splash.ts worker/pipeline/cli.R | wc -l | awk '$1>=3{exit 0}{exit 1}' && \
npm run typecheck && npm run build
    </automated>
  </verify>
  <acceptance_criteria>
    - `build/splash.html` exists, is pure ASCII (no codepoint > 0x7E in the body), contains the literal "VA-Calibration Desktop", "Checking bundled runtime", and the hex color `#002D72`.
    - `src/main/splash.ts` exists and exports three functions: `createSplashWindow`, `runStartupProbes`, `createFatalErrorWindow` (all greppable on `export ` keyword).
    - splash.ts contains the verbatim DESIGN.md §5 frozen wording `"The bundled calibration model failed to load. Please reinstall or run diagnostics."`.
    - splash.ts imports + uses `resolveRscriptPath` (from `./jobs/rscript`), `probeStanModelsInternal` (from `./index` — sibling module), and `packagedJavaHomePath` (from `./jobs/spawn`).
    - `src/main/index.ts` now exports `probeStanModelsInternal` as an async function; the `ipcMain.handle(IPC.shellProbeStanModels, ...)` wrapper calls `probeStanModelsInternal()` (greppable as a single regex).
    - `createWindow` in index.ts now has return type `BrowserWindow` (not `void`).
    - `app.whenReady().then(async () => { ... })` — note `async` keyword (greppable).
    - index.ts imports `createSplashWindow`, `runStartupProbes`, `createFatalErrorWindow` from `./splash`.
    - `electron-builder.yml`'s build/ extraResources filter contains the literal `splash.html` entry (a single line `- "splash.html"` under the existing filter list).
    - Frozen DESIGN.md §5 string count across src/main/index.ts + src/main/splash.ts + worker/pipeline/cli.R is >= 3 (handler return + truncated stderr branch + splash.ts STAN_LOAD_FAILURE_MSG + cli.R). App.tsx's copy is removed in Task 2; do NOT assert App.tsx here.
    - `npm run typecheck` exits 0 (the async `whenReady` + `createWindow(): BrowserWindow` + new module compile cleanly).
    - `npm run build` exits 0 (electron-vite bundles main with the new splash module).
  </acceptance_criteria>
  <done>The splash gate is live in main: on packaged-mode launch the splash window shows, probes run, main shell becomes visible only on all-ok, fatal window renders on failure. The Stan probe IPC surface is preserved for diagnostics callers. electron-builder.yml ships splash.html into the installer. Build green.</done>
</task>

<task type="auto" tdd="false">
  <name>Task 2: Simplify App.tsx (remove two-step probe chain) + move todo to completed</name>
  <files>src/renderer/src/App.tsx, .planning/todos/pending/2026-05-14-add-startup-loading-screen-until-probes-settle.md, .planning/todos/completed/2026-05-14-add-startup-loading-screen-until-probes-settle.md</files>
  <read_first>
    - src/renderer/src/App.tsx (full file — stripping out the probe chain, RSCRIPT_INSTALL_INSTRUCTIONS, STAN_NOT_AVAILABLE_TITLE export, STAN_LOAD_FAILURE_MSG, STAN_INSTRUCTIONS, ProbeState type, useEffect probe orchestration, error rendering)
    - .planning/todos/pending/2026-05-14-add-startup-loading-screen-until-probes-settle.md (the file being moved; we append a "## Resolution" section before / during the move)
    - .planning/quick/260515-kd3-fix-java-home-diagnostics-fallback/260515-kd3-PLAN.md (the sibling rc6 quick plan's Resolution section pattern — Task 2 follows the same shape so completed todos look consistent)
  </read_first>
  <action>
Two coordinated edits — simplify the renderer App.tsx, then move the todo file to completed.

(A) `src/renderer/src/App.tsx` — REWRITE the file (the new version is shorter than the deletions warrant, so a full Write is cleaner than a sequence of Edit calls). The new file:

  ```typescript
  /**
   * App — application root.
   *
   * Phase 3 rc6 quick plan 260515-kju: the startup probe chain (Rscript +
   * Stan models) was moved into the main process (see src/main/splash.ts).
   * The main shell BrowserWindow does not become visible until all probes
   * resolve OK; on probe failure the user sees a frameless fatal-error
   * window instead of this shell. So by the time this component mounts in
   * packaged mode, probes have already passed — no renderer-side gate is
   * needed.
   *
   * In dev mode (`npm run dev`) the splash is bypassed entirely (see
   * src/main/index.ts whenReady), so this component also mounts directly
   * with no probe overhead — byte-identical dev workflow to Phase 2.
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
  ```

  This deletes: the `useEffect` + `useState` imports, `ErrorScreen` + `RSCRIPT_NOT_FOUND_TITLE` imports, `RSCRIPT_INSTALL_INSTRUCTIONS` const, `STAN_NOT_AVAILABLE_TITLE` export, `STAN_LOAD_FAILURE_MSG` const, `STAN_INSTRUCTIONS` const, `ProbeState` type, the entire `useEffect` body, and the error-state render branch.

  Keep: `ErrorBoundary` import + usage (still needed for runtime-error catches inside the shell — unrelated to the startup gate).

  IMPORTANT: do NOT delete `src/renderer/src/components/ErrorScreen.tsx` itself — it's still referenced from other places (and even if not, it's a defense-in-depth utility we may want for future error surfaces). Only the import + usage in App.tsx are removed.

(B) Move the todo file. Use `git mv` for clean history:
  ```
  git mv .planning/todos/pending/2026-05-14-add-startup-loading-screen-until-probes-settle.md \
         .planning/todos/completed/2026-05-14-add-startup-loading-screen-until-probes-settle.md
  ```
  Then append a "## Resolution" section to the moved file (use Edit tool to append after the existing "## Solution" section). Pattern matches `.planning/todos/completed/2026-05-14-fix-java-home-diagnostics-fallback.md`:

  ```
  ## Resolution

  **Fixed in quick plan 260515-kju (2026-05-15). Commit: <TASK_COMMIT_SHA>**

  ### What was done

  1. **`build/splash.html`** — NEW. Static frameless splash (Heritage Blue #002D72 background, "VA-Calibration Desktop" + "Checking bundled runtime..." centered, ASCII only, inline CSS, no scripts).

  2. **`src/main/splash.ts`** — NEW. Three exported functions: `createSplashWindow()` (factory for the 480×280 frameless window), `runStartupProbes()` (sequential probe orchestrator — Rscript via resolveRscriptPath, Stan .rds via probeStanModelsInternal, bundled JRE via packagedJavaHomePath), `createFatalErrorWindow(arg)` (560×360 red-50 frameless window with the verbatim DESIGN.md §5 frozen wording on Stan failure).

  3. **`src/main/index.ts`** — Extracted the existing shellProbeStanModels IPC handler logic into `export async function probeStanModelsInternal()`; the ipcMain.handle wrapper now calls the internal function (renderer surface preserved for diagnostics-pane callers). `createWindow` signature changed to return BrowserWindow. `app.whenReady` is now async: in packaged mode it creates the splash → awaits runStartupProbes → closes splash + shows shell (on ok) OR closes splash + opens fatal window (on fail). Dev mode bypasses the splash entirely (`!app.isPackaged` branch is byte-identical to today's behavior).

  4. **`electron-builder.yml`** — Extended the build/ extraResources filter to include `splash.html` alongside the existing `**/*.R` and `build-info.json`.

  5. **`src/renderer/src/App.tsx`** — Removed the two-step probe chain (RSCRIPT_INSTALL_INSTRUCTIONS, STAN_NOT_AVAILABLE_TITLE export, STAN_LOAD_FAILURE_MSG, STAN_INSTRUCTIONS, ProbeState, useEffect orchestrator, error-state render). The main-process gate is authoritative; the renderer mounts directly into the shell.

  ### Architectural choice

  **Option 1 (native splash window) — LOCKED.** The main process owns the gate; the renderer never sees a half-loaded shell. Option 2 (in-shell loading state) was the alternative weighed in the original todo body and rejected because it would have kept the gate in the renderer (defeating the rc6 #22 OBSERVATION's root cause).

  Dev mode bypasses the splash entirely (`if (app.isPackaged)` branch in whenReady) — the macOS dev workflow is byte-identical to Phase 2.

  ### Design notes

  - **Frozen DESIGN.md §5 wording reuse:** The "The bundled calibration model failed to load. Please reinstall or run diagnostics." literal now lives in src/main/index.ts (handler return + truncated stderr branch), src/main/splash.ts (STAN_LOAD_FAILURE_MSG const), and worker/pipeline/cli.R. App.tsx's copy was removed in step 5; the verify grep gate now asserts count >= 3 (not 4).
  - **probeStanModelsInternal extraction:** The IPC handler is preserved (renderer-side window.api.shell.probeStanModels still works for the About-dialog re-fetch path), but main can now call the internal function without an IPC round-trip — splash.ts uses this.
  - **No new IPC surface:** This change is purely main-process internal + a renderer simplification. No new IPC channels, no preload changes.
  - **Sandbox preserved:** The splash + fatal windows both use `sandbox: true, contextIsolation: true, nodeIntegration: false` (no preload). The fatal window's inline HTML uses data: URL with escapeHtml on all interpolated strings — defense-in-depth against any future code path that lets renderer-supplied text reach the fatal window.

  ### Verification status

  - Source-tree gates passed: `npm run typecheck` clean; `npm run build` clean; grep assertions per plan all pass.
  - Visual confirmation deferred: re-run Phase 3 Test 6 on calib-cleanvm against rc6. On packaged launch the splash window appears first; on a corrupt-.rds run the fatal window appears with the frozen wording. The empty New-job form is never visible.
  ```

  Replace `<TASK_COMMIT_SHA>` with the actual SHA after Task 1's commit lands (or leave the placeholder if the executor's GSD pipeline fills it during the final-commit step).
  </action>
  <verify>
    <automated>
test ! -f .planning/todos/pending/2026-05-14-add-startup-loading-screen-until-probes-settle.md && \
test -f .planning/todos/completed/2026-05-14-add-startup-loading-screen-until-probes-settle.md && \
grep -F "## Resolution" .planning/todos/completed/2026-05-14-add-startup-loading-screen-until-probes-settle.md >/dev/null && \
grep -F "260515-kju" .planning/todos/completed/2026-05-14-add-startup-loading-screen-until-probes-settle.md >/dev/null && \
grep -cE "^import.*ErrorScreen" src/renderer/src/App.tsx | awk '$1==0{exit 0}{exit 1}' && \
grep -cE "probeStanModels" src/renderer/src/App.tsx | awk '$1==0{exit 0}{exit 1}' && \
grep -cE "probeRscript" src/renderer/src/App.tsx | awk '$1==0{exit 0}{exit 1}' && \
grep -cE "useEffect|useState" src/renderer/src/App.tsx | awk '$1==0{exit 0}{exit 1}' && \
grep -cE "ProbeState|RSCRIPT_INSTALL_INSTRUCTIONS|STAN_NOT_AVAILABLE_TITLE|STAN_LOAD_FAILURE_MSG|STAN_INSTRUCTIONS" src/renderer/src/App.tsx | awk '$1==0{exit 0}{exit 1}' && \
grep -cE "ErrorBoundary" src/renderer/src/App.tsx | awk '$1>=1{exit 0}{exit 1}' && \
grep -cE "TopBar" src/renderer/src/App.tsx | awk '$1>=1{exit 0}{exit 1}' && \
grep -cE "ViewSwitcher" src/renderer/src/App.tsx | awk '$1>=1{exit 0}{exit 1}' && \
LC_ALL=C grep -P '[^\x00-\x7F]' src/renderer/src/App.tsx | wc -l | awk '$1==0{exit 0}{exit 1}' && \
npm run typecheck && npm run build && npm run test:renderer-schema
    </automated>
  </verify>
  <acceptance_criteria>
    - `.planning/todos/pending/2026-05-14-add-startup-loading-screen-until-probes-settle.md` no longer exists.
    - `.planning/todos/completed/2026-05-14-add-startup-loading-screen-until-probes-settle.md` exists and contains a "## Resolution" section that cites `260515-kju`.
    - `src/renderer/src/App.tsx` no longer imports `ErrorScreen`, no longer calls `probeRscript` or `probeStanModels`, no longer uses `useEffect` or `useState`, no longer defines `ProbeState`, `RSCRIPT_INSTALL_INSTRUCTIONS`, `STAN_NOT_AVAILABLE_TITLE`, `STAN_LOAD_FAILURE_MSG`, or `STAN_INSTRUCTIONS`.
    - `src/renderer/src/App.tsx` still imports `ErrorBoundary`, `TopBar`, `ViewSwitcher` and uses them in the expected shell layout.
    - `src/renderer/src/App.tsx` is pure ASCII (no non-ASCII codepoints — the file previously had a U+2026 ellipsis in the JSDoc; the rewrite uses three ASCII dots or omits the prose entirely).
    - `npm run typecheck` exits 0.
    - `npm run build` exits 0.
    - `npm run test:renderer-schema` still exits 0 (the renderer schema test is independent of App.tsx; no regression).
  </acceptance_criteria>
  <done>App.tsx renders directly into the shell with no probe orchestration. The main-process gate is the sole authority for startup readiness. The todo file is moved to completed with a Resolution section matching the sibling rc6 #21 quick plan's structure. Build + typecheck + renderer-schema test all green.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| splash window (no preload) | Renderer process loads build/splash.html as static HTML; no IPC surface, no Node API access. |
| fatal-error window (data: URL, no preload) | Renderer process loads inline HTML from a data: URL; the title/message/instructions strings come from main-side constants today but are escapeHtml'd defensively. |
| main process → spawnSync(Rscript, build/probe-stan.R) | Unchanged from 03-01: the .rds args are project-relative paths the renderer cannot influence; 30 s timeout. |
| main process → fs/path operations during runStartupProbes | All paths constructed server-side from process.resourcesPath or __dirname. No renderer input reaches the probe orchestrator. |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-quick-01 | Tampering | build/splash.html | mitigate | File is shipped read-only inside the installer's extraResources tree; a user with write access to the install dir could replace the entire .exe binary, so editing splash.html is not a meaningful escalation. Sandbox:true + contextIsolation:true on the splash window prevent any local-FS or IPC access. No `<script>` tag in the file. |
| T-quick-02 | Information Disclosure | splash logs | mitigate | mainLogger only logs static keys ("splash-shown", "startup-probes-ok", "startup-probes-failed" with probe:"rscript"|"stan"|"jre"). Never the resolved Rscript path, JAVA_HOME, or the thrown error message strings. JOB-07 markers added to borderline log call-sites. |
| T-quick-03 | Tampering | fatal-error window inline HTML | mitigate | The title/message/instructions strings are interpolated into the data:URL HTML via escapeHtml(). Even though all current call-sites pass main-side constants, the escape defends against any future code path that lets renderer-supplied text reach the fatal window. |
| T-quick-04 | Elevation of Privilege | splash + fatal-error windows | mitigate | Both windows use sandbox:true, contextIsolation:true, nodeIntegration:false, NO preload. The fatal window's "Close" button uses window.close() which is allowed under sandbox; no Node API exposure. |
| T-quick-05 | Denial of Service | Probe hang during startup | mitigate | resolveRscriptPath() is synchronous and fast (file-exists check). probeStanModelsInternal() uses spawnSync with 30s timeout (preserved from 03-01). packagedJavaHomePath() is synchronous. Worst-case startup latency is ~30 s on a corrupt .rds; the splash continues to show "Checking bundled runtime..." so the user sees the app is alive. After 30 s the fatal window appears. |
| T-quick-06 | Spoofing | Renderer claiming probe state | accept | App.tsx no longer participates in probe state — the main-process gate is authoritative. The renderer cannot bypass the gate because the main shell window is never `show()`n until probes pass. |
| T-quick-07 | Repudiation | Fatal-error window not logged with details | accept | The fatal window reason (probe:"rscript"/"stan"/"jre") IS logged via mainLogger.warn("startup-probes-failed"). The user-visible message strings are intentionally NOT in the log (JOB-07 defense-in-depth — they are static and recoverable from the source tree). |
| T-quick-08 | Information Disclosure | splash.html cached in renderer process | accept | The splash window is closed via win.close() once probes settle. Electron destroys the WebContents on close. No persistent cache risk because splash.html has no remote state. |

</threat_model>

<verification>
**Plan-level (after both tasks):**

```bash
# Build green
npm run typecheck                       # exit 0
npm run build                           # exit 0
npm run test:renderer-schema            # exit 0 (no renderer regression)

# Splash artifacts in place
test -f build/splash.html
test -f src/main/splash.ts

# splash.html is pure ASCII (no non-ASCII codepoints anywhere)
LC_ALL=C grep -P '[^\x00-\x7F]' build/splash.html | wc -l   # 0

# splash.ts exports the three contract functions
grep -cE "export function createSplashWindow"        src/main/splash.ts   # >=1
grep -cE "export async function runStartupProbes"    src/main/splash.ts   # >=1
grep -cE "export function createFatalErrorWindow"    src/main/splash.ts   # >=1

# probeStanModelsInternal extracted in index.ts
grep -cE "export async function probeStanModelsInternal" src/main/index.ts  # >=1
grep -cE "ipcMain.handle\(IPC\.shellProbeStanModels.*probeStanModelsInternal" src/main/index.ts  # >=1

# index.ts wires the splash gate
grep -c "createSplashWindow"      src/main/index.ts   # >=1
grep -c "runStartupProbes"        src/main/index.ts   # >=1
grep -c "createFatalErrorWindow"  src/main/index.ts   # >=1
grep -E "function createWindow\(\): BrowserWindow"  src/main/index.ts   # >=1
grep -E "app\.whenReady\(\)\.then\(async "          src/main/index.ts   # >=1

# extraResources ships splash.html
grep -F "splash.html" electron-builder.yml >/dev/null

# Frozen DESIGN.md §5 wording: now in src/main/index.ts (2x) + src/main/splash.ts (1x) + worker/pipeline/cli.R (1x). NOT in App.tsx anymore.
grep -F "The bundled calibration model failed to load. Please reinstall or run diagnostics." src/main/index.ts src/main/splash.ts worker/pipeline/cli.R | wc -l   # >=3
grep -F "The bundled calibration model failed to load. Please reinstall or run diagnostics." src/renderer/src/App.tsx | wc -l    # 0

# App.tsx is stripped — no probe orchestration left
grep -cE "probeRscript|probeStanModels|useEffect|useState|ProbeState|RSCRIPT_INSTALL_INSTRUCTIONS|STAN_NOT_AVAILABLE_TITLE|STAN_LOAD_FAILURE_MSG|STAN_INSTRUCTIONS" src/renderer/src/App.tsx | awk '$1==0{exit 0}{exit 1}'  # exit 0

# App.tsx still has the shell composition
grep -c "ErrorBoundary"   src/renderer/src/App.tsx   # >=1
grep -c "TopBar"          src/renderer/src/App.tsx   # >=1
grep -c "ViewSwitcher"    src/renderer/src/App.tsx   # >=1

# Todo lifecycle
test ! -f .planning/todos/pending/2026-05-14-add-startup-loading-screen-until-probes-settle.md
test   -f .planning/todos/completed/2026-05-14-add-startup-loading-screen-until-probes-settle.md
grep -F "## Resolution" .planning/todos/completed/2026-05-14-add-startup-loading-screen-until-probes-settle.md >/dev/null
grep -F "260515-kju"   .planning/todos/completed/2026-05-14-add-startup-loading-screen-until-probes-settle.md >/dev/null

# JOB-07 defense-in-depth across the new main-side surface
grep -RIn "csv_path\|row content\|input.rows" src/main | grep -v "// JOB-07" | grep -v "redactLog" | grep -v "FORBIDDEN_KEYS" | wc -l   # 0
```

**Visual confirmation (deferred — for the rc6 smoke against calib-cleanvm):**

1. Launch the packaged .exe. The FIRST window painted is the Heritage Blue splash with "VA-Calibration Desktop / Checking bundled runtime..." centered. The shell is NOT visible.
2. ~0.5–2 s later (depending on Rscript cold-start) the splash closes and the main shell appears with the New-job form.
3. Corruption test: in a clean VM, replace `<install>\resources\r\library\vacalibration\stan\seqcalib.rds` with a zero-byte file. Launch. The splash appears, then after ~30 s the splash closes and the frameless red-50 fatal window appears with title "Stan model not available" and message "The bundled calibration model failed to load. Please reinstall or run diagnostics." Close button works.
4. Dev confirmation: `npm run dev` on the Mac dev host. No splash. The shell renders immediately as today (byte-identical Phase 2 dev workflow).
</verification>

<success_criteria>
1. On packaged-mode launch the user's FIRST visible pixels are the Heritage Blue splash window — NOT the empty New-job form.
2. The main shell BrowserWindow is hidden until runStartupProbes() returns `{ ok: true }` for all three probes (Rscript, Stan .rds, bundled JRE).
3. On any probe failure the splash closes and a frameless fatal-error window appears with the verbatim DESIGN.md §5 wording (Stan branch) or the existing Rscript-not-found / JAVA_HOME wording, including a Close button that quits the app.
4. The splash window's first paint completes in <100 ms (single static HTML file, no remote assets, inline CSS — measured visually during the rc6 smoke).
5. Dev mode (`npm run dev`) bypasses the splash entirely; the shell renders immediately as today.
6. `src/renderer/src/App.tsx` no longer participates in the startup probe — it's a 12-line component that just composes ErrorBoundary + TopBar + ViewSwitcher.
7. The `window.api.shell.probeStanModels` IPC surface is preserved (the handler now wraps `probeStanModelsInternal()`) for the About-dialog re-fetch and any future re-probe callers.
8. `electron-builder.yml` packs `build/splash.html` into the installer at `<install>/resources/build/splash.html`.
9. `npm run typecheck`, `npm run build`, and `npm run test:renderer-schema` all exit 0.
10. The frozen DESIGN.md §5 wording exists in exactly the expected three+ locations (src/main/index.ts ×2, src/main/splash.ts ×1, worker/pipeline/cli.R ×1) — NOT in App.tsx.
11. The pending todo file is moved to `.planning/todos/completed/` with a "## Resolution" section citing this quick plan's ID.
</success_criteria>

<output>
After completion, create `.planning/quick/260515-kju-add-startup-loading-screen-until-probes-/260515-kju-SUMMARY.md` summarising the splash + probe-orchestration shape, the probeStanModelsInternal extraction, the App.tsx simplification, and any deviations encountered (Rule 1 / Rule 3 fixes per the GSD execute-plan workflow). The summary should follow the structure of the sibling rc6 #21 plan summary at `.planning/quick/260515-kd3-fix-java-home-diagnostics-fallback/260515-kd3-SUMMARY.md` — same frontmatter shape, same Performance/Accomplishments/Task Commits/Files/Decisions/Deviations/Self-Check sections.
</output>
</content>
