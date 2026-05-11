/**
 * Single source of truth for Electron IPC channel names.
 *
 * Per Phase 2 D-10:
 *   - `job:start` / `job:cancel` / `job:result` are `ipcRenderer.invoke` ↔ `ipcMain.handle` pairs.
 *   - `job:progress` is `webContents.send` from main → renderer (`ipcRenderer.on`).
 *
 * Plans 02-03 (main IPC handlers) and the view plans import from here so channel names
 * stay byte-identical across the bridge. Adding a channel? Update this file ONLY.
 */
export const IPC = {
  jobStart: "job:start",
  jobCancel: "job:cancel",
  jobResult: "job:result",
  jobProgress: "job:progress",
} as const;

export type IpcChannel = (typeof IPC)[keyof typeof IPC];
