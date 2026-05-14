// Renderer-side type declarations for the preload bridge.
// Plan 02-02 wired the `shell` channel surface; plan 02-03 extends `api`
// with `job.{start, cancel, result, onProgress}` and additional shell
// utility methods (openPath, showOpenDialog, showSaveDialog, exportJobZip,
// copyFile).

import type {
  Algorithm,
  JobHistoryEntry,
  JobJson,
  NdjsonEvent,
  ReopenResult,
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

// Phase 3 plan 03-01 — UI-08 sample loader + PKG-03 Stan probe + About pane.
export type SampleAlgorithm = "eava" | "insilicova" | "interva";

export type ResolveSamplePathResult =
  | { ok: true; absolutePath: string; sizeBytes: number }
  | { ok: false; error: string };

export type ProbeStanModelsResult =
  | { ok: true; dev_skipped?: true }
  | { ok: false; error: string };

export interface DiagnosticsPayload {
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

export type GetDiagnosticsResult =
  | { ok: true; diagnostics: DiagnosticsPayload }
  | { ok: false; error: string };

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
  /** Phase 3 plan 03-01 — resolve the bundled sample CSV path (UI-08, D-19). */
  resolveSamplePath(
    algorithm: SampleAlgorithm,
  ): Promise<ResolveSamplePathResult>;
  /** Phase 3 plan 03-01 — verify bundled Stan .rds files load (PKG-03, D-13). */
  probeStanModels(): Promise<ProbeStanModelsResult>;
  /** Phase 3 plan 03-01 — fetch About-dialog diagnostics payload. */
  getDiagnostics(): Promise<GetDiagnosticsResult>;
}

export interface JobApi {
  /**
   * Start a calibration job. Main copies the CSV(s), writes job.json, spawns Rscript.
   * Single mode: csvSourcePaths is a string (absolute path to the user's CSV).
   * Ensemble mode (Phase 4 D-14): csvSourcePaths is a Record<algo, absolutePath>.
   */
  start(jobJson: JobJson, csvSourcePaths: string | Record<Algorithm, string>): Promise<JobStartResult>;
  /** Cancel a running job. SIGTERM → 3 s grace → SIGKILL. */
  cancel(jobId: string): Promise<JobCancelResult>;
  /** Read result.json + file metadata for a completed job. */
  result(jobId: string): Promise<JobResultResult>;
  /** Subscribe to streaming ndjson progress events. Returns unsubscribe. */
  onProgress(handler: (payload: JobProgressPayload) => void): () => void;
}

/**
 * Phase 5 plan 05-01 — Job History IPC surface (D-17).
 * Exposed as `window.api.history.*` via the preload bridge.
 *
 * All four methods wrap ipcRenderer.invoke for the request/response channels;
 * onRefetch wraps ipcRenderer.on for the main-to-renderer push channel (D-19).
 */
export interface HistoryApi {
  /**
   * List all job directories under `<userData>/jobs/` as typed
   * `JobHistoryEntry[]`, sorted by createdAt desc (D-06).
   */
  list(args?: { liveJobId?: string | null }): Promise<JobHistoryEntry[]>;

  /**
   * Load artifacts for a past job (D-10 status-aware navigation).
   * Returns `{ ok: true, destination: "results", ... }` for done jobs,
   * `{ ok: true, destination: "progress", ... }` for cancelled/failed jobs,
   * `{ ok: false, error }` when the job dir is corrupted (D-22).
   */
  reopen(jobId: string): Promise<ReopenResult>;

  /**
   * Permanently delete the job directory (D-23 — no Recycle Bin).
   * Returns `{ ok: false, error: history_running_cannot_delete }` if the job
   * is currently running (D-14).
   */
  delete(
    jobId: string,
  ): Promise<{ ok: true } | { ok: false; error: string }>;

  /**
   * Open the job directory in the OS file manager (D-16 — shell.openPath).
   */
  openFolder(
    jobId: string,
  ): Promise<{ ok: true } | { ok: false; error: string }>;

  /**
   * Subscribe to the `history:refetch` push event from main (D-19).
   * Main sends this when a running job transitions to done/cancelled/failed
   * so the History view can auto-refresh without an FS watcher.
   * Returns an unsubscribe function — call on component unmount.
   */
  onRefetch(handler: (payload: { jobId: string }) => void): () => void;
}

export interface RendererApi {
  shell: ShellApi;
  job: JobApi;
  /** Phase 5 plan 05-01 — Job History surface (D-17). */
  history: HistoryApi;
}

declare global {
  interface Window {
    api: RendererApi;
  }
}
