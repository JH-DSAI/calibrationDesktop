---
phase: 02-electron-shell-job-manager
plan: 01
subsystem: electron-shell
tags: [electron, scaffold, typescript, tailwind, fonts, phase-2]
requires: []
provides:
  - electron-vite buildable Electron app skeleton (main + preload + renderer)
  - shared TypeScript contracts (`@shared/contracts`, `@shared/ipc-channels`) for all downstream Phase 2 plans
  - Tailwind v4 `@theme` tokens (JHU palette, fonts, spacing) wired through to renderer build
  - self-hosted WOFF2 font pipeline (Source Serif 4 Variable, Inter Variable) via fontsource + postinstall copy
  - motion-tokens module at `src/renderer/src/lib/motion.ts` for downstream Framer Motion components
affects:
  - blocks 02-02 (Zustand store) — imports `JobJson`, `JobStatus`, `JobRecord` from contracts
  - blocks 02-03 (main process job manager) — imports `IPC`, `JobJson`, `NdjsonEvent`, `ResultJson`
  - blocks 02-04 / 02-05 / 02-06 (views) — all consume Tailwind tokens, motion tokens, contracts
tech_stack:
  added:
    - electron@30.5.1
    - electron-vite@2.3.0
    - vite@5.4.21
    - "@vitejs/plugin-react@4.7.0"
    - react@18.3.1 / react-dom@18.3.1
    - typescript@5.9.3
    - tailwindcss@4.3.0 + "@tailwindcss/postcss@4.3.0"
    - postcss@8.5.14 / autoprefixer@10.5.0
    - framer-motion@11.18.2
    - zustand@5.0.13
    - recharts@2.15.4
    - lucide-react@0.451.0
    - "@radix-ui/react-dialog@1.1.15"
    - "@radix-ui/react-dropdown-menu@2.1.16"
    - archiver@7.0.1
    - electron-log@5.4.3
    - "@fontsource-variable/source-serif-4@5.2.9"
    - "@fontsource-variable/inter@5.2.8"
  patterns:
    - "Two TypeScript projects (tsconfig.json for renderer+shared, tsconfig.node.json for main+preload+shared) sharing `@shared/*` path alias"
    - "Tailwind v4 CSS-first config: no tailwind.config.ts; tokens declared in `@theme` block in global.css"
    - "Self-hosted WOFF2 fonts copied from fontsource packages into src/renderer/src/assets/fonts/ via `scripts/copy-fonts.cjs` (npm postinstall)"
    - "Renderer sandboxed: contextIsolation:true + nodeIntegration:false + sandbox:true on BrowserWindow (T-02-01)"
    - "CSP meta tag in index.html denies remote network: default-src 'self'; img-src 'self' data: blob:; font-src 'self' data:"
