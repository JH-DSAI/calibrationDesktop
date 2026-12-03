# VA-Calibration Desktop

A desktop app for Bayesian calibration of cause-specific mortality fractions (CSMFs) from verbal autopsy (VA) data. It wraps the [vacalibration](https://github.com/sandy-pramanik/vacalibration) R/Stan package in an Electron + React interface, runs fully offline, and supports single-algorithm and ensemble calibration of EAVA, InSilicoVA and InterVA outputs.

## Windows: install the app

1. Download `VA-Calibration-Desktop-Setup-<version>.exe` from the [Releases](https://github.com/JH-DSAI/calibrationDesktop/releases) page. Current builds are pre-releases (`v0.1.0-rc…`).
2. Run it. The installer is not code-signed, so Windows SmartScreen may warn about an unknown publisher: click **More info**, then **Run anyway**. It installs for the current user only, so no administrator rights are needed.

The installer bundles R, the calibration packages and Java. Nothing else needs to be installed.

## macOS: run from source

There is no macOS installer. The app runs from source in development mode with your own R installation.

1. **Install R, Java and Node.** Install R 4.4+ from [CRAN](https://cran.r-project.org/bin/macosx/), then, with [Homebrew](https://brew.sh/):

   ```bash
   brew install node
   brew install --cask temurin    # Java: vacalibration loads openVA, which needs rJava
   ```

2. **Install the R packages** (vacalibration brings rstan and openVA with it):

   ```bash
   Rscript -e 'install.packages(c("vacalibration","jsonlite","readr"), repos="https://cloud.r-project.org")'
   ```

3. **Start the app:**

   ```bash
   git clone https://github.com/JH-DSAI/calibrationDesktop.git
   cd calibrationDesktop
   npm install
   npm run dev
   ```

4. **Try it:** on the **New job** page click **Load InterVA sample**, then **Run calibration**. It finishes in a few seconds; click **View Results**.

The app finds `Rscript` in this order: the `VACAL_RSCRIPT` environment variable, `/opt/homebrew/bin/Rscript`, `/usr/local/bin/Rscript` (where CRAN's R puts it), then your `PATH`. Jobs are kept in `~/Library/Application Support/va-calibration-desktop/jobs` and listed under **History**.

Linux should work the same way with R and a JDK from your package manager, but it has not been tested.

## Using the app

- **New job:** pick one algorithm, or several for an ensemble, plus the age group (neonate or child) and the country, then drop in one CSV per algorithm. Sample CSVs are in [`resources/samples/`](resources/samples/).
- **Results:** the uncalibrated and calibrated CSMFs with 95% credible intervals (**Compare**), the misclassification matrices (**Matrix**) and the output files (**Files**). **Export** saves them.

The calibration also runs without the interface. Write a job file like those in [`resources/samples/sample-jobs/`](resources/samples/sample-jobs/), with `csv_path` and `output_dir` set to paths on your machine, then run:

```bash
Rscript worker/run_job.R --job job.json --out out/
```

## Development

```bash
npm run dev          # app with hot reload
npm run build        # production build into out/
npm run typecheck
npm test             # typecheck + node unit tests; the same as CI (.github/workflows/test.yml)
```

The R worker tests (`tests/*.R`, `tests/regression/`) need R with `vacalibration` and are run on their own, e.g. `Rscript tests/test_cli.R`.

### Building the Windows installer

The supported path is `scripts/build-installer.sh`, run from macOS. It builds on the Windows build VM `calib-win01` and copies the unsigned NSIS `.exe` back to `dist/`. It needs a local, gitignored `.env` with the `AZURE_VM_*` variables; see [AUTOMATION.md](AUTOMATION.md) and [scripts/win/README.md](scripts/win/README.md).

On an already prepared Windows host, `npm run dist:win` runs electron-builder directly (`resources/r` and `resources/runtime` must first be staged by `scripts/win/`). NSIS installers cannot be cross-built from macOS.

## Documentation

- [DESIGN.md](DESIGN.md): authoritative design
- [AUTOMATION.md](AUTOMATION.md): build VM automation

## License

Apache License 2.0. See [LICENSE](LICENSE).
