/**
 * src/main/splash.ts -- Phase 3 rc6 #22 (quick plan 260515-kju).
 *
 * Native splash window + startup probe orchestrator. Owns the main-shell
 * render gate: the main shell BrowserWindow does NOT show() until
 * runStartupProbes() resolves OK.
 *
 * Architectural choice: Option 1 (native splash) -- main owns the gate;
 * renderer never sees a half-loaded shell. Dev mode bypasses the splash
 * entirely (see src/main/index.ts whenReady -- splash + probes are inside
 * the `if (app.isPackaged) { ... }` branch).
 */
import { BrowserWindow, app } from "electron";
import path from "node:path";
import { mainLogger } from "./logging";
import { resolveRscriptPath } from "./jobs/rscript";
import { packagedJavaHomePath } from "./jobs/spawn";
import { probeStanModelsInternal } from "./probes";

// ---------------------------------------------------------------------------
// Constants -- copied from renderer-side sources that are removed in Task 2.
// Main cannot import from src/renderer/* due to electron-vite build boundaries.
// ---------------------------------------------------------------------------

/**
 * Frozen Rscript probe failure window title.
 * Duplicated from src/renderer/src/components/ErrorScreen.tsx export --
 * main cannot import from renderer.
 */
const RSCRIPT_NOT_FOUND_TITLE = "Rscript not found";

/**
 * Install instructions for Rscript probe failure.
 * Copied verbatim from src/renderer/src/App.tsx RSCRIPT_INSTALL_INSTRUCTIONS.
 */
const RSCRIPT_INSTALL_INSTRUCTIONS =
  "Install R 4.4+ from https://cran.r-project.org/, or set the VACAL_RSCRIPT environment variable to your Rscript executable, then restart the app.";

/**
 * Frozen Stan probe failure window title.
 * Matches src/renderer/src/App.tsx STAN_NOT_AVAILABLE_TITLE export.
 */
const STAN_NOT_AVAILABLE_TITLE = "Stan model not available";

/**
 * VERBATIM DESIGN.md section 5 frozen wording.
 * Mirrors worker/pipeline/cli.R line 21 (stan_load_failure).
 * Must NEVER be paraphrased; the grep gate in the plan asserts byte-equality.
 */
const STAN_LOAD_FAILURE_MSG =
  "The bundled calibration model failed to load. Please reinstall or run diagnostics.";

/**
 * Stan probe instructions for the fatal window.
 * Copied verbatim from src/renderer/src/App.tsx STAN_INSTRUCTIONS.
 */
const STAN_INSTRUCTIONS =
  "If you installed from an .exe, try reinstalling. Otherwise, contact support with the About dialog details.";

// ---------------------------------------------------------------------------
// HTML escape helper -- T-quick-03 defense-in-depth.
// Even though title/message/instructions come from main-side constants today,
// escapeHtml defends against any future code path that lets renderer-supplied
// text reach the fatal window via the data: URL.
// ---------------------------------------------------------------------------
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ---------------------------------------------------------------------------
// Splash HTML path resolver -- symmetric to resolveProbeStanScriptPath() in
// src/main/index.ts so the pattern is consistent for sibling build/ assets.
// ---------------------------------------------------------------------------
function resolveSplashHtmlPath(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "build", "splash.html");
  }
  // Dev path: __dirname is out/main/ after electron-vite build; two levels up
  // reaches the repo root. The dev path is unused (splash is bypassed in dev
  // per the `if (app.isPackaged)` gate in whenReady), but the resolver is
  // symmetric to the existing build/ asset resolvers for auditability.
  return path.resolve(__dirname, "..", "..", "build", "splash.html");
}

// ---------------------------------------------------------------------------
// Exported factory + orchestrator functions
// ---------------------------------------------------------------------------

/**
 * Create the frameless Heritage Blue splash BrowserWindow.
 *
 * T-quick-01 / T-quick-04: sandbox:true, contextIsolation:true,
 * nodeIntegration:false, NO preload -- the splash is read-only HTML that
 * never calls IPC.
 *
 * The window is shown via once("ready-to-show") after loadFile resolves.
 * The caller is responsible for closing it when probes settle.
 */
