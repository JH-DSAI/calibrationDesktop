/**
 * Rscript executable resolver (D-14, W-6).
 *
 * Resolution order on macOS dev:
 *   1. process.env.VACAL_RSCRIPT (explicit override)
 *   2. /opt/homebrew/bin/Rscript  (Apple Silicon Homebrew default)
 *   3. /usr/local/bin/Rscript     (Intel Homebrew / manual install default)
 *   4. `command -v Rscript` on PATH
 *   5. throw — frozen English error message.
 *
 * On Windows (Phase 3) the bundled R runtime ships at a known path; this
 * function will be extended there. For Phase 2 the Windows branch is not
 * exercised — macOS-dev only.
 */
import fs from "node:fs";
import { spawnSync } from "node:child_process";

const FROZEN_NOT_FOUND_MESSAGE =
  "Rscript not found. Install R or set VACAL_RSCRIPT to your Rscript executable.";

function isExistingFile(p: string): boolean {
  try {
    const st = fs.statSync(p);
    return st.isFile();
  } catch {
    return false;
  }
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
  // 1. Explicit override
  const override = env.VACAL_RSCRIPT;
  if (typeof override === "string" && override.length > 0) {
    if (isExistingFile(override)) {
      return override;
    }
    // Override set but the file is missing — fall through to the other
    // strategies. The probe handler surfaces the final not-found error.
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
