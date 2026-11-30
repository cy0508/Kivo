import fs from "node:fs";
import path from "node:path";
import { normalizeForCompare } from "./paths";

export function requireWorkspaceDirectory(candidate: unknown): string {
  if (typeof candidate !== "string" || !candidate.trim()) {
    throw new Error("请输入工作区目录");
  }

  const resolved = path.resolve(candidate.trim());
  let stat: fs.Stats;
  try {
    stat = fs.statSync(resolved);
  } catch {
    throw new Error("工作区目录不存在或无法访问");
  }
  if (!stat.isDirectory()) throw new Error("工作区路径必须是文件夹");
  return resolved;
}

/** Validate a request workspace and bind it to the workspace selected in settings. */
export function requireSelectedWorkspace(candidate: unknown, selected?: string): string {
  const resolved = requireWorkspaceDirectory(candidate);
  if (
    selected &&
    normalizeForCompare(resolved) !== normalizeForCompare(path.resolve(selected))
  ) {
    throw new Error("只能访问当前已选择的工作区");
  }
  return resolved;
}
