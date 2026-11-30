import { useEffect, useMemo, useRef, useState } from "react";
import { filterTemplates, makeSavedTemplate, templatesForAgent, type PromptTemplate } from "../../core/promptTemplates";
import { CloseIcon, SearchIcon } from "./Icons";

/**
 * Prompt template picker.
 *
 * A student sends the same request every week. Retyping it is friction, so the
 * composer gets one quiet button that opens a searchable list of templates for
 * the current agent, plus whatever they saved themselves.
 *
 * Inserting a template replaces the draft rather than appending: the draft is
 * usually empty when this is opened, and silently concatenating two half
 * sentences produces a prompt nobody wrote.
 */

export default function PromptTemplatesPopover({
  templates,
  agentId,
  draft,
  onInsert,
  onSaveDraft,
  onDelete,
  disabled,
}: {
  templates: readonly PromptTemplate[];
  agentId: string | null;
  /** Current composer text, offered as a template body when saving. */
  draft: string;
  onInsert: (body: string) => void;
  onSaveDraft: (title: string) => void;
  onDelete: (id: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveTitle, setSaveTitle] = useState("");
  const rootRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setSaving(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Escape closes the inner save form first, then the panel.
      if (saving) setSaving(false);
      else setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, saving]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setSaving(false);
      return;
    }
    const frame = requestAnimationFrame(() => searchRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const available = useMemo(
    () => filterTemplates(templatesForAgent(templates, agentId), query),
    [templates, agentId, query],
  );
  const builtins = available.filter((t) => t.source === "builtin");
  const saved = available.filter((t) => t.source === "saved");
  const canSaveDraft = draft.trim().length >= 4;

  function insert(body: string) {
    onInsert(body);
    setOpen(false);
  }

  return (
    <div className="template-picker" ref={rootRef}>
      <button
        type="button"
        className={"composer-icon" + (open ? " is-open" : "")}
        onClick={() => setOpen((value) => !value)}
        disabled={disabled}
        title="提示词模板"
        aria-label="提示词模板"
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v18H6.5A2.5 2.5 0 0 1 4 18.5z" />
          <path d="M8 8h7M8 12h7M8 16h4" />
        </svg>
      </button>

      {open && (
        <div className="template-panel" role="dialog" aria-label="提示词模板">
          <div className="template-head">
            <span className="template-title">提示词模板</span>
            <button
              type="button"
              className="template-close"
              onClick={() => setOpen(false)}
              aria-label="关闭模板面板"
              title="关闭"
            >
              <CloseIcon size={12} />
            </button>
          </div>

          <label className="template-search">
            <SearchIcon size={12} />
            <input
              ref={searchRef}
              type="search"
              value={query}
              placeholder="搜索模板"
              aria-label="搜索模板"
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>

          <div className="template-list">
            {available.length === 0 && (
              <p className="template-empty" role="status">没有匹配「{query.trim()}」的模板。</p>
            )}

            {builtins.length > 0 && (
              <>
                <p className="template-group-label">内置</p>
                {builtins.map((template) => (
                  <button
                    type="button"
                    className="template-item"
                    key={template.id}
                    onClick={() => insert(template.body)}
                  >
                    <span className="template-item-title">{template.title}</span>
                    <span className="template-item-body">{template.body}</span>
                  </button>
                ))}
              </>
            )}

            {saved.length > 0 && (
              <>
                <p className="template-group-label">我保存的</p>
                {saved.map((template) => (
                  <div className="template-item-row" key={template.id}>
                    <button
                      type="button"
                      className="template-item"
                      onClick={() => insert(template.body)}
                    >
                      <span className="template-item-title">{template.title}</span>
                      <span className="template-item-body">{template.body}</span>
                    </button>
                    <button
                      type="button"
                      className="template-delete"
                      onClick={() => onDelete(template.id)}
                      aria-label={`删除模板 ${template.title}`}
                      title="删除模板"
                    >
                      <CloseIcon size={10} />
                    </button>
                  </div>
                ))}
              </>
            )}
          </div>

          <div className="template-foot">
            {saving ? (
              <form
                className="template-save-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!saveTitle.trim()) return;
                  onSaveDraft(saveTitle.trim());
                  setSaveTitle("");
                  setSaving(false);
                }}
              >
                <input
                  value={saveTitle}
                  autoFocus
                  maxLength={40}
                  placeholder="给这个模板起个名字"
                  aria-label="模板名称"
                  onChange={(event) => setSaveTitle(event.target.value)}
                />
                <button type="submit" disabled={!saveTitle.trim()}>保存</button>
                <button type="button" onClick={() => setSaving(false)}>取消</button>
              </form>
            ) : (
              <button
                type="button"
                className="template-save-trigger"
                disabled={!canSaveDraft}
                onClick={() => {
                  setSaveTitle(draft.trim().replace(/\s+/g, " ").slice(0, 24));
                  setSaving(true);
                }}
                title={canSaveDraft ? "把输入框里的内容保存为模板" : "先在输入框里写下要保存的内容"}
              >
                ＋ 把当前输入存为模板
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Build a template from the draft, or null when it is too short to be useful. */
export function draftToTemplate(
  title: string,
  draft: string,
  agentId: string | null,
  existingIds: readonly string[],
): PromptTemplate | null {
  return makeSavedTemplate(title, draft, agentId, existingIds);
}
