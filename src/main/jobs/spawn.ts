/**
 * Worker spawn + cancel-signal escalation (D-18, T-03-01, T-03-05, W-3).
 *
 * Owns the child_process lifecycle. The job manager calls `spawnWorker(...)`
 * after writing job.json, then `killWorker(child)` if the user cancels.
 *
 * Threat-model anchors:
 *   - T-03-01 — uses `child_process.spawn` (not exec/execSync, not a shell
 *     string) so user-provided file paths cannot inject arguments.
 *   - T-03-05 — cancel escalates SIGTERM → 3 s grace → SIGKILL; final status
 *     flip happens on the child's `exit` event, not on the cancel call.
 *   - W-3 — preflight-checks the worker script's existence on disk before
 *     spawn and throws a frozen English message if missing, so a misconfigured
 *     electron-vite build surfaces clearly instead of "ENOENT R: spawn".
 *
 * Locations of `worker/run_job.R`:
 *   - dev: resolved by walking up from __dirname to find <repo>/worker/run_job.R.
 *     With electron-vite the main bundle lives at out/main/index.js, so two
 *     levels up reaches the repo root.
 *   - packaged (Phase 3): app.isPackaged is true → uses process.resourcesPath.
 *     Phase 3's electron-builder config copies worker/ into the resources dir.
 *
 * The Windows branch in killWorker (taskkill /T /F) is present-but-unexercised
 * on macOS-dev (Phase 2). Phase 3 exercises it on the Windows VM.
 */
import { spawn, exec, type ChildProcessByStdio } from "node:child_process";
import type { Readable } from "node:stream";
import path from "node:path";
import fs from "node:fs";
import { app } from "electron";
import { createNdjsonParser } from "./ndjson";
import type { NdjsonEvent } from "@shared/contracts";

/**
 * The child shape we always get from `spawn(rscript, args, { stdio: ["ignore",
 * "pipe", "pipe"] })`: stdin is null (ignored), stdout + stderr are Readable
 * pipes. Using ChildProcessByStdio gives us non-null stdout/stderr typings
 * without the over-broad ChildProcessWithoutNullStreams (which would imply
 * a Writable stdin we don't have).
 */
export type WorkerChild = ChildProcessByStdio<null, Readable, Readable>;

export interface SpawnWorkerOptions {
  jobId: string;
  jobDir: string;
  rscriptPath: string;
  /** Called for each parsed ndjson event from the child's stdout. */
  onEvent: (e: NdjsonEvent) => void;
  /** Called once when the child exits (success, failure, or signal). */
  onExit: (
    code: number | null,
    signal: NodeJS.Signals | null,
    stderrTail: string,
  ) => void;
  /** Optional raw-line callback for diagnostics (e.g., dev log mirror). */
  onLogLine?: (raw: string) => void;
}

const STDERR_BUFFER_CAP = 64 * 1024;

