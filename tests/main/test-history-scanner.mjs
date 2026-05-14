#!/usr/bin/env node
/**
 * Unit tests for the history scanner in src/main/jobs/history.ts
 * (Phase 5 plan 05-01).
 *
 * Tests:
 *   1.  empty <userData>/jobs/ → listJobs() returns []
 *   2.  done job (job.json + result.json) → status "done", mode "single", finishedAt != null
 *   3.  cancelled job (job.json + cancelled.marker) → status "cancelled"
 *   4.  failed job (job.json + log.ndjson with error tail) → status "failed"
 *   5.  running job → listJobs({ liveJobId }) → status "running"
 *   6.  orphan job (job.json only) → status "failed"
 *   7.  ensemble job (algorithm array of 2) → mode "ensemble", algorithms.length === 2, sorted
 *   8.  sort assertion — three jobs by createdAt → newest first
 *   9.  sizeBytes — directory with known-size files → correct sum
 *  10.  deleteJob() on running job → ok: false, error matches frozen wording
 *  11.  deleteJob() on done job → directory gone
 *  12.  reopenJob() on done job → { ok: true, destination: "results" }
 *  13.  reopenJob() on cancelled job → { ok: true, destination: "progress", terminalStatus: "cancelled" }
 *  14.  reopenJob() on corrupted job (unparseable result.json, no marker, no log) → { ok: false }
 *
 * Run: node tests/main/test-history-scanner.mjs
 * Or:  npm run test:history-scanner
 */
import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  rmSync,
  writeFileSync,
  existsSync,
  mkdtempSync,
} from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..", "..");
const require = createRequire(import.meta.url);

const BUILD_DIR = path.join(__dirname, "_build", "history-scanner");
const SRC_DIR = path.join(__dirname, "_build", "history-scanner-src");

// ---------------------------------------------------------------------------
// Compile step — rewrite source to stub out electron and mainLogger
// ---------------------------------------------------------------------------

function readSrc(relPath) {
  return require("node:fs").readFileSync(
    path.join(repoRoot, "src", relPath),
    "utf8",
  );
}

