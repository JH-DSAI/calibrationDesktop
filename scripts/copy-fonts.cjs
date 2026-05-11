#!/usr/bin/env node
/**
 * Post-install: copy variable-font WOFF2 files out of @fontsource-variable/*
 * into src/renderer/src/assets/fonts/ so global.css can reference them via a
 * local relative URL (T-02-02 — no remote font CDN).
 *
 * Run automatically by `npm install` via the `postinstall` script in package.json.
 * Safe to re-run: idempotent — overwrites the destination files each time.
 *
 * Layout in fontsource-variable packages:
 *   node_modules/@fontsource-variable/<family>/files/<family>-latin-wght-normal.woff2
 *
 * If the source WOFF2 is missing (e.g., fontsource layout changed), we leave a
 * 0-byte placeholder so the build still succeeds and warn loudly — the runtime
 * font-display:swap will fall back to ui-serif / ui-sans-serif.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const repoRoot = path.resolve(__dirname, "..");
const fontsDir = path.join(repoRoot, "src", "renderer", "src", "assets", "fonts");

const targets = [
  {
    pkg: "@fontsource-variable/source-serif-4",
    candidates: [
      "files/source-serif-4-latin-wght-normal.woff2",
      "files/source-serif-4-cyrillic-wght-normal.woff2",
    ],
    dest: "SourceSerif4-Variable.woff2",
  },
  {
    pkg: "@fontsource-variable/inter",
    candidates: [
      "files/inter-latin-wght-normal.woff2",
      "files/inter-cyrillic-wght-normal.woff2",
    ],
    dest: "Inter-Variable.woff2",
  },
];

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function tryResolvePkg(pkg) {
  // Resolve the package's package.json so we can anchor relative file paths.
  try {
    return path.dirname(require.resolve(`${pkg}/package.json`, { paths: [repoRoot] }));
  } catch (err) {
    return null;
  }
}

function copyOne(target) {
  const pkgRoot = tryResolvePkg(target.pkg);
  const destPath = path.join(fontsDir, target.dest);
  if (!pkgRoot) {
    // Package not installed yet (first install order: postinstall vs. dep tree quirks). Leave the
    // file alone if it already exists; otherwise write a 0-byte placeholder so the build doesn't break.
    if (!fs.existsSync(destPath)) {
      fs.writeFileSync(destPath, Buffer.alloc(0));
      console.warn(
        `[copy-fonts] ${target.pkg} not resolvable; wrote 0-byte placeholder at ${destPath}. ` +
          "Run `npm install` again, or drop the real WOFF2 in manually."
      );
    }
    return;
  }

  for (const rel of target.candidates) {
    const src = path.join(pkgRoot, rel);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, destPath);
      const bytes = fs.statSync(destPath).size;
      console.log(`[copy-fonts] ${target.pkg} → ${target.dest} (${bytes} bytes)`);
      return;
    }
  }

  // No candidate matched — keep existing dest if any; else placeholder.
  if (!fs.existsSync(destPath)) {
    fs.writeFileSync(destPath, Buffer.alloc(0));
    console.warn(
      `[copy-fonts] no matching WOFF2 inside ${target.pkg}; wrote 0-byte placeholder at ${destPath}.`
    );
  } else {
    console.warn(
      `[copy-fonts] no matching WOFF2 inside ${target.pkg}; kept existing ${destPath}.`
    );
  }
}

function main() {
  ensureDir(fontsDir);
  for (const t of targets) {
    try {
      copyOne(t);
    } catch (err) {
      // Never fail the install on a font-copy issue — surface it loudly and continue.
      console.warn(`[copy-fonts] failed for ${t.pkg}: ${err && err.message ? err.message : err}`);
    }
  }
}

main();
