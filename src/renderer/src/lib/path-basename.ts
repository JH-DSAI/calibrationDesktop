/**
 * path-basename — renderer-side separator-agnostic basename helper.
 *
 * The renderer runs in a sandboxed Electron context (no Node `path`), but
 * still receives absolute file paths from main (`result.files[i].path`,
 * `currentJob.jobDir`). On Windows those paths use the `\` separator; on
 * macOS/Linux they use `/`. Renderer code that needs to compare basenames
 * (FilesTab.tsx, MatrixTab.tsx) must handle BOTH separators.
 *
 * `basename("C:\\Users\\foo\\jobs\\<uuid>\\result.json")` → `"result.json"`
 * `basename("/Users/foo/jobs/<uuid>/result.json")`        → `"result.json"`
 * `basename("result.json")`                                → `"result.json"`
 */
export function basename(p: string): string {
  const idx = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
  return idx >= 0 ? p.slice(idx + 1) : p;
}

/**
 * Join two segments with the platform-appropriate separator. We honor the
 * separator already present in `base` — if main handed us a Windows-style
 * path, we keep using `\`; otherwise `/`. This avoids `C:\path/to\file` mixes
 * that some tools mis-handle.
 */
export function joinUnder(base: string, name: string): string {
  const sep = base.includes("\\") && !base.includes("/") ? "\\" : "/";
  return base.endsWith(sep) ? base + name : base + sep + name;
}
