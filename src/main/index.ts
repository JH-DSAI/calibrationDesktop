// Electron main process entry. Owns the BrowserWindow + (in later plans) the job manager.
//
// Plan 02-02 adds:
//   - electron-log wiring via ./logging (file under userData/logs/main.log, INFO).
//   - IPC handlers for `shell:set-title` and `shell:log-error` (renderer → main one-way).
//   - uncaughtException handler that funnels to the same logger.
//
// TODO(02-03): register `ipcMain.handle(IPC.shellProbeRscript, ...)` here once
// `resolveRscriptPath` lands in `src/main/jobs/rscript.ts`. The preload bridge
// (window.api.shell.probeRscript) is declared in 02-02 so the renderer's startup
// gate (App.tsx) compiles today; until 02-03 lands, `invoke` will reject with
// "No handler registered for 'shell:probe-rscript'" which the preload bridge
// catches and surfaces as `{ ok: false, error: "Rscript probe handler not available" }`.
//
// JOB-07: no log call below may include CSV row content or the user's
// chosen csv_path. // JOB-07 redaction contract — see src/main/logging.ts.
import { app, BrowserWindow, ipcMain } from "electron";
import path from "node:path";
import { mainLogger } from "./logging";
import { IPC } from "../shared/ipc-channels";

let mainWindow: BrowserWindow | null = null;

function createWindow(): void {
  const win = new BrowserWindow({
    title: "VA-Calibration Desktop",
    width: 1024,
    height: 768,
    minWidth: 800,
    minHeight: 600,
    show: false,
    backgroundColor: "#F9FAFB",
    webPreferences: {
      // T-02-01: lock the renderer down. No Node, no eval-bridge, sandbox on.
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, "../preload/index.js"),
    },
  });

  mainWindow = win;

  win.once("ready-to-show", () => {
    win.show();
  });

  win.on("closed", () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  // electron-vite injects ELECTRON_RENDERER_URL in dev; in production we load the
  // built HTML from `out/renderer/index.html`.
  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void win.loadFile(path.join(__dirname, "../renderer/index.html"));
  }

  // Lifecycle log: window dimensions are not user-CSV data (JOB-07 safe).
  mainLogger.info("window-created", {
    id: win.id,
    size: [1024, 768],
  });
}

app.whenReady().then(() => {
  // Lifecycle log: app version + platform are static — no user-CSV data (JOB-07 safe).
  mainLogger.info("app-ready", {
    version: app.getVersion(),
    platform: process.platform,
  });

  // shell:set-title — one-way. Renderer asks main to update the window title.
  // T-02-06: sanitize by coercing to string and clamping at 256 chars. Never echo back.
  ipcMain.on(IPC.shellSetTitle, (_e, payload: { title?: unknown }) => {
    const raw = payload?.title;
    const title = String(raw ?? "").slice(0, 256);
    if (mainWindow) {
      mainWindow.setTitle(title);
    }
  });

  // shell:log-error — one-way. Renderer reports an ErrorBoundary catch.
  // T-02-07: log with stack trace + timestamp via electron-log.
  // Truncate payload fields to prevent log-bomb DoS.
  ipcMain.on(
    IPC.shellLogError,
    (_e, payload: { message?: unknown; stack?: unknown }) => {
      const message = String(payload?.message ?? "").slice(0, 1024);
      const stack = String(payload?.stack ?? "").slice(0, 4096);
      mainLogger.error("renderer-error", { message, stack });
    },
  );

  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

// Last-resort handler — anything that escapes a try/catch lands here so we
// preserve a forensic trail in main.log instead of dying silently.
process.on("uncaughtException", (e: Error) => {
  mainLogger.error("uncaught", { message: e.message, stack: e.stack });
});
