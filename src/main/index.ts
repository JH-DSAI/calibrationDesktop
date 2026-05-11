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
import { jobDir as resolveJobDir, jobsRoot } from "./jobs/paths";
import { zipJobDir } from "./jobs/export";

/**
 * WR-01 / WR-02 — Path allowlist guard. Renderer-supplied paths for the
 * `shell:open-path` and `shell:copy-file` handlers MUST resolve to a
 * descendant of the jobs root (or be the jobs root itself). The renderer
 * today only passes paths derived from main's stat() (job-dir relative),
 * but the IPC surface enforces the contract independent of the renderer
 * so a future regression cannot escalate into an "open arbitrary file"
 * gadget.
 *
 * Returns the canonical absolute path on success, null on rejection.
 * Logging is JOB-07 safe — only the rejection reason is logged, never the
 * caller-supplied path (which could otherwise leak user-CSV-derived data).
 */
function resolveJobsRootPath(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length === 0) return null;
  const root = jobsRoot();
  const resolved = path.resolve(raw);
  // Allow the root itself OR any descendant. `startsWith(root + sep)` is the
  // safe prefix check (`startsWith(root)` would falsely allow `/jobsroot2/x`).
  if (resolved === root) return resolved;
  if (resolved.startsWith(root + path.sep)) return resolved;
  return null;
}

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
      // IN-01 — explicit defense-in-depth defaults. `sandbox: true` already
      // implies these in Electron 30+, but stating them keeps the threat
      // model auditable without consulting the Electron docs.
      webSecurity: true,
      allowRunningInsecureContent: false,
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
  // WR-01 / WR-03: reject non-string inputs and constrain to the jobs-root
  // allowlist. The renderer never legitimately needs to open a file outside
  // a job directory; rejecting other paths defends against any future
  // regression that would pass user-derived input here.
  ipcMain.handle(IPC.shellOpenPath, async (_e, p: unknown) => {
    const resolved = resolveJobsRootPath(p);
    if (resolved === null) {
      // JOB-07 safe: we log the reason only, never the caller-supplied raw
      // payload (which could be user-CSV-derived in a regressed renderer).
      mainLogger.warn("open-path-rejected", { reason: "outside jobs root" });
      return "rejected: path outside jobs root";
    }
    return await shell.openPath(resolved);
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
  // WR-02: the `src` MUST resolve under jobsRoot. We deliberately do NOT
  // restrict `dest` — it always comes from dialog.showSaveDialog above (the
  // user's OS-blessed choice), and constraining it to a single directory
  // would break the legitimate Export flows. If the renderer ever calls
  // copyFile with a dest that didn't come from showSaveDialog, that is a
  // separate renderer bug, not a main-side authorization bypass.
  ipcMain.handle(
    IPC.shellCopyFile,
    async (
      _e,
      args: { src: unknown; dest: unknown },
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      const src = resolveJobsRootPath(args?.src);
      if (src === null) {
        mainLogger.warn("copy-file-rejected", { reason: "src outside jobs root" });
        return { ok: false, error: "Source path is not inside a job directory." };
      }
      const dest = typeof args?.dest === "string" && args.dest.length > 0
        ? args.dest
        : null;
      if (dest === null) {
        mainLogger.warn("copy-file-rejected", { reason: "dest missing or not a string" });
        return { ok: false, error: "Destination path is required." };
      }
      try {
        await fs.copyFile(src, dest);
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
}).catch((e: unknown) => {
  // IN-02 — defense in depth. If anything in the whenReady callback throws
  // (e.g., registerJobIpc duplicates a handler on hot-reload), the rejected
  // promise would otherwise be unhandled and not caught by uncaughtException.
  const err = e instanceof Error ? e : new Error(String(e));
  mainLogger.error("startup-failed", { message: err.message, stack: err.stack });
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
