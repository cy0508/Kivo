import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Mentions, type MentionsHandle } from "@skyastrall/mentions-react";
import { isComposerEditorTarget, shouldSendOnEnter } from "./useEnterSendMode";
import ChannelPicker, { type ChannelChoice } from "./ChannelPicker";
import ContextMeter, { type ContextSnapshot } from "./ContextMeter";
import PromptTemplatesPopover, { draftToTemplate } from "./PromptTemplatesPopover";
import type { PromptTemplate } from "../../core/promptTemplates";
import { CloseIcon } from "./Icons";
import { filesFromClipboard } from "./attachmentFiles";
import type { ReasoningLevel } from "../../core/sessionTypes";
import { validateUploadBatch } from "../../core/attachmentLimits";

/**
 * Message composer.
 *
 * Layout follows PI-Web’s ChatInput: a rounded field holding the textarea, and
 * one control row beneath it split three ways — attachments and model on the
 * left, context in the middle, thinking/tools/sound on the right, with send at
 * the far end. That split is what keeps the row stable: controls grow and shrink
 * (a token count, a stop button) without pushing send out of place.
 *
 * Two triggers, both from PI-Desktop’s composer:
 *
 *   /  commands   — switch assistant, export the calendar, open settings
 *   @  files      — reference a workspace file by path
 *
 * The trigger engine is `@skyastrall/mentions-react` rather than hand-rolled caret
 * tracking: it handles contenteditable, IME composition, WAI-ARIA combobox
 * semantics and the async-data plumbing. Re-implementing that correctly is weeks
 * of edge cases.
 */

export type CommandItem = { id: string; label: string; hint?: string };
export type ComposerAttachment = { name: string; mediaType: string; size: number; data: string };

export type ComposerProps = {
  value: string;
  onChange: (next: string) => void;
  onSend: (attachments?: ComposerAttachment[]) => void;
  disabled: boolean;
  streaming: boolean;
  workspace: string | null;
  modelLabel: string;
  /** Channels offered by the composer's picker. */
  channels: ChannelChoice[];
  activeChannelId: string | null;
  /** Applies a channel choice immediately. */
  onPickChannel: (id: string) => void;
  reasoningLevel: ReasoningLevel;
  onPickReasoningLevel: (level: ReasoningLevel) => void;
  /** Context-window reading for this conversation. */
  context: ContextSnapshot | null;
  contextLoading: boolean;
  /** Summarise older turns; omitted when compaction is unavailable. */
  onCompact?: () => void;
  /** A compaction is running. */
  compacting?: boolean;
  onOpenSettings: () => void;
  onOpenImageGenerator: () => void;
  imageEnabled: boolean;
  /** Cancels the in-flight turn. */
  onStop: () => void;
  /** Slash-command actions offered by the parent. */
  commands: CommandItem[];
  onCommand: (id: string) => void;
  /** Saved and built-in prompt templates for the current agent. */
  templates: readonly PromptTemplate[];
  /** Current agent, used to pick which templates apply. */
  agentId: string | null;
  onSaveTemplate: (title: string, body: string) => void;
  onDeleteTemplate: (id: string) => void;
  /** Token count for the current draft, when the parent knows it. */
  contextLabel?: string | null;
  /** Whether this agent needs a selected folder before it can chat. */
  workspaceRequired?: boolean;
};

