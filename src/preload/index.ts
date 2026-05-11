// Preload bridge — exposes a minimal, typed `window.api` surface to the
// renderer via `contextBridge.exposeInMainWorld`. Plan 02-02 wires the SHELL
// channels (set-title, log-error, probe-rscript). Plan 02-03 will extend the
// same `api` object with `api.jobs.{start, cancel, getResult}` and the
// `api.onProgress` subscription helper.
//
// Security:
//   - No `eval`, no Function constructor (T-02-03).
//   - We hand the renderer only thin wrappers around `ipcRenderer.send` /
//     `.invoke`. The renderer cannot reach Node, fs, or child_process.
//   - shell:set-title and shell:log-error are FIRE-AND-FORGET (`.send`).
//     They never resolve a Promise so the renderer cannot wait for / observe
//     a main-process response.
import { contextBridge, ipcRenderer } from "electron";
import { IPC } from "../shared/ipc-channels";

type ProbeResult =
  | { ok: true; path: string }
  | { ok: false; error: string };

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
     *
     * NOTE: The HANDLER for IPC.shellProbeRscript is registered by plan 02-03
     * (it needs `resolveRscriptPath` from src/main/jobs/rscript.ts). Until
     * 02-03 lands, `ipcRenderer.invoke` will reject with "No handler
     * registered for 'shell:probe-rscript'". We CATCH that here so App.tsx
     * never sees an unhandled rejection on first launch during dev.
     */
    async probeRscript(): Promise<ProbeResult> {
      try {
        const res = (await ipcRenderer.invoke(
          IPC.shellProbeRscript,
        )) as ProbeResult;
        return res;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        // Detect the specific "no handler" race during dev startup.
        if (/No handler registered/i.test(msg)) {
          return {
            ok: false,
            error: "Rscript probe handler not available",
          };
        }
        return { ok: false, error: msg };
      }
    },
  },
} as const;

contextBridge.exposeInMainWorld("api", api);

export type RendererApi = typeof api;
