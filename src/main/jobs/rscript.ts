// Phase 3 plan 03-02: prepend a packaged-mode branch that resolves Rscript.exe
// from process.resourcesPath/r/bin/x64/. Dev behaviour (D-14 chain) is preserved
// below.
/**
 * Rscript executable resolver (D-14, W-6).
 *
 * Resolution order:
 *   0. (Phase 3) packaged-mode branch — when app.isPackaged is true, returns
 *      path.join(process.resourcesPath, "r", "bin", "x64", "Rscript.exe") if
 *      that file exists. Throws the frozen "Rscript not found in bundled R
 *      runtime" message if the file is missing (D-07 / D-12).
 *   1. process.env.VACAL_RSCRIPT (explicit override)
 *   2. /opt/homebrew/bin/Rscript  (Apple Silicon Homebrew default)
 *   3. /usr/local/bin/Rscript     (Intel Homebrew / manual install default)
 *   4. `command -v Rscript` on PATH
 *   5. throw — frozen English error message.
 *
 * The packaged-mode branch uses a lazy `require("electron")` so the resolver
 * remains importable from the unit-test harness (which compiles this file
 * with tsc and requires the CJS output from a non-Electron Node process).
 * When the require throws, getElectronApp() returns null and the branch is
 * skipped — dev behaviour is byte-identical.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const FROZEN_NOT_FOUND_MESSAGE =
  "Rscript not found. Install R or set VACAL_RSCRIPT to your Rscript executable.";

const FROZEN_BUNDLED_NOT_FOUND_MESSAGE =
  "Rscript not found in bundled R runtime";

function isExistingFile(p: string): boolean {
  try {
    const st = fs.statSync(p);
    return st.isFile();
  } catch {
    return false;
  }
}

/**
 * Lazy-load the Electron `app` object. Returns null if the electron module
 * is not loadable in the current process (e.g., unit tests that compile
 * this file with tsc and require it from a plain Node process). Mirrors the
 * pattern used in src/main/index.ts for safe-loading optional Electron APIs.
 */
function getElectronApp(): { isPackaged: boolean } | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require("electron");
    return electron?.app ?? null;
  } catch {
    return null;
  }
}

/**
 * D-12 packaged-mode Rscript resolution.
 *
 * Returns the bundled Rscript.exe path when running inside an Electron
 * packaged binary, or null when running in dev. The caller (resolveRscriptPath)
 * runs this BEFORE the D-14 dev chain so the bundled binary always wins in
 * packaged mode, even if a user has VACAL_RSCRIPT exported by accident.
 *
 * Throws the frozen "Rscript not found in bundled R runtime" message if
 * app.isPackaged is true but the bundled Rscript is missing from
 * process.resourcesPath — surfaces a clear, actionable error instead of
 * falling through to the dev chain (which would then return a user-system
 * R, silently breaking the offline-only contract).
 */
function packagedRscriptPath(): string | null {
  const a = getElectronApp();
  if (!a || !a.isPackaged) {
    return null;
  }
  // process.resourcesPath is an Electron runtime augmentation, not declared on
  // @types/node's Process. We resolve it via the typed-process indirection so
  // the unit-test harness (which compiles this file with `--types node` only)
  // also compiles cleanly. At runtime under Electron the property is always
  // a string; under non-Electron Node (test harness) we never reach this line
  // because getElectronApp() returned null above.
  const resourcesPath = (process as NodeJS.Process & {
    resourcesPath: string;
  }).resourcesPath;
  const p = path.join(resourcesPath, "r", "bin", "x64", "Rscript.exe");
  if (!isExistingFile(p)) {
    throw new Error(FROZEN_BUNDLED_NOT_FOUND_MESSAGE);
  }
  return p;
}

/**
 * Returns the absolute path to an Rscript executable, or throws Error with
 * a frozen English message if none can be located.
 *
 * Accepts an optional env parameter for testability — defaults to process.env.
 */
export function resolveRscriptPath(
  env: NodeJS.ProcessEnv = process.env,
): string {
  // 0. Phase 3 packaged-mode branch — bundled R runtime wins before any user
  //    env / Homebrew lookup. In dev (app.isPackaged === false OR electron
  //    module unavailable) this returns null and the D-14 chain runs.
  const packaged = packagedRscriptPath();
  if (packaged !== null) {
    return packaged;
  }

  // 1. Explicit override
  //
  // WR-03 / CLAUDE.md "no silent fallbacks": if VACAL_RSCRIPT is set but
  // points at a non-existent file, throw a frozen English message instead
  // of silently falling through to Homebrew / PATH discovery. An operator
  // who set the override expects it to be honoured, not silently replaced
  // with a different R that may give different calibration results.
  const override = env.VACAL_RSCRIPT;
  if (typeof override === "string" && override.length > 0) {
    if (isExistingFile(override)) {
      return override;
    }
    throw new Error(
      `VACAL_RSCRIPT is set to "${override}" but the file does not exist. ` +
        `Unset VACAL_RSCRIPT to fall back to Homebrew / PATH discovery, ` +
        `or correct the override to point at an existing Rscript executable.`,
    );
  }

  // 2. Apple Silicon Homebrew
  const appleSilicon = "/opt/homebrew/bin/Rscript";
  if (isExistingFile(appleSilicon)) {
    return appleSilicon;
  }

  // 3. Intel Homebrew / manual install
  const intel = "/usr/local/bin/Rscript";
  if (isExistingFile(intel)) {
    return intel;
  }

  // 4. PATH lookup via `command -v` (POSIX) — preferred over `which` which
  //    is not guaranteed to be POSIX but `command` is a shell builtin.
  //    Pass an explicit PATH so tests can override.
  try {
    const sh = spawnSync("/bin/sh", ["-c", "command -v Rscript"], {
      env: env as NodeJS.ProcessEnv,
      encoding: "utf8",
      timeout: 2000,
    });
    if (sh.status === 0) {
      const candidate = (sh.stdout ?? "").trim();
      if (candidate.length > 0 && isExistingFile(candidate)) {
        return candidate;
      }
    }
  } catch {
    // ignore — fall through to throw
  }

  throw new Error(FROZEN_NOT_FOUND_MESSAGE);
}
