#!/usr/bin/env node
/**
 * Unit tests for `src/renderer/src/lib/results-transform.ts` (Phase 2
 * plan 02-06).
 *
 * Compiles the transform module with `tsc` into a scratch
 * `tests/renderer/_build/results/` directory and requires the emitted
 * CommonJS module. Mirrors the harness used by
 * `tests/renderer/test-new-job-schema.mjs` (02-04) and
 * `tests/renderer/test-progress-helpers.mjs` (02-05).
 *
 * Asserts against the real Phase-1 fixture at
 * `tmp/eava-out/result.json` so the cause_order / display-name / CI
 * behavior is exercised on production-shaped data, not toy mocks.
 *
 * Cases:
 *   - buildCompareRows returns 6 rows (Phase 1 neonate has 6 broad
 *     causes).
 *   - First row's cause is "ipre" (cause_order starts with "ipre"),
 *     uncalibrated is 28.51 (0.2851 * 100), calibrated is 34.82
 *     (0.3482 * 100). label is "Intrapartum" (display name).
 *   - First row's ci tuple matches the calibrated_ci_lower /
 *     calibrated_ci_upper entries for "ipre", both * 100.
 *   - buildMatrixRows(result, "eava") returns 6 headers + 6 rows;
 *     row[0].cells[0] is 0.417 and headers + row labels are display
 *     names ("Malformation", "Pneumonia", ...).
 *   - buildMatrixRows throws for an unknown algorithm.
 *   - formatPct(0.184) === "18.4%".
 *   - formatPctFromPercent(18.4) === "18.4%".
 *   - formatCi(0.142, 0.227) === "14.2 – 22.7%" (en-dash, U+2013).
 *   - formatCiFromPercent(14.2, 22.7) === "14.2 – 22.7%".
 *
 * Run: node tests/renderer/test-results-transform.mjs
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

const TEST_OUT = path.join(__dirname, "_build", "results");
const TEST_SRC = path.join(__dirname, "_build", "results-src");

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

  // Minimal type stub for the contracts module — all types referenced
  // by results-transform.ts (including Phase 4 ensemble additions).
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

function runTests() {
  const mod = require(path.join(TEST_OUT, "results-transform.js"));
  const {
    buildCompareRows,
    buildMatrixRows,
    formatPct,
    formatPctFromPercent,
    formatCi,
    formatCiFromPercent,
    EN_DASH,
  } = mod;

  // Load the real fixture.
  const fixturePath = path.join(repoRoot, "tmp", "eava-out", "result.json");
  const result = JSON.parse(readFileSync(fixturePath, "utf8"));

  // -- Case 1: buildCompareRows returns 6 rows.
  const rows = buildCompareRows(result);
  assert.equal(rows.length, 6, "expected 6 compare rows for neonate fixture");

  // -- Case 2: First row is "ipre" because cause_order starts with "ipre".
  assert.equal(rows[0].cause, "ipre");
  assert.equal(rows[0].label, "Intrapartum");
  // 0.2851 * 100 = 28.51 (JS multiplies cleanly here).
  assert.equal(rows[0].uncalibrated, 28.51, "uncalibrated for ipre = 28.51");
  // 0.3482 * 100 = 34.82.
  assert.equal(rows[0].calibrated, 34.82, "calibrated for ipre = 34.82");

  // -- Case 3: ci tuple matches the fixture's lower/upper for "ipre".
  // 0.2011 * 100 = 20.11; 0.4723 * 100 = 47.23.
  assert.equal(rows[0].ciLow, 20.11);
  assert.equal(rows[0].ciHigh, 47.23);
  assert.ok(Array.isArray(rows[0].ci));
  assert.equal(rows[0].ci.length, 2);
  assert.equal(rows[0].ci[0], 20.11);
  assert.equal(rows[0].ci[1], 47.23);

  // -- Case 4: cause_order respected. Fixture order:
  //   ["ipre", "congenital_malformation", "prematurity", "pneumonia",
  //    "sepsis_meningitis_inf", "other"]
  assert.deepEqual(
    rows.map((r) => r.cause),
    [
      "ipre",
      "congenital_malformation",
      "prematurity",
      "pneumonia",
      "sepsis_meningitis_inf",
      "other",
    ],
  );

  // -- Case 5: All labels are display names from cause_display_names.
  assert.equal(rows[1].label, "Malformation");
  assert.equal(rows[2].label, "Preterm");
  assert.equal(rows[3].label, "Pneumonia");
  assert.equal(rows[4].label, "Sepsis");
  assert.equal(rows[5].label, "Other");

  // -- Case 6: buildMatrixRows for "eava" returns 6 headers + 6 rows.
  const mv = buildMatrixRows(result, "eava");
  assert.equal(mv.headers.length, 6);
  assert.equal(mv.rows.length, 6);

  // Headers come from va_causes via cause_display_names. First va_cause
  // is "congenital_malformation" → "Malformation".
  assert.equal(mv.headers[0], "Malformation");
  assert.equal(mv.headers[1], "Pneumonia");
  assert.equal(mv.headers[2], "Sepsis");
  assert.equal(mv.headers[3], "Intrapartum");
  assert.equal(mv.headers[4], "Other");
  assert.equal(mv.headers[5], "Preterm");

  // First row's first cell is 0.417 (per the fixture).
  assert.equal(mv.rows[0].rowLabel, "Malformation");
  assert.equal(mv.rows[0].cells[0], 0.417);
  // Last cell of last row is the bottom-right value: 0.6122.
  assert.equal(mv.rows[5].rowLabel, "Preterm");
  assert.equal(mv.rows[5].cells[5], 0.6122);

  // -- Case 7: buildMatrixRows throws for an unknown algorithm.
  assert.throws(
    () => buildMatrixRows(result, "interva"),
    /No misclassification matrix for algorithm "interva"/,
  );

  // -- Case 8: formatPct (input is raw 0..1 CSMF).
  assert.equal(formatPct(0.184), "18.4%");
  assert.equal(formatPct(0), "0.0%");
  assert.equal(formatPct(1), "100.0%");

  // -- Case 9: formatPctFromPercent (input is already-scaled).
  assert.equal(formatPctFromPercent(18.4), "18.4%");
  assert.equal(formatPctFromPercent(28.51), "28.5%");

  // -- Case 10: formatCi with en-dash.
  assert.equal(formatCi(0.142, 0.227), `14.2 ${EN_DASH} 22.7%`);
  assert.equal(formatCi(0.142, 0.227), "14.2 – 22.7%");
  // Sanity-check the literal — verify we never sneak a hyphen-minus.
  assert.ok(
    !formatCi(0.142, 0.227).includes("-"),
    "formatCi must use en-dash, never hyphen-minus",
  );

  // -- Case 11: formatCiFromPercent (already-scaled inputs).
  assert.equal(formatCiFromPercent(14.2, 22.7), `14.2 ${EN_DASH} 22.7%`);

  // -- Case 12: EN_DASH constant is U+2013.
  assert.equal(EN_DASH, "–");
}

try {
  compileSource();
  runTests();
  console.log("PASS test-results-transform");
  process.exit(0);
} catch (e) {
  console.error("FAIL test-results-transform:", e && e.stack ? e.stack : e);
  process.exit(1);
}
