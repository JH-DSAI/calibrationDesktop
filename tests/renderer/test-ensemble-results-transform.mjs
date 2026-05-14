#!/usr/bin/env node
/**
 * Unit tests for `buildPerAlgoCompareRows` in
 * `src/renderer/src/lib/results-transform.ts` (Phase 4 plan 04-05).
 *
 * Mirrors the harness used by `test-results-transform.mjs` (02-06):
 *   - Compiles results-transform.ts + a minimal contracts stub with `tsc`.
 *   - Requires the emitted CommonJS module via createRequire.
 *   - Asserts against a hand-built synthetic 3-algorithm ensemble ResultJson.
 *
 * Tests:
 *   1. Phase 2 regression smoke: buildCompareRows on a single-mode result.
 *   2. buildPerAlgoCompareRows for "eava" sources from per_algorithm.eava.
 *   3. buildPerAlgoCompareRows for "insilicova" differs from eava (keyed correctly).
 *   4. cause_order is respected; extra keys appended at end.
 *   5. Guard: single-mode result throws "ensemble === true".
 *   6. Guard: missing per_algorithm algo throws with "interva" + "per_algorithm".
 *
 * Run: node tests/renderer/test-ensemble-results-transform.mjs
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
const repoRoot = path.resolve(__dirname, "..", "..");
const require = createRequire(import.meta.url);

const TEST_OUT = path.join(__dirname, "_build", "ensemble-results");
const TEST_SRC = path.join(__dirname, "_build", "ensemble-results-src");

function compileSource() {
  rmSync(TEST_OUT, { recursive: true, force: true });
  rmSync(TEST_SRC, { recursive: true, force: true });
  mkdirSync(TEST_OUT, { recursive: true });
  mkdirSync(TEST_SRC, { recursive: true });

  // Copy results-transform.ts and rewrite the @shared/contracts import so
  // tsc can resolve it without a tsconfig paths plugin.
  const transformSrc = readFileSync(
    path.join(
      repoRoot,
      "src",
      "renderer",
      "src",
      "lib",
      "results-transform.ts",
    ),
    "utf8",
  );
  const rewritten = transformSrc.replace(
    /from\s+["']@shared\/contracts["']/g,
    'from "./contracts"',
  );
  writeFileSync(path.join(TEST_SRC, "results-transform.ts"), rewritten);

  // Full contracts stub — includes Phase 4 ensemble types (EnsemblePerAlgoEntry,
  // per_algorithm) and the Algorithm type needed by buildPerAlgoCompareRows.
  writeFileSync(
    path.join(TEST_SRC, "contracts.ts"),
    `export type Algorithm = "eava" | "insilicova" | "interva";
export type AgeGroup = "neonate" | "child";
export interface MisclassMatrixEntry {
  matrix: number[][];
  champs_causes: string[];
  va_causes: string[];
}
export interface EnsemblePerAlgoEntry {
  uncalibrated_csmf:   Record<string, number>;
  calibrated_csmf:     Record<string, number>;
  calibrated_ci_lower: Record<string, number>;
  calibrated_ci_upper: Record<string, number>;
}
export interface ResultJson {
  n_records: number;
  algorithm: string[];
  age_group: AgeGroup;
  country: string;
  ensemble: boolean;
  uncalibrated_csmf: Record<string, number>;
  calibrated_csmf: Record<string, number>;
  calibrated_ci_lower: Record<string, number>;
  calibrated_ci_upper: Record<string, number>;
  per_algorithm: null | Record<Algorithm, EnsemblePerAlgoEntry>;
  misclassification_matrix: Record<string, MisclassMatrixEntry>;
  cause_display_names: Record<string, string>;
  cause_order: string[];
  files: Record<string, string>;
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
      "--noUncheckedIndexedAccess",
      "--esModuleInterop",
      "--skipLibCheck",
      "--outDir", TEST_OUT,
      path.join(TEST_SRC, "results-transform.ts"),
    ],
    { stdio: "inherit" },
  );
  if (tsc.status !== 0) {
    console.error("tsc compile failed");
    process.exit(1);
  }
  if (!existsSync(path.join(TEST_OUT, "results-transform.js"))) {
    console.error("expected results-transform.js not emitted");
    process.exit(1);
  }
}

/**
 * Build a synthetic single-mode ResultJson for the guard test.
 * Has ensemble=false + no per_algorithm.
 */
