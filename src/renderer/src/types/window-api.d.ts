/**
 * Ambient type declaration for `window.api` inside the renderer TS project.
 *
 * The preload bundle exposes this surface via `contextBridge.exposeInMainWorld`
 * in `src/preload/index.ts`. The renderer tsconfig.json deliberately excludes
 * `src/preload/**` (different TS project — Node typings), so we duplicate the
 * shape here. Keep it in sync with `src/preload/index.d.ts`.
 */
import type {
  JobHistoryEntry,
  JobJson,
  NdjsonEvent,
  ReopenResult,
  ResultFileMeta,
  ResultJson,
} from "@shared/contracts";

export {};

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
  setTitle(title: string): void;
  logError(message: string, stack?: string): void;
  probeRscript(): Promise<RscriptProbeResult>;
  openPath(absolutePath: string): Promise<string>;
  showOpenDialog(
    opts: ShowOpenDialogOptions,
  ): Promise<{ canceled: boolean; filePaths: string[] }>;
  showSaveDialog(
    opts: ShowSaveDialogOptions,
  ): Promise<{ canceled: boolean; filePath?: string }>;
  exportJobZip(jobId: string, savePath: string): Promise<ExportZipResult>;
  copyFile(src: string, dest: string): Promise<CopyFileResult>;
  resolveSamplePath(
    algorithm: SampleAlgorithm,
  ): Promise<ResolveSamplePathResult>;
  probeStanModels(): Promise<ProbeStanModelsResult>;
  getDiagnostics(): Promise<GetDiagnosticsResult>;
}

export interface JobApi {
  /** Single mode: string path. Ensemble mode (D-14): Record<algo, absolutePath>. */
  start(jobJson: JobJson, csvSourcePaths: string | Record<string, string>): Promise<JobStartResult>;
  cancel(jobId: string): Promise<JobCancelResult>;
  result(jobId: string): Promise<JobResultResult>;
  onProgress(handler: (payload: JobProgressPayload) => void): () => void;
}

/**
 * Phase 5 plan 05-01 — Job History IPC surface (D-17).
 * Exposed as `window.api.history.*` via the preload bridge.
 * Keep in sync with `src/preload/index.d.ts`.
 */
export interface HistoryApi {
  /** List all job directories as JobHistoryEntry[], sorted by createdAt desc (D-06). */
  list(args?: { liveJobId?: string | null }): Promise<JobHistoryEntry[]>;
  /** Load artifacts for a past job (D-10 status-aware navigation). */
  reopen(jobId: string): Promise<ReopenResult>;
  /** Permanently delete the job directory (D-23 — no Recycle Bin). */
  delete(jobId: string): Promise<{ ok: true } | { ok: false; error: string }>;
  /** Open the job directory in the OS file manager (D-16 — shell.openPath). */
  openFolder(jobId: string): Promise<{ ok: true } | { ok: false; error: string }>;
  /**
   * Subscribe to the `history:refetch` push event from main (D-19).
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