key_files:
  created:
    - path: package.json
      role: workspace manifest — declares electron-vite scripts + every Phase 2 dependency
    - path: package-lock.json
      role: lockfile pinning resolved versions
    - path: tsconfig.json
      role: renderer + shared TS project (jsx: react-jsx, moduleResolution: bundler, @shared/* alias)
    - path: tsconfig.node.json
      role: main + preload TS project (CommonJS, types: node)
    - path: electron.vite.config.ts
      role: build config for main / preload / renderer with shared @shared/* alias
    - path: postcss.config.cjs
      role: Tailwind v4 PostCSS plugin registration
    - path: .gitignore
      role: extended pre-existing ignore list with electron-vite outputs (out/, dist/, build/)
    - path: scripts/copy-fonts.cjs
      role: npm postinstall — copies @fontsource-variable/* WOFF2 into renderer assets dir
    - path: src/main/index.ts
      role: Electron main process — opens 1024×768 sandboxed BrowserWindow; no IPC yet (Plan 02-03)
    - path: src/preload/index.ts
      role: empty preload placeholder — extended in Plan 02-03 with typed window.api
    - path: src/preload/index.d.ts
      role: Window.api?: never type declaration for the renderer
    - path: src/renderer/index.html
      role: renderer entry HTML with strict CSP meta tag and /src/main.tsx module script
    - path: src/renderer/src/main.tsx
      role: React 18 StrictMode bootstrap into #root
    - path: src/renderer/src/App.tsx
      role: scaffold view — Heritage Blue probe + touch imports from @shared/* so the alias is exercised
    - path: src/renderer/src/styles/global.css
      role: "Tailwind v4 @import + @theme tokens (JHU palette, fonts, spacing) + body defaults + empty @layer components"
    - path: src/renderer/src/styles/fonts.css
      role: "@font-face for Source Serif 4 Variable + Inter Variable with local url() refs only"
    - path: src/renderer/src/lib/motion.ts
      role: motion tokens (durations / easings / spring) consumed by view plans
    - path: src/renderer/src/assets/fonts/SourceSerif4-Variable.woff2
      role: variable serif font (50,824 bytes; latin subset from @fontsource-variable/source-serif-4)
    - path: src/renderer/src/assets/fonts/Inter-Variable.woff2
      role: variable sans font (48,256 bytes; latin subset from @fontsource-variable/inter)
    - path: src/shared/contracts.ts
      role: frozen Phase 1 shapes — JobJson, NdjsonEvent (discriminated), ResultJson, JobRecord
    - path: src/shared/ipc-channels.ts
      role: single source of truth for IPC channel names (job:start / job:cancel / job:result / job:progress)
  modified: []
decisions:
  - "Font-fetch path: @fontsource-variable/* packages installed as devDeps; postinstall script copies latin-wght-normal WOFF2 (~50 KB each) into src/renderer/src/assets/fonts/. Both fonts resolved cleanly on first install — no placeholder fallback was needed."
  - "Electron pinned at ^30 per plan-text. Latest stable at install time would be 32.x but the plan's explicit constraint takes precedence; 32.x can be a future bump."
  - "tsconfig pair split: tsconfig.json owns renderer + shared (DOM lib, jsx: react-jsx, bundler resolution); tsconfig.node.json owns main + preload + shared (CommonJS module, types: node). Both expose the `@shared/*` path alias so contracts.ts is type-checked against both."
  - "CSP meta tag in index.html denies remote network at the HTML layer in addition to the bundled-fonts rule, hardening T-02-02 / T-02-04. Allows inline styles for the runtime renderer's vite-injected CSS."
  - "global.css imports fonts.css first so @font-face declarations exist before any @theme rule references --font-display / --font-sans. (Order is technically irrelevant for @font-face hoisting but the explicit order matches the plan's note.)"
metrics:
  duration_sec: 245
  files_created: 21
  files_modified: 1
  commits: 1
---

# Phase 02 Plan 01: Electron Shell + Job Manager — Project scaffold Summary

Stood up the electron-vite + React 18 + TypeScript + Tailwind v4 workspace at the repo root with the frozen Phase 1 TypeScript contracts (`JobJson`, `NdjsonEvent`, `ResultJson`), JHU design tokens via Tailwind v4 `@theme`, and self-hosted Source Serif 4 + Inter Variable WOFF2 fonts copied from fontsource at install time. `npm install`, `npm run typecheck`, and `npm run build` all exit 0; the build emits `out/main/index.js`, `out/preload/index.js`, and `out/renderer/index.html`. The renderer bundles both WOFF2 files as local assets, the BrowserWindow is fully sandboxed (T-02-01), and a CSP meta tag pins network access to `'self'`. No business logic, no IPC handlers, no real views — every downstream Phase 2 plan can now `import { JobJson, NdjsonEvent, ResultJson } from "@shared/contracts"` and `import { IPC } from "@shared/ipc-channels"` with zero new scaffolding.

## What changed

| File | Purpose |
|------|---------|
| `package.json` + `package-lock.json` | Workspace manifest + lockfile; declares electron@^30, vite, react@18, tailwindcss@4, framer-motion, recharts, zustand, etc. Scripts: `dev`, `build`, `preview`, `start`, `typecheck`, `postinstall`. |
| `tsconfig.json` | Renderer + shared TS project. JSX: react-jsx; moduleResolution: bundler; `@shared/*` path alias. |
| `tsconfig.node.json` | Main + preload TS project. CommonJS module, `types: ["node"]`, same `@shared/*` alias. |
| `electron.vite.config.ts` | Three-subproject build config (main/preload/renderer). React plugin on renderer. `@shared` alias on all three. |
| `postcss.config.cjs` | Registers `@tailwindcss/postcss` per Tailwind v4 docs. No `tailwind.config.ts`. |
| `scripts/copy-fonts.cjs` | Node postinstall script — resolves `@fontsource-variable/source-serif-4` + `@fontsource-variable/inter`, copies their `files/<family>-latin-wght-normal.woff2` into the renderer's `assets/fonts/`. Idempotent; falls back to a 0-byte placeholder + loud warning if the package layout changes. |
| `src/main/index.ts` | Electron main process. Creates a 1024×768 BrowserWindow (min 800×600), `title: "VA-Calibration Desktop"`, `webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: ... }`. Loads `ELECTRON_RENDERER_URL` in dev or `out/renderer/index.html` in prod. No IPC yet (lands in Plan 02-03). |
| `src/preload/index.ts` + `src/preload/index.d.ts` | Empty preload bridge + `Window { api?: never }` type. Plan 02-03 replaces these with a typed `contextBridge.exposeInMainWorld` surface. |
| `src/renderer/index.html` | Renderer HTML entry with strict CSP meta tag (`default-src 'self'`) and `<script type="module" src="/src/main.tsx">`. |
| `src/renderer/src/main.tsx` | React 18 `StrictMode` bootstrap into `#root`. |
| `src/renderer/src/App.tsx` | Stub view — Display heading + Body paragraph + a `bg-jhu-heritage` probe div containing "Heritage Blue probe". Touches `@shared/contracts` + `@shared/ipc-channels` so the alias resolution is exercised at build time. |
| `src/renderer/src/styles/global.css` | `@import "./fonts.css"`, then `@import "tailwindcss"`, then a `@theme` block declaring `--color-jhu-heritage: #002D72`, `--color-jhu-spirit: #68ACE5`, `--color-jhu-gold: #CFB87C`, `--font-display`, `--font-sans`, `--font-mono`, and `--spacing-1`..`--spacing-16`. `body { font-family: var(--font-sans); ... }` + an empty `@layer components { }`. |
| `src/renderer/src/styles/fonts.css` | Two `@font-face` rules with local relative `url()` only (no `https://`); `font-display: swap`. |
| `src/renderer/src/lib/motion.ts` | Exports the motion-tokens object verbatim per UI-SPEC §Motion Contract — `durations { fast: 150, base: 250, slow: 400 }`, `easings { standard, accelerate, decelerate }`, `spring { stiffness: 280, damping: 24, mass: 0.8 }`. |
| `src/renderer/src/assets/fonts/SourceSerif4-Variable.woff2` | 50,824 bytes, copied from `@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-normal.woff2`. |
| `src/renderer/src/assets/fonts/Inter-Variable.woff2` | 48,256 bytes, copied from `@fontsource-variable/inter/files/inter-latin-wght-normal.woff2`. |
| `src/shared/contracts.ts` | Hand-written TS interfaces for `JobInput`, `JobParams`, `JobJson`, `Algorithm`, `AgeGroup`, `Country`, `MissmatType`, `NdjsonPhase`, `ProgressEvent`, `DoneEvent`, `ErrorEvent`, `NdjsonEvent`, `MisclassMatrixEntry`, `ResultJson`, `JobStatus`, `JobRecord`. No runtime validation per D-12. |
| `src/shared/ipc-channels.ts` | `IPC = { jobStart: "job:start", jobCancel: "job:cancel", jobResult: "job:result", jobProgress: "job:progress" } as const;` plus the `IpcChannel` derived type. |
| `.gitignore` | Extended pre-existing list with electron-vite outputs (`out/`, `dist/`, `build/`). |

## Verification

### Automated gates (all pass)

```
npm install              → exit 0; 328 packages added
npm run typecheck        → exit 0
npm run build            → exit 0
  out/main/index.js                                        1.13 kB
  out/preload/index.js                                     0.01 kB
  out/renderer/index.html                                  0.72 kB
  out/renderer/assets/index-Bx5pXDXZ.css                  15.11 kB
  out/renderer/assets/index-CuVNMots.js                  215.27 kB
  out/renderer/assets/Inter-Variable-*.woff2              48.26 kB
  out/renderer/assets/SourceSerif4-Variable-*.woff2       50.82 kB
node -e "require('./out/preload/index.js')"               → "preload built OK"
```

### Grep gates from acceptance criteria

| Gate | Result |
|------|--------|
| `grep -c "export interface JobJson" src/shared/contracts.ts ≥ 1` | 1 |
| `grep -c "export interface ResultJson" src/shared/contracts.ts ≥ 1` | 1 |
| `grep -c "NdjsonEvent" src/shared/contracts.ts ≥ 1` | 3 |
| `type: "progress"` literal present | yes |
| `type: "done"` literal present | yes |
| `type: "error"` literal present | yes |
| `grep -c "jobStart" src/shared/ipc-channels.ts ≥ 1` | 1 |
| `@theme` + `jhu-heritage` + `002D72` in global.css | all OK |
| `@font-face` + `SourceSerif4-Variable` + `Inter-Variable` in fonts.css | all OK |
| `contextIsolation` + `nodeIntegration: false` + `sandbox: true` in main/index.ts | all OK |
| Remote `https://` URLs in fonts.css | 0 (T-02-02 satisfied) |
| Both WOFF2 files exist on disk | yes (50,824 + 48,256 bytes — real, not placeholders) |
| `durations` + `easings` in motion.ts | both OK |
| `grep -RIn "from ['\"]@shared/" src/...` resolves at build | yes (App.tsx imports `@shared/contracts` + `@shared/ipc-channels` and built cleanly) |

### Manual sanity (not part of the automated gate)

`npm run dev` was **not** executed in this scaffolding pass — the executor environment is headless and the plan explicitly marks the visual probe as a human-only smoke step. The `npm run build` exit-0 + the rendered CSS containing both `--color-jhu-heritage` and the WOFF2 asset URLs is the evidence that the Tailwind tokens + font pipeline compile correctly. The next developer who runs `npm run dev` locally should see the "Heritage Blue probe" element painted `#002D72`.

## Deviations from Plan

None. All 21 files were created with the names listed in the plan's `files_modified` frontmatter; the postinstall script + fontsource path was the plan's preferred font-fetch route and worked on first try; both WOFF2 files are real (not placeholders).

### Notes / minor judgement calls

- **Electron version:** Pinned at `^30.0.0` per the plan text (`electron@^30`). Resolved to 30.5.1. The "use latest stable" note in the plan was overridden by the explicit `^30` constraint.
- **CSP meta tag in index.html:** Added a `Content-Security-Policy` `<meta>` denying remote network access. Not explicitly required by the plan, but reinforces T-02-02 / T-02-04 at the HTML layer and costs nothing. The renderer build does not emit `style src` violations — Vite's CSS is injected at runtime via the bundled `<link>` tag.
- **`tsconfig.json` `noUncheckedIndexedAccess: true`:** Strictness flag chosen for the renderer project; safe because no current code indexes Record types unsafely. Downstream plans should be aware.
- **`paths.@/*` alias in tsconfig.json:** Added a secondary `@/*` alias pointing at `src/renderer/src/*` (mirrors the electron.vite.config.ts renderer alias). Optional convenience for view plans — no plan-mandated path-name conflict.

## Threat Surface — additions vs threat-model

| Threat ID | Status | Implementation |
|-----------|--------|----------------|
| T-02-01 | mitigated | `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` in `src/main/index.ts` |
| T-02-02 | mitigated | Fonts self-hosted in `src/renderer/src/assets/fonts/`; `@font-face` uses local relative `url()` only; CSP meta tag denies remote `font-src` |
| T-02-03 | mitigated (Plan 02-01 scope) | Preload is empty + `Window.api?: never`; no `eval`, no Function constructor |
| T-02-04 | accepted | Lockfile committed; all deps from MIT/OFL; no runtime package install |

No new threat-flagged surfaces introduced.

## Known Stubs

| File | Reason |
|------|--------|
| `src/renderer/src/App.tsx` | Scaffold-only placeholder view. Replaced by view plans 02-04 (New Job), 02-05 (Progress), 02-06 (Results). The "Heritage Blue probe" element is intentional — it's the visual gate for `@theme` tokens working. |
| `src/preload/index.ts` | Empty `export {}`. Plan 02-03 wires `contextBridge.exposeInMainWorld("api", { ... })` here. |
| `src/preload/index.d.ts` | `Window { api?: never }`. Plan 02-03 replaces with the real `JobApi` interface. |

All three stubs are explicitly bounded to follow-on plans within Phase 2 and documented as such in inline comments — they are NOT goal-blocking for this plan (the plan's goal is a buildable scaffold, which is achieved).

## Self-Check: PASSED

- All 21 listed files exist on disk under their planned paths.
- `out/main/index.js`, `out/preload/index.js`, `out/renderer/index.html` present.
- WOFF2 fonts present at expected sizes (50,824 + 48,256 bytes; non-zero, real font data).
- `npm install` + `npm run typecheck` + `npm run build` all exit 0.
- Every grep gate from the plan's `<acceptance_criteria>` and `<verification>` blocks returns the expected count.
- Preload bundle loads as CommonJS without error (`node -e "require('./out/preload/index.js')"`).
