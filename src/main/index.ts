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
// Phase 3 rc6 #22 (quick plan 260515-kju) adds:
//   - probeStanModelsInternal() extracted from the ipcMain.handle wrapper so
//     src/main/splash.ts can call it directly without an IPC round-trip.
//   - createWindow() now returns BrowserWindow (caller owns show()).
//   - whenReady() is async: in packaged mode shows the splash + runs probes
//     before showing the main shell; dev mode is byte-identical to Phase 2.
//
// JOB-07: no log call below may include CSV row content or the user's
// chosen csv_path. // JOB-07 redaction contract — see src/main/logging.ts.
import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import path from "node:path";
import fs from "node:fs/promises";
import fsSync from "node:fs";
import { spawnSync } from "node:child_process";
import { mainLogger } from "./logging";
import { IPC } from "../shared/ipc-channels";
import { resolveRscriptPath } from "./jobs/rscript";
import { packagedJavaHomePath } from "./jobs/spawn";
import { registerJobIpc } from "./jobs/manager";
import { registerHistoryIpc } from "./jobs/history";
import { jobDir as resolveJobDir, jobsRoot } from "./jobs/paths";
import { zipJobDir } from "./jobs/export";
import { createSplashWindow, runStartupProbes, createFatalErrorWindow } from "./splash";
import { probeStanModelsInternal } from "./probes";
export { probeStanModelsInternal } from "./probes";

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

// ---------------------------------------------------------------------------
// Phase 3 plan 03-01 — UI-08 sample loader + PKG-03 Stan probe + About pane.
// ---------------------------------------------------------------------------

/** D-19 — allowed sample algorithm tokens (literal three-element list). */
const SAMPLE_ALGORITHMS = ["eava", "insilicova", "interva"] as const;
type SampleAlgorithm = (typeof SAMPLE_ALGORITHMS)[number];

/** Resolve the absolute path to a bundled sample CSV. */
function resolveSampleCsvPath(algorithm: SampleAlgorithm): string {
  if (app.isPackaged) {
    return path.join(
      process.resourcesPath,
      "samples",
      `sample_${algorithm}_neonate.csv`,
    );
  }
  // Dev — relative to out/main/index.js, two levels up reaches the repo root.
  return path.resolve(
    __dirname,
    "..",
    "..",
    "resources",
    "samples",
    `sample_${algorithm}_neonate.csv`,
  );
}

/** Resolve the absolute paths to the two bundled Stan .rds files. */
function resolveStanRdsPaths(): { seqcalib: string; seqcalibMmat: string } {
  const base = app.isPackaged
    ? path.join(
        process.resourcesPath,
        "r",
        "library",
        "vacalibration",
        "stan",
      )
    : path.resolve(
        __dirname,
        "..",
        "..",
        "resources",
        "r",
        "library",
        "vacalibration",
        "stan",
      );
  return {
    seqcalib: path.join(base, "seqcalib.rds"),
    seqcalibMmat: path.join(base, "seqcalib_mmat.rds"),
  };
}

/**
 * Read build/build-info.json (emitted by Plan 06's orchestrator before
 * electron-builder runs). Returns null on any failure; the caller falls back
 * to env vars or null values.
 */
function readBuildInfo(): { commit?: string; buildTimestamp?: string } | null {
  const buildInfoPath = app.isPackaged
    ? path.join(process.resourcesPath, "build", "build-info.json")
    : path.resolve(__dirname, "..", "..", "build", "build-info.json");
  try {
    const raw = fsSync.readFileSync(buildInfoPath, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === "object") {
      return parsed as { commit?: string; buildTimestamp?: string };
    }
    return null;
  } catch {
    return null;
  }
}

let mainWindow: BrowserWindow | null = null;

// ---------------------------------------------------------------------------
// Phase 3 rc6 #22 — probeStanModelsInternal is now in src/main/probes.ts.
// It is imported above and re-exported via `export { probeStanModelsInternal }`
// for any callers that imported it from index.ts. The ipcMain.handle wrapper
// below is a one-liner calling it. See probes.ts for the full implementation.
// ---------------------------------------------------------------------------

