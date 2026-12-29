import fs from "node:fs";
import fsp from "node:fs/promises";
import { checkPattern } from "./regexSafety";
import { atomicWriteFile } from "./atomicWrite";
import { classifyFile } from "./fileKind";
import { moveToTrash, pruneTrash } from "./trash";
import path from "node:path";
import { spawn } from "node:child_process";
import { isInside, resolveWithinRoots } from "./paths";
import type { SchedulePlan, SchedulePlanDraft } from "./schedule";
import { ARTIFACT_FORMATS, createGeneratedArtifact, type ArtifactFormat } from "./generatedArtifacts";
import type { GeneratedArtifact } from "./sessionTypes";
import { getWorkspaceFileInfo, MAX_WORKSPACE_DOWNLOAD_BYTES } from "./workspaceFiles";
import { createPresentationArtifact } from "./presentationExport";

/**
 * Tool implementations.
 *
 * Every path-taking tool resolves through resolveWithinRoots first, so an agent
 * cannot reach outside its workspace by accident or by prompt injection. The
 * tool layer has no approval prompt — pi's model is "the tools you were given
 * are the tools you may use" — so this boundary is the only guard.
 */

/**
 * Tool execution scope.
 *
 * `roots` is a *write* boundary: an agent that produces files should only ever
 * create them inside its own subdirectory. Reads are scoped to `workspace`,
 * because an agent asked to plot a student's CSV has to be able to open that CSV
 * — fencing reads to the output directory would make the task impossible.
 */
export type ToolContext = {
  workspace: string;
  roots: readonly string[];
  /** App-owned location for downloadable files produced by export_file. */
  artifactDir?: string;
  /** Only the current conversation can supply existing image references. */
  getArtifacts?: () => readonly GeneratedArtifact[];
  /**
   * Aborts long-running work (currently `run_script`).
   *
   * The turn can be cancelled from the UI; a spawned script that keeps running
   * afterwards would survive the turn that started it.
   */
  signal?: AbortSignal;
  /**
   * Where deleted files go.
   *
   * Deletion is the only operation with no recovery, so it moves the target here
   * instead of unlinking it. Omitted in tests that only care about other tools.
   */
  trashDir?: string;
  /** Persists a structured schedule emitted by the schedule agent. */
  saveSchedule?: (draft: SchedulePlanDraft) => Promise<SchedulePlan>;
  /** Calls the configured image model and returns a downloadable workspace artifact. */
  generateImage?: (prompt: string) => Promise<ToolResult>;
};

export type ToolResult =
  | { ok: true; content: string; artifact?: GeneratedArtifact }
  | { ok: false; error: string };

const MAX_READ_BYTES = 400_000;
const MAX_OUTPUT = 30_000;
/** Total wall-clock budget for one grep call, in ms. */
const GREP_BUDGET_MS = 2000;
/** Longest line a regex is ever run against. */
const MAX_GREP_LINE = 2_000;
/** Hard cap on files returned by one find call. */
const MAX_FIND_HITS = 300;
/** Hard cap on entries returned by one directory listing. */
const MAX_LIST_ENTRIES = 200;
/** Bytes of script output retained before the stream is dropped. */
const MAX_SCRIPT_CAPTURE = 1_000_000;
const MAX_PRESENTATION_SPEC_CHARS = 250_000;
const NON_TEXT_FILE_EXTENSIONS = new Set([
  ".doc", ".docx", ".pdf", ".ppt", ".pptx", ".xls", ".xlsx",
  ".odg", ".odp", ".ods", ".odt", ".png", ".jpg", ".jpeg", ".gif", ".webp",
]);

/** Roots a write may land in. Falls back to the whole workspace. */
function writeRootsOf(ctx: ToolContext): string[] {
  return ctx.roots.length > 0
    ? ctx.roots.map((r) => path.resolve(ctx.workspace, r))
    : [path.resolve(ctx.workspace)];
}

