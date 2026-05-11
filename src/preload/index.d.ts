// Renderer-side type declarations for the preload bridge.
// Empty in Plan 02-01 — Plan 02-03 will replace `api?: never` with the real typed surface.
export {};

declare global {
  interface Window {
    api?: never;
  }
}
