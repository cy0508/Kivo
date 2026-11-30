import fs from "node:fs";
import path from "node:path";

/**
 * Move-to-trash instead of unlink.
 *
 * `rm -rf` from an agent is the one operation with no recovery: a wrong path and
 * a whole subtree is gone before anyone notices. The model cannot be trusted to
 * always name the right directory, and the user cannot be asked to approve every
 * delete (the tool whitelist is the permission model).
 *
 * So deletion becomes a move into a trash directory inside the app data dir. The
 * file leaves the workspace immediately — which is what the caller asked for —
 * but the bytes still exist until the trash is pruned.
 *
 * Two properties are load-bearing:
 *  - a move within one volume is a rename, so it is atomic and instant;
 *  - across volumes it degrades to copy+unlink, which is slower but still safe.
 */

/** Keep the trash bounded; a long-running agent must not fill the disk. */
const MAX_TRASH_ENTRIES = 200;

export type TrashResult =
  | { ok: true; trashPath: string }
  | { ok: false; error: string };

let counter = 0;

function uniqueName(original: string): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const base = path.basename(original).replace(/[^\w.\-\u4e00-\u9fa5]/g, "_");
  return stamp + "-" + counter++ + "-" + base;
}

export function moveToTrash(target: string, trashDir: string): TrashResult {
  try {
    fs.mkdirSync(trashDir, { recursive: true });
    const destination = path.join(trashDir, uniqueName(target));
    fs.renameSync(target, destination);
    return { ok: true, trashPath: destination };
  } catch (error) {
    // A rename across volumes throws EXDEV; fall back to a copy so a delete on
    // another drive still goes to the trash rather than failing outright.
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "EXDEV") {
      try {
        const destination = path.join(trashDir, uniqueName(target));
        fs.cpSync(target, destination, { recursive: true });
        fs.rmSync(target, { recursive: true, force: true });
        return { ok: true, trashPath: destination };
      } catch (inner) {
        return { ok: false, error: String(inner) };
      }
    }
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Drop the oldest entries once the trash is over its cap.
 *
 * Sorted by the timestamp the name carries, not by mtime: a restored file keeps
 * its old mtime, so mtime ordering would prune the wrong end.
 */
export function pruneTrash(trashDir: string, max = MAX_TRASH_ENTRIES): number {
  let names: string[];
  try {
    names = fs.readdirSync(trashDir);
  } catch {
    return 0;
  }
  if (names.length <= max) return 0;

  const sorted = names.slice().sort();
  const doomed = sorted.slice(0, names.length - max);
  let removed = 0;
  for (const name of doomed) {
    try {
      fs.rmSync(path.join(trashDir, name), { recursive: true, force: true });
      removed += 1;
    } catch {
      // One stuck entry must not block pruning the rest.
    }
  }
  return removed;
}

export type TrashEntry = {
  name: string;
  path: string;
  /** The original name, recovered from the encoded entry name. */
  original: string;
  /** ISO timestamp taken from the entry name, which is when it was deleted. */
  deletedAt: string;
};

/** List what can still be restored, newest first. */
export function listTrash(trashDir: string): TrashEntry[] {
  let names: string[];
  try {
    names = fs.readdirSync(trashDir);
  } catch {
    return [];
  }

  const entries: TrashEntry[] = [];
  for (const name of names) {
    // Format: 2026-10-21T15-28-24-825Z-<counter>-<original>. The ISO stamp has its
    // colons replaced with dashes because they are illegal in Windows filenames;
    // the T and Z are kept so the value is still recognisable as a timestamp.
    const match = /^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z-(\d+)-(.+)$/.exec(name);
    if (!match) continue;
    const [, date, hh, mm, ss, ms, , original] = match;
    entries.push({
      name,
      path: path.join(trashDir, name),
      original: original!,
      deletedAt: `${date}T${hh}:${mm}:${ss}.${ms}Z`,
    });
  }
  // The name sorts chronologically, so a reverse string sort is newest-first.
  return entries.sort((a, b) => (a.name < b.name ? 1 : -1));
}

export type RestoreResult =
  | { ok: true; restoredTo: string }
  | { ok: false; error: string };

export function restoreFromTrash(entryPath: string, destination: string): RestoreResult {
  try {
    // Never overwrite: the user asked to restore something they deleted, and a
    // file that reappeared there since is a different file.
    if (fs.existsSync(destination)) {
      return { ok: false, error: "目标位置已有同名文件，未覆盖" };
    }
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.renameSync(entryPath, destination);
    return { ok: true, restoredTo: destination };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
