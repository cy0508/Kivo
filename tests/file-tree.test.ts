import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { listWorkspaceDir } from "../src/core/workspaceFiles";

/**
 * Directory listing for the file tree.
 *
 * The security assertion matters most here: the renderer supplies the relative
 * path, so without an escape check a crafted `../../../` would list anything the
 * process can read. That check has to run on the RESOLVED path - comparing the
 * raw string misses `a/../../etc`.
 */

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "unix-tree-"));
  fs.mkdirSync(path.join(root, "src"));
  fs.writeFileSync(path.join(root, "src", "index.ts"), "x".repeat(2048));
  fs.writeFileSync(path.join(root, "README.md"), "hello");
  fs.writeFileSync(path.join(root, ".hidden"), "dot");
  fs.mkdirSync(path.join(root, "node_modules"));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe("listing", () => {
  it("lists the root", () => {
    const listing = listWorkspaceDir(root, "");
    expect(listing.error).toBeNull();
    expect(listing.path).toBe("");
    expect(listing.entries.map((e) => e.name)).toContain("README.md");
  });

  it("puts directories before files", () => {
    // A flat alphabetical sort buries src/ among README and the config files.
    const names = listWorkspaceDir(root, "").entries.map((e) => e.name);
    const firstFile = names.findIndex((n) => n === "README.md");
    const dirIndex = names.indexOf("node_modules");
    expect(dirIndex).toBeLessThan(firstFile);
  });

  it("lists a subdirectory", () => {
    const listing = listWorkspaceDir(root, "src");
    expect(listing.path).toBe("src");
    expect(listing.entries.map((e) => e.name)).toEqual(["index.ts"]);
  });

  it("returns flat paths with forward slashes", () => {
    // Every other part of the app speaks forward slashes; converting at the
    // boundary once beats converting at each use.
    const entry = listWorkspaceDir(root, "src").entries[0]!;
    expect(entry.path).toBe("src/index.ts");
    expect(entry.path).not.toContain("\\");
  });

  it("reports a directory size as zero", () => {
    // A folder has no meaningful byte size; summing it would walk the whole
    // tree just to render a row.
    const dir = listWorkspaceDir(root, "").entries.find((e) => e.isDir)!;
    expect(dir.size).toBe(0);
  });
});

describe("hidden entries", () => {
  it("skips dotfiles", () => {
    // Noise in a first look at a folder. People do open .env, so this is a
    // default rather than a rule - the tree can offer a toggle later.
    const names = listWorkspaceDir(root, "").entries.map((e) => e.name);
    expect(names).not.toContain(".hidden");
  });
});

describe("escape", () => {
  it("refuses a parent traversal", () => {
    const listing = listWorkspaceDir(root, "../../..");
    expect(listing.error).toBe("路径超出了工作区范围");
    expect(listing.entries).toEqual([]);
  });

  it("refuses a traversal hidden mid-path", () => {
    // Comparing the raw string would miss this: the path starts inside the
    // workspace and only resolves outside.
    const listing = listWorkspaceDir(root, "src/../../..");
    expect(listing.error).toBe("路径超出了工作区范围");
  });

  it("refuses an absolute path outside the workspace", () => {
    const outside = path.resolve(root, "..");
    const listing = listWorkspaceDir(root, outside);
    expect(listing.error).toBe("路径超出了工作区范围");
  });

  it("still lists the workspace itself through a sibling-looking path", () => {
    // A prefix check that is too eager (comparing without a separator) would
    // accept `/tmp/unix-tree-evil` for root `/tmp/unix-tree`. Resolving first
    // is what makes the boundary correct.
    const listing = listWorkspaceDir(root, "src/../src");
    expect(listing.error).toBeNull();
    expect(listing.entries.map((e) => e.name)).toEqual(["index.ts"]);
  });
});

describe("errors", () => {
  it("explains a missing directory instead of throwing", () => {
    const listing = listWorkspaceDir(root, "nope");
    expect(listing.error).toBe("目录不存在");
    expect(listing.entries).toEqual([]);
  });

  it("explains a file passed as a directory", () => {
    const listing = listWorkspaceDir(root, "README.md");
    expect(listing.error).toBe("这不是一个目录");
  });
});

describe("file tree component", () => {
  const src = fs.readFileSync(
    path.resolve(__dirname, "../src/renderer/src/FileTree.tsx"),
    "utf8",
  );

  it("loads a directory when it opens, not when the tree mounts", () => {
    // Walking a 50k-file workspace on mount would take seconds.
    expect(src).toMatch(/if \(!dirs\[path\]\) void load\(path\)/);
  });

  it("keeps expansion state across a refresh", () => {
    // Re-finding the file you were looking at after every toggle is the fastest
    // way to make a file tree feel hostile.
    expect(src).toMatch(/for \(const dir of \["", \.\.\.open\]\)/);
  });

  it("marks a directory row as expandable", () => {
    expect(src).toMatch(/aria-expanded=\{entry\.isDir \? isOpen : undefined\}/);
  });

  it("truncates a long name rather than wrapping", () => {
    // A tree that wraps turns a column of paths into a paragraph.
    const css = fs.readFileSync(
      path.resolve(__dirname, "../src/renderer/src/layout.css"),
      "utf8",
    );
    expect(css).toMatch(/\.tree-name \{[^}]*text-overflow: ellipsis/);
  });
});
