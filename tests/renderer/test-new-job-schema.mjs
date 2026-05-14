#!/usr/bin/env node
/**
 * Unit test for src/renderer/src/forms/new-job-schema.ts (Phase 2 plan 02-04).
 *
 * Compiles the schema with tsc into tests/renderer/_build/ then requires the
 * emitted CommonJS module. Aligned with the existing tests/main/*.mjs harness
 * pattern from plan 02-03 (electron-vite rolls renderer/main into single
 * bundles, so per-module imports use a separate tsc compile).
 *
 * Cases:
 *   - DEFAULT_FORM_STATE.mode === "single"                              (B-4)
 *   - validateForm(DEFAULT_FORM_STATE).valid === false                  (sanity)
 *   - errors.algorithm verbatim = "Please select InterVA, InSilicoVA, or EAVA."
 *   - errors.nBurn   verbatim = "Burn-in must be smaller than total MCMC iterations."
 *   - errors.nThin   verbatim = "Thinning interval must be at least 1."
 *   - Fully-populated valid state → valid && !("mode" in jobJson)       (B-4)
 *   - mode === "ensemble" + algorithms=[] → ensemble error (Phase 4: Ensemble is now valid)
 *
 * Run: node tests/renderer/test-new-job-schema.mjs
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

const TEST_OUT = path.join(__dirname, "_build", "schema");
const TEST_SRC = path.join(__dirname, "_build", "schema-src");

function compileSource() {
  rmSync(TEST_OUT, { recursive: true, force: true });
  rmSync(TEST_SRC, { recursive: true, force: true });
  mkdirSync(TEST_OUT, { recursive: true });
  mkdirSync(TEST_SRC, { recursive: true });

  // Copy new-job-schema.ts and rewrite the @shared/contracts import so tsc
  // can resolve it without a tsconfig paths plugin.
  const schemaSrc = readFileSync(
    path.join(repoRoot, "src", "renderer", "src", "forms", "new-job-schema.ts"),
    "utf8",
  );
  const rewritten = schemaSrc.replace(
    /from\s+["']@shared\/contracts["']/g,
    'from "./contracts"',
  );
  writeFileSync(path.join(TEST_SRC, "new-job-schema.ts"), rewritten);

  // Minimal type stub for the contracts module — only the types referenced
  // by new-job-schema.ts.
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

function runTests() {
  const mod = require(path.join(TEST_OUT, "new-job-schema.js"));
  const { DEFAULT_FORM_STATE, validateForm } = mod;

  // -- Case 1: DEFAULT_FORM_STATE.mode === "single" (B-4 default).
  assert.equal(DEFAULT_FORM_STATE.mode, "single", "default mode must be 'single'");

  // -- Case 2: DEFAULT_FORM_STATE.nMCMC/nBurn/nThin match DESIGN.md §3.4.1.
  assert.equal(DEFAULT_FORM_STATE.nMCMC, 5000);
  assert.equal(DEFAULT_FORM_STATE.nBurn, 2000);
  assert.equal(DEFAULT_FORM_STATE.nThin, 1);

  // -- Case 3: Default state fails validation (algorithm/age/country/missmat/csv all null).
  const defaultRes = validateForm(DEFAULT_FORM_STATE);
  assert.equal(defaultRes.valid, false, "DEFAULT_FORM_STATE must be invalid");
  assert.equal(
    defaultRes.errors.algorithm,
    "Please select InterVA, InSilicoVA, or EAVA.",
    "algorithm error must be verbatim §5",
  );
  assert.equal(defaultRes.jobJson, undefined);

  // -- Case 4: nBurn >= nMCMC → verbatim §5 message.
  const burnState = {
    ...DEFAULT_FORM_STATE,
    algorithm: "eava",
    age_group: "neonate",
    country: "Mozambique",
    missmat_type: "prior",
    nMCMC: 2000,
    nBurn: 2000, // equal — must fail (nBurn >= nMCMC)
    nThin: 1,
    csvFilePath: "/tmp/x.csv",
    csvFilename: "x.csv",
  };
  const burnRes = validateForm(burnState);
  assert.equal(burnRes.valid, false);
  assert.equal(
    burnRes.errors.nBurn,
    "Burn-in must be smaller than total MCMC iterations.",
    "nBurn error must be verbatim §5",
  );

  // -- Case 5: nThin < 1 → verbatim §5 message.
  const thinState = {
    ...DEFAULT_FORM_STATE,
    algorithm: "eava",
    age_group: "neonate",
    country: "Mozambique",
    missmat_type: "prior",
    nMCMC: 5000,
    nBurn: 2000,
    nThin: 0,
    csvFilePath: "/tmp/x.csv",
    csvFilename: "x.csv",
  };
  const thinRes = validateForm(thinState);
  assert.equal(thinRes.valid, false);
  assert.equal(
    thinRes.errors.nThin,
    "Thinning interval must be at least 1.",
    "nThin error must be verbatim §5",
  );

  // -- Case 6: Fully populated valid state → valid && no `mode` in jobJson.
  const okState = {
    ...DEFAULT_FORM_STATE,
    algorithm: "eava",
    age_group: "neonate",
    country: "Mozambique",
    missmat_type: "prior",
    nMCMC: 5000,
    nBurn: 2000,
    nThin: 1,
    csvFilePath: "/abs/path/input.csv",
    csvFilename: "input.csv",
    csvRowErrors: [],
  };
  const okRes = validateForm(okState);
  assert.equal(okRes.valid, true, "fully-populated state must be valid");
  assert.ok(okRes.jobJson, "jobJson must be returned when valid");
  assert.equal(okRes.jobJson.params.algorithm, "eava");
  assert.equal(okRes.jobJson.input.id_column, "ID");
  assert.equal(okRes.jobJson.input.cause_column, "cause");
  assert.equal(okRes.jobJson.input.csv_path, "/abs/path/input.csv");
  assert.equal(okRes.jobJson.output_dir, "");
  // B-4: `mode` is FormState-only and must NOT leak into the JobJson.
  assert.ok(
    !("mode" in okRes.jobJson),
    "jobJson must not include a `mode` key (Phase 1 D-03 contract)",
  );

  // -- Case 7: mode = "ensemble" with no algorithms → ensemble branch error
  // (Phase 4: Ensemble is now a valid mode; the error is about missing algorithms,
  // not an "unavailable" guard. DEFAULT_FORM_STATE.algorithms is [] so this
  // triggers the < 2 algorithms error from DESIGN.md §8.2).
  const ensembleRes = validateForm({ ...okState, mode: "ensemble" });
  assert.equal(ensembleRes.valid, false);
  assert.equal(
    ensembleRes.errors.algorithms,
    "Ensemble calibration requires at least two algorithms.",
    "ensemble with 0 algorithms must fire §8.2 verbatim",
  );

  // -- Case 8: csvRowErrors non-empty → invalid even if everything else ok.
  const rowErrState = {
    ...okState,
    csvRowErrors: ["Row 47 has an empty ID.", "Row 102 has an empty ID."],
  };
  const rowErrRes = validateForm(rowErrState);
  assert.equal(rowErrRes.valid, false);
  assert.ok(rowErrRes.errors.csvRowErrors);
}

try {
  compileSource();
  runTests();
  console.log("PASS test-new-job-schema");
  process.exit(0);
} catch (e) {
  console.error("FAIL test-new-job-schema:", e && e.stack ? e.stack : e);
  process.exit(1);
}
