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
 * Asserts against an inline copy of a Phase-1 EAVA neonate
 * result.json (no gitignored tmp/ dependency, so CI works) so the cause_order / display-name / CI
 * behavior is exercised on production-shaped data, not toy mocks.
 *
 * Cases:
 *   - buildCompareRows returns 6 rows (Phase 1 neonate has 6 broad
 *     causes).
 *   - First row's cause is "ipre" (cause_order starts with "ipre"),
 *     uncalibrated is 28.51 (0.2851 * 100), calibrated is 34.82
 *     (0.3482 * 100). label is "Intrapartum" (display name).
 *   - First row's ciLow/ciHigh match calibrated_ci_lower /
 *     calibrated_ci_upper for "ipre" (* 100); ci is the Recharts
 *     offset pair [calibrated - ciLow, ciHigh - calibrated].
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

  // Inline copy of a Phase-1 EAVA neonate result.json (aggregate output only).
  const FIXTURE = {
    "n_records": 1190,
    "algorithm": [
      "eava"
    ],
    "age_group": "neonate",
    "country": "Mozambique",
    "ensemble": false,
    "uncalibrated_csmf": {
      "congenital_malformation": 0.0468,
      "pneumonia": 0.1787,
      "sepsis_meningitis_inf": 0.284,
      "ipre": 0.2851,
      "other": 0.0309,
      "prematurity": 0.1745
    },
    "calibrated_csmf": {
      "congenital_malformation": 0.0233,
      "pneumonia": 0.059,
      "sepsis_meningitis_inf": 0.4363,
      "ipre": 0.3482,
      "other": 0.0309,
      "prematurity": 0.1022
    },
    "calibrated_ci_lower": {
      "congenital_malformation": 0.0018,
      "pneumonia": 0.0024,
      "sepsis_meningitis_inf": 0.3178,
      "ipre": 0.2011,
      "other": 0.0309,
      "prematurity": 0.0207
    },
    "calibrated_ci_upper": {
      "congenital_malformation": 0.058,
      "pneumonia": 0.1553,
      "sepsis_meningitis_inf": 0.5916,
      "ipre": 0.4723,
      "other": 0.0309,
      "prematurity": 0.1782
    },
    "per_algorithm": null,
    "misclassification_matrix": {
      "eava": {
        "matrix": [
          [
            0.417,
            0.1835,
            0.0844,
            0.1508,
            0.0385,
            0.1258
          ],
          [
            0.0357,
            0.3636,
            0.2323,
            0.1991,
            0.0309,
            0.1384
          ],
          [
            0.0426,
            0.3019,
            0.2361,
            0.2,
            0.0222,
            0.1972
          ],
          [
            0.1252,
            0.3253,
            0.1246,
            0.2628,
            0.0123,
            0.1498
          ],
          [
            0.0677,
            0.221,
            0.2345,
            0.1805,
            0.0919,
            0.2044
          ],
          [
            0.0271,
            0.1248,
            0.0575,
            0.1671,
            0.0114,
            0.6122
          ]
        ],
        "champs_causes": [
          "congenital_malformation",
          "pneumonia",
          "sepsis_meningitis_inf",
          "ipre",
          "other",
          "prematurity"
        ],
        "va_causes": [
          "congenital_malformation",
          "pneumonia",
          "sepsis_meningitis_inf",
          "ipre",
          "other",
          "prematurity"
        ]
      }
    },
    "cause_display_names": {
      "congenital_malformation": "Malformation",
      "pneumonia": "Pneumonia",
      "sepsis_meningitis_inf": "Sepsis",
      "ipre": "Intrapartum",
      "other": "Other",
      "prematurity": "Preterm"
    },
    "cause_order": [
      "ipre",
      "congenital_malformation",
      "prematurity",
      "pneumonia",
      "sepsis_meningitis_inf",
      "other"
    ],
    "files": {
      "summary": "calibration_summary.csv",
      "plot": "calibration_plot.pdf",
      "misclass_eava": "misclass_matrix.csv"
    }
  };
  const result = FIXTURE;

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
  assert.ok(Math.abs(rows[0].ci[0] - 14.71) < 1e-9, "ci[0] = calibrated - ciLow");
  assert.ok(Math.abs(rows[0].ci[1] - 12.41) < 1e-9, "ci[1] = ciHigh - calibrated");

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
