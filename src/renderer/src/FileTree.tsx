import { useCallback, useEffect, useMemo, useState } from "react";

/**
 * Workspace file tree, for the right-hand work panel.
 *
 * Follows PI-Web FileExplorer in the two decisions that matter:
 *
 *   1. A directory is listed when it is opened, not when the tree mounts. A
 *      project with 50k files would take seconds to walk, and the user is looking
 *      at one folder anyway.
 *   2. Expansion survives a collapse and comes back when the panel is reopened.
 *      Re-finding the file you were looking at after every toggle is the fastest
 *      way to make a file tree feel hostile.
 *
 * What it does NOT copy: git status, upload, drag-and-drop, fuzzy search. Those
 * serve a different product; a tree that lists and opens files is the part this
 * app needs.
 */

export type DirEntry = {
  name: string;
  path: string;
  isDir: boolean;
  size: number;
  modified: string;
};

type DirState = {
  entries: DirEntry[];
  error: string | null;
  truncated: boolean;
  loading: boolean;
};

/**
 * A 14px file/folder glyph.
 *
 * Shape carries the type before the name is read: a closed folder, an open one
 * and a page are three silhouettes, so scanning a column of paths works without
 * reading any of them.
 */
function Icon({ kind }: { kind: "dir" | "dir-open" | "file" }) {
  const common = {
    width: 14,
    height: 14,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    className: "tree-icon",
  };
  if (kind === "dir") {
    return (
      <svg {...common}>
        <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      </svg>
    );
  }
  if (kind === "dir-open") {
    return (
      <svg {...common}>
        <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v2H3z" />
        <path d="M3 11h18l-2 6a2 2 0 0 1-2 1.5H5A2 2 0 0 1 3 17z" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M6 3h8l4 4v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" />
      <polyline points="14 3 14 7 18 7" />
    </svg>
  );
}

/** One decimal: nobody needs three. */
function formatSize(bytes: number): string {
  if (!bytes) return "—";
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / 1024 / 1024).toFixed(1) + " MB";
}

export default function FileTree({
  workspace,
  onOpenFile,
  refreshKey,
}: {
  workspace: string | null;
  /** Opens a file in the viewer; the tree itself never renders content. */
  onOpenFile?: (path: string) => void;
  /** Bump to re-list every expanded directory after an agent writes files. */
  refreshKey?: number;
}) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [dirs, setDirs] = useState<Record<string, DirState>>({});
  const [selected, setSelected] = useState<string | null>(null);

  const load = useCallback(
    async (dir: string) => {
      if (!workspace) return;
      setDirs((prev) => ({
        ...prev,
        [dir]: { entries: prev[dir]?.entries ?? [], error: null, truncated: false, loading: true },
      }));
      try {
        const listing = await window.unix.listDir(workspace, dir);
        setDirs((prev) => ({
          ...prev,
          [dir]: {
            entries: listing.entries,
            error: listing.error,
            truncated: listing.truncated,
            loading: false,
          },
        }));
      } catch (error) {
        setDirs((prev) => ({
          ...prev,
          [dir]: {
            entries: [],
            error: error instanceof Error ? error.message : "无法读取目录",
            truncated: false,
            loading: false,
          },
        }));
      }
    },
    [workspace],
  );

  // The root is always listed: an empty tree with nothing to click is a dead end.
  useEffect(() => {
    setOpen(new Set());
    setDirs({});
    setSelected(null);
    if (workspace) void load("");
  }, [workspace, load]);

  // A refresh re-lists only what is visible and keeps the expansion state: the
  // point of a refresh is new files, not losing your place.
  useEffect(() => {
    if (refreshKey === undefined || !workspace) return;
    for (const dir of ["", ...open]) void load(dir);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  const toggle = useCallback(
    (path: string) => {
      setOpen((prev) => {
        const next = new Set(prev);
        if (next.has(path)) {
          next.delete(path);
        } else {
          next.add(path);
          if (!dirs[path]) void load(path);
        }
        return next;
      });
    },
    [dirs, load],
  );

  /** Flattened render list: a recursive component would re-render the whole tree. */
  const rows = useMemo(() => {
    const out: { entry: DirEntry; depth: number }[] = [];
    const walk = (dir: string, depth: number) => {
      const state = dirs[dir];
      if (!state) return;
      for (const entry of state.entries) {
        out.push({ entry, depth });
        if (entry.isDir && open.has(entry.path)) walk(entry.path, depth + 1);
      }
    };
    walk("", 0);
    return out;
  }, [dirs, open]);

  if (!workspace) {
    return <p className="tree-empty">先选择一个工作区目录。</p>;
  }

  const root = dirs[""];
  if (root?.loading && rows.length === 0) {
    return <p className="tree-empty">正在读取…</p>;
  }
  if (root?.error) {
    return <p className="tree-empty">{root.error}</p>;
  }
  if (rows.length === 0) {
    return <p className="tree-empty">这个目录是空的。</p>;
  }

  return (
    <div className="tree" role="tree" aria-label="工作区文件">
      {rows.map(({ entry, depth }) => {
        const isOpen = open.has(entry.path);
        const state = dirs[entry.path];
        return (
          <div key={entry.path} role="none">
            <button
              type="button"
              role="treeitem"
              aria-expanded={entry.isDir ? isOpen : undefined}
              aria-selected={selected === entry.path}
              className={"tree-row" + (selected === entry.path ? " is-selected" : "")}
              style={{ paddingLeft: depth * 12 + 8 + "px" }}
              onClick={() => {
                setSelected(entry.path);
                if (entry.isDir) toggle(entry.path);
                else if (onOpenFile) onOpenFile(entry.path);
              }}
              title={entry.path}
            >
              <span className="tree-glyph">
                <Icon kind={entry.isDir ? (isOpen ? "dir-open" : "dir") : "file"} />
              </span>
              <span className="tree-name">{entry.name}</span>
              {!entry.isDir && <span className="tree-meta">{formatSize(entry.size)}</span>}
            </button>
            {entry.isDir && isOpen && state && state.error && (
              <div className="tree-note" style={{ paddingLeft: depth * 12 + 30 + "px" }}>
                {state.error}
              </div>
            )}
            {entry.isDir && isOpen && state && state.truncated && (
              <div className="tree-note" style={{ paddingLeft: depth * 12 + 30 + "px" }}>
                条目太多，只显示前 500 个
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
