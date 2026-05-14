// Preload bridge — exposes a typed `window.api` surface to the renderer via
// `contextBridge.exposeInMainWorld`. Plan 02-02 wired the SHELL channels
// (set-title, log-error, probe-rscript). Plan 02-03 extends `api` with:
//   - window.api.job.{start, cancel, result, onProgress}
//   - window.api.shell.{openPath, showOpenDialog, showSaveDialog,
//                       exportJobZip, copyFile}
//
// Security:
//   - No `eval`, no Function constructor (T-02-03).
//   - We hand the renderer only thin wrappers around `ipcRenderer.send` /
//     `.invoke` / `.on`. The renderer cannot reach Node, fs, or child_process.
//   - shell:set-title and shell:log-error are FIRE-AND-FORGET (`.send`).
//   - job:* and shell utility channels are `.invoke` / request-response.
//   - job:progress is an event channel (`ipcRenderer.on`); `onProgress(fn)`
//     returns an unsubscribe function so React components can clean up
//     listeners on unmount without leaking.
import { contextBridge, ipcRenderer } from "electron";
import { IPC } from "../shared/ipc-channels";
import type {
  Algorithm,
  JobHistoryEntry,
  JobJson,
  NdjsonEvent,
  ReopenResult,
  ResultFileMeta,
  ResultJson,
} from "@shared/contracts";

type ProbeResult =
  | { ok: true; path: string }
  | { ok: false; error: string };

type JobStartResult =
  | { ok: true; jobId: string; jobDir: string }
  | { ok: false; error: string };

type JobCancelResult = { ok: true } | { ok: false; error: string };

type JobResultResult =
  | { ok: true; result: ResultJson; files: ResultFileMeta[] }
  | { ok: false; error: string };

type CopyFileResult = { ok: true } | { ok: false; error: string };

type ExportZipResult = { ok: true } | { ok: false; error: string };

// Phase 3 plan 03-01 — UI-08 sample loader + PKG-03 Stan probe + About pane.
type SampleAlgorithm = "eava" | "insilicova" | "interva";

type ResolveSamplePathResult =
  | { ok: true; absolutePath: string; sizeBytes: number }
  | { ok: false; error: string };

type ProbeStanModelsResult =
  | { ok: true; dev_skipped?: true }
  | { ok: false; error: string };

interface DiagnosticsPayload {
  appVersion: string;
  commitSha: string | null;
  buildTimestamp: string | null;
  platform: string;
  electronVersion: string | null;
  rscriptPath: string | null;
  rVersion: string | null;
  javaHome: string | null;
  vacalibrationVersion: string | null;
  stanModels: Array<{
    file: string;
    sizeBytes: number | null;
    mtime: string | null;
  }>;
}

type GetDiagnosticsResult =
  | { ok: true; diagnostics: DiagnosticsPayload }
  | { ok: false; error: string };

interface ShowOpenDialogOptions {
  defaultPath?: string;
  filters?: { name: string; extensions: string[] }[];
  properties?: Array<
    | "openFile"
    | "openDirectory"
    | "multiSelections"
    | "showHiddenFiles"
    | "createDirectory"
    | "promptToCreate"
    | "noResolveAliases"
    | "treatPackageAsDirectory"
    | "dontAddToRecent"
  >;
  title?: string;
  buttonLabel?: string;
}

interface ShowSaveDialogOptions {
  defaultPath?: string;
  filters?: { name: string; extensions: string[] }[];
  title?: string;
  buttonLabel?: string;
}

interface JobProgressPayload {
  jobId: string;
  event: NdjsonEvent;
}

