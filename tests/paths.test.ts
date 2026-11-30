import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe as d, it as i, expect as e } from "vitest";
import { resolveWithinRoots, isInside, normalizeForCompare } from "../src/core/paths";

const ROOT = process.platform === "win32" ? "C:\\work\\proj" : "/work/proj";

describe("normalizeForCompare", () => {
  it("lowercases on Windows only", () => {
    const out = normalizeForCompare("C:\\Work\\PROJ\\A.txt");
    // Separators unify to "/"; only casing depends on the platform.
    if (process.platform === "win32") expect(out).toBe("c:/work/proj/a.txt");
    else expect(out).toBe("C:/Work/PROJ/A.txt");
  });
});

describe("isInside", () => {
  it("accepts a direct child", () => {
    expect(isInside(ROOT + "/a.txt", ROOT)).toBe(true);
  });

  it("accepts a nested child", () => {
    expect(isInside(ROOT + "/sub/deep/a.txt", ROOT)).toBe(true);
  });

  it("accepts the root itself", () => {
    expect(isInside(ROOT, ROOT)).toBe(true);
  });

  it("rejects a sibling with a shared prefix", () => {
    expect(isInside(ROOT + "-evil/a.txt", ROOT)).toBe(false);
  });

  it("rejects an absolute escape", () => {
    const escape = process.platform === "win32" ? "C:\\Windows\\System32\\cmd.exe" : "/etc/passwd";
    expect(isInside(escape, ROOT)).toBe(false);
  });
});

describe("resolveWithinRoots", () => {
  it("resolves a relative path against the root", () => {
    const r = resolveWithinRoots("a.txt", [ROOT]);
    expect(r.ok).toBe(true);
    if (r.ok) expect(isInside(r.path, ROOT)).toBe(true);
  });

  it("rejects .. traversal that escapes the root", () => {
    const r = resolveWithinRoots("../../etc/passwd", [ROOT]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("outside-roots");
  });

  it("allows .. that stays inside the root", () => {
    const r = resolveWithinRoots("sub/../a.txt", [ROOT]);
    expect(r.ok).toBe(true);
  });

  it("rejects an absolute path outside every root", () => {
    const outside = process.platform === "win32" ? "C:\\Windows\\win.ini" : "/etc/hosts";
    const r = resolveWithinRoots(outside, [ROOT]);
    expect(r.ok).toBe(false);
  });

  it("rejects an empty path", () => {
    const r = resolveWithinRoots("   ", [ROOT]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("empty-path");
  });

  it("rejects when no roots are configured", () => {
    const r = resolveWithinRoots("a.txt", []);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("no-roots");
  });
});
describe("symlink escapes", () => {
  let tmp: string;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-link-"));
    fs.mkdirSync(path.join(tmp, "work"), { recursive: true });
    fs.mkdirSync(path.join(tmp, "secret"), { recursive: true });
    fs.writeFileSync(path.join(tmp, "secret", "key.txt"), "SECRET");
  });

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  function makeDirLink(from: string, to: string): boolean {
    try {
      fs.symlinkSync(to, from, process.platform === "win32" ? "junction" : "dir");
      return true;
    } catch {
      return false;
    }
  }

  it("rejects a directory link that resolves outside the root", () => {
    const work = path.join(tmp, "work");
    if (!makeDirLink(path.join(work, "escape"), path.join(tmp, "secret"))) return;
    const r = resolveWithinRoots("escape/key.txt", [work]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("outside-roots");
  });

  it("still accepts a normal file inside the root", () => {
    const work = path.join(tmp, "work");
    fs.writeFileSync(path.join(work, "ok.txt"), "fine");
    const r = resolveWithinRoots("ok.txt", [work]);
    expect(r.ok).toBe(true);
  });

  it("accepts a new file whose parent exists inside the root", () => {
    const work = path.join(tmp, "work");
    const r = resolveWithinRoots("sub/new.txt", [work]);
    expect(r.ok).toBe(true);
  });

  it("rejects a link whose target is itself a link chain leaving the root", () => {
    const work = path.join(tmp, "work");
    if (!makeDirLink(path.join(work, "hop1"), path.join(tmp, "secret"))) return;
    if (!makeDirLink(path.join(work, "hop2"), path.join(work, "hop1"))) return;
    const r = resolveWithinRoots("hop2/key.txt", [work]);
    expect(r.ok).toBe(false);
  });
});