function makeSingleResult() {
  return {
    n_records: 500,
    algorithm: ["eava"],
    age_group: "neonate",
    country: "Mozambique",
    ensemble: false,
    uncalibrated_csmf: { a: 0.40, b: 0.35, c: 0.25 },
    calibrated_csmf:   { a: 0.45, b: 0.30, c: 0.25 },
    calibrated_ci_lower: { a: 0.35, b: 0.22, c: 0.18 },
    calibrated_ci_upper: { a: 0.55, b: 0.38, c: 0.32 },
    per_algorithm: null,
    misclassification_matrix: {},
    cause_display_names: { a: "Cause A", b: "Cause B", c: "Cause C" },
    cause_order: ["a", "b", "c"],
    files: {},
  };
}

/**
 * Build a synthetic 3-algorithm ensemble ResultJson.
 *
 * cause_order = ["a", "b", "c"]; per_algorithm has 3 entries.
 * eava and insilicova use different numeric values so Test 3 can verify
 * that buildPerAlgoCompareRows is keyed correctly by algo.
 */
function makeEnsembleResult() {
  const overall_uncalib = { a: 0.3500, b: 0.3500, c: 0.3000 };
  const overall_calib   = { a: 0.4000, b: 0.3200, c: 0.2800 };
  const overall_ci_lo   = { a: 0.3000, b: 0.2400, c: 0.2000 };
  const overall_ci_hi   = { a: 0.5000, b: 0.4000, c: 0.3600 };

  return {
    n_records: 1190,
    algorithm: ["eava", "insilicova", "interva"],
    age_group: "neonate",
    country: "Mozambique",
    ensemble: true,
    uncalibrated_csmf: overall_uncalib,
    calibrated_csmf:   overall_calib,
    calibrated_ci_lower: overall_ci_lo,
    calibrated_ci_upper: overall_ci_hi,
    per_algorithm: {
      eava: {
        uncalibrated_csmf:   { a: 0.2851, b: 0.3800, c: 0.3349 },
        calibrated_csmf:     { a: 0.3482, b: 0.3500, c: 0.3018 },
        calibrated_ci_lower: { a: 0.2011, b: 0.2600, c: 0.2200 },
        calibrated_ci_upper: { a: 0.4723, b: 0.4400, c: 0.3900 },
      },
      insilicova: {
        uncalibrated_csmf:   { a: 0.1500, b: 0.5000, c: 0.3500 },
        calibrated_csmf:     { a: 0.2000, b: 0.4500, c: 0.3500 },
        calibrated_ci_lower: { a: 0.1200, b: 0.3500, c: 0.2600 },
        calibrated_ci_upper: { a: 0.2800, b: 0.5500, c: 0.4400 },
      },
      interva: {
        uncalibrated_csmf:   { a: 0.5000, b: 0.2500, c: 0.2500 },
        calibrated_csmf:     { a: 0.5500, b: 0.2300, c: 0.2200 },
        calibrated_ci_lower: { a: 0.4500, b: 0.1800, c: 0.1700 },
        calibrated_ci_upper: { a: 0.6500, b: 0.2800, c: 0.2700 },
      },
    },
    misclassification_matrix: {},
    cause_display_names: { a: "Cause A", b: "Cause B", c: "Cause C" },
    cause_order: ["a", "b", "c"],
    files: {},
  };
}

let passed = 0;
const TOTAL = 6;

function pass(name) {
  passed++;
  console.log(`[PASS] ${name}`);
}

function fail(name, err) {
  console.error(`[FAIL] ${name}:`, err && err.message ? err.message : err);
  process.exit(1);
}

