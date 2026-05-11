// Preload bridge — intentionally empty in Plan 02-01.
// extended in Plan 02-03: will expose a typed `window.api` via `contextBridge.exposeInMainWorld`
// for `job:start`, `job:cancel`, `job:result`, and the `job:progress` event subscription.
// No `eval`, no Function constructor — T-02-03.
export {};
