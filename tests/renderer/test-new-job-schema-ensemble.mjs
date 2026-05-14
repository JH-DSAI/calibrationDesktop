#!/usr/bin/env node
/**
 * Unit tests for the Phase 4 ensemble branch of
 * src/renderer/src/forms/new-job-schema.ts (plan 04-04).
 *
 * Mirrors tests/renderer/test-new-job-schema.mjs's compile + require pattern.
 * Compiles the schema with tsc into tests/renderer/_build/schema-ensemble/
 * (separate output dir to avoid stepping on the Phase 2 test's _build/schema/).
 *
 * Tests:
 *   1  Phase 2 single regression: valid single-mode state returns valid:true, scalar algorithm.
 *   2  Phase 2 invalid nBurn regression: nBurn=5000,nMCMC=5000 -> verbatim §5 message.
 *   3  Ensemble valid 2-algo: mode=ensemble, 2 algos, both CSVs present -> valid:true.
 *   4  Ensemble valid 3-algo: all three algorithms -> jobJson.params.algorithm is array[3].
 *   5  Ensemble alphabetical sort: non-alphabetical selection order -> sorted jobJson.
 *   6  < 2 algorithms: errors.algorithms = §8.2 verbatim.
 *   7  Missing CSV for one algo: errors.csvPaths = §8.2 verbatim.
 *   8  Ensemble + per-zone row errors: csvRowErrorsByAlgo non-empty -> invalid.
 *   9  Ensemble + shared field fail: nBurn >= nMCMC -> errors.nBurn verbatim.
 *  10  ensembleDefaultAlgorithms helper: all three documented cases.
 *  11  Single-mode csvSourcePaths shape: returned as string, not Record.
 *  12  Ensemble csv_path keys aligned with algorithm vector.
 *
 * Run: node tests/renderer/test-new-job-schema-ensemble.mjs
 */
import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

// The source root is the directory 2 levels above this test file
// (tests/renderer -> tests -> root). This handles both the main repo and git
// worktrees where this file lives in the worktree's tests/renderer/ directory.
const sourceRoot = path.resolve(__dirname, "..", "..");