function runTests() {
  const mod = require(path.join(TEST_OUT, "results-transform.js"));
  const { buildCompareRows, buildPerAlgoCompareRows } = mod;

  const singleResult = makeSingleResult();
  const ensembleResult = makeEnsembleResult();

  // ---- Test 1: Phase 2 regression smoke — buildCompareRows on single result ----
  try {
    const rows = buildCompareRows(singleResult);
    assert.equal(rows.length, 3, "single-mode buildCompareRows returns 3 rows");
    // cause_order: a, b, c
    assert.equal(rows[0].cause, "a");
    // 0.45 * 100 = 45
    assert.equal(rows[0].calibrated, 45, "calibrated for 'a' = 45");
    // 0.40 * 100 = 40
    assert.equal(rows[0].uncalibrated, 40, "uncalibrated for 'a' = 40");
    pass("Test 1: buildCompareRows regression (single-mode, cause_order, values)");
  } catch (e) {
    fail("Test 1", e);
  }

  // ---- Test 2: buildPerAlgoCompareRows for "eava" ----
  try {
    const rows = buildPerAlgoCompareRows(ensembleResult, "eava");
    assert.equal(rows.length, 3, "ensemble eava returns 3 rows");
    // First cause is "a" per cause_order
    assert.equal(rows[0].cause, "a");
    assert.equal(rows[0].label, "Cause A");
    // 0.2851 * 100 = 28.51
    assert.equal(rows[0].uncalibrated, 28.51, "eava uncalibrated for 'a' = 28.51");
    // 0.3482 * 100 = 34.82
    assert.equal(rows[0].calibrated, 34.82, "eava calibrated for 'a' = 34.82");
    pass("Test 2: buildPerAlgoCompareRows(eava) sources from per_algorithm.eava");
  } catch (e) {
    fail("Test 2", e);
  }

  // ---- Test 3: buildPerAlgoCompareRows for "insilicova" differs from eava ----
  try {
    const eavaRows = buildPerAlgoCompareRows(ensembleResult, "eava");
    const insiRows = buildPerAlgoCompareRows(ensembleResult, "insilicova");
    assert.equal(insiRows.length, 3, "ensemble insilicova returns 3 rows");
    // insilicova 'a' calibrated = 0.2000 * 100 = 20; eava = 34.82
    assert.equal(insiRows[0].calibrated, 20, "insilicova calibrated for 'a' = 20");
    assert.notEqual(
      insiRows[0].calibrated,
      eavaRows[0].calibrated,
      "insilicova and eava return different calibrated values (keyed correctly)",
    );
    pass("Test 3: buildPerAlgoCompareRows(insilicova) differs from eava");
  } catch (e) {
    fail("Test 3", e);
  }

  // ---- Test 4: cause_order respected; extra keys from calibrated_csmf appended ----
  try {
    // Build an ensemble result where calibrated_csmf has an extra key "d"
    // not in cause_order — it should be appended at end.
    const extraResult = {
      ...ensembleResult,
      per_algorithm: {
        ...ensembleResult.per_algorithm,
        eava: {
          uncalibrated_csmf:   { a: 0.20, b: 0.30, c: 0.25, d: 0.25 },
          calibrated_csmf:     { a: 0.25, b: 0.35, c: 0.20, d: 0.20 },
          calibrated_ci_lower: { a: 0.15, b: 0.25, c: 0.15, d: 0.10 },
          calibrated_ci_upper: { a: 0.35, b: 0.45, c: 0.25, d: 0.30 },
        },
      },
    };
    const rows = buildPerAlgoCompareRows(extraResult, "eava");
    assert.equal(rows.length, 4, "4 rows when extra key 'd' not in cause_order");
    assert.deepEqual(
      rows.map((r) => r.cause),
      ["a", "b", "c", "d"],
      "cause_order first, extra keys appended",
    );
    pass("Test 4: cause_order respected; extra calibrated_csmf keys appended");
  } catch (e) {
    fail("Test 4", e);
  }

  // ---- Test 5: Guard — single-mode result throws "ensemble === true" ----
  try {
    assert.throws(
      () => buildPerAlgoCompareRows(singleResult, "eava"),
      (err) => {
        assert.ok(
          err instanceof Error && err.message.includes("ensemble === true"),
          `expected error with 'ensemble === true', got: ${String(err)}`,
        );
        return true;
      },
    );
    pass("Test 5: Guard throws when result.ensemble !== true");
  } catch (e) {
    fail("Test 5", e);
  }

  // ---- Test 6: Guard — missing per_algorithm algo throws with algo name + "per_algorithm" ----
  try {
    // Remove interva from per_algorithm to simulate missing entry.
    const missingInterva = {
      ...ensembleResult,
      per_algorithm: {
        eava: ensembleResult.per_algorithm.eava,
        insilicova: ensembleResult.per_algorithm.insilicova,
        // interva deliberately omitted
      },
    };
    assert.throws(
      () => buildPerAlgoCompareRows(missingInterva, "interva"),
      (err) => {
        assert.ok(
          err instanceof Error &&
            err.message.includes("interva") &&
            err.message.includes("per_algorithm"),
          `expected error mentioning 'interva' and 'per_algorithm', got: ${String(err)}`,
        );
        return true;
      },
    );
    pass("Test 6: Guard throws for missing per_algorithm entry with algo name + 'per_algorithm'");
  } catch (e) {
    fail("Test 6", e);
  }
}

try {
  compileSource();
  runTests();
  console.log(`OK: ${TOTAL}/${TOTAL} tests passed.`);
  process.exit(0);
} catch (e) {
  console.error(
    "FAIL test-ensemble-results-transform:",
    e && e.stack ? e.stack : e,
  );
  process.exit(1);
}
