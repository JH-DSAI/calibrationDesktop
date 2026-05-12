#!/usr/bin/env node
/**
 * Unit test for src/main/jobs/rscript.ts (Phase 2 plan 02-03).
 *
 * Compiles the resolver via tsc, then exercises:
 *   - VACAL_RSCRIPT pointing at an existing file → returned verbatim.
 *   - VACAL_RSCRIPT unset, /opt/homebrew/bin/Rscript OR /usr/local/bin/Rscript
 *     present → returned (we can only assert which on the test host if one of
 *     those exists; we tolerate the case where neither does and just confirm
 *     resolution works through the PATH fallback or throws the frozen error).
 *   - Nothing resolvable → throws Error with the FROZEN message.
 *
 * Run: node tests/main/test-rscript-resolver.mjs
 */
import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  rmSync,
  writeFileSync,
  chmodSync,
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

const TEST_OUT = path.join(__dirname, "_build", "rscript");
const TEST_SRC = path.join(__dirname, "_build", "rscript-src");

function compileSource() {
  rmSync(TEST_OUT, { recursive: true, force: true });
  rmSync(TEST_SRC, { recursive: true, force: true });
  mkdirSync(TEST_OUT, { recursive: true });
  mkdirSync(TEST_SRC, { recursive: true });

  const rscriptSrc = require("node:fs").readFileSync(
    path.join(repoRoot, "src", "main", "jobs", "rscript.ts"),
    "utf8",
  );
  writeFileSync(path.join(TEST_SRC, "rscript.ts"), rscriptSrc);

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
      "--types", "node",
      "--outDir", TEST_OUT,
      path.join(TEST_SRC, "rscript.ts"),
    ],
    { stdio: "inherit" },
  );
  if (tsc.status !== 0) {
    console.error("tsc compile failed");
    process.exit(1);
  }
  if (!existsSync(path.join(TEST_OUT, "rscript.js"))) {
    console.error("expected rscript.js not emitted");
    process.exit(1);
  }
}

function runTests() {
  const { resolveRscriptPath } = require(path.join(TEST_OUT, "rscript.js"));

  // -- Case 1: VACAL_RSCRIPT points at an existing stub → returned verbatim.
  {
    const tmp = mkdtempSync(path.join(os.tmpdir(), "vacal-rscript-"));
    const stub = path.join(tmp, "Rscript");
    writeFileSync(stub, "#!/bin/sh\necho fake\n", { mode: 0o755 });
    chmodSync(stub, 0o755);

    const result = resolveRscriptPath({ VACAL_RSCRIPT: stub, PATH: tmp });
    assert.equal(result, stub, "VACAL_RSCRIPT override should win");
    rmSync(tmp, { recursive: true, force: true });
  }

  // -- Case 2: VACAL_RSCRIPT unset, /opt/homebrew/bin/Rscript exists (real host).
  //    We can't reliably assert which one — we only check that resolution
  //    either succeeds OR throws the frozen message. Both are valid outcomes
  //    on different hosts. The test guarantees the function does not throw
  //    a different error.
  {
    try {
      const result = resolveRscriptPath({ PATH: "/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin" });
      // If it resolved, the result must be an existing file.
      assert(typeof result === "string" && result.length > 0);
      assert(existsSync(result), "resolved path must exist");
    } catch (e) {
      assert(e instanceof Error);
      assert.match(
        e.message,
        /Rscript not found\. Install R or set VACAL_RSCRIPT to your Rscript executable\./,
        "thrown error must be the frozen message",
      );
    }
  }

  // -- Case 3: Nothing resolvable (VACAL_RSCRIPT unset) → throws the frozen
  //    "Rscript not found" message.
  //    NOTE: WR-03 now makes VACAL_RSCRIPT-set-but-missing throw EARLY with
  //    a different message — see Case 4. This case verifies the terminal
  //    "nothing found anywhere" path with VACAL_RSCRIPT explicitly unset.
  {
    const emptyDir = mkdtempSync(path.join(os.tmpdir(), "vacal-empty-"));
    // Guard against the two hardcoded macOS Homebrew paths actually existing
    // on the test host. If they do, we can't force the "not found" branch
    // without mocking fs — so we soft-assert: if one of them exists, the
    // resolver legitimately returns it.
    const homebrewApple = "/opt/homebrew/bin/Rscript";
    const homebrewIntel = "/usr/local/bin/Rscript";
    const realHomebrewPresent = existsSync(homebrewApple) || existsSync(homebrewIntel);

    if (!realHomebrewPresent) {
      let threw = null;
      try {
        // VACAL_RSCRIPT UNSET — verify the terminal frozen "not found" message.
        resolveRscriptPath({
          PATH: emptyDir,
        });
      } catch (e) {
        threw = e;
      }
      assert(threw !== null, "should throw when nothing is resolvable");
      assert(threw instanceof Error);
      assert.equal(
        threw.message,
        "Rscript not found. Install R or set VACAL_RSCRIPT to your Rscript executable.",
      );
    } else {
      // Real Homebrew Rscript on this host — verify it returns one of them.
      const result = resolveRscriptPath({ PATH: emptyDir });
      assert(
        result === homebrewApple || result === homebrewIntel,
        `expected resolver to return a Homebrew Rscript path on this host, got: ${result}`,
      );
    }
    rmSync(emptyDir, { recursive: true, force: true });
  }

  // -- Case 4 (WR-03): VACAL_RSCRIPT set but points at a missing file →
  //    THROWS a clear English error instead of silently falling through.
  //    This is the "no silent fallbacks" CLAUDE.md constraint — an
  //    operator who exports VACAL_RSCRIPT expects it to be honoured.
  {
    const tmp = mkdtempSync(path.join(os.tmpdir(), "vacal-missing-"));
    const missing = path.join(tmp, "does-not-exist");

    let threw = null;
    try {
      resolveRscriptPath({ VACAL_RSCRIPT: missing, PATH: tmp });
    } catch (e) {
      threw = e;
    }
    assert(threw !== null, "WR-03: must throw when VACAL_RSCRIPT is set but missing");
    assert(threw instanceof Error);
    assert.match(
      threw.message,
      /VACAL_RSCRIPT is set to ".*" but the file does not exist\./,
      "thrown error must include the WR-03 frozen wording with the offending path",
    );
    // The error must include the user-supplied path so the operator can
    // identify the typo / stale export without guessing.
    assert(
      threw.message.includes(missing),
      `error must reference the offending VACAL_RSCRIPT path, got: ${threw.message}`,
    );
    rmSync(tmp, { recursive: true, force: true });
  }
}

try {
  compileSource();
  runTests();
  console.log("PASS test-rscript-resolver");
  process.exit(0);
} catch (e) {
  console.error("FAIL test-rscript-resolver:", e && e.stack ? e.stack : e);
  process.exit(1);
}
