import { atomicWriteFileSync } from "./atomicWrite";
import fs from "node:fs";
import path from "node:path";

/**
 * Session persistence.
 *
 * One JSONL file per session, first line is the header, every following line is
 * a message. JSONL rather than a single JSON document because appending is the
 * common operation and a half-written turn should not destroy earlier history.
 */

import { DEFAULT_REASONING_LEVEL, DEFAULT_SESSION_TITLE, isContextWindow, type ReasoningLevel, type SessionMeta, type StoredMessage, type TokenUsage } from "./sessionTypes";
import type { SchedulePlan } from "./schedule";
import { requireId } from "./ipcGuards";

export type { SessionMeta, StoredMessage };

export type SessionListMode = "active" | "archived" | "deleted";

/** Deleted transcripts stay recoverable for three days. */
export const SESSION_DELETED_RETENTION_MS = 3 * 24 * 60 * 60 * 1000;

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export class SessionStore {
  private readonly dir: string;
  private readonly deletedDir: string;

  /**
   * Cached header line per session id.
   *
   * Appending used to re-read the whole transcript just to update one field,
   * which made a 200-message session quadratic. The header is the only mutable
   * line, so it is cached here and patched in place.
   */
  private readonly headerCache = new Map<string, SessionMeta>();
  private readonly deletedHeaderCache = new Map<string, SessionMeta>();

  /**
   * Last time the header was flushed per session, in epoch ms.
   *
   * Opening a file for writing on Windows costs ~10ms, so touching the header on
   * every appended message dominated the append itself. The timestamp is only
   * for list ordering, so it is flushed at most once per second — the file is
   * still always complete and parseable, just not microsecond-fresh.
   */
  private readonly headerFlushedAt = new Map<string, number>();

  /**
   * Last timestamp this process stamped onto a header.
   *
   * Touches must be strictly increasing. Two messages sent within the same
   * millisecond otherwise share an `updatedAt`, and `list()` falls back to the
   * id tie-break — putting the older conversation on top of the sidebar. The
   * in-memory order is what the user sees immediately after sending, so it has
   * to be right even when the clock is too coarse to separate the two writes.
   */
  private lastTouchMs = 0;

  /**
   * File size this process last left each session at.
   *
   * Used to detect an out-of-band write without stat-ing on every append: a
   * mismatch means the tail may be corrupt and is worth re-checking.
   */
  private readonly expectedSize = new Map<string, number>();

  /** Directory fingerprint that produced `listSnapshot`. */
  private listFingerprint: string | null = null;
  private listSnapshot: SessionMeta[] | null = null;
  private deletedListFingerprint: string | null = null;
  private deletedListSnapshot: SessionMeta[] | null = null;

  private static readonly HEADER_FLUSH_MS = 1000;

  constructor(dir: string) {
    this.dir = dir;
    this.deletedDir = path.join(path.dirname(dir), `${path.basename(dir)}-deleted`);
    fs.mkdirSync(this.dir, { recursive: true });
    this.pruneDeleted();
    // Also clean while the app stays open. Startup and recycle-bin listing call
    // pruneDeleted too, so sessions still expire if the process was closed.
    const cleanupTimer = setInterval(() => this.pruneDeleted(), 60_000);
    cleanupTimer.unref();
  }

  private file(id: string): string {
    return path.join(this.dir, `${requireId(id)}.jsonl`);
  }

  private deletedFile(id: string): string {
    return path.join(this.deletedDir, `${requireId(id)}.jsonl`);
  }

  get(id: string): SessionMeta | null {
    try {
      const safeId = requireId(id);
      return this.readMeta(safeId) ?? this.readDeletedMeta(safeId);
    } catch {
      return null;
    }
  }

  create(agentId: string, workspace: string, title = DEFAULT_SESSION_TITLE): SessionMeta {
    const now = new Date().toISOString();
    const meta: SessionMeta = {
      id: newId(),
      agentId,
      workspace,
      reasoningLevel: DEFAULT_REASONING_LEVEL,
      title,
      createdAt: now,
      updatedAt: now,
    };
    const written = atomicWriteFileSync(this.file(meta.id), JSON.stringify({ kind: "header", ...meta }) + "\n");
    if (!written.ok) throw new Error(`无法创建会话：${written.error}`);
    this.headerCache.set(meta.id, meta);
    return meta;
  }

  append(id: string, message: StoredMessage): void {
    // The file's mtime changes on append, so the next list() would recompute
    // anyway; clearing eagerly keeps the very next call correct even when the
    // filesystem reports a coarse mtime.
    this.listSnapshot = null;
    const entry = { kind: "message", ...message, at: message.at ?? new Date().toISOString() };
    const file = this.file(id);

    // A process killed mid-write can leave a line without its trailing newline.
    // Appending straight after it glues the next message onto the fragment, so
    // the corrupt line takes every later message with it.
    //
    // Verifying the tail costs an open/read/close (~10ms on Windows) and would
    // dominate a long transcript, so it only runs when the file is not the size
    // this process left it at — i.e. someone else wrote to it. Our own appends
    // always end with a newline.
    const payload = JSON.stringify(entry) + "\n";
    const expected = this.expectedSize.get(id);
    if (expected === undefined || fs.statSync(file).size !== expected) {
      this.ensureTrailingNewline(file);
    }

    fs.appendFileSync(file, payload, "utf8");
    try {
      this.expectedSize.set(id, fs.statSync(file).size);
    } catch {
      this.expectedSize.delete(id);
    }

    // Rewriting the whole file on every append turned a 200-message transcript
    // into 200 full rewrites. Only the header line needs updating, so it is
    // patched in place when the new timestamp is the same length as the old one
    // — always true for ISO-8601 — and rewritten only when it is not.
    this.touchHeader(id);
  }

  /**
   * Make sure the file ends with a newline before appending.
   *
   * Costs one small read at the tail; skipped entirely when the file is empty or
   * already well-formed, which is the normal case.
   */
  private ensureTrailingNewline(file: string): void {
    let fd: number | null = null;
    try {
      fd = fs.openSync(file, "r+");
      const size = fs.fstatSync(fd).size;
      if (size === 0) return;

      const last = Buffer.alloc(1);
      fs.readSync(fd, last, 0, 1, size - 1);
      if (last[0] === 0x0a) return;

      fs.writeSync(fd, "\n", size, "utf8");
    } catch {
      // A missing file is created by the append itself; other errors surface there.
    } finally {
      if (fd !== null) {
        try {
          fs.closeSync(fd);
        } catch {
          // Already closed.
        }
      }
    }
  }

  private touchHeader(id: string): void {
    const meta = this.readMeta(id);
    if (!meta) return;

    // Strictly increasing, so two sends in the same millisecond still reorder.
    const stamp = Math.max(Date.now(), this.lastTouchMs + 1);
    this.lastTouchMs = stamp;
    const next: SessionMeta = { ...meta, updatedAt: new Date(stamp).toISOString() };

    // The in-memory header is updated immediately so the sidebar reorders the
    // moment a message is sent. Only the disk write is throttled: rewriting the
    // header costs an open/write/close on Windows (~10ms), and the timestamp is
    // only used for ordering, so a sub-second lag on disk is harmless.
    this.headerCache.set(id, next);
    this.listSnapshot = null;

    const now = Date.now();
    const lastFlush = this.headerFlushedAt.get(id) ?? 0;
    if (now - lastFlush < SessionStore.HEADER_FLUSH_MS) return;
    this.headerFlushedAt.set(id, now);

    const oldHeader = JSON.stringify({ kind: "header", ...meta });
    const newHeader = JSON.stringify({ kind: "header", ...next });

    // ISO-8601 timestamps are fixed width, so the replacement is the same byte
    // length and can be written over the old header without moving anything.
    if (oldHeader.length === newHeader.length) {
      try {
        const fd = fs.openSync(this.file(id), "r+");
        try {
          fs.writeSync(fd, newHeader, 0, "utf8");
        } finally {
          fs.closeSync(fd);
        }
        return;
      } catch {
        // Fall through to the full rewrite below.
      }
    }

    // The fallback rewrites the entire transcript to change one line. Doing that
    // with a plain write means a crash mid-write destroys every message in the
    // session, so it goes through the atomic path instead.
    const lines = fs.readFileSync(this.file(id), "utf8").split("\n").filter(Boolean);
    lines[0] = newHeader;
    const result = atomicWriteFileSync(this.file(id), lines.join("\n") + "\n");
    if (result.ok) {
      this.expectedSize.set(id, result.bytes);
    }
    this.headerCache.set(id, next);
  }

  private readMeta(id: string): SessionMeta | null {
    return this.readMetaAt(this.file(id), id, this.headerCache);
  }

  private readDeletedMeta(id: string): SessionMeta | null {
    return this.readMetaAt(this.deletedFile(id), id, this.deletedHeaderCache);
  }

  private readMetaAt(file: string, id: string, cache: Map<string, SessionMeta>): SessionMeta | null {
    const cached = cache.get(id);
    if (cached) return cached;

    try {
      const first = this.readFirstLine(file);
      if (!first) return null;
      const parsed = JSON.parse(first);
      if (parsed?.kind !== "header") return this.recoverMeta(file, id, null, cache);
      const meta = parsed as SessionMeta;
      cache.set(id, meta);
      return meta;
    } catch {
      // A corrupt header used to make the whole session vanish from the list,
      // even though every message was still on disk. That reads as "my history
      // disappeared" — the worst possible outcome for a transcript store. The
      // messages are the data; the header is metadata, so it is rebuilt.
      return this.recoverMeta(file, id, null, cache);
    }
  }

  /**
   * Rebuild a header from the transcript when the stored one is unreadable.
   *
   * Only the header line is treated as disposable: message lines are validated
   * individually by `messages()`, so a session with a damaged first line is
   * still a readable session.
   */
  private recoverMeta(
    file: string,
    id: string,
    fallback: SessionMeta | null,
    cache: Map<string, SessionMeta>,
  ): SessionMeta | null {
    try {
      const raw = fs.readFileSync(file, "utf8");
      const lines = raw.split("\n").filter(Boolean);
      // Skip a header-shaped first line even if it did not parse: it is the
      // damaged metadata, not a message.
      const body = lines.length > 0 && lines[0]!.includes('"kind":"header"') ? lines.slice(1) : lines;

      let firstAt: string | null = null;
      let lastAt: string | null = null;
      for (const line of body) {
        try {
          const parsed = JSON.parse(line);
          if (parsed?.kind !== "message") continue;
          if (typeof parsed.at === "string") {
            if (!firstAt) firstAt = parsed.at;
            lastAt = parsed.at;
          }
        } catch {
          // Same rule as messages(): one bad line does not invalidate the rest.
        }
      }

      if (!firstAt && !fallback) return null;

      const meta: SessionMeta = {
        id,
        // The agent and workspace are not recoverable from message lines, so the
        // recovered session falls back to the first agent and no workspace. That
        // is still better than hiding the transcript.
        agentId: fallback?.agentId ?? "humanize",
        workspace: fallback?.workspace ?? "",
        title: fallback?.title ?? "（已恢复的会话）",
        createdAt: fallback?.createdAt ?? firstAt ?? new Date().toISOString(),
        updatedAt: lastAt ?? new Date().toISOString(),
      };
      cache.set(id, meta);
      return meta;
    } catch {
      return null;
    }
  }

  /** Read only the header line, not the whole transcript. */
  private readFirstLine(file: string): string | null {
    let fd: number | null = null;
    try {
      fd = fs.openSync(file, "r");
      const chunk = Buffer.alloc(4096);
      const read = fs.readSync(fd, chunk, 0, chunk.length, 0);
      if (read <= 0) return null;
      const text = chunk.subarray(0, read).toString("utf8");
      const newline = text.indexOf("\n");
      return newline === -1 ? text : text.slice(0, newline);
    } catch {
      return null;
    } finally {
      if (fd !== null) {
        try {
          fs.closeSync(fd);
        } catch {
          // Already closed.
        }
      }
    }
  }

  messages(id: string): StoredMessage[] {
    try {
      const safeId = requireId(id);
      const file = this.file(safeId);
      const lines = fs.readFileSync(file, "utf8").split("\n").filter(Boolean);
      const out: StoredMessage[] = [];
      for (const line of lines.slice(1)) {
        try {
          const parsed = JSON.parse(line);
          if (parsed?.kind === "message") {
            const artifacts = Array.isArray(parsed.artifacts)
              ? parsed.artifacts.filter((item: unknown) => {
                  if (!item || typeof item !== "object") return false;
                  const artifact = item as Record<string, unknown>;
                  const workspacePath = artifact.source === "workspace"
                    && typeof artifact.path === "string"
                    && !path.isAbsolute(artifact.path)
                    && !path.win32.isAbsolute(artifact.path)
                    && artifact.path.split(/[\\/]/).every((part) => part && part !== "." && part !== "..")
                    && (artifact.workspace === undefined || typeof artifact.workspace === "string");
                  const generatedPath = artifact.source === undefined
                    && typeof artifact.path === "string"
                    && path.basename(artifact.path) === artifact.path;
                  return (workspacePath || generatedPath)
                    && typeof artifact.name === "string"
                    && typeof artifact.mediaType === "string"
                    && typeof artifact.size === "number"
                    && Number.isFinite(artifact.size)
                    && artifact.size >= 0
                    && (artifact.workspace === undefined || typeof artifact.workspace === "string");
                })
              : undefined;
            out.push({
              role: parsed.role,
              text: parsed.text,
              at: parsed.at,
              ...(typeof parsed.thinking === "string" && parsed.thinking ? { thinking: parsed.thinking } : {}),
              ...(isStoredUsage(parsed.usage) ? { usage: parsed.usage } : {}),
              ...(parsed.usageStatus === "reported" || parsed.usageStatus === "not_reported"
                ? { usageStatus: parsed.usageStatus }
                : {}),
              ...(artifacts?.length ? { artifacts } : {}),
            });
          }
        } catch {
          // A corrupt line is skipped; the rest of the transcript stays usable.
        }
      }
      return out;
    } catch {
      return [];
    }
  }

  /**
   * Text of every message in every listed session, for full-text search.
   *
   * Reading every transcript on each keystroke would be wasteful, so the caller
   * (IPC) caches the result and only refreshes when the session list changes.
   * Archived sessions are included: a student searching for an old answer does
   * not remember whether they archived that conversation.
   */
  searchText(mode: SessionListMode = "active"): { sessionId: string; messages: StoredMessage[] }[] {
    return this.list(mode).map((meta) => ({
      sessionId: meta.id,
      messages: this.messages(meta.id),
    }));
  }

  /** Every active session with its header and transcript, for usage aggregation. */
  usageInputs(): { meta: SessionMeta; messages: StoredMessage[] }[] {
    return this.list("active").map((meta) => ({
      meta,
      messages: this.messages(meta.id),
    }));
  }

  /**
   * All sessions, newest first.
   *
   * Headers are cached, but the cache is keyed by a cheap directory fingerprint
   * (names + mtimes). Without it the cache would keep serving a stale list after
   * the user edits a transcript from outside the app, and with it a plain list()
   * costs one readdir instead of one read per session.
   */
  list(mode: SessionListMode = "active"): SessionMeta[] {
    if (mode === "deleted") return this.listDeleted();

    try {
      const names = fs.readdirSync(this.dir).filter((f) => f.endsWith(".jsonl"));
      const fingerprint = this.directoryFingerprint(names);

      if (fingerprint === this.listFingerprint && this.listSnapshot) {
        return this.filterList(this.listSnapshot, mode);
      }

      // Drop cached headers for files that disappeared so memory does not grow
      // across a long session.
      const live = new Set(names.map((n) => n.replace(/\.jsonl$/, "")));
      for (const id of this.headerCache.keys()) {
        if (!live.has(id)) {
          this.headerCache.delete(id);
          this.headerFlushedAt.delete(id);
        }
      }

      const all = names
        .map((f) => this.readMeta(f.replace(/\.jsonl$/, "")))
        .filter((m): m is SessionMeta => m !== null)
        // Tie-break on id. Sessions created in the same second share an
        // updatedAt, and without a second key the order falls back to readdir —
        // which differs between runs, so the sidebar reshuffles for no reason.
        .sort(
          (a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
            || b.updatedAt.localeCompare(a.updatedAt)
            || a.id.localeCompare(b.id),
        );

      this.listFingerprint = fingerprint;
      this.listSnapshot = all;
      return this.filterList(all, mode);
    } catch {
      return [];
    }
  }

  private filterList(list: SessionMeta[], mode: Exclude<SessionListMode, "deleted">): SessionMeta[] {
    return list.filter((meta) => {
      if (meta.deletedAt) return false;
      return mode === "archived" ? meta.archived === true : meta.archived !== true;
    });
  }

  private listDeleted(): SessionMeta[] {
    this.pruneDeleted();
    try {
      const names = fs.readdirSync(this.deletedDir).filter((f) => f.endsWith(".jsonl"));
      const fingerprint = this.directoryFingerprint(names, this.deletedDir);
      if (fingerprint === this.deletedListFingerprint && this.deletedListSnapshot) {
        return this.deletedListSnapshot;
      }

      const live = new Set(names.map((n) => n.replace(/\.jsonl$/, "")));
      for (const id of this.deletedHeaderCache.keys()) {
        if (!live.has(id)) this.deletedHeaderCache.delete(id);
      }

      const list = names
        .map((f) => this.readDeletedMeta(f.replace(/\.jsonl$/, "")))
        .filter((m): m is SessionMeta => m !== null)
        .sort((a, b) => (b.deletedAt ?? "").localeCompare(a.deletedAt ?? "") || a.id.localeCompare(b.id));

      this.deletedListFingerprint = fingerprint;
      this.deletedListSnapshot = list;
      return list;
    } catch {
      return [];
    }
  }

  /**
   * Names plus the directory's own mtime.
   *
   * One stat per file made a warm list() slower than the uncached version
   * (73ms vs 1ms for 500 sessions), which defeats the purpose. The directory
   * mtime changes on create/delete/rename — the operations that alter the set of
   * sessions — and a per-file edit is already handled by clearing the snapshot
   * on append/truncate/rename.
   */
  private directoryFingerprint(names: readonly string[], directory = this.dir): string {
    let hash = 2166136261;
    for (const name of names) {
      for (let i = 0; i < name.length; i++) {
        hash ^= name.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
    }
    try {
      const stat = fs.statSync(directory);
      hash ^= stat.mtimeMs | 0;
      hash = Math.imul(hash, 16777619);
    } catch {
      // Fall back to names only.
    }
    return String(hash >>> 0);
  }

  /**
   * Drop everything after `keep` messages.
   *
   * Regenerating an answer must not append a second reply next to the discarded
   * one; the transcript has to read as if the first attempt never happened.
   */
  truncate(id: string, keep: number): void {
    if (keep < 0) return;
    this.listSnapshot = null;
    const file = this.file(id);
    let lines: string[];
    try {
      lines = fs.readFileSync(file, "utf8").split("\n").filter(Boolean);
    } catch {
      return;
    }

    const header = lines[0];
    if (!header) return;
    const body = lines.slice(1, keep + 1);
    const next = [header, ...body].join("\n") + "\n";
    const written = atomicWriteFileSync(file, next);
    if (!written.ok) throw new Error(`无法截断会话：${written.error}`);

    // The file was rewritten from scratch, so the size this process expected is
    // stale — without this the next append would run a pointless tail check.
    this.expectedSize.set(id, Buffer.byteLength(next, "utf8"));

    // Truncating is a user-visible edit ("retry" discards the old answer), so the
    // session should move to the top of the list just like an append does.
    this.touchHeader(id);
  }

  /**
   * Replace the transcript with a summary plus the messages kept verbatim.
   *
   * Compaction is destructive on purpose: the point is to stop paying for the old
   * turns on every request. The caller has already produced the summary, so this
   * only does the file rewrite — no model call, no policy decision.
   *
   * The summary is written as a single assistant message rather than a synthetic
   * system turn, because every provider accepts an assistant turn and a bare
   * system message mid-conversation is rejected by some of them.
   */
  replaceWithCompact(
    id: string,
    summary: string,
    keep: readonly StoredMessage[],
  ): void {
    this.listSnapshot = null;
    const file = this.file(id);
    let lines: string[];
    try {
      lines = fs.readFileSync(file, "utf8").split("\n").filter(Boolean);
    } catch {
      return;
    }
    const header = lines[0];
    if (!header) return;

    const now = new Date().toISOString();
    const summaryLine = JSON.stringify({
      role: "assistant",
      text: summary,
      at: now,
      compacted: true,
    });
    const keepLines = keep.map((message) => JSON.stringify(message));
    const next = [header, summaryLine, ...keepLines].join("\n") + "\n";
    const written = atomicWriteFileSync(file, next);
    if (!written.ok) throw new Error(`无法写入压缩结果：${written.error}`);

    this.expectedSize.set(id, Buffer.byteLength(next, "utf8"));
    this.touchHeader(id);
  }

  rename(id: string, title: string): void {
    this.listSnapshot = null;
    const meta = this.readMeta(id);
    if (!meta) return;
    const next: SessionMeta = { ...meta, title, updatedAt: new Date().toISOString() };
    const lines = fs.readFileSync(this.file(id), "utf8").split("\n").filter(Boolean);
    lines[0] = JSON.stringify({ kind: "header", ...next });
    const written = atomicWriteFileSync(this.file(id), lines.join("\n") + "\n");
    if (!written.ok) throw new Error(`无法重命名会话：${written.error}`);
    this.headerCache.set(id, next);
    this.expectedSize.set(id, written.bytes);
  }

  setModelChannel(id: string, channelId: string | null): boolean {
    const meta = this.readMeta(id);
    if (!meta) return false;

    const next: SessionMeta = { ...meta };
    if (channelId) next.modelChannelId = channelId;
    else delete next.modelChannelId;

    const lines = fs.readFileSync(this.file(id), "utf8").split("\n").filter(Boolean);
    if (!lines[0]) return false;
    lines[0] = JSON.stringify({ kind: "header", ...next });
    const written = atomicWriteFileSync(this.file(id), lines.join("\n") + "\n");
    if (!written.ok) throw new Error("无法保存会话模型：" + written.error);

    this.headerCache.set(id, next);
    this.expectedSize.set(id, written.bytes);
    this.listSnapshot = null;
    return true;
  }

  setReasoningLevel(id: string, reasoningLevel: ReasoningLevel): boolean {
    const meta = this.readMeta(id);
    if (!meta) return false;

    const next: SessionMeta = { ...meta, reasoningLevel };
    const lines = fs.readFileSync(this.file(id), "utf8").split("\n").filter(Boolean);
    if (!lines[0]) return false;
    lines[0] = JSON.stringify({ kind: "header", ...next });
    const written = atomicWriteFileSync(this.file(id), lines.join("\n") + "\n");
    if (!written.ok) throw new Error("无法保存会话推理等级：" + written.error);

    this.headerCache.set(id, next);
    this.expectedSize.set(id, written.bytes);
    this.listSnapshot = null;
    return true;
  }

  setContextWindow(id: string, contextWindow: number | null): boolean {
    const meta = this.readMeta(id);
    if (!meta) return false;
    if (contextWindow !== null && !isContextWindow(contextWindow)) return false;

    const next: SessionMeta = { ...meta };
    if (contextWindow === null) delete next.contextWindow;
    else next.contextWindow = contextWindow;
    const lines = fs.readFileSync(this.file(id), "utf8").split("\n").filter(Boolean);
    if (!lines[0]) return false;
    lines[0] = JSON.stringify({ kind: "header", ...next });
    const written = atomicWriteFileSync(this.file(id), lines.join("\n") + "\n");
    if (!written.ok) throw new Error("无法保存会话上下文窗口：" + written.error);

    this.headerCache.set(id, next);
    this.expectedSize.set(id, written.bytes);
    this.listSnapshot = null;
    return true;
  }

  setSchedule(id: string, schedule: SchedulePlan): boolean {
    return this.updateMeta(id, (meta) => ({ ...meta, schedule }));
  }

  /** Mark a session hidden from the main sidebar without moving its transcript. */
  archive(id: string, archived = true): boolean {
    return this.updateMeta(id, (meta) => {
      if (archived) return { ...meta, archived: true };
      const next = { ...meta };
      delete next.archived;
      return next;
    });
  }

  /** Keep a session above other sessions in its list. */
  pin(id: string, pinned = true): boolean {
    return this.updateMeta(id, (meta) => {
      if (pinned) return { ...meta, pinned: true };
      const next = { ...meta };
      delete next.pinned;
      return next;
    });
  }

  /** Restore an archived session to the active sidebar. */
  restoreArchived(id: string): boolean {
    return this.archive(id, false);
  }

  /** Move a deleted transcript back to its original sessions directory. */
  restoreDeleted(id: string): boolean {
    const source = this.deletedFile(id);
    const target = this.file(id);
    if (!fs.existsSync(source)) return false;
    if (fs.existsSync(target)) throw new Error("无法恢复：活动会话中已存在相同 ID");

    const meta = this.readDeletedMeta(id);
    if (!meta) return false;
    const next = { ...meta };
    delete next.deletedAt;
    const lines = fs.readFileSync(source, "utf8").split("\n").filter(Boolean);
    if (!lines[0]) return false;
    lines[0] = JSON.stringify({ kind: "header", ...next });
    const written = atomicWriteFileSync(source, lines.join("\n") + "\n");
    if (!written.ok) throw new Error("无法恢复会话：" + written.error);

    try {
      fs.renameSync(source, target);
    } catch (error) {
      const rollbackLines = fs.readFileSync(source, "utf8").split("\n").filter(Boolean);
      rollbackLines[0] = JSON.stringify({ kind: "header", ...meta });
      atomicWriteFileSync(source, rollbackLines.join("\n") + "\n");
      this.deletedHeaderCache.set(id, meta);
      throw error;
    }
    this.deletedHeaderCache.delete(id);
    this.headerCache.set(id, next);
    this.expectedSize.set(id, written.bytes);
    this.listSnapshot = null;
    this.deletedListSnapshot = null;
    this.deletedListFingerprint = null;
    return true;
  }

  /** Move a live transcript to the recycle bin instead of deleting it forever. */
  delete(id: string): void {
    const safeId = requireId(id);
    const source = this.file(safeId);
    if (!fs.existsSync(source)) return;
    const destination = this.deletedFile(safeId);
    if (fs.existsSync(destination)) throw new Error("无法删除：回收站中已存在相同 ID");

    const meta = this.readMeta(safeId);
    if (!meta) {
      // A broken header is still user data. Give it recoverable metadata instead
      // of silently destroying the transcript when the user clicks delete.
      const now = new Date().toISOString();
      const fallback: SessionMeta = {
        id: safeId,
        agentId: "humanize",
        workspace: "",
        title: "（无法读取的会话）",
        createdAt: now,
        updatedAt: now,
        deletedAt: now,
      };
      const raw = fs.readFileSync(source, "utf8");
      const lines = raw.split("\n").filter(Boolean);
      lines.unshift(JSON.stringify({ kind: "header", ...fallback }));
      const written = atomicWriteFileSync(source, lines.join("\n") + "\n");
      if (!written.ok) throw new Error("无法删除会话：" + written.error);
      fs.mkdirSync(this.deletedDir, { recursive: true });
      fs.renameSync(source, destination);
      this.clearActiveCache(safeId);
      this.deletedHeaderCache.set(safeId, fallback);
      this.deletedListSnapshot = null;
      this.deletedListFingerprint = null;
      return;
    }

    fs.mkdirSync(this.deletedDir, { recursive: true });
    const next: SessionMeta = { ...meta, deletedAt: new Date().toISOString() };
    const lines = fs.readFileSync(source, "utf8").split("\n").filter(Boolean);
    if (!lines[0]) return;
    lines[0] = JSON.stringify({ kind: "header", ...next });
    const written = atomicWriteFileSync(source, lines.join("\n") + "\n");
    if (!written.ok) throw new Error("无法删除会话：" + written.error);

    try {
      fs.renameSync(source, destination);
    } catch (error) {
      const rollbackLines = fs.readFileSync(source, "utf8").split("\n").filter(Boolean);
      rollbackLines[0] = JSON.stringify({ kind: "header", ...meta });
      const rollback = atomicWriteFileSync(source, rollbackLines.join("\n") + "\n");
      if (rollback.ok) this.headerCache.set(safeId, meta);
      throw error;
    }
    this.clearActiveCache(safeId);
    this.deletedHeaderCache.set(safeId, next);
    this.deletedListSnapshot = null;
    this.deletedListFingerprint = null;
  }

  /** Remove recycle-bin entries older than the retention window. */
  pruneDeleted(now = Date.now()): number {
    let removed = 0;
    let names: string[];
    try {
      names = fs.readdirSync(this.deletedDir).filter((f) => f.endsWith(".jsonl"));
    } catch {
      return 0;
    }

    for (const name of names) {
      const id = name.replace(/\.jsonl$/, "");
      try {
        const meta = this.readDeletedMeta(id);
        const deletedAt = meta?.deletedAt ? Date.parse(meta.deletedAt) : NaN;
        if (!Number.isFinite(deletedAt) || now - deletedAt < SESSION_DELETED_RETENTION_MS) continue;
        fs.rmSync(this.deletedFile(id), { force: true });
        this.deletedHeaderCache.delete(id);
        removed += 1;
      } catch {
        // A locked entry remains visible and can be retried on the next listing.
      }
    }

    if (removed > 0) {
      this.deletedListSnapshot = null;
      this.deletedListFingerprint = null;
    }
    return removed;
  }

  private updateMeta(id: string, change: (meta: SessionMeta) => SessionMeta): boolean {
    const meta = this.readMeta(id);
    if (!meta) return false;
    const next = change(meta);
    const lines = fs.readFileSync(this.file(id), "utf8").split("\n").filter(Boolean);
    if (!lines[0]) return false;
    lines[0] = JSON.stringify({ kind: "header", ...next });
    const written = atomicWriteFileSync(this.file(id), lines.join("\n") + "\n");
    if (!written.ok) throw new Error("无法更新会话：" + written.error);
    this.headerCache.set(id, next);
    this.expectedSize.set(id, written.bytes);
    this.listSnapshot = null;
    this.listFingerprint = null;
    return true;
  }

  private clearActiveCache(id: string): void {
    this.listSnapshot = null;
    this.listFingerprint = null;
    this.headerCache.delete(id);
    this.headerFlushedAt.delete(id);
    this.expectedSize.delete(id);
  }
}

function isStoredUsage(value: unknown): value is TokenUsage {
  if (typeof value !== "object" || value === null) return false;
  const usage = value as Record<string, unknown>;
  return ["input", "output", "cacheRead", "cacheWrite", "totalTokens"].every(
    (key) => typeof usage[key] === "number" && Number.isFinite(usage[key]) && (usage[key] as number) >= 0,
  ) && (usage.reasoning === undefined || (
    typeof usage.reasoning === "number" && Number.isFinite(usage.reasoning) && usage.reasoning >= 0
  ));
}
