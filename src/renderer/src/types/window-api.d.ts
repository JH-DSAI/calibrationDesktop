/**
 * Ambient type declaration for `window.api` inside the renderer TS project.
 *
 * The preload bundle exposes this surface via `contextBridge.exposeInMainWorld`
 * in `src/preload/index.ts`. The renderer tsconfig.json deliberately excludes
 * `src/preload/**` (different TS project — Node typings), so we duplicate the
 * shape here. Keep it in sync with `src/preload/index.d.ts`.
 */
import type {
  JobJson,
  NdjsonEvent,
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
}

export interface JobApi {
  start(jobJson: JobJson, csvSourcePath: string): Promise<JobStartResult>;
  cancel(jobId: string): Promise<JobCancelResult>;
  result(jobId: string): Promise<JobResultResult>;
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