/** Locate the on-disk path to worker/run_job.R for the current process. */
function resolveWorkerScript(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "worker", "run_job.R");
  }
  // Dev — walk up from this file. With electron-vite the compiled module
  // sits at out/main/index.js, so two levels up reaches the repo root.
  // We try a few candidates to be resilient to electron-vite layout tweaks.
  const candidates = [
    path.resolve(__dirname, "..", "..", "worker", "run_job.R"),
    path.resolve(__dirname, "..", "..", "..", "worker", "run_job.R"),
    path.resolve(process.cwd(), "worker", "run_job.R"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  // Return the first candidate so the preflight throws a useful message.
  return candidates[0]!;
}

/**
 * Single-source-of-truth path segment for the bundled Microsoft OpenJDK 17
 * LTS JRE, relative to `process.resourcesPath`.
 *
 * Both `buildWorkerEnv()` (worker spawn env) and `packagedJavaHomePath()`
 * (diagnostics IPC handler) derive from this constant so any future layout
 * change (e.g., a major JDK bump) updates exactly one string. The literal
 * must NOT appear elsewhere in this file or in src/main/index.ts.
 */
const BUNDLED_JRE_REL = path.join("runtime", "jdk-17-jre");

/**
 * Returns the absolute path to the bundled JRE when:
 *   (a) the app is in packaged mode (`app.isPackaged === true`), AND
 *   (b) the JRE directory exists on disk (existence check via `fs.existsSync`).
 *
 * Returns `null` in all other cases:
 *   - Dev mode (`!app.isPackaged`): callers fall back to `process.env.JAVA_HOME`
 *     — the macOS dev workflow (user-set JAVA_HOME via shell rc) keeps working.
 *   - Packaged mode but bundled JRE directory missing: returns `null` rather
 *     than throwing. This matches the diagnostics handler's existing best-effort
 *     treatment of `rscriptPath` / `rVersion` / `vacalibrationVersion`
 *     (try/catch → null at src/main/index.ts:384-404). A genuinely missing JRE
 *     surfaces at calibration time as an rJava load failure — that is the
 *     correct error boundary.
 *
 * Used by the `shell:get-diagnostics` IPC handler in `src/main/index.ts` to
 * report the bundled JRE path the worker spawn env actually injects, so the
 * About/Diagnostics pane shows the correct value in packaged mode instead of
 * silently reading the (typically empty) main-process `process.env.JAVA_HOME`.
 *
 * The path literal is kept in sync with `buildWorkerEnv()` via the shared
 * `BUNDLED_JRE_REL` module constant above.
 */
export function packagedJavaHomePath(): string | null {
  if (!app.isPackaged) return null;
  const p = path.join(process.resourcesPath, BUNDLED_JRE_REL);
  return fs.existsSync(p) ? p : null;
}

/**
 * Compose the env block for the worker subprocess.
 *
 * Phase 3 plan 03-02 (D-07, D-12):
 *   - In packaged mode (app.isPackaged === true):
 *     * JAVA_HOME ← <resourcesPath>/runtime/jdk-17-jre  (bundled Microsoft
 *       OpenJDK 17 LTS JRE; required by rJava for InSilicoVA → openVA).
 *     * R_LIBS_USER ← <resourcesPath>/r/library          (bundled pinned
 *       library: vacalibration + rstan + StanHeaders + jsonlite + readr).
 *     * R_LIBS_SITE ← ""                                 (explicit clear so
 *       the worker never sees the user's machine site library; T-03-02-03
 *       information-disclosure mitigation in the threat model).
 *     * PATH gets a defense-in-depth prefix of <resourcesPath>/r/bin/x64 so
 *       any future nested Rscript invocations also resolve to the bundled
 *       binary.
 *   - In dev mode (app.isPackaged === false): process.env passes through
 *     unchanged — the macOS dev workflow (Homebrew R, user-installed
 *     packages, user-set JAVA_HOME) keeps working with zero regression.
 */
function buildWorkerEnv(): NodeJS.ProcessEnv {
  if (!app.isPackaged) {
    return { ...process.env };
  }
  const bundledJre = path.join(process.resourcesPath, BUNDLED_JRE_REL);
  const bundledLib = path.join(process.resourcesPath, "r", "library");
  const bundledRBin = path.join(process.resourcesPath, "r", "bin", "x64");
  // Defense-in-depth PATH prefix for any future nested Rscript invocations
  // (current Phase 1 worker does not shell out to additional Rscripts; this
  // costs nothing and forecloses a silent-fallback surface).
  const existingPath = process.env.PATH ?? "";
  const pathSep = process.platform === "win32" ? ";" : ":";
  const newPath = existingPath.length > 0
    ? `${bundledRBin}${pathSep}${existingPath}`
    : bundledRBin;
  return {
    ...process.env,
    JAVA_HOME: bundledJre,
    R_LIBS_USER: bundledLib,
    R_LIBS_SITE: "",
    PATH: newPath,
  };
}

/**
 * Spawns `Rscript worker/run_job.R --job <jobDir>/job.json --out <jobDir>`.
 *
 * Returns the ChildProcess so callers (manager.ts) can track liveness and
 * later hand it to killWorker. Throws synchronously if the worker script
 * preflight fails (W-3).
 */
export function spawnWorker(
  opts: SpawnWorkerOptions,
): WorkerChild {
  const { jobDir, rscriptPath, onEvent, onExit, onLogLine } = opts;

  const workerScript = resolveWorkerScript();

  // W-3 preflight — the frozen English message includes the resolved path so
  // a developer can quickly identify which candidate path was tried.
  if (!fs.existsSync(workerScript)) {
    throw new Error(
      `Worker script not found at: ${workerScript}. Did electron-vite copy worker/ into the output?`,
    );
  }

  const jobJsonAbs = path.join(jobDir, "job.json");
  const args = [workerScript, "--job", jobJsonAbs, "--out", jobDir];

  // T-03-01 — explicit array form, NO shell, NO interpolation. cwd is the
  // worker script's parent so any `source(file.path(...))` resolves cleanly.
  // Env: dev passes process.env through; packaged mode injects JAVA_HOME +
  // R_LIBS_USER and clears R_LIBS_SITE (Phase 3 plan 03-02, D-07 / D-12).
  const child = spawn(rscriptPath, args, {
    cwd: path.dirname(workerScript),
    env: buildWorkerEnv(),
    stdio: ["ignore", "pipe", "pipe"],
  });

  // Wire stdout → ndjson parser → onEvent.
  const parser = createNdjsonParser();
  child.stdout.on("data", (chunk: Buffer) => {
    if (onLogLine) {
      // Raw line callback used for dev diagnostics. Split on \n locally.
      const text = chunk.toString("utf8");
      for (const line of text.split("\n")) {
        if (line.length > 0) onLogLine(line);
      }
    }
    const events = parser.feed(chunk);
    for (const ev of events) onEvent(ev);
  });
  child.stdout.on("end", () => {
    const tail = parser.end();
    for (const ev of tail) onEvent(ev);
  });

  // Wire stderr → bounded buffer. Worker writes most errors to stdout as
  // ndjson, but Stan and R panic messages may leak to stderr — we keep the
  // tail for the onExit error context.
  let stderrBuf = "";
  child.stderr.on("data", (chunk: Buffer) => {
    if (stderrBuf.length >= STDERR_BUFFER_CAP) return;
    const room = STDERR_BUFFER_CAP - stderrBuf.length;
    stderrBuf += chunk.toString("utf8").slice(0, room);
  });

  // Node may fire BOTH 'error' (e.g., ENOENT on the Rscript binary) and
  // 'exit'. Use a one-shot settled flag so onExit runs exactly once — the
  // job manager's terminal-event path is not idempotent and must not be
  // double-invoked.
  let settled = false;
  function settleExit(
    code: number | null,
    signal: NodeJS.Signals | null,
  ): void {
    if (settled) return;
    settled = true;
    onExit(code, signal, stderrBuf);
  }

  child.on("exit", (code, signal) => {
    settleExit(code, signal);
  });

  // WR-05 — Translate 'error' (spawn failed: ENOENT/EACCES on the Rscript
  // binary, ENOSPC on fork, etc.) into a synthetic exit so killWorker's
  // `child.once("exit", resolve)` and the manager's terminal-event path
  // both fire. Without this, the renderer is stuck in "running" forever
  // and a subsequent cancel never resolves.
  child.on("error", (err: Error) => {
    stderrBuf = `[spawn error] ${err.message}\n${stderrBuf}`.slice(
      0,
      STDERR_BUFFER_CAP,
    );
    settleExit(-1, null);
  });

  return child;
}

/**
 * Cancel a running worker. SIGTERM first, then SIGKILL after `graceMs`
 * (default 3000) if the child has not exited. Resolves when the child's
 * `exit` event fires — never resolves on signal-send alone, so the caller
 * always observes the true final state (avoids ghost-cancel where the
 * child completes between SIGTERM and SIGKILL).
 *
 * On Windows the SIGTERM/SIGKILL path is replaced with `taskkill /T /F`
 * which terminates the child plus any Rscript descendants. Phase 2 does
 * not exercise this branch — Phase 3 does.
 */
export async function killWorker(
  child: WorkerChild,
  opts: { graceMs?: number } = {},
): Promise<void> {
  const graceMs = opts.graceMs ?? 3000;

  if (child.exitCode !== null || child.signalCode !== null) {
    // Already exited — nothing to do.
    return;
  }

  const exitPromise = new Promise<void>((resolve) => {
    child.once("exit", () => resolve());
  });

  if (process.platform === "win32") {
    // Windows branch — present but unexercised in Phase 2.
    if (child.pid !== undefined) {
      exec(`taskkill /pid ${child.pid} /T /F`);
    }
    await exitPromise;
    return;
  }

  // POSIX: SIGTERM, then SIGKILL after graceMs.
  child.kill("SIGTERM");

  const killTimer = setTimeout(() => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGKILL");
    }
  }, graceMs);

  try {
    await exitPromise;
  } finally {
    clearTimeout(killTimer);
  }
}