function createWindow(): BrowserWindow {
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

  // Note: win.once("ready-to-show") registration is intentionally NOT here.
  // Phase 3 rc6 #22: createWindow() now returns the BrowserWindow so the
  // caller (whenReady in packaged mode) can await ready-to-show AFTER probes
  // pass and call win.show() itself. Dev mode registers ready-to-show inline
  // in the whenReady block (see below). The win.on("closed") registration
  // stays here because it is lifecycle management, not show-gate logic.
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

  return win;
}

app.whenReady().then(async () => {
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
      // WR-05 (JOB-07 defense-in-depth consistency): omit the full path
      // from the log line. The shell:get-diagnostics handler enshrines
      // "never log rscriptPath, javaHome, or any version string value"
      // (line ~442); this handler must follow the same policy so a future
      // contributor doesn't have to guess which is canonical. The renderer
      // still receives the full path in the response — it needs it for the
      // dev_skipped fallback UX.
      mainLogger.info("rscript-probe-ok", { hasPath: true });
      return { ok: true as const, path: rscriptPath };
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : String(e);
      mainLogger.warn("rscript-probe-failed", { message });
      return { ok: false as const, error: message };
    }
  });

  // shell:resolve-sample-path (Phase 3 plan 03-01, UI-08, D-19) — resolves
  // the absolute path to a bundled sample CSV. Renderer's SampleLoadRow
  // calls this and uses the returned path as if it were a Browse-selected
  // file (byte-identical Run path).
  // T-03-01-01 / T-03-01-04: defense-in-depth against renderer-side spoofing.
  ipcMain.handle(
    IPC.shellResolveSamplePath,
    async (_e, payload: { algorithm?: unknown } | null | undefined) => {
      const algoRaw = payload?.algorithm;
      const algorithm = SAMPLE_ALGORITHMS.find((a) => a === algoRaw) as
        | SampleAlgorithm
        | undefined;
      if (!algorithm) {
        mainLogger.warn("sample-path-rejected", { reason: "unknown algorithm" });
        return { ok: false as const, error: "Unknown sample algorithm." };
      }
      const absolutePath = resolveSampleCsvPath(algorithm);
      try {
        const st = await fs.stat(absolutePath);
        // JOB-07 safe: algorithm token is from a three-element allow-list;
        // the resolved path is project-static (not user-CSV-derived).
        mainLogger.info("sample-path-resolved", { algorithm });
        return {
          ok: true as const,
          absolutePath,
          sizeBytes: st.size,
        };
      } catch {
        return {
          ok: false as const,
          error: `Sample CSV not found at ${absolutePath}.`,
        };
      }
    },
  );

  // shell:probe-stan-models (Phase 3 plan 03-01, PKG-03, D-13) — verifies
  // the two bundled pre-compiled Stan .rds files load with readRDS() via the
  // build/probe-stan.R helper. On failure the renderer surfaces the frozen
  // DESIGN.md §5 wording (verbatim from worker/pipeline/cli.R line 21).
  //
  // Phase 3 rc6 #22: the handler logic has been extracted into
  // probeStanModelsInternal() (defined above) so src/main/splash.ts can
  // call it directly without an IPC round-trip. The IPC surface is preserved
  // for About/Diagnostics and any future re-probe callers.
  ipcMain.handle(IPC.shellProbeStanModels, () => probeStanModelsInternal());

  // shell:get-diagnostics (Phase 3 plan 03-01) — returns the diagnostics
  // payload the About dialog renders. Reads build/build-info.json as the
  // canonical commit+timestamp source in packaged mode (env vars are a
  // dev-convenience override only — they do NOT persist into the packaged
  // binary at user runtime).
  ipcMain.handle(IPC.shellGetDiagnostics, () => {
    const appVersion = app.getVersion();

    // commitSha + buildTimestamp resolution order:
    //   1. process.env.VACAL_* (dev convenience override)
    //   2. build/build-info.json (packaged source of truth)
    //   3. null
    const buildInfo = readBuildInfo();
    const envCommit = process.env.VACAL_COMMIT_SHA;
    const envTimestamp = process.env.VACAL_BUILD_TIMESTAMP;
    const commitSha: string | null =
      (typeof envCommit === "string" && envCommit.length > 0)
        ? envCommit
        : (typeof buildInfo?.commit === "string" && buildInfo.commit.length > 0
          ? buildInfo.commit
          : null);
    const buildTimestamp: string | null =
      (typeof envTimestamp === "string" && envTimestamp.length > 0)
        ? envTimestamp
        : (typeof buildInfo?.buildTimestamp === "string"
          && buildInfo.buildTimestamp.length > 0
          ? buildInfo.buildTimestamp
          : null);

    // Rscript path + R version (best-effort; null on any failure).
    let rscriptPath: string | null = null;
    let rVersion: string | null = null;
    try {
      rscriptPath = resolveRscriptPath();
    } catch {
      rscriptPath = null;
    }
    if (rscriptPath !== null) {
      try {
        const v = spawnSync(rscriptPath, ["--version"], {
          encoding: "utf8",
          timeout: 3000,
        });
        // R prints --version output to stderr historically; some builds use stdout.
        const combined = `${v.stderr ?? ""}\n${v.stdout ?? ""}`;
        const line = combined
          .split(/\r?\n/)
          .map((s) => s.trim())
          .find((s) => /version/i.test(s) && s.length > 0);
        rVersion = line && line.length > 0 ? line : null;
      } catch {
        rVersion = null;
      }
    }

    // vacalibration version (best-effort).
    let vacalibrationVersion: string | null = null;
    if (rscriptPath !== null) {
      try {
        const v = spawnSync(
          rscriptPath,
          ["-e", "cat(as.character(packageVersion('vacalibration')))"],
          { encoding: "utf8", timeout: 5000 },
        );
        if (v.status === 0) {
          const out = String(v.stdout ?? "").trim();
          vacalibrationVersion = out.length > 0 ? out : null;
        }
      } catch {
        vacalibrationVersion = null;
      }
    }

    // Stan model file sizes + mtimes.
    const { seqcalib, seqcalibMmat } = resolveStanRdsPaths();
    function statRds(p: string): {
      file: string;
      sizeBytes: number | null;
      mtime: string | null;
    } {
      const base = path.basename(p);
      try {
        const st = fsSync.statSync(p);
        return {
          file: base,
          sizeBytes: st.size,
          mtime: st.mtime.toISOString(),
        };
      } catch {
        return { file: base, sizeBytes: null, mtime: null };
      }
    }

    const diagnostics = {
      appVersion,
      commitSha,
      buildTimestamp,
      platform: process.platform,
      electronVersion: process.versions.electron ?? null,
      rscriptPath,
      rVersion,
      javaHome: packagedJavaHomePath() ?? process.env.JAVA_HOME ?? null,
      vacalibrationVersion,
      stanModels: [statRds(seqcalib), statRds(seqcalibMmat)],
    };

    // JOB-07: log only whitelisted static keys — never the rscriptPath,
    // javaHome, or any version string value (defense-in-depth).
    mainLogger.info("diagnostics-served", {
      appVersion,
      hasCommit: commitSha !== null,
    });

    return { ok: true as const, diagnostics };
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
  // Phase 5 plan 05-01 — History IPC handlers (history:list / history:reopen /
  // history:delete / history:openFolder).
  registerHistoryIpc();

  // Phase 3 rc6 #22: wire the splash gate in packaged mode. Dev mode bypasses
  // the splash entirely — `npm run dev` shows the shell immediately as today
  // (byte-identical dev workflow; Mac has no bundled R/JRE/.rds to probe).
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
      if (!mainWin.isDestroyed() && !mainWin.webContents.isLoadingMainFrame()) {
        resolve();
      } else {
        mainWin.once("ready-to-show", () => resolve());
      }
    });
    splash.close();
    mainWin.show();
  } else {
    // Dev mode: bypass splash + probes. createWindow + show — today's behavior.
    const mainWin = createWindow();
    mainWin.once("ready-to-show", () => mainWin.show());
  }

  // Defense-in-depth for macOS dock-click (this app is Windows-only per
  // CLAUDE.md D-01, but the activate path is reachable on dev Mac via
  // `npm run dev`). After rc6 #22, createWindow() returns the window and
  // the caller must call show() explicitly.
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      const w = createWindow();
      w.once("ready-to-show", () => w.show());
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