function compileSource() {
  rmSync(BUILD_DIR, { recursive: true, force: true });
  rmSync(SRC_DIR, { recursive: true, force: true });
  mkdirSync(BUILD_DIR, { recursive: true });
  mkdirSync(path.join(SRC_DIR, "@shared"), { recursive: true });
  mkdirSync(path.join(SRC_DIR, "stubs"), { recursive: true });

  // ---- @shared/* copies ----
  writeFileSync(
    path.join(SRC_DIR, "@shared", "contracts.ts"),
    readSrc("shared/contracts.ts"),
  );
  writeFileSync(
    path.join(SRC_DIR, "@shared", "ipc-channels.ts"),
    readSrc("shared/ipc-channels.ts"),
  );
  writeFileSync(
    path.join(SRC_DIR, "@shared", "frozen-strings.ts"),
    readSrc("shared/frozen-strings.ts"),
  );

  // ---- paths.ts — rewrite @shared alias to relative ----
  const pathsSrc = readSrc("main/jobs/paths.ts").replace(
    /from\s+["']@shared\/contracts["']/g,
    'from "./@shared/contracts"',
  );
  writeFileSync(path.join(SRC_DIR, "paths.ts"), pathsSrc);

  // ---- ndjson.ts — rewrite @shared alias to relative ----
  const ndjsonSrc = readSrc("main/jobs/ndjson.ts").replace(
    /from\s+["']@shared\/contracts["']/g,
    'from "./@shared/contracts"',
  );
  writeFileSync(path.join(SRC_DIR, "ndjson.ts"), ndjsonSrc);

  // ---- result-reader.ts — rewrite @shared alias to relative ----
  const readerSrc = readSrc("main/jobs/result-reader.ts").replace(
    /from\s+["']@shared\/contracts["']/g,
    'from "./@shared/contracts"',
  );
  writeFileSync(path.join(SRC_DIR, "result-reader.ts"), readerSrc);

  // ---- manager.ts — rewrite external-module + @shared/* imports ----
  let managerSrc = readSrc("main/jobs/manager.ts");
  managerSrc = managerSrc
    .replace(/from\s+["']@shared\/contracts["']/g, 'from "./@shared/contracts"')
    .replace(/from\s+["']@shared\/ipc-channels["']/g, 'from "./@shared/ipc-channels"')
    .replace(
      /import\s+\{[^}]+\}\s+from\s+["']electron["'];/g,
      `import { ipcMain, BrowserWindow } from "./stubs/electron";\nimport type { WebContents } from "./stubs/electron";`,
    )
    .replace(
      /import\s+type\s+\{[^}]*WebContents[^}]*\}\s+from\s+["']electron["'];?\n?/g,
      "",
    )
    .replace(
      /import\s+\{[^}]+\}\s+from\s+["']\.\.\/logging["'];/g,
      `import { mainLogger } from "./stubs/logging";`,
    )
    .replace(
      /import\s+type\s+\{[^}]*WorkerChild[^}]*\}\s+from\s+["']\.\/spawn["'];?\n?/g,
      `import type { WorkerChild } from "./stubs/spawn";\n`,
    )
    .replace(
      /import\s+\{[^}]+\}\s+from\s+["']\.\/spawn["'];/g,
      `import { spawnWorker, killWorker } from "./stubs/spawn";`,
    )
    .replace(
      /import\s+\{[^}]+\}\s+from\s+["']\.\/rscript["'];/g,
      `import { resolveRscriptPath } from "./stubs/rscript";`,
    );
  writeFileSync(path.join(SRC_DIR, "manager.ts"), managerSrc);

  // ---- history.ts — rewrite external-module + @shared/* imports ----
  let historySrc = readSrc("main/jobs/history.ts");
  historySrc = historySrc
    .replace(/from\s+["']@shared\/contracts["']/g, 'from "./@shared/contracts"')
    .replace(/from\s+["']@shared\/ipc-channels["']/g, 'from "./@shared/ipc-channels"')
    .replace(/from\s+["']@shared\/frozen-strings["']/g, 'from "./@shared/frozen-strings"')
    // Stub out electron (ipcMain + shell)
    .replace(
      /import\s+\{[^}]+\}\s+from\s+["']electron["'];/g,
      `import { ipcMain, shell } from "./stubs/electron";`,
    )
    // Stub out mainLogger
    .replace(
      /import\s+\{[^}]+\}\s+from\s+["']\.\.\/logging["'];/g,
      `import { mainLogger } from "./stubs/logging";`,
    )
    // Rewrite relative imports to reference our SRC_DIR copies
    .replace(/from\s+["']\.\/paths["']/g, 'from "./paths"')
    .replace(/from\s+["']\.\/result-reader["']/g, 'from "./result-reader"')
    .replace(/from\s+["']\.\/ndjson["']/g, 'from "./ndjson"')
    .replace(/from\s+["']\.\/manager["']/g, 'from "./manager"');
  writeFileSync(path.join(SRC_DIR, "history.ts"), historySrc);

  // ---- Stubs ----

  // stubs/electron.ts — ipcMain, shell, BrowserWindow, WebContents
  writeFileSync(
    path.join(SRC_DIR, "stubs", "electron.ts"),
    `/* eslint-disable */
/* eslint-disable @typescript-eslint/no-explicit-any */
export interface WebContents {
  isDestroyed(): boolean;
  send(_channel: string, ..._args: any[]): void;
}
export interface IpcMainInvokeEvent {
  sender: WebContents;
}
export const ipcMain = {
  handle: (
    _channel: string,
    _handler: (e: IpcMainInvokeEvent, ...args: any[]) => any,
  ) => {},
};
export const shell = {
  openPath: (_p: string): Promise<string> => Promise.resolve(""),
};
export class BrowserWindow {}
`,
  );

  // stubs/logging.ts
  writeFileSync(
    path.join(SRC_DIR, "stubs", "logging.ts"),
    `/* eslint-disable */
export const mainLogger = {
  info: (..._args: unknown[]): void => {},
  warn: (..._args: unknown[]): void => {},
  error: (..._args: unknown[]): void => {},
};
`,
  );

  // stubs/spawn.ts — WorkerChild + spawnWorker + killWorker
  writeFileSync(
    path.join(SRC_DIR, "stubs", "spawn.ts"),
    `/* eslint-disable */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Readable } from "node:stream";

export type WorkerChild = {
  pid?: number;
  stdout: Readable;
  stderr: Readable;
  stdin: null;
  kill(signal?: string): boolean;
  on(event: string, handler: (...args: any[]) => void): any;
};

export interface SpawnWorkerOptions {
  jobId: string;
  jobDir: string;
  rscriptPath: string;
  onEvent: (e: any) => void;
  onExit: (code: number | null, signal: any, stderrTail: string) => void;
  onLogLine?: (raw: string) => void;
}

export function spawnWorker(_opts: SpawnWorkerOptions): WorkerChild {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { Readable: R } = require("node:stream");
  return {
    pid: 0,
    stdout: new R({ read() {} }),
    stderr: new R({ read() {} }),
    stdin: null,
    kill: () => false,
    on: () => ({}),
  };
}
export async function killWorker(_child: WorkerChild, _opts?: { graceMs?: number }): Promise<void> {}
`,
  );

  // stubs/rscript.ts
  writeFileSync(
    path.join(SRC_DIR, "stubs", "rscript.ts"),
    `/* eslint-disable */
export function resolveRscriptPath(): string { return "/usr/bin/Rscript"; }
`,
  );

  // ---- tsconfig for this build ----
  const tsconfig = {
    compilerOptions: {
      target: "ES2022",
      lib: ["ES2022"],
      module: "CommonJS",
      moduleResolution: "node",
      strict: true,
      esModuleInterop: true,
      skipLibCheck: true,
      types: ["node"],
      outDir: BUILD_DIR,
      rootDir: SRC_DIR,
      baseUrl: SRC_DIR,
      paths: {
        "@shared/*": ["./@shared/*"],
      },
    },
    include: [SRC_DIR + "/**/*.ts"],
  };
  const tsconfigPath = path.join(SRC_DIR, "tsconfig.test.json");
  writeFileSync(tsconfigPath, JSON.stringify(tsconfig, null, 2));

  // ---- Run tsc ----
  const tscBin = path.join(repoRoot, "node_modules", ".bin", "tsc");
  const tsc = spawnSync(tscBin, ["-p", tsconfigPath], { stdio: "inherit" });
  if (tsc.status !== 0) {
    console.error("tsc compile failed");
    process.exit(1);
  }
}

// ---------------------------------------------------------------------------
// Test harness
// ---------------------------------------------------------------------------

let passed = 0;
let failed = 0;
const TOTAL = 14;

function pass(name) {
  console.log(`[PASS] ${name}`);
  passed++;
}

function fail(name, err) {
  console.error(`[FAIL] ${name}: ${err && err.stack ? err.stack : err}`);
  failed++;
}

// ---------------------------------------------------------------------------
// UUID helper
// ---------------------------------------------------------------------------
function validUuid() {
  const hex = () =>
    Math.floor(Math.random() * 16)
      .toString(16)
      .padStart(1, "0");
  const seg = (n) =>
    Array.from({ length: n }, hex).join("");
  return `${seg(8)}-${seg(4)}-4${seg(3)}-${(
    Math.floor(Math.random() * 4) + 8
  ).toString(16)}${seg(3)}-${seg(12)}`;
}

// ---------------------------------------------------------------------------
// Helper: seed a job directory with optional artifacts
// ---------------------------------------------------------------------------
function seedJobDir(rootDir, jobId, opts = {}) {
  const {
    algorithm = "eava",
    ageGroup = "neonate",
    country = "Mozambique",
    withResult = false,
    corruptResult = false,
    withCancelled = false,
    withLog = false,
    logHasError = false,
    fileSizes = [],
    createdAtOffset = 0,
  } = opts;

  const jobsDir = path.join(rootDir, "jobs");
  const jDir = path.join(jobsDir, jobId);
  mkdirSync(jDir, { recursive: true });

  // job.json
  const jobJson = {
    input: {
      csv_path: Array.isArray(algorithm)
        ? Object.fromEntries(algorithm.map((a) => [a, `/tmp/input_${a}.csv`]))
        : `/tmp/input.csv`,
      id_column: "ID",
      cause_column: "cause",
    },
    params: {
      algorithm: algorithm,
      age_group: ageGroup,
      country: country,
      missmat_type: "prior",
      nMCMC: 100,
      nBurn: 50,
      nThin: 1,
    },
    output_dir: jDir,
  };
  writeFileSync(path.join(jDir, "job.json"), JSON.stringify(jobJson, null, 2));

  // Optionally adjust directory mtime for sort tests by touching job.json
  if (createdAtOffset !== 0) {
    const ts = (Date.now() + createdAtOffset) / 1000;
    try {
      require("node:fs").utimesSync(path.join(jDir, "job.json"), ts, ts);
      require("node:fs").utimesSync(jDir, ts, ts);
    } catch {
      // ignore
    }
  }

  if (withResult) {
    const resultJson = {
      n_records: 10,
      algorithm: Array.isArray(algorithm) ? algorithm : [algorithm],
      age_group: ageGroup,
      country: country,
      ensemble: Array.isArray(algorithm),
      uncalibrated_csmf: { pneumonia: 0.5 },
      calibrated_csmf: { pneumonia: 0.5 },
      calibrated_ci_lower: { pneumonia: 0.3 },
      calibrated_ci_upper: { pneumonia: 0.7 },
      per_algorithm: null,
      misclassification_matrix: {
        eava: { matrix: [[1]], champs_causes: ["pneumonia"], va_causes: ["pneumonia"] },
      },
      cause_display_names: { pneumonia: "Pneumonia" },
      cause_order: ["pneumonia"],
      files: {
        summary: "calibration_summary.csv",
        plot: "calibration_plot.pdf",
        misclass_eava: "misclass_matrix.csv",
      },
    };
    const content = corruptResult ? "NOT JSON" : JSON.stringify(resultJson, null, 2);
    writeFileSync(path.join(jDir, "result.json"), content);
  }

  if (withCancelled) {
    writeFileSync(path.join(jDir, "cancelled.marker"), "");
  }

  if (withLog) {
    const events = logHasError
      ? [
          JSON.stringify({ type: "progress", phase: "data-prep", message: "start", timestamp: new Date().toISOString() }),
          JSON.stringify({ type: "error", phase: "data-prep", message: "something went wrong", timestamp: new Date().toISOString() }),
        ]
      : [
          JSON.stringify({ type: "progress", phase: "data-prep", message: "start", timestamp: new Date().toISOString() }),
          JSON.stringify({ type: "done", phase: "done", message: "complete", timestamp: new Date().toISOString() }),
        ];
    writeFileSync(path.join(jDir, "log.ndjson"), events.join("\n") + "\n");
  }

  // Extra files for sizeBytes test
  for (const { name, size } of fileSizes) {
    writeFileSync(path.join(jDir, name), Buffer.alloc(size, "x"));
  }

  return jDir;
}

// ---------------------------------------------------------------------------
// Run all tests
// ---------------------------------------------------------------------------

async function runTests() {
  const { listJobs, deleteJob, reopenJob } = require(
    path.join(BUILD_DIR, "history.js"),
  );
  const { _resetUserDataCacheForTests } = require(path.join(BUILD_DIR, "paths.js"));
  const FROZEN = require(path.join(BUILD_DIR, "@shared", "frozen-strings.js")).FROZEN_STRINGS;

  function makeUserDataDir() {
    const dir = mkdtempSync(path.join(os.tmpdir(), "vacal-history-test-"));
    process.env.VACAL_USER_DATA = dir;
    _resetUserDataCacheForTests();
    return dir;
  }

  // ------------------------------------------------------------------
  // Test 1: empty jobs/ → listJobs returns []
  // ------------------------------------------------------------------
  try {
    const dir = makeUserDataDir();
    mkdirSync(path.join(dir, "jobs"), { recursive: true });

    const entries = await listJobs({});
    assert.equal(entries.length, 0, "empty jobs/ should return []");

    rmSync(dir, { recursive: true, force: true });
    pass("Test 1 PASSED: empty jobs/ → listJobs() returns []");
  } catch (e) {
    fail("Test 1 (empty jobs/)", e);
  }

  // ------------------------------------------------------------------
  // Test 2: done job
  // ------------------------------------------------------------------
  try {
    const dir = makeUserDataDir();
    const jobId = validUuid();
    seedJobDir(dir, jobId, { withResult: true });

    const entries = await listJobs({});
    assert.equal(entries.length, 1, "expected 1 entry");
    const entry = entries[0];
    assert.equal(entry.status, "done", "status should be done");
    assert.equal(entry.mode, "single", "mode should be single");
    assert.equal(entry.algorithms.length, 1, "algorithms.length should be 1");
    assert(entry.finishedAt !== null, "finishedAt should not be null for done job");

    rmSync(dir, { recursive: true, force: true });
    pass("Test 2 PASSED: done job → status done, mode single, finishedAt != null");
  } catch (e) {
    fail("Test 2 (done job)", e);
  }

  // ------------------------------------------------------------------
  // Test 3: cancelled job
  // ------------------------------------------------------------------
  try {
    const dir = makeUserDataDir();
    const jobId = validUuid();
    seedJobDir(dir, jobId, { withCancelled: true });

    const entries = await listJobs({});
    assert.equal(entries.length, 1, "expected 1 entry");
    assert.equal(entries[0].status, "cancelled", "status should be cancelled");

    rmSync(dir, { recursive: true, force: true });
    pass("Test 3 PASSED: cancelled job (job.json + cancelled.marker) → status cancelled");
  } catch (e) {
    fail("Test 3 (cancelled job)", e);
  }

  // ------------------------------------------------------------------
  // Test 4: failed job (log.ndjson with error tail)
  // ------------------------------------------------------------------
  try {
    const dir = makeUserDataDir();
    const jobId = validUuid();
    seedJobDir(dir, jobId, { withLog: true, logHasError: true });

    const entries = await listJobs({});
    assert.equal(entries.length, 1, "expected 1 entry");
    assert.equal(entries[0].status, "failed", "status should be failed");

    rmSync(dir, { recursive: true, force: true });
    pass("Test 4 PASSED: failed job (log.ndjson error tail) → status failed");
  } catch (e) {
    fail("Test 4 (failed job)", e);
  }

  // ------------------------------------------------------------------
  // Test 5: running job
  // ------------------------------------------------------------------
  try {
    const dir = makeUserDataDir();
    const jobId = validUuid();
    seedJobDir(dir, jobId, {});

    const entries = await listJobs({ liveJobId: jobId });
    assert.equal(entries.length, 1, "expected 1 entry");
    assert.equal(entries[0].status, "running", "status should be running when liveJobId matches");

    rmSync(dir, { recursive: true, force: true });
    pass("Test 5 PASSED: running job → listJobs({ liveJobId }) → status running");
  } catch (e) {
    fail("Test 5 (running job)", e);
  }

  // ------------------------------------------------------------------
  // Test 6: orphan job (job.json only)
  // ------------------------------------------------------------------
  try {
    const dir = makeUserDataDir();
    const jobId = validUuid();
    seedJobDir(dir, jobId, {});

    const entries = await listJobs({});
    assert.equal(entries.length, 1, "expected 1 entry");
    assert.equal(entries[0].status, "failed", "orphan job should be failed");

    rmSync(dir, { recursive: true, force: true });
    pass("Test 6 PASSED: orphan job (job.json only) → status failed");
  } catch (e) {
    fail("Test 6 (orphan job)", e);
  }

  // ------------------------------------------------------------------
  // Test 7: ensemble job
  // ------------------------------------------------------------------
  try {
    const dir = makeUserDataDir();
    const jobId = validUuid();
    seedJobDir(dir, jobId, { algorithm: ["insilicova", "eava"] });

    const entries = await listJobs({});
    assert.equal(entries.length, 1, "expected 1 entry");
    const entry = entries[0];
    assert.equal(entry.mode, "ensemble", "mode should be ensemble");
    assert.equal(entry.algorithms.length, 2, "algorithms.length should be 2");
    // Sorted alphabetically
    assert.equal(entry.algorithms[0], "eava", "first algorithm should be eava (alphabetical)");
    assert.equal(entry.algorithms[1], "insilicova", "second algorithm should be insilicova");

    rmSync(dir, { recursive: true, force: true });
    pass("Test 7 PASSED: ensemble job → mode ensemble, algorithms.length 2, sorted alphabetically");
  } catch (e) {
    fail("Test 7 (ensemble job)", e);
  }

  // ------------------------------------------------------------------
  // Test 8: sort assertion — newest first
  // ------------------------------------------------------------------
  try {
    const dir = makeUserDataDir();
    // Create three jobs with different timestamps
    const nowId = validUuid();
    const hourAgoId = validUuid();
    const dayAgoId = validUuid();

    seedJobDir(dir, nowId, { createdAtOffset: 0 });
    seedJobDir(dir, hourAgoId, { createdAtOffset: -3600 * 1000 });
    seedJobDir(dir, dayAgoId, { createdAtOffset: -86400 * 1000 });

    const entries = await listJobs({});
    assert.equal(entries.length, 3, "expected 3 entries");

    // Verify newest-first ordering by comparing createdAt timestamps
    assert(
      entries[0].createdAt >= entries[1].createdAt,
      "entries[0] should be newer than entries[1]",
    );
    assert(
      entries[1].createdAt >= entries[2].createdAt,
      "entries[1] should be newer than entries[2]",
    );

    rmSync(dir, { recursive: true, force: true });
    pass("Test 8 PASSED: sort — three jobs sorted newest first (createdAt desc)");
  } catch (e) {
    fail("Test 8 (sort assertion)", e);
  }

  // ------------------------------------------------------------------
  // Test 9: sizeBytes
  // ------------------------------------------------------------------
  try {
    const dir = makeUserDataDir();
    const jobId = validUuid();
    seedJobDir(dir, jobId, {
      fileSizes: [
        { name: "big-file-a.bin", size: 1000 },
        { name: "big-file-b.bin", size: 500 },
      ],
    });

    const entries = await listJobs({});
    assert.equal(entries.length, 1, "expected 1 entry");
    const entry = entries[0];
    // sizeBytes includes job.json + the two known-size files (job.json is ~260 bytes)
    // We just check the known files are included
    assert(
      entry.sizeBytes >= 1500,
      `sizeBytes should be >= 1500 (known file sizes), got ${entry.sizeBytes}`,
    );

    rmSync(dir, { recursive: true, force: true });
    pass("Test 9 PASSED: sizeBytes — sum includes all files in job dir");
  } catch (e) {
    fail("Test 9 (sizeBytes)", e);
  }

  // ------------------------------------------------------------------
  // Test 10: deleteJob() on running job → ok: false, frozen wording
  // ------------------------------------------------------------------
  try {
    const dir = makeUserDataDir();
    const jobId = validUuid();
    seedJobDir(dir, jobId, {});

    // Pass liveJobId to simulate a running job
    const result = await deleteJob(jobId, { liveJobId: jobId });

    assert.equal(result.ok, false, "deleteJob should fail on running job");
    assert.equal(
      result.error,
      FROZEN.history_running_cannot_delete,
      `error should be frozen wording: ${FROZEN.history_running_cannot_delete}`,
    );

    // Directory should still exist
    assert(
      existsSync(path.join(dir, "jobs", jobId)),
      "job dir should still exist after failed delete",
    );

    rmSync(dir, { recursive: true, force: true });
    pass("Test 10 PASSED: deleteJob() on running job → ok: false, frozen wording, dir untouched");
  } catch (e) {
    fail("Test 10 (deleteJob running)", e);
  }

  // ------------------------------------------------------------------
  // Test 11: deleteJob() on done job → directory gone
  // ------------------------------------------------------------------
  try {
    const dir = makeUserDataDir();
    const jobId = validUuid();
    seedJobDir(dir, jobId, { withResult: true });

    const result = await deleteJob(jobId, {});

    assert.equal(result.ok, true, "deleteJob should succeed on done job");
    assert(
      !existsSync(path.join(dir, "jobs", jobId)),
      "job dir should be gone after successful delete",
    );

    rmSync(dir, { recursive: true, force: true });
    pass("Test 11 PASSED: deleteJob() on done job → ok: true, directory removed");
  } catch (e) {
    fail("Test 11 (deleteJob done)", e);
  }

  // ------------------------------------------------------------------
  // Test 12: reopenJob() on done job → { ok: true, destination: "results" }
  // ------------------------------------------------------------------
  try {
    const dir = makeUserDataDir();
    const jobId = validUuid();
    seedJobDir(dir, jobId, { withResult: true });

    const result = await reopenJob(jobId);

    assert.equal(result.ok, true, "reopenJob should succeed on done job");
    if (result.ok) {
      assert.equal(
        result.destination,
        "results",
        "destination should be 'results' for done job",
      );
      assert.equal(result.jobId, jobId, "jobId should match");
    }

    rmSync(dir, { recursive: true, force: true });
    pass("Test 12 PASSED: reopenJob() on done job → { ok: true, destination: 'results' }");
  } catch (e) {
    fail("Test 12 (reopenJob done)", e);
  }

  // ------------------------------------------------------------------
  // Test 13: reopenJob() on cancelled job → { ok: true, destination: "progress", terminalStatus: "cancelled" }
  // ------------------------------------------------------------------
  try {
    const dir = makeUserDataDir();
    const jobId = validUuid();
    seedJobDir(dir, jobId, { withCancelled: true, withLog: true, logHasError: false });

    const result = await reopenJob(jobId);

    assert.equal(result.ok, true, "reopenJob should succeed on cancelled job");
    if (result.ok) {
      assert.equal(
        result.destination,
        "progress",
        "destination should be 'progress' for cancelled job",
      );
      assert.equal(
        result.terminalStatus,
        "cancelled",
        "terminalStatus should be 'cancelled'",
      );
    }

    rmSync(dir, { recursive: true, force: true });
    pass("Test 13 PASSED: reopenJob() on cancelled job → { ok: true, destination: 'progress', terminalStatus: 'cancelled' }");
  } catch (e) {
    fail("Test 13 (reopenJob cancelled)", e);
  }

  // ------------------------------------------------------------------
  // Test 14: reopenJob() on corrupted job → { ok: false, error: frozen wording }
  // ------------------------------------------------------------------
  try {
    const dir = makeUserDataDir();
    const jobId = validUuid();
    // Write job.json + corrupt result.json, no cancelled.marker, no log.ndjson
    seedJobDir(dir, jobId, { withResult: true, corruptResult: true });

    const result = await reopenJob(jobId);

    assert.equal(result.ok, false, "reopenJob should fail on corrupted job");
    if (!result.ok) {
      assert.equal(
        result.error,
        FROZEN.history_reopen_failed,
        `error should be frozen wording: ${FROZEN.history_reopen_failed}`,
      );
    }

    rmSync(dir, { recursive: true, force: true });
    pass("Test 14 PASSED: reopenJob() on corrupted job → { ok: false, error: frozen wording }");
  } catch (e) {
    fail("Test 14 (reopenJob corrupted)", e);
  }

  // ------------------------------------------------------------------
  // Summary
  // ------------------------------------------------------------------
  console.log("");
  if (failed === 0) {
    console.log(`${passed}/${TOTAL} tests passed`);
    process.exit(0);
  } else {
    console.error(`FAILED: ${failed}/${TOTAL} tests failed.`);
    process.exit(1);
  }
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------
compileSource();
runTests().catch((e) => {
  console.error("Unexpected error:", e && e.stack ? e.stack : e);
  process.exit(1);
});
