import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { migrateDataDir } from "../src/core/migrate";

let tmp: string;
let legacy: string;
let target: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-mig-"));
  legacy = path.join(tmp, "unix-desktop");
  target = path.join(tmp, "Kivo");
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function seedLegacy() {
  fs.mkdirSync(path.join(legacy, "sessions"), { recursive: true });
  fs.writeFileSync(path.join(legacy, "sessions", "a.jsonl"), "{}\n");
  fs.writeFileSync(path.join(legacy, "settings.json"), "{}");
  fs.writeFileSync(path.join(legacy, "credentials.json"), "{}");
}

describe("data directory migration", () => {
  it("reports no-legacy when there is nothing to move", () => {
    expect(migrateDataDir(legacy, target)).toEqual({ status: "no-legacy" });
  });

  it("copies sessions, settings and credentials", () => {
    seedLegacy();
    const result = migrateDataDir(legacy, target);
    expect(result.status).toBe("migrated");
    expect(fs.existsSync(path.join(target, "sessions", "a.jsonl"))).toBe(true);
    expect(fs.existsSync(path.join(target, "settings.json"))).toBe(true);
    expect(fs.existsSync(path.join(target, "credentials.json"))).toBe(true);
  });

  it("leaves the legacy directory in place as a fallback", () => {
    seedLegacy();
    migrateDataDir(legacy, target);
    // Not deleted: a user who rolls back to an older build must still find data.
    expect(fs.existsSync(path.join(legacy, "sessions", "a.jsonl"))).toBe(true);
  });

  it("does not overwrite an already-populated target", () => {
    seedLegacy();
    fs.mkdirSync(target, { recursive: true });
    fs.writeFileSync(path.join(target, "settings.json"), '{"kept":true}');

    const result = migrateDataDir(legacy, target);
    expect(result.status).toBe("skipped");
    expect(fs.readFileSync(path.join(target, "settings.json"), "utf8")).toContain("kept");
  });

  it("migrates into an existing but empty target", () => {
    seedLegacy();
    fs.mkdirSync(target, { recursive: true });
    expect(migrateDataDir(legacy, target).status).toBe("migrated");
  });

  it("reports failure instead of throwing", () => {
    seedLegacy();
    // A file where the target directory should be makes mkdir fail.
    fs.writeFileSync(target, "x");
    const result = migrateDataDir(legacy, target);
    expect(result.status).toBe("failed");
  });
});
