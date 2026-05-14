#!/usr/bin/env node
/**
 * Unit tests for ensemble createJob() branch in src/main/jobs/manager.ts
 * and the files-driven result-reader enumeration in src/main/jobs/result-reader.ts
 * (Phase 4 plan 04-03).
 *
 * Tests:
 *   1. Regression — single CSV: Phase 2-style createJob writes input.csv, no input_<algo>.csv
 *   2. Ensemble 2-algorithm: createJob copies 2 per-algo CSVs, correct jobJson shape
 *   3. Ensemble 3-algorithm: createJob copies 3 per-algo CSVs, all three input_<algo>.csv exist
 *   4. 50 MB cap per file: rejects with frozen wording, no files created
 *   5. Unknown algorithm key: rejected with frozen wording
 *   6. result-reader files enumeration — ensemble: 8 entries in canonical order
 *   7. result-reader files enumeration — single: 6 entries, Phase 2 regression
 *
 * Run: node tests/main/test-ensemble-manager.mjs
 * Or:  npm run test:ensemble-manager
 */
import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  rmSync,
  writeFileSync,
  existsSync,
  mkdtempSync,
  readdirSync,
} from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..", "..");
const require = createRequire(import.meta.url);

const BUILD_DIR = path.join(__dirname, "_build", "ensemble-manager");
const SRC_DIR = path.join(__dirname, "_build", "ensemble-manager-src");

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
  // Create a @shared subdirectory to match the alias
  mkdirSync(path.join(SRC_DIR, "@shared"), { recursive: true });
  // Create a stubs directory for electron, logging, spawn, rscript
  mkdirSync(path.join(SRC_DIR, "stubs"), { recursive: true });

  // ---- @shared/contracts.ts and @shared/ipc-channels.ts ----
  writeFileSync(
    path.join(SRC_DIR, "@shared", "contracts.ts"),
    readSrc("shared/contracts.ts"),
  );
  writeFileSync(
    path.join(SRC_DIR, "@shared", "ipc-channels.ts"),
    readSrc("shared/ipc-channels.ts"),
  );

  // ---- paths.ts — rewrite @shared alias to relative ----
  const pathsSrc = readSrc("main/jobs/paths.ts").replace(
    /from\s+["']@shared\/contracts["']/g,
    'from "./@shared/contracts"',
  );
  writeFileSync(path.join(SRC_DIR, "paths.ts"), pathsSrc);

  // ---- manager.ts — rewrite external-module + @shared/* imports ----
  let managerSrc = readSrc("main/jobs/manager.ts");
  // Rewrite @shared/* to relative paths (tsc does NOT rewrite path aliases at emit time)
  managerSrc = managerSrc
    .replace(/from\s+["']@shared\/contracts["']/g, 'from "./@shared/contracts"')
    .replace(/from\s+["']@shared\/ipc-channels["']/g, 'from "./@shared/ipc-channels"')
    // Stub out electron (keep the same names used in the source + bring in WebContents type)
    .replace(
      /import\s+\{[^}]+\}\s+from\s+["']electron["'];/g,
      `import { ipcMain, BrowserWindow } from "./stubs/electron";\nimport type { WebContents } from "./stubs/electron";`,
    )
    // The `import type { WebContents }` is inline in the electron import above;
    // but if it's a separate `type` import, replace it too.
    .replace(
      /import\s+type\s+\{[^}]*WebContents[^}]*\}\s+from\s+["']electron["'];?\n?/g,
      "",
    )
    // Stub out mainLogger
    .replace(
      /import\s+\{[^}]+\}\s+from\s+["']\.\.\/logging["'];/g,
      `import { mainLogger } from "./stubs/logging";`,
    )
    // Stub out spawn (type import + value import; bring in WorkerChild type)
    .replace(
      /import\s+type\s+\{[^}]*WorkerChild[^}]*\}\s+from\s+["']\.\/spawn["'];?\n?/g,
      `import type { WorkerChild } from "./stubs/spawn";\n`,
    )
    .replace(
      /import\s+\{[^}]+\}\s+from\s+["']\.\/spawn["'];/g,
      `import { spawnWorker, killWorker } from "./stubs/spawn";`,
    )
    // Stub out rscript
    .replace(
      /import\s+\{[^}]+\}\s+from\s+["']\.\/rscript["'];/g,
      `import { resolveRscriptPath } from "./stubs/rscript";`,
    );
  writeFileSync(path.join(SRC_DIR, "manager.ts"), managerSrc);

  // ---- result-reader.ts — rewrite @shared alias to relative ----
  const readerSrc = readSrc("main/jobs/result-reader.ts").replace(
    /from\s+["']@shared\/contracts["']/g,
    'from "./@shared/contracts"',
  );
  writeFileSync(path.join(SRC_DIR, "result-reader.ts"), readerSrc);

  // ---- Stubs ----

  // stubs/electron.ts — provide ipcMain, BrowserWindow, WebContents, IpcMainInvokeEvent types
  writeFileSync(
    path.join(SRC_DIR, "stubs", "electron.ts"),
    `/* eslint-disable */
/* eslint-disable @typescript-eslint/no-explicit-any */
export interface WebContents {
  isDestroyed(): boolean;
  send(_channel: string, ..._args: any[]): void;
}
// Minimal IpcMainInvokeEvent shape — only 'sender' is used in manager.ts
export interface IpcMainInvokeEvent {
  sender: WebContents;
}
export const ipcMain = {
  handle: (
    _channel: string,
    _handler: (e: IpcMainInvokeEvent, ...args: any[]) => any,
  ) => {},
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

  // stubs/spawn.ts — WorkerChild shape + spawnWorker + killWorker
  // WorkerChild must match the ChildProcessByStdio<null, Readable, Readable> shape
  // that manager.ts references (entry.child: WorkerChild | null).
  // We provide a minimal structural match that satisfies strict TS.
  writeFileSync(
    path.join(SRC_DIR, "stubs", "spawn.ts"),
    `/* eslint-disable */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Readable } from "node:stream";

// Structural match for ChildProcessByStdio<null, Readable, Readable>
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
  // Use paths mapping so @shared/* resolves to our @shared/ directory inside SRC_DIR.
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
  const tsc = spawnSync(
    tscBin,
    ["-p", tsconfigPath],
    { stdio: "inherit" },
  );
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
const TOTAL = 7;

function pass(name) {
  console.log(`[PASS] ${name}`);
  passed++;
}

function fail(name, err) {
  console.error(`[FAIL] ${name}: ${err && err.stack ? err.stack : err}`);
  failed++;
}

// ---------------------------------------------------------------------------
// Sample CSV content — minimal valid CSV with expected columns.
// ---------------------------------------------------------------------------
const SAMPLE_CSV_CONTENT =
  "ID,cause,sex\n" +
  "001,pneumonia,male\n" +
  "002,sepsis,female\n";

// ---------------------------------------------------------------------------
// Minimal valid JobJson for single mode
// ---------------------------------------------------------------------------
function makeSingleJobJson(csvPath) {
  return {
    input: {
      csv_path: csvPath,
      id_column: "ID",
      cause_column: "cause",
    },
    params: {
      algorithm: "eava",
      age_group: "neonate",
      country: "Mozambique",
      missmat_type: "prior",
      nMCMC: 100,
      nBurn: 50,
      nThin: 1,
    },
    output_dir: "",
  };
}

// ---------------------------------------------------------------------------
// Minimal valid JobJson for ensemble mode
// ---------------------------------------------------------------------------
function makeEnsembleJobJson(csvPaths) {
  return {
    input: {
      csv_path: csvPaths,
      id_column: "ID",
      cause_column: "cause",
    },
    params: {
      algorithm: Object.keys(csvPaths).sort(),
      age_group: "neonate",
      country: "Mozambique",
      missmat_type: "prior",
      nMCMC: 100,
      nBurn: 50,
      nThin: 1,
    },
    output_dir: "",
  };
}

// ---------------------------------------------------------------------------
// Build a synthetic result.json for result-reader tests
// ---------------------------------------------------------------------------
function makeResultJson(filesMap, ensembleFlag) {
  return {
    n_records: 100,
    algorithm: ensembleFlag ? ["eava", "insilicova", "interva"] : ["eava"],
    age_group: "neonate",
    country: "Mozambique",
    ensemble: ensembleFlag,
    uncalibrated_csmf: { pneumonia: 0.5, sepsis: 0.5 },
    calibrated_csmf: { pneumonia: 0.5, sepsis: 0.5 },
    calibrated_ci_lower: { pneumonia: 0.3, sepsis: 0.3 },
    calibrated_ci_upper: { pneumonia: 0.7, sepsis: 0.7 },
    per_algorithm: ensembleFlag
      ? {
          eava: {
            uncalibrated_csmf: { pneumonia: 0.5 },
            calibrated_csmf: { pneumonia: 0.5 },
            calibrated_ci_lower: { pneumonia: 0.3 },
            calibrated_ci_upper: { pneumonia: 0.7 },
          },
          insilicova: {
            uncalibrated_csmf: { pneumonia: 0.5 },
            calibrated_csmf: { pneumonia: 0.5 },
            calibrated_ci_lower: { pneumonia: 0.3 },
            calibrated_ci_upper: { pneumonia: 0.7 },
          },
          interva: {
            uncalibrated_csmf: { pneumonia: 0.5 },
            calibrated_csmf: { pneumonia: 0.5 },
            calibrated_ci_lower: { pneumonia: 0.3 },
            calibrated_ci_upper: { pneumonia: 0.7 },
          },
        }
      : null,
    misclassification_matrix: {
      eava: { matrix: [[1]], champs_causes: ["pneumonia"], va_causes: ["pneumonia"] },
    },
    cause_display_names: { pneumonia: "Pneumonia" },
    cause_order: ["pneumonia"],
    files: filesMap,
  };
}

// ---------------------------------------------------------------------------
// Run all tests
// ---------------------------------------------------------------------------

async function runTests() {
  const { _internal: mgr, registerJobIpc: _r } = require(
    path.join(BUILD_DIR, "manager.js"),
  );
  const { readResult } = require(path.join(BUILD_DIR, "result-reader.js"));
  const { _resetUserDataCacheForTests } = require(path.join(BUILD_DIR, "paths.js"));

  // Shared tmpDir for CSV source files
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), "vacal-ensemble-test-"));

  // Write two real CSV files we can use as source
  const csvEava = path.join(tmpDir, "sample_eava.csv");
  const csvInsilico = path.join(tmpDir, "sample_insilicova.csv");
  const csvInterva = path.join(tmpDir, "sample_interva.csv");
  writeFileSync(csvEava, SAMPLE_CSV_CONTENT);
  writeFileSync(csvInsilico, SAMPLE_CSV_CONTENT);
  writeFileSync(csvInterva, SAMPLE_CSV_CONTENT);

  // Use a unique tmpDir per test for VACAL_USER_DATA
  function makeUserDataDir() {
    const dir = mkdtempSync(path.join(os.tmpdir(), "vacal-jobs-"));
    process.env.VACAL_USER_DATA = dir;
    _resetUserDataCacheForTests();
    return dir;
  }

  // ------------------------------------------------------------------
  // Test 1: Single CSV regression (Phase 2 path unchanged)
  // ------------------------------------------------------------------
  try {
    const userDataDir = makeUserDataDir();
    const jobJson = makeSingleJobJson(csvEava);

    const { jobId, jobDir } = await mgr.createJob(jobJson, csvEava, null);

    // input.csv must exist
    assert(existsSync(path.join(jobDir, "input.csv")), "input.csv must exist in single mode");

    // No input_<algo>.csv files
    const inputAlgoFiles = readdirSync(jobDir).filter((f) => /^input_/.test(f));
    assert.equal(inputAlgoFiles.length, 0, "No input_<algo>.csv in single mode");

    // job.json parses correctly — csv_path is a string, algorithm is a scalar
    const jobJsonOnDisk = JSON.parse(
      require("node:fs").readFileSync(path.join(jobDir, "job.json"), "utf8"),
    );
    assert.equal(typeof jobJsonOnDisk.input.csv_path, "string", "single mode: csv_path must be string");
    assert.equal(jobJsonOnDisk.params.algorithm, "eava", "single mode: algorithm must be scalar");

    rmSync(userDataDir, { recursive: true, force: true });
    pass("Test 1 (regression - single CSV): Phase 2 createJob path preserved");
  } catch (e) {
    fail("Test 1 (regression - single CSV)", e);
  }

  // ------------------------------------------------------------------
  // Test 2: Ensemble 2-algorithm
  // ------------------------------------------------------------------
  try {
    const userDataDir = makeUserDataDir();
    const csvSourcePaths = { eava: csvEava, insilicova: csvInsilico };
    const jobJson = makeEnsembleJobJson(csvSourcePaths);

    const { jobId, jobDir } = await mgr.createJob(jobJson, csvSourcePaths, null);

    // input_eava.csv AND input_insilicova.csv must exist
    assert(existsSync(path.join(jobDir, "input_eava.csv")), "input_eava.csv must exist");
    assert(existsSync(path.join(jobDir, "input_insilicova.csv")), "input_insilicova.csv must exist");

    // input.csv must NOT exist
    assert(!existsSync(path.join(jobDir, "input.csv")), "input.csv must NOT exist in ensemble mode");

    // job.json: params.algorithm is array ["eava","insilicova"]; input.csv_path is record
    const jobJsonOnDisk = JSON.parse(
      require("node:fs").readFileSync(path.join(jobDir, "job.json"), "utf8"),
    );
    assert.deepEqual(
      jobJsonOnDisk.params.algorithm,
      ["eava", "insilicova"],
      "ensemble 2: algorithm must be sorted array",
    );
    assert.equal(typeof jobJsonOnDisk.input.csv_path, "object", "ensemble 2: csv_path must be object");
    assert.equal(typeof jobJsonOnDisk.input.csv_path.eava, "string");
    assert.equal(typeof jobJsonOnDisk.input.csv_path.insilicova, "string");
    assert(jobJsonOnDisk.input.csv_path.eava.endsWith("input_eava.csv"), "in-job eava path");
    assert(jobJsonOnDisk.input.csv_path.insilicova.endsWith("input_insilicova.csv"), "in-job insilicova path");

    rmSync(userDataDir, { recursive: true, force: true });
    pass("Test 2 (ensemble 2-algorithm): 2 per-algo CSVs copied, correct jobJson");
  } catch (e) {
    fail("Test 2 (ensemble 2-algorithm)", e);
  }

  // ------------------------------------------------------------------
  // Test 3: Ensemble 3-algorithm
  // ------------------------------------------------------------------
  try {
    const userDataDir = makeUserDataDir();
    const csvSourcePaths = { eava: csvEava, insilicova: csvInsilico, interva: csvInterva };
    const jobJson = makeEnsembleJobJson(csvSourcePaths);

    const { jobId, jobDir } = await mgr.createJob(jobJson, csvSourcePaths, null);

    assert(existsSync(path.join(jobDir, "input_eava.csv")), "input_eava.csv must exist");
    assert(existsSync(path.join(jobDir, "input_insilicova.csv")), "input_insilicova.csv must exist");
    assert(existsSync(path.join(jobDir, "input_interva.csv")), "input_interva.csv must exist");
    assert(!existsSync(path.join(jobDir, "input.csv")), "input.csv must NOT exist");

    const jobJsonOnDisk = JSON.parse(
      require("node:fs").readFileSync(path.join(jobDir, "job.json"), "utf8"),
    );
    assert.deepEqual(
      jobJsonOnDisk.params.algorithm,
      ["eava", "insilicova", "interva"],
      "ensemble 3: algorithm must be sorted array of all three",
    );
    assert.equal(Object.keys(jobJsonOnDisk.input.csv_path).sort().join(","), "eava,insilicova,interva");

    rmSync(userDataDir, { recursive: true, force: true });
    pass("Test 3 (ensemble 3-algorithm): all 3 per-algo CSVs copied, correct jobJson");
  } catch (e) {
    fail("Test 3 (ensemble 3-algorithm)", e);
  }

  // ------------------------------------------------------------------
  // Test 4: 50 MB cap per file (ensemble mode)
  // ------------------------------------------------------------------
  try {
    const userDataDir = makeUserDataDir();

    // Create a file slightly larger than 50 MB
    const bigFile = path.join(tmpDir, "big.csv");
    // Allocate ~51 MB
    const bigContent = Buffer.alloc(51 * 1024 * 1024, "x");
    require("node:fs").writeFileSync(bigFile, bigContent);

    const csvSourcePaths = { eava: csvEava, insilicova: bigFile };
    const jobJson = makeEnsembleJobJson(csvSourcePaths);

    let threw = null;
    try {
      await mgr.createJob(jobJson, csvSourcePaths, null);
    } catch (e) {
      threw = e;
    }

    assert(threw !== null, "createJob must reject oversized file");
    assert(threw instanceof Error, "must throw Error");
    assert(
      threw.message.includes("File exceeds the 50 MB preflight limit."),
      `error message must contain frozen wording, got: ${threw.message}`,
    );

    // Assert that no job directory was created: the 50 MB stat loop runs
    // before ensureJobDir() so no ghost dirs should exist after rejection.
    const jobsDir = path.join(userDataDir, "jobs");
    if (existsSync(jobsDir)) {
      assert.equal(
        readdirSync(jobsDir).length,
        0,
        "No job dir should exist after 50 MB rejection",
      );
    }

    rmSync(userDataDir, { recursive: true, force: true });
    pass("Test 4 (50 MB cap per file): rejected with frozen wording");
  } catch (e) {
    fail("Test 4 (50 MB cap per file)", e);
  }

  // ------------------------------------------------------------------
  // Test 5: Unknown algorithm key
  // ------------------------------------------------------------------
  try {
    const userDataDir = makeUserDataDir();
    const csvSourcePaths = { foo: csvEava };
    const jobJson = {
      input: { csv_path: csvSourcePaths, id_column: "ID", cause_column: "cause" },
      params: { algorithm: ["eava"], age_group: "neonate", country: "Mozambique", missmat_type: "prior", nMCMC: 100, nBurn: 50, nThin: 1 },
      output_dir: "",
    };

    let threw = null;
    try {
      await mgr.createJob(jobJson, csvSourcePaths, null);
    } catch (e) {
      threw = e;
    }

    assert(threw !== null, "createJob must reject unknown algorithm key");
    assert(threw instanceof Error);
    assert(
      threw.message.includes("Unknown algorithm key in csvSourcePaths."),
      `error must say "Unknown algorithm key in csvSourcePaths.", got: ${threw.message}`,
    );

    rmSync(userDataDir, { recursive: true, force: true });
    pass("Test 5 (unknown algorithm key): rejected with frozen wording");
  } catch (e) {
    fail("Test 5 (unknown algorithm key)", e);
  }

  // ------------------------------------------------------------------
  // Test 6: result-reader files enumeration — ensemble (8 entries)
  // ------------------------------------------------------------------
  try {
    const syntheticJobDir = mkdtempSync(path.join(os.tmpdir(), "vacal-reader-ensemble-"));

    const filesMap = {
      summary: "calibration_summary.csv",
      plot: "calibration_plot.pdf",
      misclass_eava: "misclass_matrix_eava.csv",
      misclass_insilicova: "misclass_matrix_insilicova.csv",
      misclass_interva: "misclass_matrix_interva.csv",
    };
    const resultJson = makeResultJson(filesMap, true);

    // Write result.json and stub out each file so stat() doesn't return 0
    writeFileSync(
      path.join(syntheticJobDir, "result.json"),
      JSON.stringify(resultJson, null, 2),
    );
    // Create empty placeholder files so stat() succeeds
    for (const name of Object.values(filesMap)) {
      writeFileSync(path.join(syntheticJobDir, name), "");
    }
    writeFileSync(path.join(syntheticJobDir, "log.ndjson"), "");
    writeFileSync(path.join(syntheticJobDir, "job.json"), "{}");

    const readRes = await readResult(syntheticJobDir);
    assert(readRes.ok, `readResult must succeed, got error: ${readRes.ok ? "" : readRes.error}`);
    assert.equal(readRes.files.length, 8, `expected 8 files in ensemble, got ${readRes.files.length}`);

    const basenames = readRes.files.map((f) => path.basename(f.path));
    assert.equal(basenames[0], "result.json", "index 0 = result.json");
    assert.equal(basenames[1], "calibration_summary.csv", "index 1 = calibration_summary.csv");
    assert.equal(basenames[2], "misclass_matrix_eava.csv", "index 2 = misclass_matrix_eava.csv (sorted)");
    assert.equal(basenames[3], "misclass_matrix_insilicova.csv", "index 3 = misclass_matrix_insilicova.csv");
    assert.equal(basenames[4], "misclass_matrix_interva.csv", "index 4 = misclass_matrix_interva.csv");
    assert.equal(basenames[5], "calibration_plot.pdf", "index 5 = calibration_plot.pdf");
    assert.equal(basenames[6], "log.ndjson", "index 6 = log.ndjson");
    assert.equal(basenames[7], "job.json", "index 7 = job.json");

    rmSync(syntheticJobDir, { recursive: true, force: true });
    pass("Test 6 (result-reader ensemble enumeration): 8 files in canonical order");
  } catch (e) {
    fail("Test 6 (result-reader ensemble enumeration)", e);
  }

  // ------------------------------------------------------------------
  // Test 7: result-reader files enumeration — single (6 entries, Phase 2 regression)
  // ------------------------------------------------------------------
  try {
    const syntheticJobDir = mkdtempSync(path.join(os.tmpdir(), "vacal-reader-single-"));

    const filesMap = {
      summary: "calibration_summary.csv",
      plot: "calibration_plot.pdf",
      misclass_eava: "misclass_matrix.csv",  // single-mode: one file, named without algo suffix
    };
    const resultJson = makeResultJson(filesMap, false);

    writeFileSync(
      path.join(syntheticJobDir, "result.json"),
      JSON.stringify(resultJson, null, 2),
    );
    writeFileSync(path.join(syntheticJobDir, "calibration_summary.csv"), "");
    writeFileSync(path.join(syntheticJobDir, "calibration_plot.pdf"), "");
    writeFileSync(path.join(syntheticJobDir, "misclass_matrix.csv"), "");
    writeFileSync(path.join(syntheticJobDir, "log.ndjson"), "");
    writeFileSync(path.join(syntheticJobDir, "job.json"), "{}");

    const readRes = await readResult(syntheticJobDir);
    assert(readRes.ok, `readResult must succeed, got error: ${readRes.ok ? "" : readRes.error}`);
    assert.equal(readRes.files.length, 6, `expected 6 files in single mode, got ${readRes.files.length}`);

    const basenames = readRes.files.map((f) => path.basename(f.path));
    assert.equal(basenames[0], "result.json", "index 0 = result.json");
    assert.equal(basenames[1], "calibration_summary.csv", "index 1 = calibration_summary.csv");
    assert.equal(basenames[2], "misclass_matrix.csv", "index 2 = misclass_matrix.csv (single mode, no algo suffix)");
    assert.equal(basenames[3], "calibration_plot.pdf", "index 3 = calibration_plot.pdf");
    assert.equal(basenames[4], "log.ndjson", "index 4 = log.ndjson");
    assert.equal(basenames[5], "job.json", "index 5 = job.json");

    rmSync(syntheticJobDir, { recursive: true, force: true });
    pass("Test 7 (result-reader single enumeration): 6 files, Phase 2 canonical order");
  } catch (e) {
    fail("Test 7 (result-reader single enumeration)", e);
  }

  // Cleanup shared tmpDir
  rmSync(tmpDir, { recursive: true, force: true });

  // ------------------------------------------------------------------
  // Summary
  // ------------------------------------------------------------------
  console.log("");
  if (failed === 0) {
    console.log(`OK: ${passed}/${TOTAL} tests passed.`);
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