/** Roots a read may start from: always the workspace. */
function readRootsOf(ctx: ToolContext): string[] {
  return [path.resolve(ctx.workspace)];
}

function resolveRead(ctx: ToolContext, input: string) {
  return resolveWithinRoots(input, readRootsOf(ctx));
}

function resolveWrite(ctx: ToolContext, input: string) {
  return resolveWithinRoots(input, writeRootsOf(ctx));
}

function workspaceFileDelivery(ctx: ToolContext, absolutePath: string) {
  const workspace = path.resolve(ctx.workspace);
  const resolved = path.resolve(absolutePath);
  if (!isInside(resolved, workspace) || resolved === workspace) {
    return { artifact: undefined, note: "文件路径不在当前工作区内，无法附加下载卡片。" };
  }

  const relative = path.relative(workspace, resolved).split(path.sep).join("/");
  try {
    const info = getWorkspaceFileInfo(workspace, relative);
    if (info.size > MAX_WORKSPACE_DOWNLOAD_BYTES) {
      return {
        artifact: undefined,
        note: `文件超过 24 MB 聊天下载限制（${info.size} 字节），请从工作区打开。`,
      };
    }
    return {
      artifact: { ...info, path: relative, source: "workspace" as const, workspace },
      note: "可在回复下方下载。",
    };
  } catch (error) {
    return {
      artifact: undefined,
      note: `暂时无法创建下载卡片：${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

function clamp(text: string): string {
  return text.length > MAX_OUTPUT
    ? text.slice(0, MAX_OUTPUT) + `\n… (truncated, ${text.length - MAX_OUTPUT} chars omitted)`
    : text;
}

export async function readFile(ctx: ToolContext, target: string): Promise<ToolResult> {
  const r = resolveRead(ctx, target);
  if (!r.ok) return { ok: false, error: `path rejected: ${r.reason}` };
  try {
    const stat = await fsp.stat(r.path);
    if (stat.isDirectory()) return { ok: false, error: "target is a directory" };
    if (stat.size > MAX_READ_BYTES) {
      return { ok: false, error: `file too large (${stat.size} bytes)` };
    }

    // Refuse binary rather than decode it. A 200 KB image read as UTF-8 becomes
    // ~50k tokens of replacement characters the model can do nothing with, and the
    // turn is wasted. The hint names the format so the message is actionable.
    const kind = classifyFile(r.path);
    if (kind.kind === "binary") {
      return {
        ok: false,
        error: `${kind.hint}，不是文本，read 无法解析。需要的话请用其他工具处理，或先转换格式。`,
      };
    }

    return { ok: true, content: await fsp.readFile(r.path, "utf8") };
  } catch (error) {
    return { ok: false, error: `read failed: ${String(error)}` };
  }
}

export async function writeFile(ctx: ToolContext, target: string, content: string): Promise<ToolResult> {
  const extension = path.extname(target).toLowerCase();
  if (NON_TEXT_FILE_EXTENSIONS.has(extension)) {
    return {
      ok: false,
      error: extension === ".docx"
        ? "write 只能写入文本，不能生成有效的 DOCX。请改用 export_file（format: docx，内容使用 Markdown）。"
        : `write 只能写入文本，不能生成有效的 ${extension.slice(1).toUpperCase()} 文件；当前可下载格式请使用 export_file。`,
    };
  }
  const r = resolveWrite(ctx, target);
  if (!r.ok) return { ok: false, error: `path rejected: ${r.reason}` };
  // Atomic: a crash mid-write must not leave a truncated file where the user had
  // working content. See atomicWrite.ts for why write-then-rename is the fix.
  const written = await atomicWriteFile(r.path, content);
  if (!written.ok) {
    return { ok: false, error: `write failed: ${written.error}` };
  }
  const delivery = workspaceFileDelivery(ctx, r.path);
  return {
    ok: true,
    content: `wrote ${written.bytes} bytes to ${r.path}；${delivery.note}`,
    ...(delivery.artifact ? { artifact: delivery.artifact } : {}),
  };
}

export function attachWorkspaceFile(ctx: ToolContext, target: string): ToolResult {
  // Accept paths shown by the workspace file tree as well as paths relative to
  // an agent's restricted output root (for example `figures/plot.png` or `plot.png`).
  const fromWorkspace = resolveWithinRoots(target, [path.resolve(ctx.workspace)]);
  const r = fromWorkspace.ok && writeRootsOf(ctx).some((root) => isInside(fromWorkspace.path, root))
    ? fromWorkspace
    : resolveWrite(ctx, target);
  if (!r.ok) return { ok: false, error: `path rejected: ${r.reason}` };

  const delivery = workspaceFileDelivery(ctx, r.path);
  if (!delivery.artifact) return { ok: false, error: delivery.note };
  return {
    ok: true,
    content: `已附加「${delivery.artifact.name}」，用户可在回复下方下载。`,
    artifact: delivery.artifact,
  };
}

export async function exportArtifact(
  ctx: ToolContext,
  filename: string,
  format: string,
  content: string,
): Promise<ToolResult> {
  if (!ctx.artifactDir) return { ok: false, error: "当前运行环境未配置文件导出目录" };
  if (!ARTIFACT_FORMATS.includes(format as ArtifactFormat)) {
    return { ok: false, error: `暂不支持 ${format} 格式，可导出 ${ARTIFACT_FORMATS.join("、")}` };
  }
  try {
    const result = await createGeneratedArtifact(ctx.artifactDir, {
      filename,
      format: format as ArtifactFormat,
      content,
    });
    return { ok: true, content: result.content, artifact: result.artifact };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function exportPresentation(
  ctx: ToolContext,
  filename: string,
  specJson: string,
): Promise<ToolResult> {
  if (!ctx.artifactDir) return { ok: false, error: "当前运行环境未配置文件导出目录" };
  if (specJson.length > MAX_PRESENTATION_SPEC_CHARS) {
    return { ok: false, error: `演示规格过长，上限 ${MAX_PRESENTATION_SPEC_CHARS} 个字符` };
  }
  try {
    const result = await createPresentationArtifact(ctx.artifactDir, {
      filename, specJson, workspace: ctx.workspace, artifacts: ctx.getArtifacts?.(),
    });
    return { ok: true, content: result.content, artifact: result.artifact };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function editFile(
  ctx: ToolContext,
  target: string,
  oldText: string,
  newText: string,
): Promise<ToolResult> {
  const r = resolveWrite(ctx, target);
  if (!r.ok) return { ok: false, error: `path rejected: ${r.reason}` };
  try {
    // Edit is a read-modify-write, so it inherits the read cap. Without this
    // check a 200MB file would be pulled into a single JS string just to replace
    // one line — the same hazard the read tool already refuses.
    const stat = await fsp.stat(r.path);
    if (stat.size > MAX_READ_BYTES) {
      return {
        ok: false,
        error: `文件过大，edit 会整份读入内存：${stat.size} 字节，上限 ${MAX_READ_BYTES}。改用 write 覆盖，或先拆分文件。`,
      };
    }

    const current = await fsp.readFile(r.path, "utf8");
    const first = current.indexOf(oldText);
    if (first === -1) {
      return { ok: false, error: "old text not found in file" };
    }

    // `String.replace` with a string argument replaces the first occurrence, which
    // silently edits the wrong place when the snippet appears more than once — and
    // the agent then believes the file says something it does not. Ambiguity has to
    // be an error, not a guess.
    const second = current.indexOf(oldText, first + oldText.length);
    if (second !== -1) {
      const lineOf = (index: number) => current.slice(0, index).split("\n").length;
      return {
        ok: false,
        error:
          `这段文本在文件中出现不止一次（第 ${lineOf(first)} 行和第 ${lineOf(second)} 行）。` +
          "请带上更多上下文让它唯一，或改用 write 覆盖整个文件。",
      };
    }

    // Same reasoning as write: an edit replaces the whole file, so it must not
    // leave a half-written one behind either.
    const next = current.slice(0, first) + newText + current.slice(first + oldText.length);
    const written = await atomicWriteFile(r.path, next);
    if (!written.ok) return { ok: false, error: `edit failed: ${written.error}` };
    const delivery = workspaceFileDelivery(ctx, r.path);
    return {
      ok: true,
      content: `edited ${r.path}；${delivery.note}`,
      ...(delivery.artifact ? { artifact: delivery.artifact } : {}),
    };
  } catch (error) {
    return { ok: false, error: `edit failed: ${String(error)}` };
  }
}

export async function deleteFile(ctx: ToolContext, target: string): Promise<ToolResult> {
  const r = resolveWrite(ctx, target);
  if (!r.ok) return { ok: false, error: `path rejected: ${r.reason}` };

  // The workspace itself is a capability boundary, not a deletable resource.
  // Even with a trash directory configured, moving the root would make every
  // project file disappear in one model tool call.
  if (path.resolve(r.path) === path.resolve(ctx.workspace)) {
    return { ok: false, error: "不能删除工作区根目录" };
  }

  // Move, do not unlink. A wrong path from the model would otherwise destroy a
  // subtree with no way back, and the whitelist model gives the user no per-call
  // approval to catch it.
  if (ctx.trashDir) {
    const moved = moveToTrash(r.path, ctx.trashDir);
    if (!moved.ok) return { ok: false, error: `delete failed: ${moved.error}` };
    // Pruning here keeps the cap enforced without a background timer that would
    // have to be cancelled on quit.
    pruneTrash(ctx.trashDir);
    return {
      ok: true,
      content: `deleted ${r.path}（已移入回收站，可恢复：${path.basename(moved.trashPath)}）`,
    };
  }

  // No trash directory configured: fall back to a real delete so the tool still
  // works, but the caller asked for that by omitting it.
  try {
    await fsp.rm(r.path, { recursive: true, force: true });
    return { ok: true, content: `deleted ${r.path}` };
  } catch (error) {
    return { ok: false, error: `delete failed: ${String(error)}` };
  }
}

export async function listDir(ctx: ToolContext, target = "."): Promise<ToolResult> {
  const r = resolveRead(ctx, target);
  if (!r.ok) return { ok: false, error: `path rejected: ${r.reason}` };
  try {
    const entries = await fsp.readdir(r.path, { withFileTypes: true });
    const visible = entries.filter((e) => !e.name.startsWith("."));
    const lines = visible
      .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name))
      .map((e) => (e.isDirectory() ? `${e.name}/` : e.name));

    // A folder with thousands of files would otherwise inject thousands of lines
    // into the model's context — expensive on every subsequent turn, and it
    // buries the few entries that matter. Directories sort first, so the cut
    // keeps the navigable part.
    if (lines.length > MAX_LIST_ENTRIES) {
      const shown = lines.slice(0, MAX_LIST_ENTRIES);
      const hidden = lines.length - MAX_LIST_ENTRIES;
      return {
        ok: true,
        content: `${shown.join("\n")}\n\n（还有 ${hidden} 项未列出，共 ${lines.length} 项。用 find 按名称筛选）`,
      };
    }

    return { ok: true, content: lines.join("\n") || "(empty)" };
  } catch (error) {
    return { ok: false, error: `list failed: ${String(error)}` };
  }
}

export async function findFiles(ctx: ToolContext, pattern: string, target = "."): Promise<ToolResult> {
  const r = resolveRead(ctx, target);
  if (!r.ok) return { ok: false, error: `path rejected: ${r.reason}` };
  const hits: string[] = [];
  const lower = pattern.toLowerCase();
  const deadline = Date.now() + GREP_BUDGET_MS;
  let capped = false;
  let aborted = false;

  async function walk(dir: string, depth: number) {
    // The cap has to be checked inside the loop as well as at entry, or a single
    // directory with many matching files overshoots it.
    if (depth > 8 || hits.length >= MAX_FIND_HITS) return;
    // A cancelled search must stop at the next entry rather than run to the
    // deadline. Without this the stop button does nothing visible for the whole
    // budget, which reads as a frozen app.
    if (ctx.signal?.aborted) {
      aborted = true;
      return;
    }
    if (Date.now() > deadline) {
      capped = true;
      return;
    }

    const entries = await fsp.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      if (hits.length >= MAX_FIND_HITS) {
        capped = true;
        return;
      }
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full, depth + 1);
      } else if (entry.name.toLowerCase().includes(lower)) {
        hits.push(path.relative(ctx.workspace, full));
      }
    }
  }

  try {
    // A file target is a valid request: "does this file match". walk() assumes a
    // directory and would throw ENOTDIR, which reads as "find failed" rather than
    // as an answer.
    const stat = await fsp.stat(r.path);
    if (stat.isFile()) {
      if (path.basename(r.path).toLowerCase().includes(lower)) {
        hits.push(path.relative(ctx.workspace, r.path));
      }
    } else {
      await walk(r.path, 0);
    }

    // Partial results are still results: a cancelled search says it was stopped
    // instead of silently returning a truncated list as if it were complete.
    if (aborted) {
      return {
        ok: false,
        error: `搜索已取消（已扫描到 ${hits.length} 条匹配）。`,
      };
    }

    const body = hits.join("\n") || "(no matches)";
    return {
      ok: true,
      content: capped
        ? `${body}\n\n（结果已截断到 ${MAX_FIND_HITS} 条）`
        : body,
    };
  } catch (error) {
    return { ok: false, error: `find failed: ${String(error)}` };
  }
}

/**
 * Grep with a hard deadline.
 *
 * The pattern comes from the model, so it is untrusted. A pathological pattern
 * such as `(x+x+)+y` backtracks exponentially and freezes the main process —
 * there is no crash to recover from, the whole app stops responding. Regex
 * evaluation is synchronous and cannot be interrupted, so the defence is to
 * bound the work before each test: short lines only, a total time budget, and a
 * hard cap on how much text is ever handed to the engine.
 */
export async function grepFiles(ctx: ToolContext, pattern: string, target = "."): Promise<ToolResult> {
  const r = resolveRead(ctx, target);
  if (!r.ok) return { ok: false, error: `path rejected: ${r.reason}` };
  // A catastrophic pattern freezes the main process, and a line-length cap does
  // not prevent it: (a+)+$ against 28 characters already takes ~22 seconds.
  const shape = checkPattern(pattern);
  if (!shape.ok) return { ok: false, error: shape.reason };

  let re: RegExp;
  try {
    re = new RegExp(pattern, "i");
  } catch {
    return { ok: false, error: "invalid regular expression" };
  }

  const hits: string[] = [];
  const deadline = Date.now() + GREP_BUDGET_MS;
  let timedOut = false;
  let aborted = false;

  /** Match one file's lines. Shared by the single-file path and the walk. */
  async function scanFile(full: string) {
    let text: string;
    try {
      text = await fsp.readFile(full, "utf8");
    } catch {
      return;
    }
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (hits.length > 200) return;
      // A cancelled grep stops at the next line, not at the deadline: otherwise
      // the stop button appears to do nothing for the whole budget.
      if (ctx.signal?.aborted) {
        aborted = true;
        return;
      }
      if (Date.now() > deadline) {
        timedOut = true;
        return;
      }
      const line = lines[i]!;
      // A very long line is the cheapest way to make a regex engine explode;
      // real source lines are short, so skipping them loses nothing useful.
      if (line.length > MAX_GREP_LINE) continue;
      if (re.test(line)) {
        hits.push(`${path.relative(ctx.workspace, full)}:${i + 1}: ${line.trim().slice(0, 160)}`);
      }
    }
  }
  async function walk(dir: string, depth: number) {
    if (depth > 6 || hits.length > 200 || timedOut || aborted) return;
    if (ctx.signal?.aborted) {
      aborted = true;
      return;
    }
    const entries = await fsp.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith(".") || hits.length > 200 || timedOut || aborted) continue;
      if (ctx.signal?.aborted) {
        aborted = true;
        return;
      }
      if (Date.now() > deadline) {
        timedOut = true;
        return;
      }
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full, depth + 1);
        continue;
      }
      if (!/\.(txt|md|json|ya?ml|csv|ts|tsx|js|jsx|py|java|xml|html|css)$/i.test(entry.name)) continue;

      const stat = await fsp.stat(full);
      if (stat.size > 200_000) continue;
      await scanFile(full);
    }
  }

  try {
    // The target may be a single file, not a directory. walk assumes a directory
    // and throws ENOTDIR otherwise, which surfaced as "grep failed" for a
    // perfectly valid request.
    const targetStat = await fsp.stat(r.path);
    if (targetStat.isFile()) {
      await scanFile(r.path);
    } else {
      await walk(r.path, 0);
    }
    if (aborted) {
      return { ok: false, error: `搜索已取消（已扫描到 ${hits.length} 条匹配）。` };
    }
    const body = clamp(hits.join("\n") || "(no matches)");
    return {
      ok: true,
      content: timedOut
        ? `${body}\n\n（搜索在 ${GREP_BUDGET_MS}ms 后停止，结果可能不完整）`
        : body,
    };
  } catch (error) {
    return { ok: false, error: `grep failed: ${String(error)}` };
  }
}

const ALLOWED_INTERPRETERS = new Set(["python", "python3", "py", "node"]);

/** Run a script file. Only whitelisted interpreters, only inside the workspace. */
export async function runScript(
  ctx: ToolContext,
  scriptPath: string,
  timeoutMs = 60_000,
): Promise<ToolResult> {
  // Running a script is a write-capability operation: the file must live in the
  // same restricted root as files this agent is allowed to produce. Otherwise a
  // pre-existing script anywhere in the workspace becomes executable code.
  const r = resolveWrite(ctx, scriptPath);
  if (!r.ok) return { ok: false, error: `path rejected: ${r.reason}` };

  const ext = path.extname(r.path).toLowerCase();
  const interpreter = ext === ".py" ? "python" : ext === ".js" || ext === ".mjs" ? "node" : null;
  if (!interpreter || !ALLOWED_INTERPRETERS.has(interpreter)) {
    return { ok: false, error: "only .py and .js/.mjs scripts may run" };
  }

  return new Promise<ToolResult>((resolve) => {
    let settled = false;
    const finish = (result: ToolResult) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    /**
     * Kill the whole tree, not just the interpreter.
     *
     * `child.kill()` signals one process. A Python script that spawns matplotlib's
     * font scan, or a Node script that shells out, leaves those grandchildren
     * running after the parent dies — they keep consuming CPU and can hold the
     * workspace files open. On Windows the reliable way is taskkill /T.
     */
    const killTree = () => {
      const pid = child.pid;
      if (pid === undefined) return;
      try {
        if (process.platform === "win32") {
          spawn("taskkill", ["/pid", String(pid), "/T", "/F"], {
            windowsHide: true,
            stdio: "ignore",
          }).on("error", () => {
            // taskkill missing or already gone; fall back to the direct kill.
            try { child.kill("SIGKILL"); } catch { /* already gone */ }
          });
        } else {
          // A detached process group lets us signal everything at once.
          try { process.kill(-pid, "SIGKILL"); } catch { child.kill("SIGKILL"); }
        }
      } catch {
        // Already gone.
      }
    };

    // Python on Windows defaults to the ANSI code page (GBK here), so a script
    // that prints Chinese raises UnicodeEncodeError and dies with no output.
    // Force UTF-8 on both the interpreter and the environment.
    const isPython = interpreter.startsWith("python");
    const args = isPython ? ["-X", "utf8", r.path] : [r.path];

    const child = spawn(interpreter, args, {
      cwd: ctx.workspace,
      windowsHide: true,
      env: {
        // Do not inherit API keys or other host secrets into model-controlled
        // code. Keep only the runtime values needed to find the interpreter and
        // emit deterministic UTF-8 output.
        PATH: process.env.PATH,
        SYSTEMROOT: process.env.SYSTEMROOT,
        TEMP: process.env.TEMP,
        TMP: process.env.TMP,
        PYTHONIOENCODING: "utf-8",
        PYTHONUTF8: "1",
      },
    });

    let out = "";
    let killedForTimeout = false;
    let aborted = false;
    let outputTruncated = false;

    // A model that writes an infinite loop must not freeze the turn. Kill the
    // process group and report the timeout as a normal tool error so the model
    // can correct the script instead of the app appearing hung.
    const timer = setTimeout(() => {
      killedForTimeout = true;
      killTree();
    }, timeoutMs);

    // The caller can abort a turn (the stop button). Without this the script keeps
    // running after the user has moved on, which is both surprising and a way to
    // accumulate orphaned processes across a session.
    const onAbort = () => {
      killedForTimeout = false;
      aborted = true;
      killTree();
    };
    ctx.signal?.addEventListener("abort", onAbort, { once: true });

    // Collect with a cap. clamp() at the end only trims the final string, so a
    // script printing a gigabyte would exhaust memory before ever reaching it.
    // Once the cap is hit we stop appending and note it in the result.
    const collect = (d: unknown) => {
      if (out.length >= MAX_SCRIPT_CAPTURE) {
        outputTruncated = true;
        return;
      }
      out += String(d);
      if (out.length > MAX_SCRIPT_CAPTURE) {
        out = out.slice(0, MAX_SCRIPT_CAPTURE);
        outputTruncated = true;
      }
    };
    child.stdout?.on("data", collect);
    child.stderr?.on("data", collect);
    child.on("error", (e) => {
      clearTimeout(timer);
      ctx.signal?.removeEventListener("abort", onAbort);

      // ENOENT here means the interpreter itself is missing, not that the script
      // is wrong. "spawn python ENOENT" tells the user nothing they can act on,
      // and the agent will usually retry the same call — so the message names the
      // fix instead.
      const code = (e as NodeJS.ErrnoException).code;
      if (code === "ENOENT") {
        finish({
          ok: false,
          error: isPython
            ? "没有找到 Python。请先安装 Python 3（安装时勾选 Add to PATH），或改用其它不需要 Python 的方式完成这一步。"
            : "没有找到 Node.js 运行环境，无法执行这个脚本。",
        });
        return;
      }
      finish({ ok: false, error: `脚本启动失败：${e.message}` });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      ctx.signal?.removeEventListener("abort", onAbort);
      const captured = out.trim() || "(no output)";
      const body = clamp(
        outputTruncated
          ? `${captured}\n\n（输出超过 ${MAX_SCRIPT_CAPTURE} 字节已截断）`
          : captured,
      );
      if (aborted) {
        finish({ ok: false, error: `脚本被用户中止\n${body}` });
        return;
      }
      if (killedForTimeout) {
        finish({
          ok: false,
          error: `脚本超过 ${Math.round(timeoutMs / 1000)} 秒被终止\n${body}`,
        });
        return;
      }
      finish(code === 0 ? { ok: true, content: body } : { ok: false, error: `exit ${code}\n${body}` });
    });
  });
}

export const TOOL_IMPLS = {
  read: readFile,
  write: writeFile,
  export_file: exportArtifact,
  export_presentation: exportPresentation,
  edit: editFile,
  delete: deleteFile,
  ls: listDir,
  find: findFiles,
  grep: grepFiles,
  "bash:python": runScript,
} as const;