// Locate node_modules by searching up from sourceRoot (handles git worktrees
// where node_modules lives in the main repo, not the worktree).
function findNodeModulesRoot(startDir) {
  let dir = startDir;
  while (true) {
    if (existsSync(path.join(dir, "node_modules", ".bin", "tsc"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error("Could not find directory with node_modules");
    dir = parent;
  }
}
const repoRoot = findNodeModulesRoot(sourceRoot);

const TEST_OUT = path.join(__dirname, "_build", "schema-ensemble");
const TEST_SRC = path.join(__dirname, "_build", "schema-ensemble-src");

let passed = 0;
let failed = 0;

function pass(name) {
  console.log(`[PASS] ${name}`);
  passed++;
}

function fail(name, reason) {
  console.error(`[FAIL] ${name}: ${reason}`);
  failed++;
}

function check(name, fn) {
  try {
    fn();
    pass(name);
  } catch (e) {
    fail(name, e && e.message ? e.message : String(e));
  }
}

function compileSource() {
  rmSync(TEST_OUT, { recursive: true, force: true });
  rmSync(TEST_SRC, { recursive: true, force: true });
  mkdirSync(TEST_OUT, { recursive: true });
  mkdirSync(TEST_SRC, { recursive: true });

  // Copy new-job-schema.ts and rewrite the @shared/contracts import.
  // Use sourceRoot (the directory containing this test's repo root) so we
  // read from the worktree's source even when node_modules are in the parent.
  const schemaSrc = readFileSync(
    path.join(sourceRoot, "src", "renderer", "src", "forms", "new-job-schema.ts"),
    "utf8",
  );
  const rewritten = schemaSrc.replace(
    /from\s+["']@shared\/contracts["']/g,
    'from "./contracts"',
  );
  writeFileSync(path.join(TEST_SRC, "new-job-schema.ts"), rewritten);

  // Widened contracts stub — includes Phase 4 ensemble shapes (D-12).
  writeFileSync(
    path.join(TEST_SRC, "contracts.ts"),
    `export type Algorithm = "eava" | "insilicova" | "interva";
export type AgeGroup = "neonate" | "child";
export type Country =
  | "Bangladesh"
  | "Ethiopia"
  | "Kenya"
  | "Mali"
  | "Mozambique"
  | "Sierra Leone"
  | "South Africa"
  | "other";
export type MissmatType = "prior" | "fixed";

export interface JobInput {
  csv_path: string | Partial<Record<Algorithm, string>>;
  id_column: string;
  cause_column: string;
}
export interface JobParams {
  algorithm: Algorithm | Algorithm[];
  age_group: AgeGroup;
  country: Country;
  missmat_type: MissmatType;
  nMCMC: number;
  nBurn: number;
  nThin: number;
}
export interface JobJson {
  input: JobInput;
  params: JobParams;
  output_dir: string;
}
`,
  );

  const tscBin = path.join(repoRoot, "node_modules", ".bin", "tsc");
  const tsc = spawnSync(
    tscBin,
    [
      "--target", "ES2022",
      "--module", "CommonJS",
      "--moduleResolution", "node",
      "--strict",
      "--esModuleInterop",
      "--skipLibCheck",
      "--outDir", TEST_OUT,
      path.join(TEST_SRC, "new-job-schema.ts"),
    ],
    { stdio: "inherit" },
  );
  if (tsc.status !== 0) {
    console.error("tsc compile failed");
    process.exit(1);
  }
  if (!existsSync(path.join(TEST_OUT, "new-job-schema.js"))) {
    console.error("expected new-job-schema.js not emitted");
    process.exit(1);
  }
}

function buildSingleOkState(mod) {
  return {
    ...mod.DEFAULT_FORM_STATE,
    mode: "single",
    algorithm: "eava",
    age_group: "neonate",
    country: "Mozambique",
    missmat_type: "prior",
    nMCMC: 5000,
    nBurn: 2000,
    nThin: 1,
    csvFilePath: "/abs/path/eava.csv",
    csvFilename: "eava.csv",
    csvRowErrors: [],
  };
}

function buildEnsembleOkState(mod, algorithms, csvPaths) {
  return {
    ...mod.DEFAULT_FORM_STATE,
    mode: "ensemble",
    algorithms,
    csvPaths,
    csvFilenames: Object.fromEntries(
      algorithms.map((a) => [a, `${a}.csv`]),
    ),
    csvRowErrorsByAlgo: {},
    age_group: "neonate",
    country: "Mozambique",
    missmat_type: "prior",
    nMCMC: 5000,
    nBurn: 2000,
    nThin: 1,
  };
}

function runTests() {
  const mod = require(path.join(TEST_OUT, "new-job-schema.js"));
  const { DEFAULT_FORM_STATE, validateForm, ensembleDefaultAlgorithms } = mod;

  // -------------------------------------------------------------------------
  // Test 1: Phase 2 single regression — valid single-mode state.
  // -------------------------------------------------------------------------
  check("Test 1 (Phase 2 single regression): valid state returns valid:true, scalar algorithm", () => {
    const state = buildSingleOkState(mod);
    const res = validateForm(state);
    assert.equal(res.valid, true, "single valid state must return valid:true");
    assert.ok(res.jobJson, "jobJson must be present");
    assert.equal(
      res.jobJson.params.algorithm,
      "eava",
      "single mode algorithm must be a scalar string",
    );
  });

  // -------------------------------------------------------------------------
  // Test 2: Phase 2 invalid nBurn regression.
  // -------------------------------------------------------------------------
  check("Test 2 (Phase 2 invalid nBurn regression): nBurn=5000,nMCMC=5000 -> §5 verbatim", () => {
    const state = {
      ...buildSingleOkState(mod),
      nMCMC: 5000,
      nBurn: 5000,
    };
    const res = validateForm(state);
    assert.equal(res.valid, false);
    assert.equal(
      res.errors.nBurn,
      "Burn-in must be smaller than total MCMC iterations.",
      "nBurn error must be verbatim §5",
    );
  });

  // -------------------------------------------------------------------------
  // Test 3: Ensemble valid 2-algo.
  // -------------------------------------------------------------------------
  check("Test 3 (ensemble valid 2-algo): 2 algos + both CSVs -> valid:true, array algorithm", () => {
    const algos = ["eava", "insilicova"];
    const csvPaths = { eava: "/abs/eava.csv", insilicova: "/abs/insilicova.csv" };
    const state = buildEnsembleOkState(mod, algos, csvPaths);
    const res = validateForm(state);
    assert.equal(res.valid, true, "2-algo ensemble must be valid");
    assert.ok(res.jobJson, "jobJson must be present");
    assert.deepStrictEqual(
      res.jobJson.params.algorithm,
      ["eava", "insilicova"],
      "algorithm must be a sorted array",
    );
    assert.ok(
      typeof res.jobJson.input.csv_path === "object" &&
        res.jobJson.input.csv_path !== null,
      "csv_path must be a Record",
    );
    assert.ok(
      typeof res.csvSourcePaths === "object" && res.csvSourcePaths !== null,
      "csvSourcePaths must be a Record in ensemble mode",
    );
  });

  // -------------------------------------------------------------------------
  // Test 4: Ensemble valid 3-algo.
  // -------------------------------------------------------------------------
  check("Test 4 (ensemble valid 3-algo): 3 algos -> jobJson.params.algorithm is array[3]", () => {
    const algos = ["eava", "insilicova", "interva"];
    const csvPaths = {
      eava: "/abs/eava.csv",
      insilicova: "/abs/insilicova.csv",
      interva: "/abs/interva.csv",
    };
    const state = buildEnsembleOkState(mod, algos, csvPaths);
    const res = validateForm(state);
    assert.equal(res.valid, true);
    assert.deepStrictEqual(
      res.jobJson.params.algorithm,
      ["eava", "insilicova", "interva"],
    );
  });

  // -------------------------------------------------------------------------
  // Test 5: Ensemble alphabetical sort.
  // -------------------------------------------------------------------------
  check("Test 5 (ensemble alphabetical sort): non-alphabetical input -> sorted jobJson", () => {
    const algos = ["interva", "eava", "insilicova"]; // intentionally non-sorted
    const csvPaths = {
      eava: "/abs/eava.csv",
      insilicova: "/abs/insilicova.csv",
      interva: "/abs/interva.csv",
    };
    const state = buildEnsembleOkState(mod, algos, csvPaths);
    const res = validateForm(state);
    assert.equal(res.valid, true);
    assert.deepStrictEqual(
      res.jobJson.params.algorithm,
      ["eava", "insilicova", "interva"],
      "algorithm array must be sorted alphabetically regardless of input order",
    );
  });

  // -------------------------------------------------------------------------
  // Test 6: < 2 algorithms.
  // -------------------------------------------------------------------------
  check("Test 6 (< 2 algorithms): errors.algorithms = §8.2 verbatim", () => {
    const state = buildEnsembleOkState(
      mod,
      ["eava"],
      { eava: "/abs/eava.csv" },
    );
    const res = validateForm(state);
    assert.equal(res.valid, false);
    assert.equal(
      res.errors.algorithms,
      "Ensemble calibration requires at least two algorithms.",
      "must be verbatim DESIGN.md §8.2",
    );
  });

  // -------------------------------------------------------------------------
  // Test 7: Missing CSV for one algo.
  // -------------------------------------------------------------------------
  check("Test 7 (missing CSV for one algo): errors.csvPaths = §8.2 verbatim", () => {
    const state = buildEnsembleOkState(
      mod,
      ["eava", "insilicova"],
      { eava: "/abs/eava.csv" }, // insilicova missing
    );
    const res = validateForm(state);
    assert.equal(res.valid, false);
    assert.equal(
      res.errors.csvPaths,
      "Ensemble mode requires one file per algorithm.",
      "must be verbatim DESIGN.md §8.2",
    );
  });

  // -------------------------------------------------------------------------
  // Test 8: Ensemble + per-zone row errors.
  // -------------------------------------------------------------------------
  check("Test 8 (ensemble + per-zone row errors): csvRowErrorsByAlgo non-empty -> invalid", () => {
    const state = {
      ...buildEnsembleOkState(
        mod,
        ["eava", "insilicova"],
        { eava: "/abs/eava.csv", insilicova: "/abs/insilicova.csv" },
      ),
      csvRowErrorsByAlgo: { eava: ["Row 5 has an empty ID."] },
    };
    const res = validateForm(state);
    assert.equal(res.valid, false);
    assert.ok(
      res.errors.csvRowErrorsByAlgo,
      "csvRowErrorsByAlgo error must be set when per-zone errors exist",
    );
  });

  // -------------------------------------------------------------------------
  // Test 9: Ensemble + shared field fail (nBurn >= nMCMC).
  // -------------------------------------------------------------------------
  check("Test 9 (ensemble + shared field fail): nBurn >= nMCMC -> errors.nBurn verbatim", () => {
    const state = {
      ...buildEnsembleOkState(
        mod,
        ["eava", "insilicova"],
        { eava: "/abs/eava.csv", insilicova: "/abs/insilicova.csv" },
      ),
      nMCMC: 5000,
      nBurn: 5000, // equal — must fail
    };
    const res = validateForm(state);
    assert.equal(res.valid, false);
    assert.equal(
      res.errors.nBurn,
      "Burn-in must be smaller than total MCMC iterations.",
      "must be verbatim §5",
    );
  });

  // -------------------------------------------------------------------------
  // Test 10: ensembleDefaultAlgorithms helper.
  // -------------------------------------------------------------------------
  check("Test 10 (ensembleDefaultAlgorithms helper): all three documented cases", () => {
    const intervaResult = ensembleDefaultAlgorithms("interva");
    assert.deepStrictEqual(
      intervaResult,
      ["eava", "interva"],
      "interva -> [eava, interva]",
    );
    const nullResult = ensembleDefaultAlgorithms(null);
    assert.deepStrictEqual(
      nullResult,
      ["eava", "insilicova"],
      "null -> [eava, insilicova]",
    );
    const eavaResult = ensembleDefaultAlgorithms("eava");
    assert.deepStrictEqual(
      eavaResult,
      ["eava", "insilicova"],
      "eava -> [eava, insilicova]",
    );
  });

  // -------------------------------------------------------------------------
  // Test 11: Single-mode csvSourcePaths shape is a string.
  // -------------------------------------------------------------------------
  check("Test 11 (single-mode csvSourcePaths shape): csvSourcePaths is a string", () => {
    const state = buildSingleOkState(mod);
    const res = validateForm(state);
    assert.equal(res.valid, true);
    assert.equal(
      typeof res.csvSourcePaths,
      "string",
      "single mode csvSourcePaths must be a scalar string",
    );
    assert.equal(
      res.csvSourcePaths,
      "/abs/path/eava.csv",
      "csvSourcePaths must equal the csvFilePath",
    );
  });

  // -------------------------------------------------------------------------
  // Test 12: Ensemble csv_path keys aligned with algorithm vector.
  // -------------------------------------------------------------------------
  check("Test 12 (ensemble csv_path keys aligned with algorithm vector)", () => {
    const algos = ["interva", "eava", "insilicova"]; // non-sorted input
    const csvPaths = {
      eava: "/abs/eava.csv",
      insilicova: "/abs/insilicova.csv",
      interva: "/abs/interva.csv",
    };
    const state = buildEnsembleOkState(mod, algos, csvPaths);
    const res = validateForm(state);
    assert.equal(res.valid, true);
    const csvPathKeys = Object.keys(res.jobJson.input.csv_path).sort();
    const algoVector = [...res.jobJson.params.algorithm].sort();
    assert.deepStrictEqual(
      csvPathKeys,
      algoVector,
      "csv_path keys must align 1:1 with the sorted algorithm vector",
    );
  });
}

try {
  compileSource();
  runTests();
  if (failed > 0) {
    console.error(`\nFAILED: ${failed} test(s) failed.`);
    process.exit(1);
  }
  console.log(`\nOK: ${passed}/12 tests passed.`);
  process.exit(0);
} catch (e) {
  console.error("Unexpected error:", e && e.stack ? e.stack : e);
  process.exit(1);
}
