// Renderer-side type declarations for the preload bridge.
// Plan 02-02 wires the `shell` channel surface; plan 02-03 will extend `api`
// with `jobs.{start, cancel, getResult}` and `onProgress(cb): unsubscribe`.

export {};

/**
 * Result returned by `window.api.shell.probeRscript()`.
 * `ok: true`  → main process resolved an Rscript binary; `path` is the absolute path.
 * `ok: false` → resolution failed; `error` is the verbatim main-side reason.
 */
export type RscriptProbeResult =
  | { ok: true; path: string }
  | { ok: false; error: string };

export interface ShellApi {
  /** Request the BrowserWindow title change. Fire-and-forget. */
  setTitle(title: string): void;
  /** Report a renderer-side error (e.g., caught by an ErrorBoundary). */
  logError(message: string, stack?: string): void;
  /** Probe whether main can locate an Rscript binary (D-14 startup gate). */
  probeRscript(): Promise<RscriptProbeResult>;
}

export interface RendererApi {
  shell: ShellApi;
}

declare global {
  interface Window {
    api: RendererApi;
  }
}
