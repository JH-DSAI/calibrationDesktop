// Electron main process entry. Owns the BrowserWindow + (in later plans) the job manager.
//
// Plan 02-02 adds:
//   - electron-log wiring via ./logging (file under userData/logs/main.log, INFO).
//   - IPC handlers for `shell:set-title` and `shell:log-error` (renderer → main one-way).
//   - uncaughtException handler that funnels to the same logger.
//
// Plan 02-03 adds:
//   - registerJobIpc() — job:start / job:cancel / job:result handlers (jobs/manager.ts).
//   - ipcMain.handle(IPC.shellProbeRscript) using resolveRscriptPath() (W-6).
//   - shell utility handlers: openPath / showOpenDialog / showSaveDialog /
//     exportZip / copyFile (B-3 backfill + 02-06 hand-off).
//
// JOB-07: no log call below may include CSV row content or the user's
// chosen csv_path. // JOB-07 redaction contract — see src/main/logging.ts.
import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import path from "node:path";
import fs from "node:fs/promises";
import { mainLogger } from "./logging";
import { IPC } from "../shared/ipc-channels";
import { resolveRscriptPath } from "./jobs/rscript";
import { registerJobIpc } from "./jobs/manager";
import { jobDir as resolveJobDir } from "./jobs/paths";
import { zipJobDir } from "./jobs/export";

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

  // shell:probe-rscript (W-6) — request/response. Renderer's startup gate
  // calls this on mount; success → shell renders, failure → ErrorScreen.
  // JOB-07 safe: payload contains no CSV data.
  ipcMain.handle(IPC.shellProbeRscript, () => {
    try {
      const rscriptPath = resolveRscriptPath();
      mainLogger.info("rscript-probe-ok", { path: rscriptPath });
      return { ok: true as const, path: rscriptPath };
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : String(e);
      mainLogger.warn("rscript-probe-failed", { message });
      return { ok: false as const, error: message };
    }
  });

  // shell:show-open-dialog (B-3 backfill) — renderer's FileDropZone calls
  // this to obtain an absolute path. The render-process file picker only
  // gives the basename; we need the OS path to copy the CSV in.
  ipcMain.handle(
    IPC.shellShowOpenDialog,
    async (_e, opts: Electron.OpenDialogOptions) => {
      if (mainWindow) {
        return await dialog.showOpenDialog(mainWindow, opts);
      }
      return await dialog.showOpenDialog(opts);
    },
  );

  // shell:show-save-dialog — used by the Results view's Export menu (02-06).
  ipcMain.handle(
    IPC.shellShowSaveDialog,
    async (_e, opts: Electron.SaveDialogOptions) => {
      if (mainWindow) {
        return await dialog.showSaveDialog(mainWindow, opts);
      }
      return await dialog.showSaveDialog(opts);
    },
  );

  // shell:open-path — open a file in the OS-default viewer (e.g., Preview
  // on macOS for calibration_plot.pdf per D-17).
  ipcMain.handle(IPC.shellOpenPath, async (_e, p: unknown) => {
    return await shell.openPath(String(p));
  });

  // shell:export-zip — Results view "Export full job zip" (D-17).
  ipcMain.handle(
    IPC.shellExportZip,
    async (_e, args: { jobId: string; savePath: string }) => {
      mainLogger.info("export-zip-requested", { jobId: args.jobId });
      return await zipJobDir(resolveJobDir(args.jobId), args.savePath);
    },
  );

  // shell:copy-file — Results view "Export CSV/PDF" copy operation (D-17).
  ipcMain.handle(
    IPC.shellCopyFile,
    async (
      _e,
      args: { src: string; dest: string },
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      try {
        await fs.copyFile(String(args.src), String(args.dest));
        return { ok: true };
      } catch (e: unknown) {
        const message = e instanceof Error ? e.message : String(e);
        // JOB-07 safe: filename basenames are not user-CSV row content.
        mainLogger.warn("copy-file-failed", { message });
        return { ok: false, error: message };
      }
    },
  );

  // Job manager IPC (job:start / job:cancel / job:result).
  registerJobIpc();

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
