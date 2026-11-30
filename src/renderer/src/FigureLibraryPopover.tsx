import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type CSSProperties, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import type { FigureFolder, FigureImage } from "../../core/figureLibraryTypes";
import { CheckIcon, CloseIcon, CrossIcon, FolderIcon, PlusIcon } from "./Icons";

type GalleryImage = FigureImage & { folderId: string; folderName: string };

function ImageIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="8.5" cy="9" r="1.5" />
      <path d="m21 15-5-5L5 20" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 7h16M10 11v6m4-6v6M5.5 7l1 13h11l1-13M9 7V4h6v3" />
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m15 5 4 4M4 20l4.2-.8L19 8.4 15.6 5 4.8 15.8 4 20Z" />
    </svg>
  );
}

function ArrowIcon({ direction }: { direction: "left" | "right" }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={direction === "left" ? "m14 5-7 7 7 7" : "m10 5 7 7-7 7"} />
    </svg>
  );
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)) - 1, units.length - 1);
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(bytes / 1024 ** (index + 1))} ${units[index]}`;
}

function mediaTypeFor(file: File): string {
  if (file.type) return file.type;
  const extension = file.name.split(".").pop()?.toLowerCase();
  return ({ jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" } as Record<string, string>)[extension ?? ""] ?? "";
}

function readFileData(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`无法读取 ${file.name}`));
    reader.onload = () => {
      const value = typeof reader.result === "string" ? reader.result : "";
      const comma = value.indexOf(",");
      if (comma < 0) reject(new Error(`无法解析 ${file.name}`));
      else resolve(value.slice(comma + 1));
    };
    reader.readAsDataURL(file);
  });
}

function focusableWithin(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(
    'button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])',
  )).filter((element) => element.offsetParent !== null);
}

function trapTab(event: KeyboardEvent, container: HTMLElement | null): void {
  if (event.key !== "Tab") return;
  const elements = focusableWithin(container);
  if (elements.length === 0) {
    event.preventDefault();
    container?.focus();
    return;
  }
  const first = elements[0];
  const last = elements[elements.length - 1];
  if (event.shiftKey && (document.activeElement === first || !container?.contains(document.activeElement))) {
    event.preventDefault();
    last!.focus();
  } else if (!event.shiftKey && (document.activeElement === last || !container?.contains(document.activeElement))) {
    event.preventDefault();
    first!.focus();
  }
}

function ImagesBadge({ images, previews }: { images: GalleryImage[]; previews: Record<string, string> }) {
  /*
   * 这里原本用 motion.span 做"三张卡轻微错开旋转"的入场动画，但旋转角
   * 和悬停位移在 figure-library.css 里**已经写好了**（第 58–61 行：
   * :nth-child(1|2|3) 的 rotate，加 :hover 时的 translateX/Y）。motion
   * 那一层只是把同样的值用 JS 再说一遍。
   *
   * 拆掉 motion 后产物少 499 KB —— 这个按钮不值得为它加载一整个动画库。
   * 唯一的观感差异：入场时不再有 250ms 的 rotate/y 过渡，直接就是最终
   * 角度。因为这三张卡在侧栏里只有 22×22 px，入场瞬间的差别不可见。
   */
  return (
    <span className="figure-library-badge" aria-hidden="true">
      <span className="figure-library-stack">
        {images.slice(0, 3).map((image, index) => (
          <span
            key={image.id}
            className="figure-library-stack-card"
            style={{ zIndex: 3 - index, "--stack-index": index } as CSSProperties}
          >
            {previews[image.id] ? <img src={previews[image.id]} alt="" /> : <ImageIcon size={13} />}
          </span>
        ))}
        {images.length === 0 && <span className="figure-library-stack-empty"><ImageIcon size={15} /></span>}
      </span>
    </span>
  );
}

function FigureImageCard({
  image,
  onPreview,
  onDelete,
  busy,
}: {
  image: GalleryImage;
  onPreview: () => void;
  onDelete: () => void;
  busy: boolean;
}) {
  const [src, setSrc] = useState("");
  const [failed, setFailed] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const loaded = useRef(false);

  useEffect(() => {
    const element = cardRef.current;
    if (!element) return;
    let active = true;
    const load = () => {
      if (loaded.current) return;
      loaded.current = true;
      void window.unix.readFigureImage(image.folderId, image.id)
        .then((result) => { if (active) setSrc(result.dataUrl); })
        .catch(() => { if (active) setFailed(true); });
    };
    if (typeof IntersectionObserver === "undefined") {
      load();
      return () => { active = false; };
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        load();
      }
    }, { rootMargin: "160px" });
    observer.observe(element);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [image.folderId, image.id]);

  return (
    <article className="figure-library-image" ref={cardRef}>
      <button type="button" className="figure-library-image-open" onClick={onPreview} aria-label={`预览 ${image.name}`}>
        <span className="figure-library-image-frame">
          {src ? <img src={src} alt={image.name} /> : failed ? <span className="figure-library-image-failed"><ImageIcon />图片暂不可用</span> : <span className="figure-library-image-loading" role="status"><ImageIcon /></span>}
        </span>
        <span className="figure-library-image-caption">
          <span title={image.name}>{image.name}</span>
          <small>{formatSize(image.size)}</small>
        </span>
      </button>
      <button
        type="button"
        className="figure-library-image-delete"
        onClick={onDelete}
        disabled={busy}
        aria-label={`删除图片 ${image.name}`}
        title={`删除 ${image.name}`}
      >
        <TrashIcon />
      </button>
    </article>
  );
}

export default function FigureLibraryPopover({
  workspace,
}: {
  workspace: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [folders, setFolders] = useState<FigureFolder[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedFolderId, setSelectedFolderId] = useState("all");
  const [newFolderName, setNewFolderName] = useState("");
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingFolderName, setEditingFolderName] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [viewerImageId, setViewerImageId] = useState<string | null>(null);
  const [viewerSrc, setViewerSrc] = useState("");
  const [viewerError, setViewerError] = useState<string | null>(null);
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLElement | null>(null);
  const viewerRef = useRef<HTMLElement | null>(null);
  const viewerImageRef = useRef<string | null>(null);

  const allImages = useMemo(() => folders
    .flatMap((folder) => folder.images.map((image) => ({ ...image, folderId: folder.id, folderName: folder.name })))
    .sort((a, b) => Date.parse(b.modified) - Date.parse(a.modified)), [folders]);
  const selectedFolder = folders.find((folder) => folder.id === selectedFolderId) ?? null;
  const visibleImages = useMemo(() => selectedFolderId === "all"
    ? allImages
    : allImages.filter((image) => image.folderId === selectedFolderId), [selectedFolderId, allImages]);
  const visibleImagesRef = useRef<GalleryImage[]>(visibleImages);
  visibleImagesRef.current = visibleImages;
  const badgeImages = allImages.slice(0, 3);
  const activeViewerIndex = visibleImages.findIndex((image) => image.id === viewerImageId);
  const activeViewerImage = activeViewerIndex >= 0 ? visibleImages[activeViewerIndex] : null;

  const loadLibrary = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const next = await window.unix.figureLibrary();
      setFolders(next);
      setSelectedFolderId((current) => current === "all" || next.some((folder) => folder.id === current) ? current : "all");
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "无法读取图片素材库");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadLibrary(); }, [loadLibrary]);

  useEffect(() => {
    let active = true;
    const sample = allImages.slice(0, 3);
    void Promise.all(sample.map(async (image) => {
      try {
        const result = await window.unix.readFigureImage(image.folderId, image.id);
        return [image.id, result.dataUrl] as const;
      } catch {
        return [image.id, ""] as const;
      }
    })).then((rows) => {
      if (active) setPreviews(Object.fromEntries(rows.filter(([, src]) => src)));
    });
    return () => { active = false; };
  }, [allImages]);

  useEffect(() => {
    viewerImageRef.current = viewerImageId;
    if (viewerImageId) {
      setViewerSrc("");
      setViewerError(null);
      const image = allImages.find((row) => row.id === viewerImageId);
      if (!image) return;
      let active = true;
      void window.unix.readFigureImage(image.folderId, image.id)
        .then((result) => { if (active) setViewerSrc(result.dataUrl); })
        .catch((error) => { if (active) setViewerError(error instanceof Error ? error.message : "无法读取图片"); });
      requestAnimationFrame(() => viewerRef.current?.focus());
      return () => { active = false; };
    }
  }, [viewerImageId, allImages]);

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    requestAnimationFrame(() => dialogRef.current?.focus());
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (viewerImageRef.current) setViewerImageId(null);
        else setOpen(false);
        return;
      }
      if (viewerImageRef.current && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
        event.preventDefault();
        const images = visibleImagesRef.current;
        const index = images.findIndex((image) => image.id === viewerImageRef.current);
        const nextIndex = event.key === "ArrowRight" ? index + 1 : index - 1;
        if (images[nextIndex]) setViewerImageId(images[nextIndex].id);
        return;
      }
      trapTab(event, viewerImageRef.current ? viewerRef.current : dialogRef.current);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
      previousFocus?.focus();
    };
  }, [open]);

  function beginRename(folder: FigureFolder) {
    setEditingFolderId(folder.id);
    setEditingFolderName(folder.name);
    setActionError(null);
  }

  async function createFolder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newFolderName.trim() || busy) return;
    setBusy(true);
    setActionError(null);
    try {
      const folder = await window.unix.createFigureFolder(newFolderName);
      setNewFolderName("");
      setSelectedFolderId(folder.id);
      await loadLibrary();
      setStatus(`已创建文件夹“${folder.name}”`);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "新建文件夹失败");
    } finally {
      setBusy(false);
    }
  }

  async function renameFolder(event: FormEvent<HTMLFormElement>, folder: FigureFolder) {
    event.preventDefault();
    if (!editingFolderName.trim() || busy) return;
    setBusy(true);
    setActionError(null);
    try {
      await window.unix.renameFigureFolder(folder.id, editingFolderName);
      setEditingFolderId(null);
      await loadLibrary();
      setStatus("文件夹名称已更新");
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "重命名失败");
    } finally {
      setBusy(false);
    }
  }

  async function deleteFolder(folder: FigureFolder) {
    if (busy || !window.confirm(`删除“${folder.name}”及其中的 ${folder.images.length} 张图片？此操作无法撤销。`)) return;
    setBusy(true);
    setActionError(null);
    try {
      await window.unix.deleteFigureFolder(folder.id);
      if (selectedFolderId === folder.id) setSelectedFolderId("all");
      await loadLibrary();
      setStatus(`已删除文件夹“${folder.name}”`);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "删除文件夹失败");
    } finally {
      setBusy(false);
    }
  }

  async function uploadImages(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (!selectedFolder || files.length === 0 || busy) return;
    setBusy(true);
    setActionError(null);
    let saved = 0;
    const errors: string[] = [];
    for (const [index, file] of files.entries()) {
      setStatus(`正在保存 ${index + 1}/${files.length} 张图片`);
      try {
        if (file.size > 12 * 1024 * 1024) throw new Error("图片不能超过 12 MB");
        if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(mediaTypeFor(file))) {
          throw new Error("仅支持 PNG、JPEG、WebP 和 GIF 图片");
        }
        const data = await readFileData(file);
        await window.unix.saveFigureImage(selectedFolder.id, {
          name: file.name,
          mediaType: mediaTypeFor(file),
          data,
        });
        saved += 1;
      } catch (error) {
        errors.push(error instanceof Error ? `${file.name}：${error.message}` : `${file.name}：上传失败`);
      }
    }
    await loadLibrary();
    setBusy(false);
    setStatus(saved ? `已添加 ${saved} 张图片` : "");
    setActionError(errors.length ? errors.slice(0, 3).join("；") : null);
  }

  async function deleteImage(image: GalleryImage) {
    if (busy || !window.confirm(`删除图片“${image.name}”？此操作无法撤销。`)) return;
    setBusy(true);
    setActionError(null);
    try {
      await window.unix.deleteFigureImage(image.folderId, image.id);
      if (viewerImageId === image.id) setViewerImageId(null);
      await loadLibrary();
      setStatus("图片已删除");
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "删除图片失败");
    } finally {
      setBusy(false);
    }
  }

  function preview(image: GalleryImage) {
    setViewerImageId(image.id);
  }

  function closeDialog() {
    if (busy) return;
    setOpen(false);
    setViewerImageId(null);
    setStatus("");
    setActionError(null);
  }

  function handleDialogKeyDown(event: ReactKeyboardEvent<HTMLElement>) {
    if (event.key === "Enter" && event.target instanceof HTMLElement && event.target.matches(".figure-library-dialog")) {
      event.preventDefault();
    }
  }

  return (
    <div className="figure-library-control" ref={anchorRef}>
      {/*
       * 原本是 motion.button 配 whileHover={{ y: -1 }} / whileTap={{ scale: .98 }}。
       * 换成普通 button，两个手势交给 figure-library.css 里的
       * .figure-library-trigger:hover / :active 规则 —— transition 本来
       * 就在那两条规则上，观感等价，但省掉了整个 motion 依赖。
       */}
      <button
        ref={triggerRef}
        type="button"
        className={`figure-library-trigger${open ? " is-open" : ""}`}
        onClick={() => { setOpen(true); void loadLibrary(); }}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`打开图片素材库，共 ${allImages.length} 张图片`}
        title="图片素材库"
      >
        <ImagesBadge images={badgeImages} previews={previews} />
        <span>素材库</span>
        <span className="figure-library-count">{allImages.length}</span>
      </button>

      {open && createPortal(
        <div
          className="figure-library-backdrop"
          onMouseDown={(event) => { if (event.target === event.currentTarget) closeDialog(); }}
        >
          <section
            className="figure-library-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="figure-library-title"
            aria-describedby="figure-library-description"
            tabIndex={-1}
            ref={dialogRef}
            onKeyDown={handleDialogKeyDown}
          >
            <header className="figure-library-header">
              <div className="figure-library-title-block">
                <span className="figure-library-eyebrow">RESEARCH FIGURES</span>
                <h2 id="figure-library-title">图片素材库</h2>
                <p id="figure-library-description">收集和整理用于科研绘图的参考图片</p>
              </div>
              <div className="figure-library-header-actions">
                <span className="figure-library-total">{allImages.length} 张图片</span>
                <button type="button" className="figure-library-icon-button" onClick={closeDialog} aria-label="关闭图片素材库" title="关闭">
                  <CloseIcon size={15} />
                </button>
              </div>
            </header>

            <div className="figure-library-body">
              <aside className="figure-library-folders" aria-label="图片文件夹">
                <div className="figure-library-folder-heading">
                  <span>文件夹</span>
                  <span>{folders.length}</span>
                </div>
                <form className="figure-library-new-folder" onSubmit={(event) => void createFolder(event)}>
                  <input
                    aria-label="新文件夹名称"
                    value={newFolderName}
                    onChange={(event) => setNewFolderName(event.target.value)}
                    placeholder="新建文件夹"
                    maxLength={64}
                    disabled={busy}
                  />
                  <button type="submit" disabled={!newFolderName.trim() || busy} aria-label="创建文件夹" title="创建文件夹"><PlusIcon size={14} /></button>
                </form>
                <div className="figure-library-folder-list">
                  <button
                    type="button"
                    className={`figure-library-folder${selectedFolderId === "all" ? " is-selected" : ""}`}
                    onClick={() => { setSelectedFolderId("all"); setStatus(""); }}
                  >
                    <ImageIcon size={15} />
                    <span>全部图片</span>
                    <small>{allImages.length}</small>
                  </button>
                  {folders.map((folder) => (
                    <div className={`figure-library-folder-row${selectedFolderId === folder.id ? " is-selected" : ""}`} key={folder.id}>
                      {editingFolderId === folder.id ? (
                        <form className="figure-library-rename-form" onSubmit={(event) => void renameFolder(event, folder)}>
                          <input
                            aria-label={`重命名文件夹 ${folder.name}`}
                            value={editingFolderName}
                            onChange={(event) => setEditingFolderName(event.target.value)}
                            maxLength={64}
                            autoFocus
                            disabled={busy}
                          />
                          <button type="submit" disabled={!editingFolderName.trim() || busy} aria-label="保存文件夹名称"><CheckIcon size={13} /></button>
                          <button type="button" onClick={() => setEditingFolderId(null)} aria-label="取消重命名"><CrossIcon size={13} /></button>
                        </form>
                      ) : (
                        <>
                          <button
                            type="button"
                            className={`figure-library-folder${selectedFolderId === folder.id ? " is-selected" : ""}`}
                            onClick={() => { setSelectedFolderId(folder.id); setStatus(""); }}
                            title={folder.name}
                          >
                            <FolderIcon size={15} />
                            <span>{folder.name}</span>
                            <small>{folder.images.length}</small>
                          </button>
                          <div className="figure-library-folder-tools">
                            <button type="button" onClick={() => beginRename(folder)} disabled={busy} aria-label={`重命名文件夹 ${folder.name}`} title="重命名"><PencilIcon /></button>
                            <button type="button" onClick={() => void deleteFolder(folder)} disabled={busy} aria-label={`删除文件夹 ${folder.name}`} title="删除"><TrashIcon /></button>
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                </div>
                <p className="figure-library-storage-note">图片保存在本机应用数据中</p>
              </aside>

              <section className="figure-library-gallery" aria-label="图片列表">
                <div className="figure-library-gallery-head">
                  <div className="figure-library-gallery-title">
                    <h3>{selectedFolder?.name ?? "全部图片"}</h3>
                    <span>{visibleImages.length}</span>
                  </div>
                  {selectedFolder && (
                    <label className={`figure-library-upload${busy ? " is-busy" : ""}`}>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        multiple
                        onChange={(event) => void uploadImages(event)}
                        disabled={busy}
                      />
                      <PlusIcon size={14} />
                      <span>{busy ? "处理中" : "添加图片"}</span>
                    </label>
                  )}
                </div>

                {loadError ? (
                  <div className="figure-library-state is-error" role="alert">
                    <p>{loadError}</p>
                    <button type="button" onClick={() => void loadLibrary()}>重试</button>
                  </div>
                ) : loading && folders.length === 0 ? (
                  <div className="figure-library-state" role="status">正在读取图片素材…</div>
                ) : visibleImages.length === 0 ? (
                  <div className="figure-library-state figure-library-empty">
                    <span className="figure-library-empty-icon"><ImageIcon size={20} /></span>
                    <strong>{selectedFolder ? "这个文件夹还是空的" : "还没有图片素材"}</strong>
                    <p>{selectedFolder ? "添加参考图后，它们会保存在这个文件夹中。" : "先新建文件夹，再上传用于科研绘图的参考图。"}</p>
                    {!selectedFolder && <button type="button" onClick={() => document.querySelector<HTMLInputElement>(".figure-library-new-folder input")?.focus()}>新建文件夹</button>}
                  </div>
                ) : (
                  <div className="figure-library-grid">
                    {visibleImages.map((image) => (
                      <FigureImageCard
                        key={`${image.folderId}:${image.id}`}
                        image={image}
                        onPreview={() => preview(image)}
                        onDelete={() => void deleteImage(image)}
                        busy={busy}
                      />
                    ))}
                  </div>
                )}
                {status && <p className="figure-library-status" role="status">{status}</p>}
                {actionError && <p className="figure-library-error" role="alert">{actionError}</p>}
                {workspace && <span className="figure-library-workspace-hint">当前绘图工作区：{workspace.split(/[\\/]/).filter(Boolean).slice(-1)[0]}</span>}
              </section>
            </div>
          </section>

          {activeViewerImage && (
            <div className="figure-library-viewer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setViewerImageId(null); }}>
              <section className="figure-library-viewer" role="dialog" aria-modal="true" aria-label={`图片预览：${activeViewerImage.name}`} tabIndex={-1} ref={viewerRef}>
                <header className="figure-library-viewer-header">
                  <div>
                    <strong>{activeViewerImage.name}</strong>
                    <span>{activeViewerImage.folderName} · {activeViewerIndex + 1}/{visibleImages.length}</span>
                  </div>
                  <button type="button" className="figure-library-icon-button" onClick={() => setViewerImageId(null)} aria-label="关闭图片预览"><CloseIcon size={15} /></button>
                </header>
                <div className="figure-library-viewer-stage">
                  {viewerSrc ? <img src={viewerSrc} alt={activeViewerImage.name} /> : viewerError ? <p role="alert">{viewerError}</p> : <span role="status">正在加载图片…</span>}
                  {activeViewerIndex > 0 && <button type="button" className="figure-library-viewer-nav is-prev" aria-label="上一张图片" onClick={() => setViewerImageId(visibleImages[activeViewerIndex - 1]!.id)}><ArrowIcon direction="left" /></button>}
                  {activeViewerIndex < visibleImages.length - 1 && <button type="button" className="figure-library-viewer-nav is-next" aria-label="下一张图片" onClick={() => setViewerImageId(visibleImages[activeViewerIndex + 1]!.id)}><ArrowIcon direction="right" /></button>}
                </div>
              </section>
            </div>
          )}
        </div>,
        document.body,
      )}
    </div>
  );
}
