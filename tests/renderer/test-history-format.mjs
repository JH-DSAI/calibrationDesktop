#!/usr/bin/env node
/**
 * Unit tests for `src/renderer/src/lib/history-format.ts` (Phase 5 plan 02).
 *
 * Compiles the formatter module with `tsc` into a scratch
 * `tests/renderer/_build/history/` directory and requires the emitted
 * CommonJS module. Mirrors the harness used by test-results-transform.mjs.
 *
 * Tests:
 *   1. formatRelativeTime(now - 60_000)       → "1 minute ago" / "a minute ago"
 *   2. formatRelativeTime(now - 7_200_000)    → "2 hours ago"
 *   3. formatAbsoluteTime("2026-05-13T14:22:01.000Z") → matches /^May 1[0-9], 2026[, ][\s\S]*\d/
 *   4. formatAlgorithms(["eava","insilicova"]) → "EAVA, InSilicoVA"
 *   5. formatAlgorithms(["interva"])           → "InterVA"
 *   6. formatAlgorithms(["interva","eava","insilicova"]) → "EAVA, InSilicoVA, InterVA"
 *   7. formatAge("neonate") → "Neonate"; formatAge("child") → "Child"
 *   8. formatSizeMB(12_345_678) → "12.3 MB"; formatSizeMB(400_000) → "0.4 MB"; formatSizeMB(0) → "0.0 MB"
 *   9. formatMode("single") → "Single"; formatMode("ensemble") → "Ensemble"
 *
 * Run: node tests/renderer/test-history-format.mjs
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

const TEST_OUT = path.join(__dirname, "_build", "history");
const TEST_SRC = path.join(__dirname, "_build", "history-src");

function compileSource() {
  rmSync(TEST_OUT, { recursive: true, force: true });
  rmSync(TEST_SRC, { recursive: true, force: true });
  mkdirSync(TEST_OUT, { recursive: true });
  mkdirSync(TEST_SRC, { recursive: true });

  // Copy history-format.ts and rewrite the @shared/contracts import so tsc
  // can resolve it without a tsconfig paths plugin.
  const src = readFileSync(
    path.join(repoRoot, "src", "renderer", "src", "lib", "history-format.ts"),
    "utf8",
  );
  const rewritten = src.replace(
    /from\s+["']@shared\/contracts["']/g,
    'from "./contracts"',
  );
  writeFileSync(path.join(TEST_SRC, "history-format.ts"), rewritten);

  // Minimal contracts stub — only types referenced by history-format.ts.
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
      path.join(TEST_SRC, "history-format.ts"),
      path.join(TEST_SRC, "contracts.ts"),
    ],
    { stdio: "inherit" },
  );
  if (tsc.status !== 0) {
    console.error("tsc compile failed");
    process.exit(1);
  }
  if (!existsSync(path.join(TEST_OUT, "history-format.js"))) {
    console.error("expected history-format.js not emitted");
    process.exit(1);
  }
}

function runTests() {
  const mod = require(path.join(TEST_OUT, "history-format.js"));
  const {
    formatRelativeTime,
    formatAbsoluteTime,
    formatAlgorithms,
    formatAge,
    formatMode,
    formatSizeMB,
  } = mod;

  let passed = 0;
  let failed = 0;
  const now = Date.now();

  function test(n, description, fn) {
    try {
      fn();
      console.log(`Test ${n} PASSED: ${description}`);
      passed++;
    } catch (err) {
      console.error(`Test ${n} FAILED: ${description}`);
      console.error("  " + err.message);
      failed++;
    }
  }

  // Test 1: 1 minute ago
  test(1, "formatRelativeTime(now - 60_000) returns 'X minute ago'", () => {
    const result = formatRelativeTime(now - 60_000, now);
    // Intl.RelativeTimeFormat with numeric:'auto' returns "a minute ago" or "1 minute ago"
    assert.ok(
      result === "a minute ago" || result === "1 minute ago",
      `Expected "a minute ago" or "1 minute ago", got "${result}"`,
    );
  });

  // Test 2: 2 hours ago
  test(2, "formatRelativeTime(now - 7_200_000) returns '2 hours ago'", () => {
    const result = formatRelativeTime(now - 7_200_000, now);
    assert.strictEqual(result, "2 hours ago");
  });

  // Test 3: formatAbsoluteTime for a known date
  test(3, 'formatAbsoluteTime("2026-05-13T14:22:01.000Z") matches date regex', () => {
    const result = formatAbsoluteTime("2026-05-13T14:22:01.000Z");
    // The exact output depends on local timezone; assert on the date portion
    assert.ok(
      /^May 1[0-9], 2026/.test(result),
      `Expected date starting with "May 1X, 2026", got "${result}"`,
    );
    // Should contain some digit for the hour
    assert.ok(/\d/.test(result), `Expected a digit in the time portion, got "${result}"`);
  });

  // Test 4: formatAlgorithms with 2 algorithms
  test(4, 'formatAlgorithms(["eava","insilicova"]) → "EAVA, InSilicoVA"', () => {
    const result = formatAlgorithms(["eava", "insilicova"]);
    assert.strictEqual(result, "EAVA, InSilicoVA");
  });

  // Test 5: formatAlgorithms with 1 algorithm
  test(5, 'formatAlgorithms(["interva"]) → "InterVA"', () => {
    const result = formatAlgorithms(["interva"]);
    assert.strictEqual(result, "InterVA");
  });

  // Test 6: formatAlgorithms with 3 algorithms in non-sorted order
  test(6, 'formatAlgorithms(["interva","eava","insilicova"]) → "EAVA, InSilicoVA, InterVA"', () => {
    const result = formatAlgorithms(["interva", "eava", "insilicova"]);
    assert.strictEqual(result, "EAVA, InSilicoVA, InterVA");
  });

  // Test 7: formatAge
  test(7, 'formatAge("neonate") → "Neonate"; formatAge("child") → "Child"', () => {
    assert.strictEqual(formatAge("neonate"), "Neonate");
    assert.strictEqual(formatAge("child"), "Child");
  });

  // Test 8: formatSizeMB
  test(8, "formatSizeMB(12_345_678) → 12.3 MB; formatSizeMB(400_000) → 0.4 MB; formatSizeMB(0) → 0.0 MB", () => {
    assert.strictEqual(formatSizeMB(12_345_678), "12.3 MB");
    assert.strictEqual(formatSizeMB(400_000), "0.4 MB");
    assert.strictEqual(formatSizeMB(0), "0.0 MB");
  });

  // Test 9: formatMode
  test(9, 'formatMode("single") → "Single"; formatMode("ensemble") → "Ensemble"', () => {
    assert.strictEqual(formatMode("single"), "Single");
    assert.strictEqual(formatMode("ensemble"), "Ensemble");
  });

  console.log(`\n${passed + failed} tests run: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  } else {
    console.log(`${passed}/${passed + failed} tests passed`);
  }
}

compileSource();
runTests();
