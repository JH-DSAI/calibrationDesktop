/**
 * Ambient type declaration for `window.api` inside the renderer TS project.
 *
 * The preload bundle exposes this surface via `contextBridge.exposeInMainWorld`
 * in `src/preload/index.ts`. The renderer tsconfig.json deliberately excludes
 * `src/preload/**` (different TS project — Node typings), so we duplicate the
 * shape here. Keep it in sync with `src/preload/index.d.ts`.
 */
export {};

export type RscriptProbeResult =
  | { ok: true; path: string }
  | { ok: false; error: string };

export interface ShellApi {
  setTitle(title: string): void;
  logError(message: string, stack?: string): void;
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
