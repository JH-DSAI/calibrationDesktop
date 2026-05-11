/**
 * Job-directory path helpers (D-13).
 *
 * The job-manager creates `<userData>/jobs/<jobId>/` and copies the user's
 * CSV into `<jobDir>/input.csv` before writing `job.json`. These helpers
 * own the layout so callers never assemble paths inline.
 *
 * Test override: when `process.env.VACAL_USER_DATA` is set, that path is
 * used as the userData root. This lets node-side unit tests exercise the
 * helpers without booting Electron.
 */
import path from "node:path";
import fs from "node:fs";

let cachedUserDataDir: string | null = null;

function getUserDataDir(): string {
  if (cachedUserDataDir !== null) return cachedUserDataDir;
  const envOverride = process.env.VACAL_USER_DATA;
  if (typeof envOverride === "string" && envOverride.length > 0) {
    cachedUserDataDir = envOverride;
    return cachedUserDataDir;
  }
  // Lazy require so node-side tests don't pull electron.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const electron = require("electron") as { app: { getPath(name: string): string } };
  cachedUserDataDir = electron.app.getPath("userData");
  return cachedUserDataDir;
}

/** Reset the userData cache — used in tests that change VACAL_USER_DATA between calls. */
export function _resetUserDataCacheForTests(): void {
  cachedUserDataDir = null;
}

/** Root for all job directories — `<userData>/jobs`. */
export function jobsRoot(): string {
  return path.join(getUserDataDir(), "jobs");
}

/** Job-specific directory — `<userData>/jobs/<jobId>`. */
export function jobDir(jobId: string): string {
  return path.join(jobsRoot(), jobId);
}

/** Copied-CSV path inside a job dir (D-13). */
export function inputCsvPath(jobId: string): string {
  return path.join(jobDir(jobId), "input.csv");
}

/** Job-request JSON written by the manager before spawning the worker. */
export function jobJsonPath(jobId: string): string {
  return path.join(jobDir(jobId), "job.json");
}

/** Worker output — final result.json. */
export function resultJsonPath(jobId: string): string {
  return path.join(jobDir(jobId), "result.json");
}

/** Worker output — line-buffered ndjson log. */
export function logNdjsonPath(jobId: string): string {
  return path.join(jobDir(jobId), "log.ndjson");
}

/** Create the job directory (and parents) if missing — idempotent. */
export function ensureJobDir(jobId: string): string {
  const dir = jobDir(jobId);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
