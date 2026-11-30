import fs from "node:fs";
import path from "node:path";

/**
 * One-time data-directory migration.
 *
 * Earlier builds stored everything under `unix-desktop` because Electron derives
 * userData from the npm package name. The product was later renamed, so the folder
 * was renamed — and a rename that silently abandons existing transcripts is data
 * loss, not a refactor.
 *
 * The rule is deliberately conservative: migrate only into an empty target. If
 * both directories have content the user has already run the new build, and
 * merging two session stores would create duplicate ids and split transcripts.
 */

export type MigrateResult =
  | { status: "no-legacy" }
  | { status: "skipped"; reason: "target-not-empty" }
  | { status: "migrated"; entries: string[] }
  | { status: "failed"; reason: string };

export function migrateDataDir(legacyDir: string, targetDir: string): MigrateResult {
  try {
    if (!fs.existsSync(legacyDir)) return { status: "no-legacy" };

    const targetHasData = fs.existsSync(targetDir) && fs.readdirSync(targetDir).length > 0;
    if (targetHasData) return { status: "skipped", reason: "target-not-empty" };

    fs.mkdirSync(targetDir, { recursive: true });
    const entries = fs.readdirSync(legacyDir);
    for (const entry of entries) {
      fs.cpSync(path.join(legacyDir, entry), path.join(targetDir, entry), {
        recursive: true,
        errorOnExist: false,
        force: true,
      });
    }
    return { status: "migrated", entries };
  } catch (error) {
    return { status: "failed", reason: error instanceof Error ? error.message : String(error) };
  }
}
