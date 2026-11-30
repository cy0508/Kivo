import { useCallback, useEffect, useRef, type KeyboardEvent } from "react";
import { SearchIcon } from "./Icons";

/**
 * The collapsing pill search field in the sidebar header.
 *
 * Collapsed it is a round icon button; clicking it opens into a pill wide enough
 * to type in. Esc clears the query, and a second Esc closes the pill — the same
 * two-step the old row-based search used, so muscle memory carries over.
 *
 * ## Why the open state is a checkbox
 *
 * The 21st.dev source drives the whole expand/collapse animation from
 * `input:checked ~ .mainbox`, which lets CSS own the transition and keeps React
 * out of the frame loop. The same mechanism is used here: the checkbox is the
 * invisible hit target, and `aria-expanded` on it gives assistive technology the
 * state that the visual gives everyone else.
 *
 * ## Why `open` is a controlled prop
 *
 * `Ctrl+F` opens the field from outside the component, so the checkbox cannot be
 * the only source of truth — the shortcut would flip one and not the other. The
 * parent owns the boolean and both the checkbox and the class read from it.
 */
export default function SidebarSearch({
  open,
  query,
  onOpenChange,
  onQueryChange,
}: {
  open: boolean;
  query: string;
  onOpenChange: (open: boolean) => void;
  onQueryChange: (next: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Focusing before the width transition finishes puts the caret in a 0px-wide
  // box, which Chromium scrolls into view and jitters. Wait for the pill.
  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => inputRef.current?.focus(), 200);
    return () => window.clearTimeout(id);
  }, [open]);

  const close = useCallback(() => {
    onOpenChange(false);
    onQueryChange("");
  }, [onOpenChange, onQueryChange]);

  const onKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      if (query) onQueryChange("");
      else close();
    },
    [query, onQueryChange, close],
  );

  return (
    <div className={`sb-search${open ? " is-open" : " is-collapsed"}`}>
      <label className="sb-search-label">
        <input
          type="checkbox"
          className="sb-search-check"
          checked={open}
          aria-expanded={open}
          aria-label={open ? "关闭搜索" : "搜索会话"}
          title={open ? "关闭搜索 (Esc)" : "搜索会话 (Ctrl+F)"}
          onChange={(e) => {
            const next = e.target.checked;
            if (next) onOpenChange(true);
            else close();
          }}
        />
        <span className="sb-search-box">
          <span className="sb-search-icon" aria-hidden="true">
            <SearchIcon size={15} />
          </span>
          <input
            ref={inputRef}
            className="sb-search-input"
            type="search"
            value={query}
            tabIndex={open ? 0 : -1}
            placeholder="搜索全部对话…"
            aria-label="搜索会话"
            onChange={(e) => onQueryChange(e.target.value)}
            onKeyDown={onKeyDown}
          />
        </span>
      </label>
    </div>
  );
}
