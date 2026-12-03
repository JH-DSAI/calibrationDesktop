# VA-Calibration Desktop

A standalone Windows desktop app that wraps the `vacalibration` R/Stan package in Electron + React with a bundled R sidecar. It runs fully offline and supports single-algorithm and ensemble calibration of EAVA, InSilicoVA and InterVA verbal autopsy outputs.

## Prerequisites

- Node.js 20+ and npm for development.
- To run calibrations from a dev build: R 4.4+ with `vacalibration`, `rstan`, `jsonlite` and `readr`. `Rscript` is resolved in this order: the `VACAL_RSCRIPT` environment variable, `/opt/homebrew/bin/Rscript`, `/usr/local/bin/Rscript`, then `command -v Rscript` on `PATH` (see `src/main/jobs/rscript.ts`).
- End users need nothing: the installer bundles R and the JRE.

## Development

```bash
npm install
npm run dev          # start the app with hot reload
npm run build        # production build
npm run preview      # preview the production build
npm run typecheck
```

## Windows installer

The supported path is `scripts/build-installer.sh`, run from macOS. It builds on the Windows build VM `calib-win01` and copies the unsigned NSIS `.exe` back to `dist/`. It needs a local, gitignored `.env` with the `AZURE_VM_*` variables; see [AUTOMATION.md](AUTOMATION.md) and [scripts/win/README.md](scripts/win/README.md).

On an already prepared Windows host, `npm run dist:win` runs electron-builder directly (`resources/r` and `resources/runtime` must first be staged by `scripts/win/`). NSIS installers cannot be cross-built from macOS.

## Tests

```bash
npm test
```

Runs the typecheck and the node unit tests; this is also what CI runs (`.github/workflows/test.yml`).

The R worker tests (`tests/*.R`, `tests/regression/`) need R plus `vacalibration` and are run on a host that has them with `Rscript tests/<file>.R`, e.g. `Rscript tests/test_cli.R`.

## Documentation

- [DESIGN.md](DESIGN.md): authoritative design
- [AUTOMATION.md](AUTOMATION.md): build VM automation

## License

Apache License 2.0. See [LICENSE](LICENSE).
