import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { requireSelectedWorkspace, requireWorkspaceDirectory } from "../src/core/workspaceSelection";

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "unix-workspace-selection-"));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe("requireWorkspaceDirectory", () => {
  it("returns a normalized path for an existing directory", () => {
    const nested = path.join(root, "project");
    fs.mkdirSync(nested);

    expect(requireWorkspaceDirectory(nested)).toBe(path.resolve(nested));
  });

  it("rejects blank and missing paths instead of silently selecting the server cwd", () => {
    expect(() => requireWorkspaceDirectory("  ")).toThrow("请输入工作区目录");
    expect(() => requireWorkspaceDirectory(path.join(root, "missing"))).toThrow("工作区目录不存在或无法访问");
  });

  it("rejects a file path", () => {
    const file = path.join(root, "notes.txt");
    fs.writeFileSync(file, "content");

    expect(() => requireWorkspaceDirectory(file)).toThrow("工作区路径必须是文件夹");
  });

  it("binds requests to the selected workspace", () => {
    const selected = path.join(root, "selected");
    const other = path.join(root, "other");
    fs.mkdirSync(selected);
    fs.mkdirSync(other);
    expect(requireSelectedWorkspace(selected, selected)).toBe(path.resolve(selected));
    expect(() => requireSelectedWorkspace(other, selected)).toThrow("只能访问当前已选择的工作区");
  });
});
