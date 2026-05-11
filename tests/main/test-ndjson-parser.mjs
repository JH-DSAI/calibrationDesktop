#!/usr/bin/env node
/**
 * Unit test for src/main/jobs/ndjson.ts (Phase 2 plan 02-03).
 *
 * Compiles the parser source with tsc into a tests-local `_build/ndjson/`
 * dir, requires the emitted CommonJS, then drives the parser through every
 * behavior case in the plan. Exits 0 on pass, 1 on fail.
 *
 * Run: node tests/main/test-ndjson-parser.mjs
 */
import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..", "..");
const require = createRequire(import.meta.url);

const TEST_OUT = path.join(__dirname, "_build", "ndjson");
const TEST_SRC = path.join(__dirname, "_build", "ndjson-src");

function compileSource() {
  rmSync(TEST_OUT, { recursive: true, force: true });
  rmSync(TEST_SRC, { recursive: true, force: true });
  mkdirSync(TEST_OUT, { recursive: true });
  mkdirSync(TEST_SRC, { recursive: true });

  // Copy the ndjson.ts source into the test-src tree, rewriting the
  // `@shared/contracts` import to a relative path so tsc can resolve it
  // without a tsconfig paths plugin.
  const ndjsonSrc = require("node:fs").readFileSync(
    path.join(repoRoot, "src", "main", "jobs", "ndjson.ts"),
    "utf8",
  );
  const rewritten = ndjsonSrc.replace(
    /from\s+["']@shared\/contracts["']/g,
    'from "./contracts"',
  );
  writeFileSync(path.join(TEST_SRC, "ndjson.ts"), rewritten);

  // Also drop a minimal type stub for the imported NdjsonEvent — we only
  // need the type, the actual runtime checks are inside ndjson.ts.
  writeFileSync(
    path.join(TEST_SRC, "contracts.ts"),
    `export type NdjsonEvent =
  | { type: "progress"; phase: string; message: string; timestamp: string; iter?: number; total_iter?: number }
  | { type: "done"; phase: "done"; message: string; timestamp: string }
  | { type: "error"; phase?: string; message: string; timestamp: string };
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
      path.join(TEST_SRC, "ndjson.ts"),
      path.join(TEST_SRC, "contracts.ts"),
    ],
    { stdio: "inherit" },
  );
  if (tsc.status !== 0) {
    console.error("tsc compile failed");
    process.exit(1);
  }
  if (!existsSync(path.join(TEST_OUT, "ndjson.js"))) {
    console.error("expected ndjson.js not emitted");
    process.exit(1);
  }
}

function runTests() {
  const { createNdjsonParser } = require(path.join(TEST_OUT, "ndjson.js"));

  // -- Case 1: feed a partial line, no newline → no events emitted.
  {
    const p = createNdjsonParser();
    const ev = p.feed("partial line without newl");
    assert.deepEqual(ev, [], "partial line should emit nothing");
    assert.equal(p.droppedCount(), 0);
  }

  // -- Case 2: feed completes the line across reads → one event emitted.
  {
    const p = createNdjsonParser();
    const line = '{"type":"progress","phase":"data-prep","message":"x","timestamp":"t"}';
    const first = p.feed(line.slice(0, 20));
    const second = p.feed(line.slice(20) + "\n");
    assert.deepEqual(first, []);
    assert.equal(second.length, 1);
    assert.equal(second[0].type, "progress");
    assert.equal(second[0].phase, "data-prep");
  }

  // -- Case 3: feed two complete lines in one chunk → two events.
  {
    const p = createNdjsonParser();
    const chunk =
      '{"type":"progress","phase":"data-prep","message":"a","timestamp":"t"}\n' +
      '{"type":"done","phase":"done","message":"x","timestamp":"t"}\n';
    const ev = p.feed(chunk);
    assert.equal(ev.length, 2);
    assert.equal(ev[0].type, "progress");
    assert.equal(ev[1].type, "done");
  }

  // -- Case 4: malformed JSON line → zero events, dropped counter ++.
  {
    const p = createNdjsonParser();
    const ev = p.feed("{bad json}\n");
    assert.deepEqual(ev, []);
    assert.equal(p.droppedCount(), 1);
  }

  // -- Case 5: valid JSON but no `type` field → zero events, dropped++.
  {
    const p = createNdjsonParser();
    const ev = p.feed("{}\n");
    assert.deepEqual(ev, []);
    assert.equal(p.droppedCount(), 1);
  }

  // -- Case 6: invalid `type` value → zero events, dropped++.
  {
    const p = createNdjsonParser();
    const ev = p.feed('{"type":"warn","phase":"x","message":"y","timestamp":"t"}\n');
    assert.deepEqual(ev, []);
    assert.equal(p.droppedCount(), 1);
  }

  // -- Case 7: oversize line without newline → buffer reset, dropped++.
  //    Use a small cap so the test is fast.
  {
    const p = createNdjsonParser({ maxLineBytes: 256 });
    const big = "x".repeat(2048);
    const ev = p.feed(big);
    assert.deepEqual(ev, []);
    assert(p.droppedCount() >= 1, "dropped counter should increment on overflow");
    // After overflow, a fresh valid line still parses.
    const ev2 = p.feed('{"type":"done","phase":"done","message":"ok","timestamp":"t"}\n');
    assert.equal(ev2.length, 1);
    assert.equal(ev2[0].type, "done");
  }

  // -- Case 8: Buffer input (not string) decodes via toString("utf8").
  {
    const p = createNdjsonParser();
    const line = '{"type":"progress","phase":"data-prep","message":"buf","timestamp":"t"}\n';
    const ev = p.feed(Buffer.from(line, "utf8"));
    assert.equal(ev.length, 1);
    assert.equal(ev[0].message, "buf");
  }

  // -- Case 9: end() drops trailing un-newlined bytes, increments dropped.
  {
    const p = createNdjsonParser();
    p.feed("trailing without newline");
    const trailing = p.end();
    assert.deepEqual(trailing, []);
    assert.equal(p.droppedCount(), 1);
  }

  // -- Case 10: realistic Phase 1 sequence (extracted from tmp/eava-out/log.ndjson).
  {
    const p = createNdjsonParser();
    const real =
      '{"type":"progress","phase":"data-prep","message":"Loaded 1190 records","timestamp":"t"}\n' +
      '{"type":"progress","phase":"vacalibration","message":"Sampling: 2500 / 3000","timestamp":"t"}\n' +
      '{"type":"done","phase":"done","message":"Calibration complete","timestamp":"t"}\n';
    const ev = p.feed(real);
    assert.equal(ev.length, 3);
    assert.equal(ev[2].type, "done");
  }

  // -- Case 11: CRLF line endings tolerated (Windows worker stdout — Phase 3 forward-compat).
  {
    const p = createNdjsonParser();
    const ev = p.feed('{"type":"done","phase":"done","message":"ok","timestamp":"t"}\r\n');
    assert.equal(ev.length, 1);
    assert.equal(ev[0].type, "done");
  }

  // -- Case 12: empty chunk does nothing.
  {
    const p = createNdjsonParser();
    const ev = p.feed("");
    assert.deepEqual(ev, []);
  }
}

try {
  compileSource();
  runTests();
  console.log("PASS test-ndjson-parser");
  process.exit(0);
} catch (e) {
  console.error("FAIL test-ndjson-parser:", e && e.stack ? e.stack : e);
  process.exit(1);
}
