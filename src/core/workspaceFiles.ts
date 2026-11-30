import fs from "node:fs";
import path from "node:path";

/**
 * Workspace file listing for the composer's `@` reference menu.
 *
 * Two constraints shape this. It must be bounded — the menu shows one screenful,
 * and an unbounded walk of a deep tree would make every keystroke lag. And it
 * must be quiet: offering `node_modules` in a file picker is noise, not
 * capability, so build and dependency directories are skipped entirely.
 *
 * This is a listing, not a search: the query is a case-insensitive substring
 * filter over relative paths, which is what a user typing `@fig` expects.
 */

const SKIP_DIRS = new Set([
  "node_modules", ".git", ".svn", ".hg",
  "dist", "dist-web", "out", "build", "release",
  "__pycache__", ".venv", "venv", ".next", ".cache", "target", "coverage",
]);

const MAX_FILES = 400;
const MAX_DEPTH = 6;

export type FileRef = { id: string; label: string };

export function listWorkspaceFiles(workspace: string, query = ""): FileRef[] {
  const root = path.resolve(workspace);
  const needle = query.trim().toLowerCase();
  const out: FileRef[] = [];

  const walk = (dir: string, depth: number) => {
    if (out.length >= MAX_FILES || depth > MAX_DEPTH) return;

    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      // An unreadable directory is skipped, not fatal: a permission error deep in
      // the tree must not empty the whole menu.
      return;
    }

    for (const entry of entries) {
      if (out.length >= MAX_FILES) return;
      if (entry.name.startsWith(".")) continue;
      if (entry.isSymbolicLink()) continue;

      const full = path.join(dir, entry.name);

      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        walk(full, depth + 1);
        continue;
      }

      const rel = path.relative(root, full).split(path.sep).join("/");
      if (needle && !rel.toLowerCase().includes(needle)) continue;
      out.push({ id: rel, label: rel });
    }
  };

  walk(root, 0);
  return out;
}
/**
 * One directory listing, for the file tree.
 *
 * The tree loads a directory on demand rather than walking the whole workspace:
 * a project with 50k files would take seconds to open, and the user is looking at
 * one folder at a time anyway. PI-Web’s FileExplorer does the same for the same
 * reason.
 *
 * Paths are returned relative to the workspace with forward slashes, because that
 * is what every other part of the app speaks (the `@` menu, the agent’s tools,
 * the work panel). Converting at the boundary once beats converting at each use.
 */
export type DirEntry = {
  name: string;
  /** Workspace-relative, forward slashes. */
  path: string;
  isDir: boolean;
  size: number;
  /** ISO timestamp; the tree sorts directories first, then by name. */
  modified: string;
};

export type DirListing = {
  /** Workspace-relative path of the directory that was listed; "" is the root. */
  path: string;
  entries: DirEntry[];
  /** True when the listing was cut off at MAX_ENTRIES. */
  truncated: boolean;
  /** Set when the directory could not be read; the tree shows it inline. */
  error: string | null;
};

const MAX_ENTRIES = 500;
const MAX_PREVIEW_BYTES = 8 * 1024 * 1024;
export const MAX_WORKSPACE_DOWNLOAD_BYTES = 24 * 1024 * 1024;

const FILE_MEDIA_TYPES: Record<string, string> = {
  ".csv": "text/csv",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".gif": "image/gif",
  ".html": "text/html",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".json": "application/json",
  ".md": "text/markdown",
  ".pdf": "application/pdf",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".png": "image/png",
  ".py": "text/x-python",
  ".svg": "image/svg+xml",
  ".ts": "text/plain",
  ".tsx": "text/plain",
  ".txt": "text/plain",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".webp": "image/webp",
};

const PREVIEW_MEDIA_TYPES = new Set(["image/gif", "image/jpeg", "image/png", "image/webp"]);

export type WorkspaceFileData = {
  name: string;
  mediaType: string;
  size: number;
  dataUrl: string;
};

export type WorkspaceFileInfo = Omit<WorkspaceFileData, "dataUrl">;

/**
 * Reject escapes before touching the filesystem.
 *
 * The renderer supplies the relative path, so `..` is a real input: without this
 * check a crafted path would list anything the process can read. The resolved
 * path must stay inside the workspace root, and the check runs on the RESOLVED
 * value — comparing the raw string would miss `a/../../etc`.
 */
function resolveInside(workspace: string, relative: string): string | null {
  const root = path.resolve(workspace);
  const target = path.resolve(root, relative || ".");
  if (target !== root && !target.startsWith(root + path.sep)) return null;
  return target;
}

