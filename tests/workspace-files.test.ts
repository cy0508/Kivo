import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getWorkspaceFileInfo, listWorkspaceDir, listWorkspaceFiles, readWorkspaceFile } from "../src/core/workspaceFiles";

/**
 * Workspace file listing for the composer's `@` menu.
 *
 * The menu is a listing, not a search: it must be bounded (an unbounded walk makes
 * every keystroke lag) and quiet (build directories are noise in a file picker).
 */

let root: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "unix-wf-"));
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function touch(rel: string, content = "x") {
  const full = path.join(root, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

describe("listWorkspaceFiles", () => {
  it("returns files with posix-style relative paths", () => {
    touch("figures/plot.py");
    const rows = listWorkspaceFiles(root);
    expect(rows.map((r) => r.id)).toContain("figures/plot.py");
  });

  it("skips build and dependency directories", () => {
    touch("node_modules/pkg/index.js");
    touch("dist/bundle.js");
    touch(".git/config");
    touch("src/app.ts");

    const ids = listWorkspaceFiles(root).map((r) => r.id);
    expect(ids).toContain("src/app.ts");
    expect(ids.some((id) => id.includes("node_modules"))).toBe(false);
    expect(ids.some((id) => id.includes("dist/"))).toBe(false);
  });

  it("filters by a case-insensitive substring", () => {
    touch("Data.csv");
    touch("notes.md");
    const ids = listWorkspaceFiles(root, "data").map((r) => r.id);
    expect(ids).toEqual(["Data.csv"]);
  });

  it("returns everything for an empty query", () => {
    touch("a.txt");
    touch("b.txt");
    expect(listWorkspaceFiles(root, "   ")).toHaveLength(2);
  });

  it("is bounded so a huge tree cannot stall typing", () => {
    // The bound is what matters, not the wall clock: this file runs in parallel
    // with the rest of the suite, so a time assertion here would be measuring the
    // machine's load rather than the code.
    for (let i = 0; i < 500; i += 1) touch(`f${i}.txt`);
    expect(listWorkspaceFiles(root).length).toBeLessThanOrEqual(400);
  });

  it("returns an empty list for a missing directory instead of throwing", () => {
    expect(listWorkspaceFiles(path.join(root, "nope"))).toEqual([]);
  });

  it("labels match ids so the inserted token is the path", () => {
    touch("a/b/c.txt");
    const row = listWorkspaceFiles(root).find((r) => r.id === "a/b/c.txt")!;
    expect(row.label).toBe(row.id);
  });

  it("hides symbolic links from the file picker", () => {
    touch("real.txt");
    try {
      fs.symlinkSync(path.join(root, "real.txt"), path.join(root, "linked.txt"), "file");
    } catch {
      return;
    }
    expect(listWorkspaceFiles(root).map((r) => r.id)).not.toContain("linked.txt");
  });
});

describe("readWorkspaceFile", () => {
  it("hides symbolic links from directory listings", () => {
    touch("real.txt");
    try {
      fs.symlinkSync(path.join(root, "real.txt"), path.join(root, "linked.txt"), "file");
    } catch {
      return;
    }
    expect(listWorkspaceDir(root).entries.map((entry) => entry.name)).not.toContain("linked.txt");
  });

  it("inspects common document metadata without reading file data", () => {
    touch("reports/draft.docx", "docx");
    expect(getWorkspaceFileInfo(root, "reports/draft.docx")).toEqual({
      name: "draft.docx",
      mediaType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      size: 4,
    });
  });

  it("returns a bounded data URL for a workspace file", () => {
    const full = path.join(root, "figures", "plot.png");
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, Buffer.from([137, 80, 78, 71]));

    const result = readWorkspaceFile(root, "figures/plot.png", "preview");
    expect(result.name).toBe("plot.png");
    expect(result.mediaType).toBe("image/png");
    expect(result.size).toBe(4);
    expect(result.dataUrl).toBe(`data:image/png;base64,${Buffer.from([137, 80, 78, 71]).toString("base64")}`);
  });

  it("rejects paths outside the workspace", () => {
    expect(() => readWorkspaceFile(root, "../outside.txt")).toThrow("文件路径超出了工作区范围");
  });

  it("rejects non-image preview requests", () => {
    touch("figures/plot.py");
    expect(() => readWorkspaceFile(root, "figures/plot.py", "preview")).toThrow("此文件类型不支持预览");
  });

  it("rejects files above the download limit before reading them", () => {
    const full = path.join(root, "large.bin");
    const fd = fs.openSync(full, "w");
    fs.ftruncateSync(fd, 25 * 1024 * 1024);
    fs.closeSync(fd);
    expect(() => readWorkspaceFile(root, "large.bin")).toThrow("文件超过 24 MB 下载限制");
  });
});
