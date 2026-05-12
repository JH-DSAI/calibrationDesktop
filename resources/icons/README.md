# VA-Calibration Desktop — Installer Icons (placeholder, v1 internal)

This directory holds the Windows installer icon assets consumed by
electron-builder when packaging the NSIS `.exe`.

| File           | Purpose                                                                              |
| -------------- | ------------------------------------------------------------------------------------ |
| `icon-256.png` | 256×256 RGB source PNG. Solid Heritage Blue (#002D72) placeholder fill.               |
| `icon.ico`     | Windows `.ico` containing the 256×256 image (single entry, PNG-embedded).            |
| `README.md`    | This file.                                                                            |

## Palette (locked for v1)

- **Heritage Blue** `#002D72` — primary fill
- **Campus Gold** `#CFB87C` — reserved for future monogram overlay

The current placeholder is a flat Heritage Blue square (no monogram) because
ImageMagick is not assumed on the build host. When ImageMagick is available
the plan's regeneration script writes a "VC" monogram in Campus Gold on
Heritage Blue; the current bytes are the Node fallback output.

## Where this gets consumed

- `electron-builder.yml` references `build/icon.ico` for `win.icon`,
  `nsis.installerIcon`, and `nsis.uninstallerIcon`. The build process expects
  the `.ico` to be present under repo-root `build/` — this directory is the
  source-of-truth, and the file is copied into `build/icon.ico` as part of
  Phase 3 plan 03-02.
- `extraResources` does NOT pack this directory into the installer payload;
  the `.ico` is consumed at build-time only (it ships embedded inside the
  installer + main app binary, not as a loose file).

## Provenance

- v1 placeholder authored 2026-05-12 under Phase 3 plan 03-02.
- Polished branding is **queued for v2 polish per CONTEXT D-17** — the v1
  internal release ships these placeholders intentionally so the installer
  binary is identifiable but not yet brand-final.

## Regenerating

Run the Node fallback from Phase 3 plan 03-02 (or use ImageMagick if
installed). The plan documents both paths; the canonical artifacts are the
`.png` and `.ico` files checked in alongside this README.
