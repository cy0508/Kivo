import fs from "node:fs";

/**
 * Text vs binary detection.
 *
 * Reading a PNG or a compiled binary as UTF-8 produces replacement characters and
 * control bytes, which the model then pays for and cannot use. A 200 KB image
 * becomes ~50k tokens of noise and the turn is wasted.
 *
 * The check is the standard one: a NUL byte in the first block means binary. It is
 * cheap (one 8 KB read), has no false negatives on real text, and the alternative —
 * extension sniffing — fails on extensionless files and on text with an odd name.
 */

const SAMPLE_BYTES = 8192;

/** Byte-level check on an already-open buffer. */
export function looksBinary(buffer: Buffer): boolean {
  const limit = Math.min(buffer.length, SAMPLE_BYTES);
  for (let i = 0; i < limit; i += 1) {
    if (buffer[i] === 0) return true;
  }
  return false;
}

export type FileKind =
  | { kind: "text" }
  | { kind: "binary"; hint: string }
  | { kind: "missing" };

/**
 * Classify a file without reading all of it.
 *
 * A short hint is returned for the common binary types because "this is an image"
 * is actionable and "this is binary" is not.
 */
export function classifyFile(file: string): FileKind {
  let fd: number | null = null;
  try {
    fd = fs.openSync(file, "r");
    const buffer = Buffer.alloc(SAMPLE_BYTES);
    const read = fs.readSync(fd, buffer, 0, SAMPLE_BYTES, 0);
    const sample = buffer.subarray(0, read);

    // Some binary formats have no NUL in their header: %PDF and GIF both start
    // with printable ASCII. Sniffing the magic bytes first catches them, because
    // the NUL heuristic alone would happily return a PDF as text.
    const magic = sample.subarray(0, 8).toString("hex");
    const known =
      magic.startsWith("25504446") ? "PDF 文档" :
      magic.startsWith("47494638") ? "GIF 图片" :
      magic.startsWith("424d") && sample.length > 2 ? null : // BM is too short to trust
      null;
    if (known) return { kind: "binary", hint: known };

    if (!looksBinary(sample)) return { kind: "text" };

    // Identify the handful of formats a user is likely to point at, so the
    // message can say what to do instead of just refusing.
    const hex = sample.subarray(0, 8).toString("hex");
    if (hex.startsWith("89504e47")) return { kind: "binary", hint: "PNG 图片" };
    if (hex.startsWith("ffd8ff")) return { kind: "binary", hint: "JPEG 图片" };
    if (hex.startsWith("25504446")) return { kind: "binary", hint: "PDF 文档" };
    if (hex.startsWith("47494638")) return { kind: "binary", hint: "GIF 图片" };
    if (hex.startsWith("504b0304")) return { kind: "binary", hint: "ZIP 或 Office 文档" };
    if (hex.startsWith("7f454c46")) return { kind: "binary", hint: "ELF 可执行文件" };
    if (hex.startsWith("4d5a")) return { kind: "binary", hint: "Windows 可执行文件" };
    return { kind: "binary", hint: "二进制文件" };
  } catch {
    return { kind: "missing" };
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch { /* already closed */ }
    }
  }
}