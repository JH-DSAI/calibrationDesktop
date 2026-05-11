#!/usr/bin/env node
/**
 * Unit tests for the Progress-view pure helpers (Phase 2 plan 02-05):
 *
 *   - src/renderer/src/lib/phase-mapping.ts
 *   - src/renderer/src/lib/mcmc-parse.ts
 *   - src/renderer/src/lib/elapsed.ts  (formatElapsed only — useElapsedSince
 *     is a React hook and is covered by manual smoke, not Node tests.)
 *
 * Compiles each `.ts` module with `tsc` into a scratch `_build/progress/`
 * directory and requires the emitted CommonJS modules. Mirrors the
 * `tests/renderer/test-new-job-schema.mjs` harness already used in 02-04.
 *
 * Cases:
 *   - computeStepStates([]) → all 6 steps pending; stan label = "STAN COMPILE".
 *   - After a single progress event with phase "data-prep" → step 0 active,
 *     others pending.
 *   - After events traversing data-prep → cause-mapping → stan-load →
 *     vacalibration → post-processing → done → all complete. The "stan"
 *     step's label, when traversed via stan-load, is "STAN LOAD" while it
 *     was active. (W-7 dynamic-label assertion.)
 *   - After a data-prep event followed by an error event → data-prep failed,
 *     others pending.
 *   - parseMcmcProgress with regex-only event (message="Sampling: 2500 / 5000")
 *     → { iter: 2500, total: 5000 }.
 *   - parseMcmcProgress with structured fields (iter + total_iter present)
 *     → uses the structured fields.
 *   - parseMcmcProgress on a non-vacalibration progress event with no
 *     "Sampling:" message → null.
 *   - formatElapsed(0)         → "00:00".
 *   - formatElapsed(74_000)    → "01:14".
 *   - formatElapsed(3_661_000) → "61:01".
 *
 * Run: node tests/renderer/test-progress-helpers.mjs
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

const TEST_OUT = path.join(__dirname, "_build", "progress");
const TEST_SRC = path.join(__dirname, "_build", "progress-src");

function compileSources() {
  rmSync(TEST_OUT, { recursive: true, force: true });
  rmSync(TEST_SRC, { recursive: true, force: true });
  mkdirSync(TEST_OUT, { recursive: true });
  mkdirSync(TEST_SRC, { recursive: true });

  // Copy each source with the @shared/contracts import rewritten to a local
  // sibling import — same pattern as tests/renderer/test-new-job-schema.mjs.
  const rewrite = (src) =>
    src.replace(/from\s+["']@shared\/contracts["']/g, 'from "./contracts"');

  const phaseMappingSrc = readFileSync(
    path.join(repoRoot, "src", "renderer", "src", "lib", "phase-mapping.ts"),
    "utf8",
  );
  writeFileSync(
    path.join(TEST_SRC, "phase-mapping.ts"),
    rewrite(phaseMappingSrc),
  );

  const mcmcParseSrc = readFileSync(
    path.join(repoRoot, "src", "renderer", "src", "lib", "mcmc-parse.ts"),
    "utf8",
  );
  writeFileSync(path.join(TEST_SRC, "mcmc-parse.ts"), rewrite(mcmcParseSrc));

  // elapsed.ts imports from `react` for the hook. Drop the hook half via a
  // stripped-down test copy that exports only `formatElapsed`. (We don't
  // try to exercise useElapsedSince here — that's React-runtime territory.)
  const elapsedSrc = readFileSync(
    path.join(repoRoot, "src", "renderer", "src", "lib", "elapsed.ts"),
    "utf8",
  );
  // Strip the `import ... from "react"` and the React hook export. Keep
  // formatElapsed + pad2 only.
  const elapsedTestSrc = elapsedSrc
    .replace(/import\s*\{[^}]*\}\s*from\s*["']react["'];?\s*/g, "")
    .replace(/export\s+function\s+useElapsedSince[\s\S]*$/m, "");
  writeFileSync(path.join(TEST_SRC, "elapsed.ts"), elapsedTestSrc);

  // Minimal contracts stub — just the types referenced by the helpers.
  writeFileSync(
    path.join(TEST_SRC, "contracts.ts"),
    `export type NdjsonPhase =
  | "data-prep"
  | "csv-validation"
  | "cause-mapping"
  | "stan-compile"
  | "stan-load"
  | "vacalibration"
  | "post-processing"
  | "done";

export interface ProgressEvent {
  type: "progress";
  phase: NdjsonPhase;
  message: string;
  timestamp: string;
  iter?: number;
  total_iter?: number;
}

export interface DoneEvent {
  type: "done";
  phase: "done";
  message: string;
  timestamp: string;
}

export interface ErrorEvent {
  type: "error";
  phase?: NdjsonPhase;
  message: string;
  timestamp: string;
}

export type NdjsonEvent = ProgressEvent | DoneEvent | ErrorEvent;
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
      path.join(TEST_SRC, "phase-mapping.ts"),
      path.join(TEST_SRC, "mcmc-parse.ts"),
      path.join(TEST_SRC, "elapsed.ts"),
    ],
    { stdio: "inherit" },
  );
  if (tsc.status !== 0) {
    console.error("tsc compile failed");
    process.exit(1);
  }
  for (const f of ["phase-mapping.js", "mcmc-parse.js", "elapsed.js"]) {
    if (!existsSync(path.join(TEST_OUT, f))) {
      console.error("expected " + f + " not emitted");
      process.exit(1);
    }
  }
}

function ev(partial) {
  // Default timestamp is fine for these tests — none of the helpers parse it.
  return { timestamp: "2026-05-11T18:29:40Z", ...partial };
}

function runTests() {
  const pmap = require(path.join(TEST_OUT, "phase-mapping.js"));
  const mp = require(path.join(TEST_OUT, "mcmc-parse.js"));
  const el = require(path.join(TEST_OUT, "elapsed.js"));

  // ---------- computeStepStates ----------

  // Case 1: empty → all 6 steps pending; stan label = "STAN COMPILE".
  const empty = pmap.computeStepStates([]);
  assert.equal(empty.length, 6, "must produce exactly 6 steps");
  for (const s of empty) {
    assert.equal(s.state, "pending", `step ${s.id} should start as pending`);
  }
  const stanEmpty = empty.find((s) => s.id === "stan");
  assert.equal(
    stanEmpty.label,
    "STAN COMPILE",
    "stan step label defaults to STAN COMPILE before any stan event",
  );

  // Case 2: single data-prep progress event → step 0 active, others pending.
  const oneDP = pmap.computeStepStates([
    ev({ type: "progress", phase: "data-prep", message: "Reading CSV…" }),
  ]);
  assert.equal(oneDP[0].state, "active", "data-prep should be active");
  for (let i = 1; i < oneDP.length; i++) {
    assert.equal(
      oneDP[i].state,
      "pending",
      `step ${oneDP[i].id} should be pending after only a data-prep event`,
    );
  }

  // Case 3: traverse data-prep → cause-mapping → stan-load → vacalibration →
  // post-processing → done. All 6 steps complete. The stan label is
  // "STAN LOAD" (W-7 dynamic label).
  const traversal = [
    ev({ type: "progress", phase: "data-prep", message: "Loaded 1190" }),
    ev({ type: "progress", phase: "cause-mapping", message: "Mapping" }),
    ev({ type: "progress", phase: "stan-load", message: "Loading seqcalib.rds" }),
    ev({ type: "progress", phase: "vacalibration", message: "Sampling: 500 / 1000" }),
    ev({ type: "progress", phase: "post-processing", message: "Wrote result.json" }),
    ev({ type: "done", phase: "done", message: "Calibration complete" }),
  ];
  const traversed = pmap.computeStepStates(traversal);
  for (const s of traversed) {
    assert.equal(
      s.state,
      "complete",
      `step ${s.id} should be complete after a full traversal incl. done`,
    );
  }
  const stanTraversed = traversed.find((s) => s.id === "stan");
  assert.equal(
    stanTraversed.label,
    "STAN LOAD",
    "stan step label should be 'STAN LOAD' when the last stan-* event was stan-load (W-7)",
  );

  // Case 3b: intermediate state — at stan-load only (before MCMC), the stan
  // step is active and labeled STAN LOAD; later steps still pending.
  const atStan = pmap.computeStepStates([
    ev({ type: "progress", phase: "data-prep", message: "x" }),
    ev({ type: "progress", phase: "cause-mapping", message: "x" }),
    ev({ type: "progress", phase: "stan-load", message: "Loading bundled Stan model" }),
  ]);
  const stanActive = atStan.find((s) => s.id === "stan");
  assert.equal(stanActive.state, "active");
  assert.equal(
    stanActive.label,
    "STAN LOAD",
    "stan step label should flip to STAN LOAD as soon as stan-load event arrives (W-7)",
  );

  // Case 3c: at stan-compile only, label is STAN COMPILE.
  const atCompile = pmap.computeStepStates([
    ev({ type: "progress", phase: "data-prep", message: "x" }),
    ev({ type: "progress", phase: "cause-mapping", message: "x" }),
    ev({ type: "progress", phase: "stan-compile", message: "Compiling…" }),
  ]);
  const stanCompile = atCompile.find((s) => s.id === "stan");
  assert.equal(stanCompile.state, "active");
  assert.equal(
    stanCompile.label,
    "STAN COMPILE",
    "stan step label should be STAN COMPILE when active phase is stan-compile (W-7)",
  );

  // Case 4: data-prep then error → data-prep failed, others pending.
  const errored = pmap.computeStepStates([
    ev({ type: "progress", phase: "data-prep", message: "Reading CSV" }),
    ev({
      type: "error",
      phase: "data-prep",
      message: "CSV must contain an ID column.",
    }),
  ]);
  assert.equal(errored[0].state, "failed", "data-prep should be failed");
  for (let i = 1; i < errored.length; i++) {
    assert.equal(
      errored[i].state,
      "pending",
      `step ${errored[i].id} should stay pending after a data-prep failure`,
    );
  }

  // ---------- parseMcmcProgress ----------

  // Case 5: regex extraction from message.
  const regexResult = mp.parseMcmcProgress(
    ev({
      type: "progress",
      phase: "vacalibration",
      message: "Sampling: 2500 / 5000",
    }),
  );
  assert.deepEqual(
    { iter: regexResult.iter, total: regexResult.total },
    { iter: 2500, total: 5000 },
    "regex fallback must extract iter/total from 'Sampling: N / M'",
  );
  assert.equal(regexResult.pct, 0.5);

  // Case 6: structured fields take priority.
  const structuredResult = mp.parseMcmcProgress(
    ev({
      type: "progress",
      phase: "vacalibration",
      message: "(unstructured text)",
      iter: 1000,
      total_iter: 5000,
    }),
  );
  assert.deepEqual(
    { iter: structuredResult.iter, total: structuredResult.total },
    { iter: 1000, total: 5000 },
    "structured iter/total_iter fields must take priority over message regex",
  );
  assert.equal(structuredResult.pct, 0.2);

  // Case 7: non-MCMC event → null.
  const noMatch = mp.parseMcmcProgress(
    ev({ type: "progress", phase: "data-prep", message: "x" }),
  );
  assert.equal(noMatch, null, "non-Sampling: messages without structured fields → null");

  // Case 7b: done/error events → null.
  assert.equal(
    mp.parseMcmcProgress(
      ev({ type: "done", phase: "done", message: "Calibration complete" }),
    ),
    null,
  );
  assert.equal(
    mp.parseMcmcProgress(
      ev({ type: "error", phase: "vacalibration", message: "boom" }),
    ),
    null,
  );

  // ---------- formatElapsed ----------

  assert.equal(el.formatElapsed(0), "00:00");
  assert.equal(el.formatElapsed(74_000), "01:14");
  assert.equal(el.formatElapsed(3_661_000), "61:01");
  // Negative input clamps to "00:00".
  assert.equal(el.formatElapsed(-1), "00:00");
}

try {
  compileSources();
  runTests();
  console.log("PASS test-progress-helpers");
  process.exit(0);
} catch (e) {
  console.error("FAIL test-progress-helpers:", e && e.stack ? e.stack : e);
  process.exit(1);
}
