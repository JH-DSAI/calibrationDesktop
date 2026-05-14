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
 *
 * Phase 3 plan 03-01 adds three shell channels for UI-08 + PKG-03:
 *   - `shell:resolve-sample-path` — request/response. Resolves the absolute path
 *     to a bundled sample CSV for the chosen algorithm (eava/insilicova/interva).
 *   - `shell:probe-stan-models`   — request/response. Verifies the bundled
 *     pre-compiled Stan .rds files load with `readRDS()` via the
 *     `build/probe-stan.R` helper. On failure surfaces the frozen DESIGN.md §5
 *     "stan_load_failure" wording.
 *   - `shell:get-diagnostics`     — request/response. Returns app/R/JRE/
 *     vacalibration/Stan-model diagnostics for the About dialog. Reads
 *     `build/build-info.json` as the canonical commit+timestamp source in
 *     packaged mode (env vars are a dev-convenience override).
 */
export const IPC = {
  jobStart: "job:start",
  jobCancel: "job:cancel",
  jobResult: "job:result",
  jobProgress: "job:progress",
  shellSetTitle: "shell:set-title",
  shellLogError: "shell:log-error",
  shellProbeRscript: "shell:probe-rscript",
  // Plan 02-03 — main-process shell utility channels exposed to the
  // renderer via `window.api.shell.*`. The B-3 backfill (shellShowOpenDialog)
  // is registered here so 02-04's FileDropZone can request an absolute path
  // from `dialog.showOpenDialog` without spawning a renderer-side picker.
  shellOpenPath: "shell:open-path",
  shellShowOpenDialog: "shell:show-open-dialog",
  shellShowSaveDialog: "shell:show-save-dialog",
  shellExportZip: "shell:export-zip",
  shellCopyFile: "shell:copy-file",
  // Phase 3 plan 03-01 — UI-08 sample loader + PKG-03 Stan probe + About pane.
  shellResolveSamplePath: "shell:resolve-sample-path",
  shellProbeStanModels: "shell:probe-stan-models",
  shellGetDiagnostics: "shell:get-diagnostics",
  // Phase 5 plan 05-01 — Job History IPC surface (D-17).
  // Request/response channels (ipcRenderer.invoke / ipcMain.handle):
  historyList: "history:list",
  historyReopen: "history:reopen",
  historyDelete: "history:delete",
  historyOpenFolder: "history:open-folder",
  // Push channel: main -> renderer (webContents.send / ipcRenderer.on).
  // Sent by the onExit handler in manager.ts after any terminal state
  // transition so the History view auto-refreshes without an FS watcher (D-19).
  historyRefetch: "history:refetch",
} as const;

export type IpcChannel = (typeof IPC)[keyof typeof IPC];
