import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ReasoningLevel } from "../../core/sessionTypes";
import { REASONING_PICKER_LEVELS as REASONING_LEVELS } from "./reasoningDrop";
import { SearchIcon } from "./Icons";

/**
 * Channel picker for the composer.
 *
 * Follows cc-haha's ModelSelector: one popover holds the model list and the
 * reasoning control, because they are two halves of the same request setting.
 * Choosing a channel here applies immediately - it is a picker, not a link to
 * settings.
 *
 * The context window is deliberately NOT here. It is a per-project default
 * configured once in 设置 → 模型, and putting it in the composer menu made the
 * home screen look like a model-settings page. The meter beside the composer
 * still reports how much of the window a conversation is using.
 *
 * The menu opens upward, because the composer sits at the bottom of the window.
 */

export type ChannelChoice = {
  id: string;
  name: string;
  model: string;
  keyed: boolean;
  imageEnabled?: boolean;
};

export default function ChannelPicker({
  channels,
  activeId,
  modelLabel,
  reasoningLevel,
  disabled,
  reasoningDisabled,
  onPick,
  onPickReasoningLevel,
  onOpenSettings,
}: {
  channels: ChannelChoice[];
  activeId: string | null;
  /** Shown when no channel is configured, so the chip still says something. */
  modelLabel: string;
  reasoningLevel: ReasoningLevel;
  disabled?: boolean;
  reasoningDisabled?: boolean;
  onPick: (id: string) => void;
  onPickReasoningLevel: (level: ReasoningLevel) => void;
  onOpenSettings: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const panelId = `model-reasoning-panel-${useId().replace(/:/g, "")}`;

  // Dismiss on outside click and on Escape, like every other menu in the app.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  // A stale search would hide the list the next time the menu opens.
  useEffect(() => {
    if (!open) return;
    setQuery("");
    // Focus after the panel mounts so typing works without a second click.
    const frame = requestAnimationFrame(() => searchRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const active = channels.find((c) => c.id === activeId) ?? null;
  const activeName = active?.name ?? "选择模型";
  const activeModel = active?.model || modelLabel;
  const currentReasoning = REASONING_LEVELS.find((level) => level.value === reasoningLevel) ?? REASONING_LEVELS[0]!;

  const needle = query.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      needle
        ? channels.filter(
            (c) =>
              c.name.toLowerCase().includes(needle) ||
              c.model.toLowerCase().includes(needle),
          )
        : channels,
    [channels, needle],
  );

  return (
    <div className="chan-picker" ref={rootRef}>
      <button
        type="button"
        className={"composer-chip model-select-trigger" + (open ? " is-open" : "")}
        onClick={() => setOpen((v) => !v)}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={panelId}
        title={`${activeName} · ${activeModel} · 推理${currentReasoning.label}`}
      >
        <span
          className={"composer-chip-dot" + (active?.keyed ? " is-keyed" : "")}
          aria-hidden="true"
        />
        <span className="model-select-current">
          <span className="model-select-channel">{activeName}</span>
          <span className="model-select-model mono">{activeModel}</span>
        </span>
        <span className="model-select-divider" aria-hidden="true" />
        <span className="model-select-reasoning">
          <span className="model-select-reasoning-label">推理</span>
          <span className="model-select-reasoning-value">{currentReasoning.shortLabel}</span>
        </span>
        <svg
          width="9"
          height="9"
          viewBox="0 0 12 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="chan-picker-caret"
        >
          <path d="M3 8l3-3 3 3" />
        </svg>
      </button>

      {open && (
        <div className="chan-menu model-select-menu" id={panelId} role="dialog" aria-label="选择模型与推理强度">
          <div className="model-select-heading">
            <span className="model-select-title">模型与推理</span>
            <span className="model-select-summary" aria-live="polite">
              {activeModel} · {currentReasoning.label}
            </span>
          </div>

          {channels.length > 0 && (
            <label className="model-select-search">
              <SearchIcon size={12} />
              <input
                ref={searchRef}
                type="search"
                value={query}
                placeholder="搜索模型"
                aria-label="搜索模型"
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Escape") return;
                  event.stopPropagation();
                  if (query) setQuery("");
                  else setOpen(false);
                }}
              />
            </label>
          )}

          <div className="model-select-section">
            <div className="model-select-section-label">模型</div>
            <div className="model-select-list" role="listbox" aria-label="选择模型渠道">
          {channels.length === 0 ? (
            <div className="chan-menu-empty">
              <p className="chan-menu-empty-title">还没有配置渠道</p>
              <button
                type="button"
                className="chan-menu-action"
                onClick={() => {
                  setOpen(false);
                  onOpenSettings();
                }}
              >
                去添加一个
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="chan-menu-empty" role="status">
              <p className="chan-menu-empty-title">没有匹配「{query.trim()}」的模型</p>
            </div>
          ) : (
            <>
              {filtered.map((c) => {
                const isActive = c.id === activeId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    className={"chan-item" + (isActive ? " is-active" : "")}
                    onClick={() => {
                      onPick(c.id);
                      setOpen(false);
                    }}
                  >
                    <span className="chan-item-main">
                      <span className="chan-item-name">{c.name}</span>
                      <span className="chan-item-model mono">{c.model || "(未填模型名)"}</span>
                    </span>
                    {!c.keyed && <span className="chan-item-warn">缺少密钥</span>}
                    {isActive && (
                      <svg
                        width="11"
                        height="11"
                        viewBox="0 0 12 12"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                        className="chan-item-check"
                      >
                        <path d="M2.5 6.5l2.5 2.5 4.5-5" />
                      </svg>
                    )}
                  </button>
                );
              })}
            </>
          )}
            </div>
          </div>

          <div className="model-select-section model-select-effort-section">
            <div className="model-select-section-label">
              <span>推理强度</span>
              <span className="model-select-section-value">{currentReasoning.label}</span>
            </div>
            <div className="model-effort-grid" role="group" aria-label="选择推理强度">
              {REASONING_LEVELS.map((level) => {
                const selected = level.value === reasoningLevel;
                return (
                  <button
                    key={level.value}
                    type="button"
                    className={"model-effort-option" + (selected ? " is-selected" : "")}
                    aria-pressed={selected}
                    disabled={reasoningDisabled}
                    onClick={() => {
                      onPickReasoningLevel(level.value);
                      setOpen(false);
                    }}
                  >
                    <span>{level.shortLabel}</span>
                    {selected && (
                      <svg
                        className="model-effort-check"
                        width="11"
                        height="11"
                        viewBox="0 0 12 12"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M2.5 6.5 5 9l4.5-5" />
                      </svg>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            className="chan-menu-action is-footer model-select-settings"
            onClick={() => {
              setOpen(false);
              onOpenSettings();
            }}
          >
            管理渠道
          </button>
        </div>
      )}
    </div>
  );
}
