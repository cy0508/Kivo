import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TOOL_IMPLS, type ToolContext } from "../src/core/tools";
import { classifyFile, looksBinary } from "../src/core/fileKind";

/**
 * Two failure modes that waste a turn without any error the user can see.
 *
 * Reading a binary as text produces tens of thousands of tokens of replacement
 * characters. An edit that matches twice silently changes the wrong line, and the
 * agent then believes something false about the file.
 */

let root: string;
let ctx: ToolContext;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "unix-kind-"));
  ctx = { workspace: root, roots: [root] };
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

function write(name: string, content: string | Buffer) {
  fs.writeFileSync(path.join(root, name), content);
  return name;
}

describe("binary detection", () => {
  it("text is not binary", () => {
    expect(looksBinary(Buffer.from("hello 中文"))).toBe(false);
  });

  it("a NUL byte means binary", () => {
    expect(looksBinary(Buffer.from([0x68, 0x00, 0x69]))).toBe(true);
  });

  it("recognises a PNG", () => {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20)]);
    const name = write("a.png", png);
    const kind = classifyFile(path.join(root, name));
    expect(kind.kind).toBe("binary");
    if (kind.kind === "binary") expect(kind.hint).toContain("PNG");
  });

  it("recognises a PDF despite it having no NUL byte", () => {
    // %PDF is printable ASCII, so the NUL heuristic alone would return it as text
    // and the model would receive the raw binary as a string.
    const name = write("a.pdf", Buffer.from("%PDF-1.4\n...", "utf8"));
    const kind = classifyFile(path.join(root, name));
    expect(kind.kind).toBe("binary");
    if (kind.kind === "binary") expect(kind.hint).toContain("PDF");
  });

  it("a missing file is reported as missing, not binary", () => {
    expect(classifyFile(path.join(root, "nope.bin")).kind).toBe("missing");
  });
});

describe("read refuses binary", () => {
  it("does not return decoded image bytes", async () => {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(200, 0)]);
    const name = write("img.png", png);
    const result = await TOOL_IMPLS.read(ctx, name);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("PNG");
      // The message must say what to do, not just refuse.
      expect(result.error.length).toBeGreaterThan(20);
    }
  });

  it("still reads ordinary text", async () => {
    const name = write("a.md", "# Title\n\n正文内容\n");
    const result = await TOOL_IMPLS.read(ctx, name);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.content).toContain("正文内容");
  });
});

describe("edit refuses ambiguity", () => {
  it("refuses when the snippet appears twice", async () => {
    const name = write("b.txt", "alpha\nbeta\nalpha\n");
    const result = await TOOL_IMPLS.edit(ctx, name, "alpha", "gamma");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      // Both line numbers, so the user can disambiguate without searching.
      expect(result.error).toContain("第 1 行");
      expect(result.error).toContain("第 3 行");
    }
  });

  it("leaves the file untouched when it refuses", async () => {
    const name = write("c.txt", "x\nx\n");
    await TOOL_IMPPLS_SAFE();
    expect(fs.readFileSync(path.join(root, name), "utf8")).toBe("x\nx\n");

    function TOOL_IMPPLS_SAFE() {
      return TOOL_IMPLS.edit(ctx, name, "x", "y");
    }
  });

  it("edits when the snippet is unique", async () => {
    const name = write("d.txt", "alpha\nbeta\n");
    const result = await TOOL_IMPLS.edit(ctx, name, "beta", "gamma");
    expect(result.ok).toBe(true);
    expect(fs.readFileSync(path.join(root, name), "utf8")).toBe("alpha\ngamma\n");
  });
});
