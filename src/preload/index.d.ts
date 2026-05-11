// Renderer-side type declarations for the preload bridge.
// Plan 02-02 wired the `shell` channel surface; plan 02-03 extends `api`
// with `job.{start, cancel, result, onProgress}` and additional shell
// utility methods (openPath, showOpenDialog, showSaveDialog, exportJobZip,
// copyFile).

import type {
  JobJson,
  NdjsonEvent,
  ResultFileMeta,
  ResultJson,
} from "@shared/contracts";

export {};

/**
 * Result returned by `window.api.shell.probeRscript()`.
 * `ok: true`  → main process resolved an Rscript binary; `path` is the absolute path.
 * `ok: false` → resolution failed; `error` is the verbatim main-side reason.
 */
export type RscriptProbeResult =
  | { ok: true; path: string }
  | { ok: false; error: string };

export type JobStartResult =
  | { ok: true; jobId: string; jobDir: string }
  | { ok: false; error: string };

export type JobCancelResult = { ok: true } | { ok: false; error: string };

export type JobResultResult =
  | { ok: true; result: ResultJson; files: ResultFileMeta[] }
  | { ok: false; error: string };

export type CopyFileResult = { ok: true } | { ok: false; error: string };

export type ExportZipResult = { ok: true } | { ok: false; error: string };

export interface ShowOpenDialogOptions {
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

export interface ShowSaveDialogOptions {
  defaultPath?: string;
  filters?: { name: string; extensions: string[] }[];
  title?: string;
  buttonLabel?: string;
}

export interface JobProgressPayload {
  jobId: string;
  event: NdjsonEvent;
}

export interface ShellApi {
  /** Request the BrowserWindow title change. Fire-and-forget. */
  setTitle(title: string): void;
  /** Report a renderer-side error (e.g., caught by an ErrorBoundary). */
  logError(message: string, stack?: string): void;
  /** Probe whether main can locate an Rscript binary (D-14 startup gate). */
  probeRscript(): Promise<RscriptProbeResult>;
  /** Open an absolute path in the OS-default viewer (D-17). */
  openPath(absolutePath: string): Promise<string>;
  /** Show the native Open File dialog. */
  showOpenDialog(
    opts: ShowOpenDialogOptions,
  ): Promise<{ canceled: boolean; filePaths: string[] }>;
  /** Show the native Save File dialog. */
  showSaveDialog(
    opts: ShowSaveDialogOptions,
  ): Promise<{ canceled: boolean; filePath?: string }>;
  /** Package the job dir into a .zip at savePath. */
  exportJobZip(jobId: string, savePath: string): Promise<ExportZipResult>;
  /** Copy a file from src to dest (absolute paths). */
  copyFile(src: string, dest: string): Promise<CopyFileResult>;
}

export interface JobApi {
  /** Start a calibration job. Main copies the CSV, writes job.json, spawns Rscript. */
  start(jobJson: JobJson, csvSourcePath: string): Promise<JobStartResult>;
  /** Cancel a running job. SIGTERM → 3 s grace → SIGKILL. */
  cancel(jobId: string): Promise<JobCancelResult>;
  /** Read result.json + file metadata for a completed job. */
  result(jobId: string): Promise<JobResultResult>;
  /** Subscribe to streaming ndjson progress events. Returns unsubscribe. */
  onProgress(handler: (payload: JobProgressPayload) => void): () => void;
}

export interface RendererApi {
  shell: ShellApi;
  job: JobApi;
}

declare global {
  interface Window {
    api: RendererApi;
  }
}
