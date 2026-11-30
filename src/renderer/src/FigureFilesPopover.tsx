import { useEffect, useMemo, useRef, useState } from "react";
import type { DirEntry } from "./FileTree";
import { CloseIcon, FolderIcon } from "./Icons";

const IMAGE_EXTENSIONS = new Set(["gif", "jpeg", "jpg", "png", "webp"]);
const PREVIEW_LIMIT = 4;
const VISIBLE_LIMIT = 12;

function extensionOf(name: string): string {
  const separator = name.lastIndexOf(".");
  if (separator <= 0 || separator === name.length - 1) return "FILE";
  return name.slice(separator + 1).toLowerCase();
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  const unit = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)) - 1, units.length - 1);
  const size = bytes / 1024 ** (unit + 1);
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(size)} ${units[unit]}`;
}

function formatModified(value: string): string {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return "时间未知";
  return new Intl.DateTimeFormat(undefined, {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(timestamp);
}

function DownloadIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3v12m-5-5 5 5 5-5" />
      <path d="M5 17v3h14v-3" />
    </svg>
  );
}

export default function FigureFilesPopover({
  workspace,
  refreshKey,
  onChooseWorkspace,
}: {
  workspace: string | null;
  refreshKey: number;
  onChooseWorkspace: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<DirEntry[]>([]);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const visibleFiles = useMemo(() => files.slice(0, VISIBLE_LIMIT), [files]);

  useEffect(() => {
    setFiles([]);
    setPreviews({});
    setLoadError(null);
  }, [workspace]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !anchorRef.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (!workspace) {
      setFiles([]);
      setPreviews({});
      setLoadError(null);
      return;
    }

    let current = true;
    setLoading(true);
    setLoadError(null);
    setDownloadError(null);
    setPreviews({});
    void (async () => {
      const listing = await window.unix.listDir(workspace, "figures");
      if (!current) return;
      if (listing.error && listing.error !== "目录不存在") throw new Error(listing.error);

      const rows = listing.entries
        .filter((entry) => !entry.isDir)
        .sort((a, b) => Date.parse(b.modified) - Date.parse(a.modified));
      setFiles(rows);

      const previewable = rows
        .filter((entry) => IMAGE_EXTENSIONS.has(extensionOf(entry.name)) && entry.size <= 8 * 1024 * 1024)
        .slice(0, PREVIEW_LIMIT);
      const loaded = await Promise.all(previewable.map(async (entry) => {
        try {
          const result = await window.unix.readWorkspaceFile(workspace, entry.path, "preview");
          return [entry.path, result.dataUrl] as const;
        } catch {
          return [entry.path, ""] as const;
        }
      }));
      if (current) setPreviews(Object.fromEntries(loaded.filter(([, url]) => url)));
    })()
      .catch((error) => {
        if (current) setLoadError(error instanceof Error ? error.message : "无法读取绘图文件");
      })
      .finally(() => {
        if (current) setLoading(false);
      });

    return () => {
      current = false;
    };
  }, [open, workspace, refreshKey]);

  async function download(entry: DirEntry) {
    if (!workspace || downloading) return;
    setDownloading(entry.path);
    setDownloadError(null);
    try {
      const file = await window.unix.readWorkspaceFile(workspace, entry.path, "download");
      const link = document.createElement("a");
      link.href = file.dataUrl;
      link.download = file.name;
      link.click();
    } catch (error) {
      setDownloadError(error instanceof Error ? error.message : "下载失败，请重试");
    } finally {
      setDownloading(null);
    }
  }

  return (
    <div className="figure-files-control" ref={anchorRef}>
      <button
        ref={triggerRef}
        type="button"
        className={`figure-files-trigger${open ? " is-open" : ""}`}
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls="figure-files-popover"
        aria-label="查看科研绘图文件"
        title="科研绘图文件"
      >
        <FolderIcon size={14} />
        <span>绘图文件</span>
        {files.length > 0 && <span className="figure-files-count">{files.length}</span>}
      </button>

      {open && (
        <section className="figure-files-popover" id="figure-files-popover" role="dialog" aria-label="科研绘图文件">
          <header className="figure-files-head">
            <div>
              <span className="figure-files-eyebrow">FIGURE OUTPUT</span>
              <h2>科研绘图文件</h2>
            </div>
            <button
              type="button"
              className="figure-files-close"
              onClick={() => setOpen(false)}
              aria-label="关闭绘图文件面板"
              title="关闭"
            >
              <CloseIcon size={13} />
            </button>
          </header>

          {!workspace ? (
            <div className="figure-files-empty">
              <p>选择工作区后即可查看绘图产物。</p>
              <button type="button" onClick={onChooseWorkspace}>选择工作区</button>
            </div>
          ) : loading && files.length === 0 ? (
            <p className="figure-files-empty" role="status">正在读取绘图文件…</p>
          ) : loadError ? (
            <p className="figure-files-error" role="alert">{loadError}</p>
          ) : files.length === 0 ? (
            <p className="figure-files-empty">绘图完成后，文件会保存在工作区的 figures 文件夹。</p>
          ) : (
            <>
              <ul className="figure-files-list" aria-label="绘图文件列表">
                {visibleFiles.map((entry) => {
                  const preview = previews[entry.path];
                  const busy = downloading === entry.path;
                  return (
                    <li className="figure-file-row" key={entry.path}>
                      <div className="figure-file-thumb" aria-hidden="true">
                        {preview ? <img src={preview} alt="" width="44" height="44" /> : <span>{extensionOf(entry.name)}</span>}
                      </div>
                      <div className="figure-file-copy">
                        <span className="figure-file-name" title={entry.path}>{entry.name}</span>
                        <span className="figure-file-meta">{formatSize(entry.size)} <span aria-hidden="true">·</span> {formatModified(entry.modified)}</span>
                      </div>
                      <button
                        type="button"
                        className="figure-file-download"
                        onClick={() => void download(entry)}
                        disabled={Boolean(downloading)}
                        aria-label={`${busy ? "正在准备" : "下载"} ${entry.name}`}
                        title={busy ? "正在准备下载" : `下载 ${entry.name}`}
                      >
                        <DownloadIcon />
                      </button>
                    </li>
                  );
                })}
              </ul>
              {files.length > VISIBLE_LIMIT && (
                <p className="figure-files-more">最近显示 {VISIBLE_LIMIT} 个文件，共 {files.length} 个</p>
              )}
            </>
          )}
          {downloadError && <p className="figure-files-error" role="alert">{downloadError}</p>}
        </section>
      )}
    </div>
  );
}
