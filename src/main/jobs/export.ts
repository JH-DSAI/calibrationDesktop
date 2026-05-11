/**
 * Job-directory zip export (D-17, T-03-06).
 *
 * `zipJobDir(jobDir, savePath)` packages every file inside a job's directory
 * into a .zip at the user-chosen destination. Used by the Results view's
 * "Export full job zip" menu item (plan 02-06).
 *
 * T-03-06: refuses to operate if `jobDir` does not exist as a directory —
 * the manager passes a fully-resolved path under `<userData>/jobs/<jobId>/`,
 * so an empty/missing dir indicates a programming error (or a request for a
 * job that was never created), not user input.
 */
import fs from "node:fs";
import archiver from "archiver";

export type ZipOk = { ok: true };
export type ZipErr = { ok: false; error: string };

export async function zipJobDir(
  jobDir: string,
  savePath: string,
): Promise<ZipOk | ZipErr> {
  // T-03-06 — guard against zipping a nonexistent or empty path.
  let st: fs.Stats;
  try {
    st = fs.statSync(jobDir);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: `Job directory not found: ${msg}` };
  }
  if (!st.isDirectory()) {
    return { ok: false, error: `Not a directory: ${jobDir}` };
  }

  return new Promise<ZipOk | ZipErr>((resolve) => {
    const output = fs.createWriteStream(savePath);
    const archive = archiver("zip", { zlib: { level: 9 } });

    let settled = false;
    const settle = (val: ZipOk | ZipErr) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    output.on("close", () => settle({ ok: true }));
    output.on("error", (err: Error) =>
      settle({ ok: false, error: err.message }),
    );
    archive.on("error", (err: Error) =>
      settle({ ok: false, error: err.message }),
    );
    archive.on("warning", (err: archiver.ArchiverError) => {
      // ENOENT warnings are non-fatal; surface other warnings as errors.
      if (err.code !== "ENOENT") {
        settle({ ok: false, error: err.message });
      }
    });

    archive.pipe(output);
    // `false` second arg = include files at archive root (no jobDir wrapping).
    archive.directory(jobDir, false);
    void archive.finalize();
  });
}