export default function Composer({
  value,
  onChange,
  onSend,
  disabled,
  streaming,
  workspace,
  modelLabel,
  channels,
  activeChannelId,
  onPickChannel,
  reasoningLevel,
  onPickReasoningLevel,
  context,
  contextLoading,
  onCompact,
  compacting,
  onOpenSettings,
  onOpenImageGenerator,
  imageEnabled,
  onStop,
  commands,
  onCommand,
  templates,
  agentId,
  onSaveTemplate,
  onDeleteTemplate,
  contextLabel,
  workspaceRequired = true,
}: ComposerProps) {
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  /**
   * True between compositionstart and compositionend.
   *
   * While a Chinese IME is composing, the pinyin sits in Chromium's composition
   * overlay and the contenteditable is still empty — so `:empty` holds and the
   * placeholder keeps painting underneath the letters being typed. They overlap.
   * Nothing in CSS can see the composition, so it is tracked here.
   */
  const [composing, setComposing] = useState(false);

  /**
   * A drop anywhere else must not navigate the window.
   *
   * Chromium's default action for a dropped file is to open it, which replaces
   * the whole renderer with `file:///…` — the app appears to crash and only a
   * restart brings it back. Catching it at the window level keeps a near-miss
   * (dropping a few pixels outside the composer) harmless.
   */
  useEffect(() => {
    const block = (event: DragEvent) => event.preventDefault();
    window.addEventListener("dragover", block);
    window.addEventListener("drop", block);
    return () => {
      window.removeEventListener("dragover", block);
      window.removeEventListener("drop", block);
    };
  }, []);
  const [files, setFiles] = useState<{ id: string; label: string }[]>([]);
  const [attachments, setAttachments] = useState<{ id: string; path?: string; name: string; upload?: ComposerAttachment }[]>([]);
  const uploadingRef = useRef(false);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const editorRef = useRef<MentionsHandle | null>(null);

  const addUploadedFiles = useCallback(async (picked: File[]) => {
    if (picked.length === 0) return;
    if (uploadingRef.current) {
      setUploadError("正在读取资料，请稍后再添加。");
      return;
    }
    uploadingRef.current = true;
    setUploading(true);
    setUploadError("");

    const next: { id: string; path?: string; name: string; upload: ComposerAttachment }[] = [];
    const existingUploads = attachments.filter((item) => item.upload);
    const { accepted, issues } = validateUploadBatch(
      existingUploads.map((item) => ({ id: item.id, name: item.name, size: item.upload?.size ?? 0 })),
      picked.map((file) => ({
        id: `${file.name}-${file.size}-${file.lastModified}`,
        name: file.name,
        size: file.size,
        file,
      })),
    );

    try {
      for (const candidate of accepted) {
        const file = candidate.file;
        try {
          const bytes = new Uint8Array(await file.arrayBuffer());
          let binary = "";
          for (let offset = 0; offset < bytes.length; offset += 0x8000) {
            binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
          }
          const path = (file as File & { path?: string }).path;
          next.push({
            id: `${file.name}-${file.size}-${file.lastModified}`,
            ...(path ? { path } : {}),
            name: file.name,
            upload: {
              name: file.name,
              mediaType: file.type || "application/octet-stream",
              size: file.size,
              data: btoa(binary),
            },
          });
        } catch {
          issues.push(`${file.name} 读取失败`);
        }
      }

      if (next.length) {
        setAttachments((previous) => {
          const previousIds = new Set(previous.map((item) => item.id));
          return [...previous, ...next.filter((item) => !previousIds.has(item.id))];
        });
      }
      if (issues.length) {
        const shown = issues.slice(0, 3).join("；");
        setUploadError(
          `${next.length ? `已添加 ${next.length} 个资料。` : ""}未添加：${shown}${issues.length > 3 ? `；另有 ${issues.length - 3} 个资料未添加` : ""}`,
        );
      }
    } finally {
      uploadingRef.current = false;
      setUploading(false);
    }
  }, [attachments]);

  // Files are fetched once per workspace, then filtered client-side: a keystroke
  // must not cost a round-trip.
  useEffect(() => {
    let alive = true;
    if (!workspace) {
      setFiles([]);
      return;
    }
    void window.unix
      .listFiles(workspace)
      .then((rows) => {
        if (alive) setFiles(rows);
      })
      .catch(() => {
        if (alive) setFiles([]);
      });
    return () => {
      alive = false;
    };
  }, [workspace]);

  const triggers = useMemo(
    () => [
      {
        char: "/",
        data: commands.map((c) => ({ id: c.id, label: c.label })),
        markup: "@{id}",
        maxSuggestions: 8,
      },
      {
        char: "@",
        data: files,
        markup: "@{id}",
        maxSuggestions: 12,
        allowSpaceInQuery: true,
      },
    ],
    [commands, files],
  );

  const addFileReferences = useCallback((paths: string[]) => {
    const uniquePaths = [...new Set(paths.filter(Boolean))];
    const existingLines = new Set(value.split(/\r?\n/));
    const additions = uniquePaths.filter((path) => !existingLines.has(`@${path}`));
    if (additions.length) {
      const insertion = additions.map((path) => `@${path}`).join("\n");
      onChange(value ? `${value.trimEnd()}\n${insertion}` : insertion);
    }
    setAttachments((previous) => {
      const known = new Set(previous.map((file) => file.path));
      return [
        ...previous,
        ...uniquePaths.filter((path) => !known.has(path)).map((path) => ({
          id: path,
          path,
          name: path.split(/[\\/]/).filter(Boolean).at(-1) ?? path,
        })),
      ];
    });
  }, [onChange, value]);

  useEffect(() => {
    const lines = new Set(value.split(/\r?\n/));
    setAttachments((previous) => {
      const keep = previous.filter((file) => file.upload || lines.has(`@${file.path}`));
      return keep.length === previous.length ? previous : keep;
    });
  }, [value]);

  const removeAttachment = useCallback((id: string) => {
    const file = attachments.find((item) => item.id === id);
    setAttachments((previous) => previous.filter((item) => item.id !== id));
    setUploadError("");
    if (file?.path) onChange(value.split(/\r?\n/).filter((line) => line.trim() !== `@${file.path}`).join("\n"));
  }, [attachments, onChange, value]);

  const send = useCallback(() => {
    onSend(attachments.flatMap((item) => item.upload ? [item.upload] : []));
    setAttachments([]);
    setUploadError("");
  }, [attachments, onSend]);

  /**
   * Attach files that arrive as paths rather than as `File` objects.
   *
   * Reading happens in the main process (`unix:read-local-file`) because the
   * renderer has no filesystem access and the paste path never gets a File.
   */
  const addFilesFromPaths = useCallback(async (paths: string[]) => {
    if (!paths.length) return;
    const readLocalFile = window.unix.readLocalFile;
    if (!readLocalFile) {
      setUploadError("这个版本不支持从剪贴板读取文件，请用输入框左下角的回形针添加。");
      return;
    }
    setUploadError("");
    const next: { id: string; path?: string; name: string; upload: ComposerAttachment }[] = [];
    const issues: string[] = [];
    for (const filePath of paths) {
      try {
        const file = await readLocalFile(filePath);
        next.push({
          id: `${file.name}-${file.size}-${filePath}`,
          path: filePath,
          name: file.name,
          upload: { name: file.name, mediaType: file.mediaType, size: file.size, data: file.data },
        });
      } catch (error) {
        issues.push(`${filePath}：${error instanceof Error ? error.message : "读取失败"}`);
      }
    }
    if (next.length) {
      setAttachments((previous) => {
        const seen = new Set(previous.map((item) => item.id));
        return [...previous, ...next.filter((item) => !seen.has(item.id))];
      });
    }
    if (issues.length) {
      setUploadError(`未添加：${issues.slice(0, 3).join("；")}`);
    }
  }, []);

  const handleDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      setDragging(false);
      if (disabled) return;

      const picked = Array.from(event.dataTransfer.files);
      if (picked.length) {
        void addUploadedFiles(picked);
        return;
      }
      // Some sources (a virtual folder, a zip viewer, a remote drive) hand over
      // paths without a File object.
      const paths = pathsFromTransfer(event.dataTransfer);
      if (paths.length) void addFilesFromPaths(paths);
      else setUploadError("没有识别到文件。请把文件拖到输入框里，或用左下角的回形针添加。");
    },
    [addUploadedFiles, addFilesFromPaths, disabled],
  );

  const handlePaste = useCallback((event: React.ClipboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const picked = filesFromClipboard(event.clipboardData);
    if (picked.length) {
      event.preventDefault();
      event.stopPropagation();
      void addUploadedFiles(picked);
      return;
    }
    /*
     * Copying a file in Explorer and pasting it here does not produce a `File`:
     * Chromium hands over a `text/uri-list` of file:// paths and nothing else, so
     * the old handler found zero files and returned — the paste looked ignored.
     */
    const paths = pathsFromTransfer(event.clipboardData);
    if (paths.length) {
      event.preventDefault();
      event.stopPropagation();
      void addFilesFromPaths(paths);
    }
  }, [addUploadedFiles, addFilesFromPaths, disabled]);

  /**
   * Clear the editor when the draft is emptied from outside.
   *
   * The editor keeps its own DOM state: sending sets `value` to "" but the
   * contenteditable keeps rendering the sent text. The send button correctly
   * disables, so the visible draft is stale - and the next keystroke appends to
   * text the user thought was gone. Only a genuinely empty value triggers this,
   * so typing is never interrupted.
   */
  useEffect(() => {
    if (value !== "") return;
    const handle = editorRef.current;
    if (!handle) return;
    if (handle.getValue().plainText !== "") handle.clear();
  }, [value]);

  const canSubmit = !disabled && !uploading && (Boolean(value.trim()) || attachments.some((item) => item.upload));

  return (
    <footer className="composer">
      <div
        className={`composer-box${dragging ? " is-dragging" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        ref={hostRef}
      >
        {/*
         * 输入框的边缘光。
         *
         * 只两层 —— 和 21st.dev 原组件一样，靠"光层被实色背景盖住中间"
         * 来实现只有边缘发光，而不是靠遮罩挖空。详见 ComposerGlow.css。
         *
         * 必须在 .composer-field **之前**（DOM 顺序），配合 CSS 里的
         * z-index: -1 压到底下。顺序或 z-index 任何一个反了，整块区域
         * 都会被染色。
         */}
        <div className="composer-glow" aria-hidden="true">
          <div className="composer-glow-halo" />
          <div className="composer-glow-rim" />
        </div>

        {dragging && <div className="composer-drop">松开以添加附件</div>}

        <div
          className="composer-field"
          data-typing={composing || value.trim().length > 0 ? "true" : "false"}
          onCompositionStart={() => setComposing(true)}
          onCompositionEnd={() => setComposing(false)}
          onPasteCapture={handlePaste}
          onKeyDown={(event) => {
            if (!(event.target instanceof HTMLElement) || !isComposerEditorTarget(event.target)) return;
            // While a Chinese candidate window is open, Enter confirms the
            // candidate and must not submit half a word. The Mentions editor may
            // also consume Enter to select an autocomplete result.
            if (!shouldSendOnEnter(event.nativeEvent)) return;
            if (!canSubmit) return;
            event.preventDefault();
            send();
          }}
        >
          {attachments.length > 0 && (
            <div className="composer-attachments" aria-label="已添加附件">
              {attachments.map((file) => (
                <div className="composer-attachment" key={file.id} title={file.path ?? file.name}>
                  <span className="composer-attachment-mark" aria-hidden="true">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                      <path d="M14 2v6h6M8 13h8m-8 4h8" />
                    </svg>
                  </span>
                  <span className="composer-attachment-name">{file.name}</span>
                  <button
                    type="button"
                    className="composer-attachment-remove"
                    onClick={() => removeAttachment(file.id)}
                    aria-label={`移除文件 ${file.name}`}
                    title="移除引用"
                  >
                    <CloseIcon size={11} />
                  </button>
                </div>
              ))}
            </div>
          )}
          {uploading && <p className="composer-upload-feedback is-loading" role="status" aria-live="polite">正在读取资料…</p>}
          {uploadError && <p className="composer-upload-feedback is-error" role="alert">{uploadError}</p>}

          <div className="composer-editor">
            <Mentions
              ref={editorRef}
              triggers={triggers}
              value={value}
              onChange={(_markup: string, plainText: string) => onChange(plainText)}
              onSelect={(item: { id: string }, trigger: string) => {
                // A slash command is an action, not text: run it and drop the token
                // so the composer is left empty for the actual prompt.
                if (trigger === "/") {
                  onCommand(item.id);
                  onChange("");
                }
              }}
              placeholder={
                workspace
                  ? "有什么要做的？可粘贴或添加文件，输入 / 看命令，@ 引用工作区文件"
                : workspaceRequired ? "请先在左侧选择工作区目录" : "说说你的想法或此刻的心情"
              }
              disabled={disabled}
              singleLine={false}
              renderItem={(item: { label: string }, highlighted: boolean) => (
                <div className={`mention-item${highlighted ? " highlighted" : ""}`}>
                  <span className="mention-label">{item.label}</span>
                  {commands.find((c) => c.label === item.label)?.hint && (
                    <span className="mention-hint">
                      {commands.find((c) => c.label === item.label)!.hint}
                    </span>
                  )}
                </div>
              )}
            />
          </div>

          {/*
           * Control row, split left / centre / right like PI-Web’s.
           *
           * Left: attach. Right, in cc-haha's order: context ring, combined model /
           * context / reasoning picker, command hint, send. The request controls stay
           * together instead of competing with the paperclip, while the spacer keeps
           * send pinned to the far edge as the picker changes width.
           */}
          <div className="composer-controls">
            <div className="composer-left">
              <button
                type="button"
                className="composer-icon"
                onClick={() => inputRef.current?.click()}
                disabled={disabled || uploading}
                title="添加文件（支持任意格式；文档、文本和图片可提取内容）"
                aria-label="添加文件"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
                </svg>
              </button>
              <input
                ref={inputRef}
                type="file"
                multiple
                hidden
                disabled={disabled || uploading}
                onChange={(e) => {
                  const picked = Array.from(e.target.files ?? []);
                  void addUploadedFiles(picked);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                className="composer-icon"
                onClick={onOpenImageGenerator}
                disabled={disabled}
                title={imageEnabled ? "生成或编辑图片" : "配置图片生成"}
                aria-label={imageEnabled ? "生成或编辑图片" : "配置图片生成"}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="4" width="18" height="16" rx="2" />
                  <circle cx="8.5" cy="9" r="1.5" />
                  <path d="m21 15-5-5L5 20" />
                </svg>
              </button>
              <PromptTemplatesPopover
                templates={templates}
                agentId={agentId}
                draft={value}
                disabled={disabled}
                onInsert={(body) => {
                  onChange(body);
                  editorRef.current?.focus();
                }}
                onSaveDraft={(title) => {
                  const template = draftToTemplate(
                    title,
                    value,
                    agentId,
                    templates.map((item) => item.id),
                  );
                  if (template) onSaveTemplate(template.title, template.body);
                }}
                onDelete={onDeleteTemplate}
              />
            </div>

            <div className="composer-spacer" />

            <div className="composer-right">
              {contextLabel && <span className="composer-context">{contextLabel}</span>}
              <ContextMeter
                snapshot={context}
                loading={contextLoading}
                onCompact={onCompact}
                compacting={compacting}
              />
              <ChannelPicker
                channels={channels}
                activeId={activeChannelId}
                modelLabel={modelLabel}
                reasoningLevel={reasoningLevel}
                disabled={disabled}
                reasoningDisabled={disabled || streaming}
                onPick={onPickChannel}
                onPickReasoningLevel={onPickReasoningLevel}
                onOpenSettings={onOpenSettings}
              />
              <button
                type="button"
                className="composer-icon"
                onClick={() => onCommand("__hint_slash")}
                title="命令 (/)"
                aria-label="命令"
              >
                /
              </button>
              {streaming ? (
                <button type="button" className="composer-send is-stop" onClick={onStop} title="停止生成">
                  <svg width="13" height="13" viewBox="0 0 14 14" aria-hidden="true">
                    <rect x="3" y="3" width="8" height="8" rx="1.5" fill="currentColor" />
                  </svg>
                  <span className="composer-send-label">停止</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="composer-send"
                onClick={send}
                disabled={!canSubmit}
                  title="发送 (Enter)"
                  aria-label="发送"
                >
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <line x1="2" y1="7" x2="11" y2="7" />
                    <polyline points="7.5 3 12 7 7.5 11" />
                  </svg>
                  <span className="composer-send-label">发送</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}

/**
 * File paths carried by a paste or a drag, when no `File` object came with them.
 *
 * Copying a file in Explorer puts `file:///C:/…` into `text/uri-list`; dragging
 * from some virtual locations does the same. Both are accepted, plus bare
 * Windows paths that arrive as plain text.
 */
function pathsFromTransfer(data: {
  getData: (format: string) => string;
}): string[] {
  const raw = [data.getData("text/uri-list"), data.getData("text/plain")]
    .filter(Boolean)
    .join("\n");
  const seen = new Set<string>();
  const paths: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const value = line.trim();
    if (!value || value.startsWith("#")) continue;
    const isFileUrl = /^file://///i.test(value);
    const isWindowsPath = /^[a-zA-Z]:[\\/]/.test(value);
    if (!isFileUrl && !isWindowsPath) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    paths.push(value);
  }
  return paths;
}
