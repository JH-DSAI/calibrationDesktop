/**
 * Single source of truth for Electron IPC channel names.
 *
 * Per Phase 2 D-10:
 *   - `job:start` / `job:cancel` / `job:result` are `ipcRenderer.invoke` ↔ `ipcMain.handle` pairs.
 *   - `job:progress` is `webContents.send` from main → renderer (`ipcRenderer.on`).
 *
 * Phase 2 plan 02-02 adds three shell channels for the application shell:
 *   - `shell:set-title`     — renderer → main one-way (`ipcRenderer.send` / `ipcMain.on`).
 *   - `shell:log-error`     — renderer → main one-way (`ipcRenderer.send` / `ipcMain.on`).
 *   - `shell:probe-rscript` — renderer → main request/response (`ipcRenderer.invoke` / `ipcMain.handle`).
 *     The HANDLER for shell:probe-rscript is registered by plan 02-03 (depends on
 *     `resolveRscriptPath` in `src/main/jobs/rscript.ts`). Plan 02-02 declares the
 *     channel constant + preload bridge only, so the renderer can be authored
 *     against the API surface.
 *
 * Plans 02-03 (main IPC handlers) and the view plans import from here so channel names
 * stay byte-identical across the bridge. Adding a channel? Update this file ONLY.
 */
export const IPC = {
  jobStart: "job:start",
  jobCancel: "job:cancel",
  jobResult: "job:result",
  jobProgress: "job:progress",
  shellSetTitle: "shell:set-title",
  shellLogError: "shell:log-error",
  shellProbeRscript: "shell:probe-rscript",
} as const;

export type IpcChannel = (typeof IPC)[keyof typeof IPC];