export function createSplashWindow(): BrowserWindow {
  const splashWin = new BrowserWindow({
    width: 480,
    height: 280,
    frame: false,
    resizable: false,
    movable: true, // user can drag it if it lands somewhere annoying
    skipTaskbar: false, // visible in taskbar so user sees the app is launching
    show: false, // shown on did-finish-load
    backgroundColor: "#002D72",
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      // No preload -- the splash is read-only HTML, never calls IPC.
    },
  });

  splashWin.once("ready-to-show", () => {
    splashWin.show();
    mainLogger.info("splash-shown"); // JOB-07 safe -- static key only
  });

  void splashWin.loadFile(resolveSplashHtmlPath());

  return splashWin;
}

/**
 * Run the three startup probes sequentially.
 *
 * Probe 1: Rscript -- resolveRscriptPath() from jobs/rscript.ts.
 * Probe 2: Stan .rds -- probeStanModelsInternal() from index.ts.
 * Probe 3: Bundled JRE -- packagedJavaHomePath() from jobs/spawn.ts.
 *
 * Returns { ok: true } if all three pass, or
 * { ok: false, title, message, instructions? } if any fail.
 *
 * T-quick-05: probe 2 uses spawnSync with 30 s timeout (preserved from
 * 03-01). Worst-case startup latency is ~30 s on a corrupt .rds; the splash
 * continues to show "Checking bundled runtime..." during that window.
 *
 * JOB-07: only static keys are logged -- never the resolved paths or thrown
 * error message strings. Those go to the fatal window only.
 */
export async function runStartupProbes(): Promise<
  { ok: true } | { ok: false; title: string; message: string; instructions?: string }
> {
  // Probe 1: Rscript
  try {
    resolveRscriptPath();
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : String(e);
    mainLogger.warn("startup-probes-failed", { probe: "rscript" }); // JOB-07
    return {
      ok: false,
      title: RSCRIPT_NOT_FOUND_TITLE,
      message,
      instructions: RSCRIPT_INSTALL_INSTRUCTIONS,
    };
  }

  // Probe 2: Stan .rds models
  const stanResult = await probeStanModelsInternal();
  if (!stanResult.ok) {
    mainLogger.warn("startup-probes-failed", { probe: "stan" }); // JOB-07
    return {
      ok: false,
      title: STAN_NOT_AVAILABLE_TITLE,
      message: STAN_LOAD_FAILURE_MSG,
      instructions: STAN_INSTRUCTIONS,
    };
  }

  // Probe 3: Bundled JRE (packaged mode only -- packagedJavaHomePath() returns
  // null in dev, so the gate only fires when we're packaged AND the JRE dir
  // is missing, indicating a corrupt installer)
  if (app.isPackaged && packagedJavaHomePath() === null) {
    mainLogger.warn("startup-probes-failed", { probe: "jre" }); // JOB-07
    return {
      ok: false,
      title: "Java runtime not available",
      message:
        "The bundled Java runtime could not be located. Please reinstall the application.",
    };
  }

  mainLogger.info("startup-probes-ok"); // JOB-07 safe -- static key only
  return { ok: true };
}

/**
 * Create the frameless fatal-error BrowserWindow shown when a probe fails.
 *
 * T-quick-03: all interpolated strings are escapeHtml'd before insertion
 * into the data: URL HTML -- defense-in-depth against any future code path
 * that lets renderer-supplied text reach this window.
 *
 * T-quick-04: sandbox:true, contextIsolation:true, nodeIntegration:false,
 * NO preload. The "Close" button uses window.close() which is permitted
 * under sandbox (page-local scripts are allowed; only Node API access is
 * blocked). No additional IPC surface is exposed.
 */
export function createFatalErrorWindow(arg: {
  title: string;
  message: string;
  instructions?: string;
}): BrowserWindow {
  const win = new BrowserWindow({
    width: 560,
    height: 360,
    frame: false,
    resizable: false,
    movable: true,
    show: false,
    backgroundColor: "#fff5f5", // red-50 to match ErrorScreen.tsx palette
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.once("ready-to-show", () => {
    win.show();
  });

  const instructionsBlock = arg.instructions
    ? `<pre>${escapeHtml(arg.instructions)}</pre>`
    : "";

  const html = `<!DOCTYPE html>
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
  ${instructionsBlock}
  <button onclick="window.close()">Close</button>
</body>
</html>`;

  void win.loadURL(
    "data:text/html;charset=utf-8," + encodeURIComponent(html),
  );

  return win;
}
