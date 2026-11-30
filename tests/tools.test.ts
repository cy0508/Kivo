import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  readFile, writeFile, editFile, deleteFile, listDir, findFiles, grepFiles, runScript,
  type ToolContext,
} from "../src/core/tools";

let tmp: string;
let ctx: ToolContext;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-tools-"));
  fs.mkdirSync(path.join(tmp, "sub"), { recursive: true });
  fs.writeFileSync(path.join(tmp, "a.txt"), "hello world");
  fs.writeFileSync(path.join(tmp, "sub", "b.md"), "second file");
  ctx = { workspace: tmp, roots: [] };
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("read / write / edit / delete", () => {
  it("reads a file inside the workspace", async () => {
    const r = await readFile(ctx, "a.txt");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.content).toBe("hello world");
  });

  it("rejects reading outside the workspace", async () => {
    const r = await readFile(ctx, "../../etc/passwd");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("path rejected");
  });

  it("writes a new file and creates parent dirs", async () => {
    const r = await writeFile(ctx, "deep/new/file.txt", "data");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(fs.readFileSync(path.join(tmp, "deep/new/file.txt"), "utf8")).toBe("data");
      expect(r.artifact).toMatchObject({
        path: "deep/new/file.txt",
        name: "file.txt",
        source: "workspace",
        workspace: tmp,
        size: 4,
      });
    }
  });

  it("does not create a text file disguised as a DOCX", async () => {
    const r = await writeFile(ctx, "report.docx", "# Report");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("export_file");
    expect(fs.existsSync(path.join(tmp, "report.docx"))).toBe(false);
  });

  it("does not create text placeholders for binary document formats", async () => {
    for (const extension of ["pdf", "pptx", "xlsx"]) {
      const r = await writeFile(ctx, `report.${extension}`, "not a real document");
      expect(r.ok).toBe(false);
      expect(fs.existsSync(path.join(tmp, `report.${extension}`))).toBe(false);
    }
  });

  it("rejects writing outside the workspace", async () => {
    const r = await writeFile(ctx, "../escape.txt", "nope");
    expect(r.ok).toBe(false);
  });

  it("edits an existing file", async () => {
    const r = await editFile(ctx, "a.txt", "hello", "goodbye");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(fs.readFileSync(path.join(tmp, "a.txt"), "utf8")).toBe("goodbye world");
      expect(r.artifact).toMatchObject({ path: "a.txt", source: "workspace", size: 13 });
    }
  });

  it("fails the edit when the old text is absent", async () => {
    const r = await editFile(ctx, "a.txt", "missing", "x");
    expect(r.ok).toBe(false);
  });

  it("deletes inside the workspace", async () => {
    const r = await deleteFile(ctx, "a.txt");
    expect(r.ok).toBe(true);
    expect(fs.existsSync(path.join(tmp, "a.txt"))).toBe(false);
  });

  it("rejects deleting outside the workspace", async () => {
    const r = await deleteFile(ctx, "../outside.txt");
    expect(r.ok).toBe(false);
  });
});

describe("ls / find / grep", () => {
  it("lists directories first", async () => {
    const r = await listDir(ctx, ".");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.content.split("\n")[0]).toBe("sub/");
  });

  it("finds by filename substring", async () => {
    const r = await findFiles(ctx, ".md");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.content).toContain("b.md");
  });

  it("greps content with line numbers", async () => {
    const r = await grepFiles(ctx, "second");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.content).toMatch(/b\.md:1:/);
  });

  it("rejects an invalid regex", async () => {
    const r = await grepFiles(ctx, "([");
    expect(r.ok).toBe(false);
  });
});

describe("runScript", () => {
  it("runs a python script inside the workspace", async () => {
    fs.writeFileSync(path.join(tmp, "s.py"), "print('ok')\n");
    const r = await runScript(ctx, "s.py");
    // python may be absent on some machines; accept a clean spawn error
    if (r.ok) expect(r.content).toContain("ok");
    else expect(r.error).toMatch(/spawn failed|exit/);
  }, 30_000);

  it("refuses a non-script extension", async () => {
    fs.writeFileSync(path.join(tmp, "evil.bat"), "echo hi");
    const r = await runScript(ctx, "evil.bat");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("only .py and .js");
  });

  it("refuses a script outside the workspace", async () => {
    const r = await runScript(ctx, "../../../evil.py");
    expect(r.ok).toBe(false);
  });

  it("keeps scripts inside the agent write roots", async () => {
    const scripts = path.join(tmp, "scripts");
    fs.mkdirSync(scripts);
    fs.writeFileSync(path.join(tmp, "elsewhere.py"), "print('should not run')\n");
    const restricted: ToolContext = { workspace: tmp, roots: ["scripts"] };
    const r = await runScript(restricted, "../elsewhere.py");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("path rejected");
  });

  it("does not pass API key environment variables to scripts", async () => {
    const script = path.join(tmp, "env.js");
    fs.writeFileSync(script, "console.log(process.env.UNIX_TEST_API_KEY || 'missing')\n");
    const previous = process.env.UNIX_TEST_API_KEY;
    process.env.UNIX_TEST_API_KEY = "must-not-leak";
    try {
      const r = await runScript(ctx, "env.js");
      if (r.ok) expect(r.content).not.toContain("must-not-leak");
      else expect(r.error).toMatch(/spawn failed|exit/);
    } finally {
      if (previous === undefined) delete process.env.UNIX_TEST_API_KEY;
      else process.env.UNIX_TEST_API_KEY = previous;
    }
  }, 30_000);
});