const api = {
  shell: {
    /** Request the BrowserWindow title change. Fire-and-forget. */
    setTitle(title: string): void {
      ipcRenderer.send(IPC.shellSetTitle, { title });
    },

    /** Report a renderer-side error (e.g., caught by <ErrorBoundary>). */
    logError(message: string, stack?: string): void {
      ipcRenderer.send(IPC.shellLogError, { message, stack });
    },

    /**
     * Probe whether the main process can locate an Rscript binary.
     * Returns `{ ok: true, path }` on success, `{ ok: false, error }` otherwise.
     */
    async probeRscript(): Promise<ProbeResult> {
      try {
        const res = (await ipcRenderer.invoke(
          IPC.shellProbeRscript,
        )) as ProbeResult;
        return res;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        // Detect the specific "no handler" race (kept from 02-02 for
        // defense-in-depth; the 02-03 handler should always be present).
        if (/No handler registered/i.test(msg)) {
          return {
            ok: false,
            error: "Rscript probe handler not available",
          };
        }
        return { ok: false, error: msg };
      }
    },

    /** Open a file/URL in the OS-default viewer (D-17). */
    async openPath(absolutePath: string): Promise<string> {
      return (await ipcRenderer.invoke(
        IPC.shellOpenPath,
        absolutePath,
      )) as string;
    },

    /** Show the native Open File dialog. Returns canceled + filePaths. */
    async showOpenDialog(
      opts: ShowOpenDialogOptions,
    ): Promise<{ canceled: boolean; filePaths: string[] }> {
      return (await ipcRenderer.invoke(
        IPC.shellShowOpenDialog,
        opts,
      )) as { canceled: boolean; filePaths: string[] };
    },

    /** Show the native Save File dialog. */
    async showSaveDialog(
      opts: ShowSaveDialogOptions,
    ): Promise<{ canceled: boolean; filePath?: string }> {
      return (await ipcRenderer.invoke(
        IPC.shellShowSaveDialog,
        opts,
      )) as { canceled: boolean; filePath?: string };
    },

    /** Package a job directory into a .zip at savePath (D-17). */
    async exportJobZip(
      jobId: string,
      savePath: string,
    ): Promise<ExportZipResult> {
      return (await ipcRenderer.invoke(IPC.shellExportZip, {
        jobId,
        savePath,
      })) as ExportZipResult;
    },

    /** Copy a file to another absolute path (D-17 single-file Export). */
    async copyFile(src: string, dest: string): Promise<CopyFileResult> {
      return (await ipcRenderer.invoke(IPC.shellCopyFile, {
        src,
        dest,
      })) as CopyFileResult;
    },

    /**
     * Phase 3 plan 03-01 — resolve the bundled sample CSV path for the
     * given algorithm. Used by SampleLoadRow to populate the New-job form
     * without changing the Run path.
     */
    async resolveSamplePath(
      algorithm: SampleAlgorithm,
    ): Promise<ResolveSamplePathResult> {
      try {
        const res = (await ipcRenderer.invoke(IPC.shellResolveSamplePath, {
          algorithm,
        })) as ResolveSamplePathResult;
        return res;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/No handler registered/i.test(msg)) {
          return { ok: false, error: "Sample path handler not available" };
        }
        return { ok: false, error: msg };
      }
    },

    /**
     * Phase 3 plan 03-01 (PKG-03, D-13) — verify the bundled pre-compiled
     * Stan .rds files load. App.tsx runs this after the Rscript probe; on
     * failure the ErrorScreen surfaces the frozen DESIGN.md §5 wording.
     */
    async probeStanModels(): Promise<ProbeStanModelsResult> {
      try {
        const res = (await ipcRenderer.invoke(
          IPC.shellProbeStanModels,
        )) as ProbeStanModelsResult;
        return res;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/No handler registered/i.test(msg)) {
          return { ok: false, error: "Stan probe handler not available" };
        }
        return { ok: false, error: msg };
      }
    },

    /**
     * Phase 3 plan 03-01 — fetch the About-dialog diagnostics payload
     * (app version, commit, R/JRE/vacalibration versions, Stan model
     * file sizes). In packaged mode commit + buildTimestamp come from
     * build/build-info.json; env vars override in dev.
     */
    async getDiagnostics(): Promise<GetDiagnosticsResult> {
      try {
        const res = (await ipcRenderer.invoke(
          IPC.shellGetDiagnostics,
        )) as GetDiagnosticsResult;
        return res;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/No handler registered/i.test(msg)) {
          return { ok: false, error: "Diagnostics handler not available" };
        }
        return { ok: false, error: msg };
      }
    },
  },

  job: {
    /**
     * Start a calibration job. Main copies the CSV into the job dir, writes
     * job.json (with the in-job csv_path), and spawns Rscript.          // JOB-07
     */
    async start(
      jobJson: JobJson,
      csvSourcePaths: string | Record<Algorithm, string>,
    ): Promise<JobStartResult> {
      return (await ipcRenderer.invoke(IPC.jobStart, {
        jobJson,
        csvSourcePaths,
      })) as JobStartResult;
    },

    /** Cancel a running job. SIGTERM → 3 s grace → SIGKILL. */
    async cancel(jobId: string): Promise<JobCancelResult> {
      return (await ipcRenderer.invoke(IPC.jobCancel, {
        jobId,
      })) as JobCancelResult;
    },

    /** Read result.json + file metadata for a completed job. */
    async result(jobId: string): Promise<JobResultResult> {
      return (await ipcRenderer.invoke(IPC.jobResult, {
        jobId,
      })) as JobResultResult;
    },

    /**
     * Subscribe to streaming ndjson events from the worker. The handler
     * receives every event for every job — view code should filter by
     * jobId (or use `subscribeProgress` in renderer/src/lib/job-api.ts).
     * Returns an unsubscribe function — call on component unmount.
     */
    onProgress(handler: (payload: JobProgressPayload) => void): () => void {
      const listener = (
        _e: Electron.IpcRendererEvent,
        payload: JobProgressPayload,
      ): void => {
        handler(payload);
      };
      ipcRenderer.on(IPC.jobProgress, listener);
      return () => {
        ipcRenderer.removeListener(IPC.jobProgress, listener);
      };
    },
  },

  /**
   * Phase 5 plan 05-01 — Job History IPC surface (D-17).
   * Exposes history:list, history:reopen, history:delete, history:openFolder
   * as request/response calls, and history:refetch as a push-event listener.
   */
  history: {
    /** List all job directories as typed JobHistoryEntry[]. */
    async list(args?: {
      liveJobId?: string | null;
    }): Promise<JobHistoryEntry[]> {
      return (await ipcRenderer.invoke(
        IPC.historyList,
        args ?? {},
      )) as JobHistoryEntry[];
    },

    /** Load artifacts for a past job (D-10 status-aware navigation). */
    async reopen(jobId: string): Promise<ReopenResult> {
      return (await ipcRenderer.invoke(IPC.historyReopen, {
        jobId,
      })) as ReopenResult;
    },

    /** Delete the job directory permanently (D-23). */
    async delete(
      jobId: string,
    ): Promise<{ ok: true } | { ok: false; error: string }> {
      return (await ipcRenderer.invoke(IPC.historyDelete, {
        jobId,
      })) as { ok: true } | { ok: false; error: string };
    },

    /** Open the job directory in the OS file manager (D-16). */
    async openFolder(
      jobId: string,
    ): Promise<{ ok: true } | { ok: false; error: string }> {
      return (await ipcRenderer.invoke(IPC.historyOpenFolder, {
        jobId,
      })) as { ok: true } | { ok: false; error: string };
    },

    /**
     * Subscribe to history:refetch push events from main (D-19).
     * main sends this after each terminal state transition so the History view
     * can auto-refresh without an FS watcher. Returns an unsubscribe function
     * — call on component unmount (same idiom as job.onProgress).
     */
    onRefetch(handler: (payload: { jobId: string }) => void): () => void {
      const listener = (
        _e: Electron.IpcRendererEvent,
        payload: { jobId: string },
      ): void => {
        handler(payload);
      };
      ipcRenderer.on(IPC.historyRefetch, listener);
      return () => {
        ipcRenderer.removeListener(IPC.historyRefetch, listener);
      };
    },
  },
} as const;

contextBridge.exposeInMainWorld("api", api);

export type RendererApi = typeof api;