export function listWorkspaceDir(workspace: string, relative = ""): DirListing {
  const target = resolveInside(workspace, relative);
  const rel = relative.split(path.sep).join("/").replace(/^\/+|\/+$/g, "");

  if (!target) {
    return { path: rel, entries: [], truncated: false, error: "路径超出了工作区范围" };
  }

  let raw: fs.Dirent[];
  try {
    raw = fs.readdirSync(target, { withFileTypes: true });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    const message =
      code === "ENOENT" ? "目录不存在"
      : code === "EACCES" || code === "EPERM" ? "没有读取权限"
      : code === "ENOTDIR" ? "这不是一个目录"
      : `无法读取目录（${code ?? "未知错误"}）`;
    return { path: rel, entries: [], truncated: false, error: message };
  }

  const entries: DirEntry[] = [];
  let truncated = false;

  for (const entry of raw) {
    // Dotfiles are hidden, not banned: .gitignore and .env are files people
    // legitimately open, but they are noise in a first look at a folder. The
    // tree offers a toggle rather than making the choice here.
    if (entry.name.startsWith(".")) continue;
    if (entry.isSymbolicLink()) continue;
    if (entries.length >= MAX_ENTRIES) {
      truncated = true;
      break;
    }

    const full = path.join(target, entry.name);
    const childRel = rel ? `${rel}/${entry.name}` : entry.name;
    let size = 0;
    let modified = "";
    try {
      const stat = fs.statSync(full);
      size = entry.isDirectory() ? 0 : stat.size;
      modified = stat.mtime.toISOString();
    } catch {
      // A dangling symlink or a file removed mid-listing: keep the entry
      // (the user can see it exists) but with no metadata.
    }

    entries.push({
      name: entry.name,
      path: childRel,
      isDir: entry.isDirectory(),
      size,
      modified,
    });
  }

  // Directories first, then case-insensitive by name. A flat alphabetical sort
  // buries `src/` among the README and the config files.
  entries.sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });

  return { path: rel, entries, truncated, error: null };
}

function resolveWorkspaceFile(workspace: string, relative: string) {
  const root = path.resolve(workspace);
  const target = path.resolve(root, relative);
  const rel = path.relative(root, target);
  if (!relative || !rel || rel === ".." || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
    throw new Error("文件路径超出了工作区范围");
  }

  let cursor = root;
  const parts = rel.split(path.sep);
  let stat: fs.Stats;
  for (const [index, part] of parts.entries()) {
    cursor = path.join(cursor, part);
    try {
      stat = fs.lstatSync(cursor);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      throw new Error(code === "ENOENT" ? "文件不存在" : "无法读取文件");
    }
    if (stat.isSymbolicLink()) throw new Error("不支持读取符号链接文件");
    if (index < parts.length - 1 && !stat.isDirectory()) throw new Error("文件路径无效");
  }

  if (!stat!.isFile()) throw new Error("目标不是普通文件");
  return {
    target,
    name: path.basename(target),
    mediaType: FILE_MEDIA_TYPES[path.extname(target).toLowerCase()] ?? "application/octet-stream",
    stat: stat!,
  };
}

/** Inspect a regular workspace file without loading its contents into memory. */
export function getWorkspaceFileInfo(workspace: string, relative: string): WorkspaceFileInfo {
  const { name, mediaType, stat } = resolveWorkspaceFile(workspace, relative);
  return { name, mediaType, size: stat.size };
}

/** Read one bounded workspace file for an image preview or user-initiated download. */
export function readWorkspaceFile(
  workspace: string,
  relative: string,
  purpose: "preview" | "download" = "download",
): WorkspaceFileData {
  const { target, name, mediaType, stat } = resolveWorkspaceFile(workspace, relative);
  if (purpose === "preview" && !PREVIEW_MEDIA_TYPES.has(mediaType)) {
    throw new Error("此文件类型不支持预览");
  }

  const maxBytes = purpose === "preview" ? MAX_PREVIEW_BYTES : MAX_WORKSPACE_DOWNLOAD_BYTES;
  if (stat.size > maxBytes) {
    throw new Error(purpose === "preview" ? "图片超过预览大小限制" : "文件超过 24 MB 下载限制");
  }

  const bytes = fs.readFileSync(target);
  return {
    name,
    mediaType,
    size: bytes.length,
    dataUrl: `data:${mediaType};base64,${bytes.toString("base64")}`,
  };
}
