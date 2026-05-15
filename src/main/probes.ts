/**
 * src/main/probes.ts -- Phase 3 rc6 #22 (quick plan 260515-kju).
 *
 * Extracted probe logic for probeStanModelsInternal(). This module was created
 * to resolve a circular dependency that would arise if probeStanModelsInternal
 * stayed in src/main/index.ts while src/main/splash.ts also needed to import
 * from index.ts (and index.ts imports from splash.ts). The plan locked Option A
 * (keep inline in index.ts) but that creates a cycle:
 *   index.ts -> splash.ts -> index.ts
 *
 * Resolution (Rule 3 deviation): extract probeStanModelsInternal into this
 * dedicated probes.ts module. Both index.ts and splash.ts import from probes.ts
 * without creating a cycle. The IPC handler in index.ts remains a one-liner
 * wrapping probeStanModelsInternal() -- byte-identical external behavior.
 *
 * JOB-07: no log call below may include CSV row content or the user's
 * chosen csv_path.
 */
import { app } from "electron";
import path from "node:path";
import fsSync from "node:fs";
import { spawnSync } from "node:child_process";
import { mainLogger } from "./logging";
import { resolveRscriptPath } from "./jobs/rscript";

/** Resolve the absolute path to the build/probe-stan.R helper script. */
function resolveProbeStanScriptPath(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "build", "probe-stan.R");
  }
  return path.resolve(__dirname, "..", "..", "build", "probe-stan.R");
}

/** Resolve the absolute paths to the two bundled Stan .rds files. */
function resolveStanRdsPaths(): { seqcalib: string; seqcalibMmat: string } {
  const base = app.isPackaged
    ? path.join(
        process.resourcesPath,
        "r",
        "library",
        "vacalibration",
        "stan",
      )
    : path.resolve(
        __dirname,
        "..",
        "..",
        "resources",
        "r",
        "library",
        "vacalibration",
        "stan",
      );
  return {
    seqcalib: path.join(base, "seqcalib.rds"),
    seqcalibMmat: path.join(base, "seqcalib_mmat.rds"),
  };
}

export type StanProbeResult =
  | { ok: true }
  | { ok: true; dev_skipped: true }
  | { ok: false; error: string };

/**
 * Verify the two bundled Stan .rds files load correctly via probe-stan.R.
 *
 * Called by:
 *   - src/main/index.ts ipcMain.handle(IPC.shellProbeStanModels) wrapper
 *     (preserves the renderer-side IPC surface for About/Diagnostics).
 *   - src/main/splash.ts runStartupProbes() (direct call, no IPC round-trip).
 *
 * T-03-01-03: spawnSync with a 30 s timeout -- protects against an R
 * process that hangs deserialising a corrupt .rds.
 *
 * JOB-07: only static keys are logged -- never the resolved paths or full
 * subprocess output. stderr is truncated to 256 chars.
 */
export async function probeStanModelsInternal(): Promise<StanProbeResult> {
  const { seqcalib, seqcalibMmat } = resolveStanRdsPaths();
  const seqcalibExists = fsSync.existsSync(seqcalib);
  const seqcalibMmatExists = fsSync.existsSync(seqcalibMmat);

  // Dev fallback (T-03-01-07): when both files are missing AND we're not
  // in a packaged build, treat this as dev-skipped so `npm run dev` on
  // Mac without bundled .rds still renders the shell. Plan 05 ships the
  // files; until then the Stan probe is a no-op in dev.
  if (!seqcalibExists && !seqcalibMmatExists && !app.isPackaged) {
    mainLogger.info("stan-probe-dev-skipped");
    return { ok: true as const, dev_skipped: true as const };
  }

  // Packaged mode (or dev with at least one .rds present): we MUST verify
  // by spawning Rscript with the probe-stan.R helper. Any failure surfaces
  // the verbatim DESIGN.md §5 stan_load_failure message.
  let rscriptPath: string;
  try {
    rscriptPath = resolveRscriptPath();
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : String(e);
    mainLogger.warn("stan-probe-rscript-unavailable", { message }); // JOB-07
    return {
      ok: false as const,
      error: "The bundled calibration model failed to load. Please reinstall or run diagnostics.",
    };
  }

  const probeScript = resolveProbeStanScriptPath();
  if (!fsSync.existsSync(probeScript)) {
    mainLogger.warn("stan-probe-script-missing"); // JOB-07
    return {
      ok: false as const,
      error: "The bundled calibration model failed to load. Please reinstall or run diagnostics.",
    };
  }

  // T-03-01-03: spawnSync with a 30 s timeout -- protects against an R
  // process that hangs deserialising a corrupt .rds. Original budget was
  // 15s, but rc4 clean-VM smoke (calib-cleanvm, 8 GB Win10 19045) showed
  // cold-start Rscript + readRDS of the two ~1.5 MB Stan .rds files
  // reliably takes ~10s standalone and ~16s during Electron app startup
  // when the renderer is concurrently initializing. 30s leaves headroom
  // for slower hardware (e.g. spinning disks) while still catching
  // legitimate hangs from corrupt .rds files (which loop forever, not
  // for 30s).
  const result = spawnSync(
    rscriptPath,
    [probeScript, seqcalib, seqcalibMmat],
    { encoding: "utf8", timeout: 30000 },
  );

  if (result.status === 0 && (result.stdout ?? "").includes("OK")) {
    mainLogger.info("stan-probe-ok");
    return { ok: true as const };
  }

  // JOB-07: log only a truncated stderr tail (first 256 chars) -- never
  // the full subprocess output. Stan .rds binaries are not user-CSV data,
  // but defense-in-depth keeps the log surface tight.
  const stderrTail = String(result.stderr ?? "").slice(0, 256); // JOB-07
  mainLogger.warn("stan-probe-failed", {
    exitCode: result.status,
    stderrTail, // JOB-07 -- stripped to 256 chars
  });
  return {
    ok: false as const,
    error: "The bundled calibration model failed to load. Please reinstall or run diagnostics.",
  };
}
