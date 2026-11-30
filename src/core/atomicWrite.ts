import fs from "node:fs";
import path from "node:path";

/**
 * Write a file without destroying the previous contents if the write fails.
 *
 * `fs.writeFile` truncates the target first, so a crash, a full disk or a killed
 * process leaves a half-written file and the original is already gone. For a tool
 * an agent calls unattended, that is data loss with no recovery path.
 *
 * The standard fix is write-then-rename: the new bytes go to a sibling temp file,
 * are flushed to disk, and only then replace the target. Rename within one
 * directory is atomic on both NTFS and POSIX, so a reader either sees the old file
 * or the new one, never a mixture.
 *
 * Two details matter and are easy to get wrong:
 *  - the temp file must be in the same directory (a rename across volumes is a
 *    copy, which is not atomic);
 *  - it must be flushed before the rename, or the rename can land before the data.
 */

let counter = 0;

export type AtomicWriteResult =
  | { ok: true; bytes: number }
  | { ok: false; error: string };

export function atomicWriteFileSync(target: string, content: string | Uint8Array): AtomicWriteResult {
  const dir = path.dirname(target);
  // A unique name per attempt: two concurrent writers must not share a temp file.
  const suffix = "." + path.basename(target) + "." + process.pid + "." + counter++ + ".tmp";
  const temp = path.join(dir, suffix);

  let fd: number | null = null;
  try {
    fs.mkdirSync(dir, { recursive: true });

    fd = fs.openSync(temp, "w");
    const buffer = typeof content === "string" ? Buffer.from(content, "utf8") : Buffer.from(content);
    fs.writeFileSync(fd, buffer);
    // Force the bytes out before the rename, so a power loss cannot leave a
    // renamed-but-empty file.
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;

    fs.renameSync(temp, target);
    return { ok: true, bytes: buffer.byteLength };
  } catch (error) {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch { /* already closed */ }
    }
    // Leaving a stray temp file behind would accumulate in the user workspace.
    try { fs.unlinkSync(temp); } catch { /* never created, or already gone */ }
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function atomicWriteFile(target: string, content: string | Uint8Array): Promise<AtomicWriteResult> {
  return atomicWriteFileSync(target, content);
}
