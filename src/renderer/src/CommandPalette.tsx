import { useEffect, useMemo, useRef, useState } from "react";
import { rankCommands } from "../../core/commandSearch";

/**
 * Command palette.
 *
 * Raycast-style: one input, fuzzy filtering, arrow keys, Enter to run. Two
 * details matter more than the visuals — the list must not jump between
 * keystrokes, and Escape must always close without running anything. Both are
 * handled here rather than in the parent.
 */

export type Command = {
  id: string;
  label: string;
  hint?: string;
  group?: string;
  keywords?: readonly string[];
  run: () => void;
};

function Highlight({ text, indices }: { text: string; indices: number[] }) {
  if (indices.length === 0) return <>{text}</>;
  const set = new Set(indices);
  return (
    <>
      {Array.from(text).map((char, i) =>
        set.has(i) ? (
          <mark key={i} className="cmd-hl">{char}</mark>
        ) : (
          <span key={i}>{char}</span>
        ),
      )}
    </>
  );
}

export default function CommandPalette({
  commands,
  onClose,
}: {
  commands: Command[];
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);

  const results = useMemo(() => rankCommands(query, commands), [query, commands]);

  // Reset the cursor when the result set changes so Enter never runs a command
  // the user was not looking at.
  useEffect(() => {
    setActive(0);
  }, [query]);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((i) => (results.length === 0 ? 0 : (i + 1) % results.length));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => (results.length === 0 ? 0 : (i - 1 + results.length) % results.length));
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const target = results[active];
      if (target) {
        target.run();
        onClose();
      }
    }
  }

  // Group for display while keeping the global rank order intact.
  let lastGroup: string | undefined;

  return (
    <div className="cmd-backdrop" onClick={onClose}>
      <div className="cmd" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="命令面板">
        <input
          className="cmd-input"
          value={query}
          autoFocus
          placeholder="搜索命令…"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          aria-controls="cmd-results"
          aria-activedescendant={results[active] ? `cmd-${results[active]!.id}` : undefined}
        />

        <div className="cmd-results" id="cmd-results" ref={listRef} role="listbox">
          {results.length === 0 && <div className="cmd-empty">没有匹配的命令</div>}
          {results.map((item, index) => {
            const showGroup = item.group && item.group !== lastGroup;
            if (showGroup) lastGroup = item.group;
            return (
              <div key={item.id}>
                {showGroup && <div className="cmd-group">{item.group}</div>}
                <button
                  id={`cmd-${item.id}`}
                  data-index={index}
                  role="option"
                  aria-selected={index === active}
                  className={`cmd-item${index === active ? " active" : ""}`}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => {
                    item.run();
                    onClose();
                  }}
                >
                  <span className="cmd-label">
                    <Highlight text={item.label} indices={item.indices} />
                  </span>
                  {item.hint && <span className="cmd-hint">{item.hint}</span>}
                </button>
              </div>
            );
          })}
        </div>

        <div className="cmd-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
          <span><kbd>Enter</kbd> 执行</span>
          <span><kbd>Esc</kbd> 关闭</span>
        </div>
      </div>
    </div>
  );
}
