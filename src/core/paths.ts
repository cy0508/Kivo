import fs from "node:fs";
import path from "node:path";

/**
 * Path boundary checks for the capability layer.
 *
 * Every tool call resolves its target through here before touching the disk.
 * Two independent things are verified, because a string prefix alone is not a
 * boundary: a directory symlink (or a Windows junction) inside the workspace can
 * point anywhere, and `/work/proj-evil` shares a prefix with `/work/proj`
 * without being inside it.
 *
 *   1. lexical  — normalize and compare against each root
 *   2. physical — resolve links on the longest existing prefix and compare again
 */

export type PathFailure = "empty-path" | "no-roots" | "outside-roots";

export type PathResult =
  | { ok: true; path: string }
  | { ok: false; reason: PathFailure; attempted: string };

const WINDOWS = process.platform === "win32";

/** Case-fold and unify separators so comparisons are stable. */
export function normalizeForCompare(input: string): string {
  const unified = input.replace(/\\/g, "/");
  return WINDOWS ? unified.toLowerCase() : unified;
}

/**
 * True when `target` is the root itself or sits below it.
 * A shared string prefix is not enough: `/work/proj-evil` is not inside `/work/proj`.
 */
export function isInside(target: string, root: string): boolean {
  const t = normalizeForCompare(path.resolve(target));
  const r = normalizeForCompare(path.resolve(root));
  if (t === r) return true;
  const withSep = r.endsWith("/") ? r : r + "/";
  return t.startsWith(withSep);
}

/**
 * Resolve symlinks on the longest existing prefix of `target`.
 *
 * A path that does not exist yet (a file about to be written) still has to be
 * checked, so we walk up until something exists, resolve that, then re-append
 * the missing tail. Without this, `link/../..` style escapes and plain directory
 * links would pass a purely lexical check.
 */
function realpathDeep(target: string): string {
  const resolved = path.resolve(target);
  const tail: string[] = [];
  let current = resolved;

  for (let depth = 0; depth < 64; depth++) {
    try {
      const real = fs.realpathSync.native(current);
      return tail.length === 0 ? real : path.join(real, ...tail.reverse());
    } catch {
      const parent = path.dirname(current);
      if (parent === current) return resolved;
      tail.push(path.basename(current));
      current = parent;
    }
  }
  return resolved;
}

/**
 * Resolve a user- or model-supplied path against the allowed roots.
 * Relative paths resolve against the first root.
 */
export function resolveWithinRoots(input: string, roots: readonly string[]): PathResult {
  const attempted = String(input ?? "").trim();
  if (!attempted) return { ok: false, reason: "empty-path", attempted };
  if (roots.length === 0) return { ok: false, reason: "no-roots", attempted };

  const base = roots[0]!;
  const resolved = path.isAbsolute(attempted)
    ? path.resolve(attempted)
    : path.resolve(base, attempted);

  for (const root of roots) {
    if (!isInside(resolved, root)) continue;

    // Lexically inside; now confirm the real location is inside too.
    const realRoot = realpathDeep(root);
    const realTarget = realpathDeep(resolved);
    if (isInside(realTarget, realRoot)) return { ok: true, path: resolved };
  }

  return { ok: false, reason: "outside-roots", attempted };
}
