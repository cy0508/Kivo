import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import {
  API_FORMATS,
  AUTH_STRATEGIES,
  getPreset,
  newChannel,
  selectablePresets,
  type ApiFormat,
  type AuthStrategy,
  type Channel,
  type ImageProtocol,
} from "../../core/models";
import type { ReasoningSupport } from "../../core/reasoningSupport";
import { DEFAULT_CONTEXT_WINDOW, parseContextWindowInput } from "../../core/contextUsage";
import { MAX_CONTEXT_WINDOW, MIN_CONTEXT_WINDOW } from "../../core/sessionTypes";
import { ConfigButton, ConfigSwitch } from "./SettingsUi";
import { CheckIcon, ChevronIcon, PlusIcon } from "./Icons";

const COMMON_PRESET_IDS = [
  "deepseek",
  "dashscope",
  "moonshot",
  "zhipu",
  "openai",
  "anthropic",
  "gemini",
] as const;

const PROVIDER_MARKS: Record<string, string> = {
  deepseek: "DS",
  dashscope: "通",
  moonshot: "K",
  zhipu: "Z",
  openai: "O",
  anthropic: "✦",
  gemini: "✦",
};

function ProviderMark({ presetId }: { presetId: string }) {
  const iconPaths: Record<string, string> = {
    deepseek: "M23.748 4.651c-.254-.124-.364.113-.512.233-.051.04-.094.09-.137.137-.372.397-.806.657-1.373.626-.829-.046-1.537.214-2.163.848-.133-.782-.575-1.248-1.247-1.548-.352-.155-.708-.311-.955-.65-.172-.24-.219-.509-.305-.774-.055-.16-.11-.323-.293-.35-.2-.031-.278.136-.356.276-.313.572-.434 1.202-.422 1.84.027 1.436.633 2.58 1.838 3.393.137.094.172.187.129.323-.082.28-.18.553-.266.833-.055.179-.137.218-.328.14a5.5 5.5 0 0 1-1.737-1.179c-.857-.828-1.631-1.743-2.597-2.46a12 12 0 0 0-.689-.47c-.985-.957.13-1.743.387-1.836.27-.098.094-.433-.778-.428-.872.003-1.67.295-2.687.685a3 3 0 0 1-.465.136 9.6 9.6 0 0 0-2.883-.101c-1.885.21-3.39 1.1-4.497 2.622C.082 8.776-.231 10.854.152 13.02c.403 2.284 1.568 4.175 3.36 5.653 1.857 1.533 3.997 2.284 6.438 2.14 1.482-.085 3.132-.284 4.994-1.86.47.234.962.328 1.78.398.629.058 1.235-.031 1.705-.129.735-.155.684-.836.418-.961-2.155-1.004-1.682-.595-2.112-.926 1.095-1.295 2.768-3.598 3.284-6.733.05-.346.115-.834.108-1.114-.004-.171.035-.238.23-.257a4.2 4.2 0 0 0 1.545-.475c1.397-.763 1.96-2.016 2.093-3.517.02-.23-.004-.467-.247-.588M11.58 18.168c-2.088-1.642-3.101-2.183-3.52-2.16-.39.024-.32.472-.234.763.09.288.207.487.371.74.114.167.192.416-.113.603-.673.416-1.842-.14-1.897-.168-1.361-.801-2.5-1.86-3.301-3.306-.775-1.393-1.225-2.888-1.299-4.482-.02-.385.094-.522.477-.592a4.7 4.7 0 0 1 1.53-.038c2.131.311 3.946 1.264 5.467 2.774.868.86 1.525 1.887 2.202 2.89.72 1.066 1.494 2.082 2.48 2.915.348.291.626.513.892.677-.802.09-2.14.109-3.055-.615zm1.001-6.44a.306.306 0 0 1 .415-.287.3.3 0 0 1 .113.074.3.3 0 0 1 .086.214c0 .17-.136.307-.308.307a.303.303 0 0 1-.306-.307m3.11 1.596c-.2.081-.4.151-.591.16a1.25 1.25 0 0 1-.798-.254c-.274-.23-.47-.358-.551-.758a1.7 1.7 0 0 1 .015-.588c.07-.327-.007-.537-.238-.727-.188-.156-.426-.199-.689-.199a.6.6 0 0 1-.254-.078.253.253 0 0 1-.114-.358 1 1 0 0 1 .192-.21c.356-.202.767-.136 1.146.016.352.144.618.408 1.001.782.392.451.462.576.685.915.176.264.336.536.446.848.066.194-.02.353-.25.45",
    dashscope: "M23.919 14.545 20.817 9.17l1.47-2.544a.56.56 0 0 0 0-.566l-1.633-2.83a.57.57 0 0 0-.49-.283h-6.207L12.487.402a.57.57 0 0 0-.49-.284H8.732a.56.56 0 0 0-.49.284L5.139 5.775h-2.94a.56.56 0 0 0-.49.284L.077 8.887a.56.56 0 0 0 0 .567L3.18 14.83l-1.47 2.545a.56.56 0 0 0 0 .566l1.634 2.83a.57.57 0 0 0 .49.283h6.205l1.47 2.545a.57.57 0 0 0 .49.284h3.266a.57.57 0 0 0 .49-.284l3.104-5.375h2.94a.57.57 0 0 0 .49-.283l1.634-2.828a.55.55 0 0 0-.004-.568M8.733.686l1.634 2.828-1.634 2.828H21.8L20.164 9.17H7.425L5.63 6.06Zm1.306 19.801-6.205-.002 1.634-2.83h3.265L2.201 6.344h3.267q3.182 5.517 6.367 11.032zm10.124-5.66L18.53 12l-6.532 11.315-1.634-2.83c2.129-3.673 4.25-7.351 6.373-11.028h3.592l3.102 5.374z",
    moonshot: "M21.765.351C22.998.351 24 1.353 24 2.586S22.998 4.82 21.765 4.82h-1.974c-.15 0-.26-.12-.26-.26V2.586A2.237 2.237 0 0 1 21.765.35M9.41 13.388l8.447-8.377c.16-.16.07-.471-.14-.471h-4.55s-.1.02-.14.06l-9.099 9.029c-.14.14-.35.02-.35-.21V4.81c0-.15-.1-.27-.221-.27H.22c-.12 0-.22.12-.22.27v18.57c0 .15.1.27.22.27h3.137c.12 0 .22-.12.22-.27v-3.79c0-.08.03-.16.08-.21l2.826-2.796c.07-.07.16-.08.241-.03l7.546 5.551a8.9 8.9 0 0 0 4.018 1.493c.12.01.23-.11.23-.27V19.76c0-.14-.08-.25-.19-.26a5.8 5.8 0 0 1-2.355-.942l-6.533-4.73c-.14-.09-.15-.32-.03-.441",
    openai: "M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z",
    anthropic: "M17.3041 3.541h-3.6718l6.696 16.918H24Zm-10.6082 0L0 20.459h3.7442l1.3693-3.5527h7.0052l1.3693 3.5528h3.7442L10.5363 3.5409Zm-.3712 10.2232 2.2914-5.9456 2.2914 5.9456Z",
    gemini: "M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81",
  };
  const path = iconPaths[presetId];

  return (
    <span
      className={`mdl-provider-mark mdl-provider-mark-${presetId}`}
      aria-hidden="true"
    >
      {path ? (
        <svg viewBox="0 0 24 24" focusable="false">
          <path d={path} />
        </svg>
      ) : presetId === "zhipu" ? (
        <span className="mdl-provider-zhipu">GLM</span>
      ) : (
        "+"
      )}
    </span>
  );
}

/**
 * Model channels.
 *
 * Layout follows cc-haha's provider page: a column of cards, one per endpoint,
 * each showing what it points at and offering test and edit, with the add action
 * in the header. Editing opens a dialog rather than expanding the card, because a
 * channel is twelve fields and an inline form would push every other channel off
 * the screen the moment you touched one.
 *
 * A channel is one endpoint plus one key, with image generation attached when it
 * shares that credential. New conversations follow the global default; existing
 * conversations keep the channel selected from the composer.
 *
 * The visual language is Kivo's own - PI-Web's tokens and controls, no Tailwind.
 */

function nextId(existing: readonly Channel[]): string {
  let n = existing.length + 1;
  const taken = new Set(existing.map((c) => c.id));
  while (taken.has("ch" + "-" + n)) n += 1;
  return "ch" + "-" + n;
}

type PiProviderOption = {
  id: string;
  name: string;
  baseUrl?: string;
  apiKeyName?: string;
  oauthName?: string;
  supportsApiKey: boolean;
  supportsOAuth: boolean;
  modelCount: number;
  models: { id: string; name: string }[];
};
type PiAuthState = { providerId: string; configured: boolean; type: "api_key" | "oauth" | null; source?: string };
type FetchModelsResult = { ok: boolean; models?: string[]; detail?: string };

function ModelSelect({
  label,
  value,
  options,
  onChange,
  mono = false,
  placeholder = "请选择",
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  mono?: boolean;
  placeholder?: string;
}) {
  const id = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const selectedIndex = options.findIndex((option) => option.value === value);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(Math.max(0, selectedIndex));
  const [openAbove, setOpenAbove] = useState(false);

  useEffect(() => {
    if (!open) return;
    setActiveIndex(Math.max(0, selectedIndex));
    const rect = rootRef.current?.getBoundingClientRect();
    const menuHeight = Math.min(options.length, 5) * 36 + 8;
    setOpenAbove(Boolean(rect && window.innerHeight - rect.bottom < menuHeight));
    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Node) || !rootRef.current?.contains(event.target)) setOpen(false);
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onEscape);
    };
  }, [open, options.length, selectedIndex]);

  function choose(index: number) {
    const option = options[index];
    if (!option) return;
    onChange(option.value);
    setOpen(false);
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      if (!open) {
        setActiveIndex(Math.max(0, selectedIndex));
        setOpen(true);
      } else if (options.length) {
        setActiveIndex((index) => (index + direction + options.length) % options.length);
      }
      return;
    }
    if (!open && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      setActiveIndex(Math.max(0, selectedIndex));
      setOpen(true);
      return;
    }
    if (!open) return;
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      setActiveIndex(event.key === "Home" ? 0 : Math.max(0, options.length - 1));
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose(activeIndex);
    } else if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
    }
  }

  const selected = options[selectedIndex];
  return (
    <div className="mdl-select" ref={rootRef}>
      <button
        type="button"
        className={`mdl-select-trigger settings-input${mono ? " mono" : ""}${open ? " is-open" : ""}`}
        role="combobox"
        aria-label={label}
        aria-controls={id}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-activedescendant={open && options[activeIndex] ? `${id}-option-${activeIndex}` : undefined}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={handleKeyDown}
        onBlur={() => setOpen(false)}
      >
        <span className="mdl-select-value">{selected?.label ?? placeholder}</span>
        <ChevronIcon open={open} size={13} />
      </button>
      {open && (
        <div className={`mdl-select-menu${openAbove ? " is-above" : ""}`} id={id} role="listbox" aria-label={label}>
          {options.map((option, index) => {
            const isSelected = option.value === value;
            return (
              <div
                key={option.value}
                id={`${id}-option-${index}`}
                className={`mdl-select-option${index === activeIndex ? " is-highlighted" : ""}`}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => choose(index)}
              >
                <span>{option.label}</span>
                {isSelected && <CheckIcon size={12} />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function ModelsConfig({
  channels,
  activeId,
  creds,
  providers,
  piAuth,
  busy,
  onChange,
  onSetDefault,
  onSave,
  error,
  onSaveKey,
  onProbe,
  onFetchModels,
  onRefreshPiProvider,
  onPiAuth,
  onPiLogout,
  onRemoveChannel,
  defaultContextWindow,
  onSaveDefaultContextWindow,
}: {
  channels: Channel[];
  activeId: string | null;
  creds: Record<string, boolean>;
  providers: PiProviderOption[];
  piAuth: Record<string, PiAuthState>;
  busy: boolean;
  onChange: (channels: Channel[]) => void;
  onSetDefault: (id: string) => void;
  /** Saves, optionally overriding the (not yet committed) state list. */
  onSave: (override?: Channel[]) => Promise<boolean>;
  /** Why the last save failed, if it did. */
  error?: string | null;
  onSaveKey: (key: string, value: string) => Promise<void>;
  onProbe: (id: string) => Promise<{ ok: boolean; detail: string }>;
  onFetchModels: (id: string) => Promise<FetchModelsResult>;
  onRefreshPiProvider: (providerId: string) => Promise<Pick<PiProviderOption, "models" | "modelCount">>;
  onPiAuth: (providerId: string, type: "api_key" | "oauth") => void;
  onPiLogout: (providerId: string) => Promise<void>;
  /** Removes a channel and assigns a new default if it was active. */
  onRemoveChannel: (id: string, updated: Channel[]) => void;
  defaultContextWindow: number;
  onSaveDefaultContextWindow: (contextWindow: number) => Promise<boolean>;
}) {
  /** Channel id being edited; "new" while adding. */
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [draft, setDraft] = useState<Channel | null>(null);
  const [keyDraft, setKeyDraft] = useState("");
  const [probes, setProbes] = useState<
    Record<string, { ok: boolean; detail: string } | null>
  >({});
  const [fetching, setFetching] = useState(false);
  const [modelError, setModelError] = useState<string | null>(null);
  const [modelNotice, setModelNotice] = useState<string | null>(null);
  const [imageKeyDraft, setImageKeyDraft] = useState("");
  const [defaultContextDraft, setDefaultContextDraft] = useState(String(defaultContextWindow ?? DEFAULT_CONTEXT_WINDOW));
  const [defaultContextError, setDefaultContextError] = useState("");
  // A text selection that starts inside a field and is released over the scrim
  // dispatches its click on the scrim, which used to close the dialog mid-drag.
  // Only a press that started on the scrim itself counts as a dismiss.
  const scrimPressRef = useRef(false);

  useEffect(() => {
    setDefaultContextDraft(String(defaultContextWindow ?? DEFAULT_CONTEXT_WINDOW));
  }, [defaultContextWindow]);

  async function saveDefaultContext() {
    const parsed = parseContextWindowInput(defaultContextDraft);
    if (parsed === null || parsed < MIN_CONTEXT_WINDOW || parsed > MAX_CONTEXT_WINDOW) {
      setDefaultContextError("请输入 1K 至 1M 之间的整数或 K/M 数值");
      return;
    }
    setDefaultContextError("");
    await onSaveDefaultContextWindow(parsed);
  }

  // A fresh draft each time the dialog opens, so cancelling cannot leave a
  // half-edited channel behind in state.
  useEffect(() => {
    if (editing === null) {
      setDraft(null);
      setKeyDraft("");
      setImageKeyDraft("");
      setModelError(null);
      setModelNotice(null);
      return;
    }
    if (editing === "new") {
      setDraft(null);
    } else {
      setDraft(channels.find((c) => c.id === editing) ?? null);
    }
    setKeyDraft("");
    setImageKeyDraft("");
    setModelError(null);
    setModelNotice(null);
  }, [editing]);

  const preset = draft ? getPreset(draft.presetId) : null;
  const needsKey = !draft?.piProviderId && (preset?.needsApiKey ?? true);

  function startAdd(presetId: string) {
    const p = getPreset(presetId);
    if (!p) return;
    setDraft(newChannel(p, nextId(channels)));
  }

  function patch(part: Partial<Channel>) {
    setDraft((d) => (d ? { ...d, ...part } : d));
  }

  /** The list as it will be once the pending change commits. */
  function nextList(draft: Channel): Channel[] {
    const exists = channels.some((c) => c.id === draft.id);
    return exists
      ? channels.map((c) => (c.id === draft.id ? draft : c))
      : [...channels, draft];
  }

  async function commit() {
    if (!draft) return;
    const updated = nextList(draft);
    onChange(updated);
    if (await onSave(updated)) setEditing(null);
  }

  function remove(id: string) {
    const updated = channels.filter((c) => c.id !== id);
    onRemoveChannel(id, updated);
    setEditing(null);
  }

  async function runProbe(id: string, target?: Channel) {
    setProbes((p) => ({ ...p, [id]: null }));
    // A channel that has only ever existed in the dialog must be saved first, or
    // the probe would test the previous version of the same id.
    if (target) {
      onChange(nextList(target));
      if (!(await onSave(nextList(target)))) {
        setProbes((p) => ({ ...p, [id]: { ok: false, detail: "保存模型配置失败，连接尚未测试。" } }));
        return;
      }
    }
    const result = await onProbe(id);
    setProbes((p) => ({ ...p, [id]: result }));
  }

  async function fetchModelList() {
    if (!draft) return;
    setFetching(true);
    setModelError(null);
    setModelNotice(null);
    try {
      const updated = nextList(draft);
      onChange(updated);
      if (!(await onSave(updated))) {
        setModelError("模型配置保存失败，请先检查页面上方的保存提示后重试。");
        return;
      }
      const result = await onFetchModels(draft.id);
      if (!result.ok) {
        setModelError(result.detail ?? "获取模型列表失败");
        return;
      }
      patch({ knownModels: result.models ?? [] });
      setModelNotice(`已载入 ${result.models?.length ?? 0} 个模型，可在模型名称中选择。`);
    } catch (cause) {
      setModelError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setFetching(false);
    }
  }

  async function fetchPiModelList() {
    if (!draft?.piProviderId) return;
    setFetching(true);
    setModelError(null);
    setModelNotice(null);
    try {
      const provider = await onRefreshPiProvider(draft.piProviderId);
      patch({ knownModels: provider.models.map((model) => model.id) });
      if (provider.models.length === 0) setModelError("该 Provider 尚未返回模型，请确认已完成认证。");
      else setModelNotice(`已刷新 ${provider.models.length} 个模型。`);
    } catch (cause) {
      setModelError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setFetching(false);
    }
  }

  async function saveImageKey() {
    if (!draft?.image?.enabled || !imageKeyDraft.trim()) return;
    const credentialKey = draft.image.credentialKey ?? `${draft.credentialKey}:image`;
    await onSaveKey(credentialKey, imageKeyDraft);
    patch({ image: { ...draft.image, credentialKey } });
    setImageKeyDraft("");
  }

  const commonPresets = COMMON_PRESET_IDS
    .map((id) => selectablePresets().find((preset) => preset.id === id))
    .filter((preset): preset is NonNullable<typeof preset> => Boolean(preset));
  const customPreset = selectablePresets().find((preset) => preset.id === "custom");

  return (
    <div className="mdl">
      <header className="mdl-head">
        <div className="mdl-head-text">
          <h3 className="mdl-title">模型配置</h3>
          <p className="mdl-sub">配置模型、API 接口与访问凭证。</p>
        </div>
        <ConfigButton variant="primary" onClick={() => setEditing("new")}>
          <PlusIcon size={12} />
          添加模型
        </ConfigButton>
      </header>

      {error && (
        <p className="mdl-save-error" role="alert">
          保存失败：{error}
        </p>
      )}

      {channels.length === 0 ? (
        <div className="mdl-empty">
          <p className="mdl-empty-title">还没有配置任何模型</p>
          <p className="mdl-empty-body">
            添加一个渠道后，就能在对话页面选择它；现有会话也可以单独切换渠道。
          </p>
          <ConfigButton variant="primary" onClick={() => setEditing("new")}>
            添加第一个模型
          </ConfigButton>
        </div>
      ) : (
        <div className="mdl-list">
          {channels.map((c) => {
            const isDefault = c.id === activeId;
            const keyed = c.piProviderId
              ? Boolean(piAuth[c.piProviderId]?.configured)
              : Boolean(creds[c.credentialKey]);
            const probe = probes[c.id];
            return (
              <article key={c.id} className={"mdl-card" + (isDefault ? " is-default" : "")}>
                <div className="mdl-card-main">
                  <div className="mdl-card-title">
                    <span
                      className={"mdl-dot" + (keyed ? " is-keyed" : "")}
                      aria-hidden="true"
                    />
                    <strong className="mdl-card-name">{c.name || "(未命名)"}</strong>
                    {isDefault && <span className="mdl-badge">默认</span>}
                    {!keyed && needsKeyFor(c) && (
                      <span className="mdl-badge is-warn">缺少密钥</span>
                    )}
                    {c.unusableReason && <span className="mdl-badge is-warn">地址不安全</span>}
                  </div>
                  <p className="mdl-card-sub mono">
                    {c.baseUrl || "(未填接口地址)"} · {c.model || "(未填模型名)"}
                  </p>
                  <p className="mdl-card-meta">
                    主模型 <span className="mono">{c.model || "—"}</span>
                    {c.image?.enabled && c.image.model ? (
                      <>
                        <span className="mdl-sep" />
                        出图 <span className="mono">{c.image.model}</span>
                      </>
                    ) : null}
                  </p>
                  {probe && (
                    <p className={"mdl-probe" + (probe.ok ? " is-ok" : " is-bad")}>
                      {probe.detail}
                    </p>
                  )}
                </div>
                <div className="mdl-card-actions">
                  {!isDefault && (
                    <button
                      type="button"
                      className="mdl-action mdl-action-default"
                      disabled={busy}
                      aria-label={`将${c.name || "此渠道"}设为默认渠道`}
                      onClick={() => onSetDefault(c.id)}
                    >
                      设为默认
                    </button>
                  )}
                  <button
                    type="button"
                    className="mdl-action"
                    onClick={() => void runProbe(c.id)}
                  >
                    测试
                  </button>
                  <button type="button" className="mdl-action" onClick={() => setEditing(c.id)}>
                    编辑
                  </button>
                  <button
                    type="button"
                    className="mdl-action is-danger"
                    onClick={() => {
                      if (window.confirm(removeConfirmText(c, c.id === activeId))) {
                        remove(c.id);
                      }
                    }}
                  >
                    删除
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {editing !== null && (
        <div
          className="mdl-scrim"
          role="presentation"
          onPointerDown={(e) => {
            scrimPressRef.current = e.target === e.currentTarget;
          }}
          onClick={(e) => {
            const startedOnScrim = scrimPressRef.current;
            scrimPressRef.current = false;
            if (startedOnScrim && e.target === e.currentTarget) setEditing(null);
          }}
        >
          <div className="mdl-dialog" role="dialog" aria-modal="true" aria-label="模型配置">
            <header className="mdl-dialog-head">
              <h4 className="mdl-dialog-title">
                {editing === "new" ? "添加模型" : "编辑模型"}
              </h4>
              <button
                type="button"
                className="mdl-dialog-close"
                onClick={() => setEditing(null)}
                aria-label="关闭"
              >
                关闭
              </button>
            </header>

            <div className="mdl-dialog-body">
              {editing === "new" && !draft && (
                <section className="mdl-section mdl-add-source">
                  <div className="mdl-add-source-heading">
                    <p className="mdl-label is-group">常见渠道</p>
                    <span className="mdl-hint">选择服务商后会自动填入常用接口配置。</span>
                  </div>
                  <div className="mdl-presets" aria-label="常见渠道和自定义渠道">
                      {commonPresets.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          className="mdl-preset"
                          onClick={() => startAdd(p.id)}
                        >
                          <ProviderMark presetId={p.id} />
                          <span>{p.name}</span>
                        </button>
                      ))}
                      {customPreset && (
                        <button
                          type="button"
                          className="mdl-preset mdl-preset-custom"
                          onClick={() => startAdd(customPreset.id)}
                        >
                          <span className="mdl-provider-mark mdl-provider-mark-custom" aria-hidden="true">+</span>
                          <span>{customPreset.name}渠道</span>
                        </button>
                      )}
                  </div>

                </section>
              )}

              {draft && (
                <>
                  {editing === "new" && (
                    <button
                      type="button"
                      className="mdl-step-back"
                      onClick={() => {
                        setDraft(null);
                        setModelError(null);
                        setModelNotice(null);
                      }}
                    >
                      返回渠道选择
                    </button>
                  )}
                  {modelError && <p className="mdl-save-error" role="alert">{modelError}</p>}
                  {modelNotice && <p className="mdl-model-notice" role="status" aria-live="polite">{modelNotice}</p>}
                  {!draft.piProviderId && <section className="mdl-section">
                    <label className="mdl-field">
                      <span className="mdl-label">配置名称</span>
                      <input
                        className="settings-input"
                        value={draft.name}
                        onChange={(e) => patch({ name: e.target.value })}
                        placeholder="例如：主账号"
                      />
                    </label>

                    <label className="mdl-field">
                      <span className="mdl-label">接口地址</span>
                      <input
                        className="settings-input mono"
                        value={draft.baseUrl}
                        onChange={(e) => patch({ baseUrl: e.target.value })}
                        placeholder="https://api.example.com/v1"
                      />
                      <span className="mdl-hint">
                        末尾是否带 /v1 由你决定，不会自动补。
                      </span>
                    </label>

                    <div className="mdl-field">
                      <span className="mdl-label">协议</span>
                      <ModelSelect
                        label="协议"
                        value={draft.apiFormat}
                        options={API_FORMATS.map((format) => ({ value: format.id, label: format.label }))}
                        onChange={(value) => patch({ apiFormat: value as ApiFormat })}
                      />
                    </div>

                    <div className="mdl-field">
                      <span className="mdl-label">鉴权方式</span>
                      <ModelSelect
                        label="鉴权方式"
                        value={draft.auth}
                        options={AUTH_STRATEGIES.map((strategy) => ({ value: strategy.id, label: strategy.label }))}
                        onChange={(value) => patch({ auth: value as AuthStrategy })}
                      />
                    </div>
                  </section>}

                  <section className="mdl-section">
                    <p className="mdl-label is-group">模型</p>

                    <div className="mdl-field">
                      <span className="mdl-label">主模型</span>
                      {draft.piProviderId ? (
                        <div className="mdl-with-fetch">
                          <ModelSelect
                            label="主模型"
                            value={draft.model}
                            mono
                            placeholder="选择模型"
                            options={(draft.knownModels ?? []).map((model) => ({ value: model, label: model }))}
                            onChange={(model) => patch({ model })}
                          />
                          <ConfigButton variant="secondary" disabled={fetching} onClick={() => void fetchPiModelList()}>
                            {fetching ? "获取中…" : "刷新模型"}
                          </ConfigButton>
                        </div>
                      ) : <div className="mdl-with-fetch">
                        <input
                          className="settings-input mono"
                          list={"models-" + draft.id}
                          value={draft.model}
                          onChange={(e) => patch({ model: e.target.value })}
                          placeholder="例如 deepseek-chat"
                        />
                        <ConfigButton
                          variant="secondary"
                          disabled={fetching}
                          onClick={() => void fetchModelList()}
                        >
                          {fetching ? "获取中…" : "获取模型"}
                        </ConfigButton>
                      </div>}
                      <span className="mdl-hint">
                        获取后会显示可选模型，也可以直接输入模型名称。
                      </span>
                      {!draft.piProviderId && <datalist id={"models-" + draft.id}>
                        {(draft.knownModels ?? []).map((m) => (
                          <option key={m} value={m} />
                        ))}
                      </datalist>}
                    </div>

                    {!draft.piProviderId && <div className="mdl-field">
                      <span className="mdl-label">推理能力</span>
                      <ModelSelect
                        label="推理能力"
                        value={draft.reasoningSupport ?? "auto"}
                        options={[
                          { value: "auto", label: "自动识别（推荐）" },
                          { value: "supported", label: "支持推理" },
                          { value: "unsupported", label: "不支持推理" },
                        ]}
                        onChange={(value) => patch({ reasoningSupport: value as ReasoningSupport })}
                      />
                      <span className="mdl-hint">未知模型默认不发送推理参数；若中转站明确拒绝，自动重试一次并记住结果。</span>
                    </div>}

                    {!draft.piProviderId && <label className="mdl-field">
                      <span className="mdl-label">视觉模型</span>
                      <input
                        className="settings-input mono"
                        list={"models-" + draft.id}
                        value={draft.visionModel ?? ""}
                        onChange={(e) => patch({ visionModel: e.target.value || undefined })}
                        placeholder="留空则与主模型相同"
                      />
                      <span className="mdl-hint">留空就用主模型识图，主模型本身能看图时不用填。只有"文字用一个模型、图片用另一个"时才需要单独指定。</span>
                    </label>}
                  </section>

                  {draft.piProviderId && (() => {
                    const provider = providers.find((item) => item.id === draft.piProviderId);
                    const auth = piAuth[draft.piProviderId];
                    return <section className="mdl-section">
                      <p className="mdl-label is-group">Provider 认证</p>
                      <p className={"mdl-provider-status" + (auth?.configured ? " is-connected" : "")}>
                        {auth?.configured ? `已通过 ${auth.type === "oauth" ? "OAuth" : "API Key"} 连接` : "尚未认证"}
                      </p>
                      <div className="mdl-row-between">
                        {provider?.supportsApiKey && <ConfigButton variant="secondary" onClick={() => onPiAuth(draft.piProviderId!, "api_key")}>API Key 登录</ConfigButton>}
                        {provider?.supportsOAuth && <ConfigButton variant="secondary" onClick={() => onPiAuth(draft.piProviderId!, "oauth")}>OAuth 登录</ConfigButton>}
                        {auth?.configured && <ConfigButton variant="ghost" disabled={busy} onClick={() => void onPiLogout(draft.piProviderId!).catch((cause) => setModelError(cause instanceof Error ? cause.message : String(cause)))}>退出登录</ConfigButton>}
                      </div>
                    </section>;
                  })()}

                    {needsKey && (
                    <section className="mdl-section">
                      <p className="mdl-label is-group">API 密钥</p>
                      <div className="mdl-key-row">
                        <input
                          className="settings-input"
                          type="password"
                          value={keyDraft}
                          onChange={(e) => setKeyDraft(e.target.value)}
                          placeholder={
                            creds[draft.credentialKey] ? "已保存，粘贴新密钥可替换" : "粘贴 API Key"
                          }
                        />
                        <ConfigButton
                          variant="secondary"
                          disabled={busy || !keyDraft.trim()}
                          onClick={async () => {
                            await onSaveKey(draft.credentialKey, keyDraft);
                            setKeyDraft("");
                          }}
                        >
                          保存密钥
                        </ConfigButton>
                      </div>
                      <span className="mdl-hint">
                        只存在本机 credentials.json，不写进 settings.json，也不出现在导出文件里。
                      </span>
                      {preset?.apiKeyUrl && (
                        <span className="mdl-hint">
                          获取地址：
                          <a href={preset.apiKeyUrl} target="_blank" rel="noopener noreferrer">
                            {preset.apiKeyUrl}
                          </a>
                        </span>
                      )}
                    </section>
                  )}

                  <section className="mdl-section">
                    <div className="mdl-switch-row">
                      <div>
                        <p className="mdl-label is-group">启用图片生成</p>
                        <span className="mdl-hint">
                          一个 key 往往同时能用于文字和图片，打开后只多填一个模型名。
                        </span>
                      </div>
                      <ConfigSwitch
                        label="启用图片生成"
                        checked={draft.image?.enabled ?? false}
                        onChange={(enabled) =>
                          patch({
                            image: enabled
                              ? {
                                  enabled: true,
                                  model: draft.image?.model ?? "",
                                  protocol: draft.image?.protocol ?? "openai_images",
                                }
                              : undefined,
                          })
                        }
                      />
                    </div>

                    {draft.image?.enabled && (
                      <>
                        <div className="mdl-field">
                          <span className="mdl-label">图片协议</span>
                          <ModelSelect
                            label="图片协议"
                            value={draft.image.protocol ?? "openai_images"}
                            options={[
                              { value: "openai_images", label: "OpenAI 兼容 Images" },
                              { value: "gemini_native", label: "Gemini 原生" },
                            ]}
                            onChange={(value) =>
                              patch({
                                image: {
                                  ...draft.image!,
                                  enabled: true,
                                  protocol: value as ImageProtocol,
                                },
                              })
                            }
                          />
                        </div>

                        <label className="mdl-field">
                          <span className="mdl-label">生图模型</span>
                          <input
                            className="settings-input mono"
                            value={draft.image.model ?? ""}
                            onChange={(e) =>
                              patch({
                                image: { ...draft.image!, enabled: true, model: e.target.value },
                              })
                            }
                            placeholder="例如 dall-e-3"
                          />
                        </label>

                        <label className="mdl-field">
                          <span className="mdl-label">生图地址</span>
                          <input
                            className="settings-input mono"
                            value={draft.image.baseUrl ?? ""}
                            onChange={(e) =>
                              patch({
                                image: {
                                  ...draft.image!,
                                  enabled: true,
                                  baseUrl: e.target.value || undefined,
                                },
                              })
                            }
                            placeholder="留空则复用接口地址"
                          />
                        </label>
                        <div className="mdl-field">
                          <span className="mdl-label">图片专用 API Key</span>
                          <div className="mdl-key-row">
                            <input
                              className="settings-input"
                              type="password"
                              value={imageKeyDraft}
                              onChange={(e) => setImageKeyDraft(e.target.value)}
                              placeholder={
                                draft.image.credentialKey && creds[draft.image.credentialKey]
                                  ? "已保存，粘贴新密钥可替换"
                                  : draft.piProviderId
                                    ? "Pi Provider 图片生成需单独配置"
                                    : "留空则复用文本渠道密钥"
                              }
                            />
                            <ConfigButton
                              variant="secondary"
                              disabled={busy || !imageKeyDraft.trim()}
                              onClick={() => void saveImageKey()}
                            >
                              保存密钥
                            </ConfigButton>
                          </div>
                          <span className="mdl-hint">
                            图片密钥单独保存在本地凭据库；Pi OAuth 令牌不能代替图片 API Key。
                          </span>
                        </div>
                      </>
                    )}
                  </section>

                  <section className="mdl-section" aria-label="上下文与自动压缩">
                    <p className="mdl-label is-group">上下文与自动压缩</p>
                    <label className="mdl-field">
                      <span className="mdl-label">新会话默认上下文</span>
                      <div className="mdl-context-row">
                        <input
                          className={"settings-input mono" + (defaultContextError ? " is-invalid" : "")}
                          value={defaultContextDraft}
                          onChange={(event) => {
                            setDefaultContextDraft(event.target.value);
                            setDefaultContextError("");
                          }}
                          onBlur={() => {
                            if (parseContextWindowInput(defaultContextDraft) === null) {
                              setDefaultContextError("请输入 1K 至 1M 之间的整数或 K/M 数值");
                            }
                          }}
                          placeholder="例如 500K 或 1M"
                          aria-label="新会话默认上下文"
                          aria-invalid={Boolean(defaultContextError)}
                        />
                        <ConfigButton variant="secondary" onClick={() => void saveDefaultContext()} disabled={busy}>
                          保存
                        </ConfigButton>
                      </div>
                      <span className={"mdl-hint" + (defaultContextError ? " is-invalid" : "")}>
                        {defaultContextError ||
                          `当前默认 ${Math.round(defaultContextWindow / 1000)}K；支持整数、K/M 数值，最大 1M。新建会话按这个长度创建。`}
                      </span>
                    </label>
                  </section>

                  <section className="mdl-section">
                    <div className="mdl-row-between">
                      <ConfigButton
                        variant="secondary"
                        onClick={() => void runProbe(draft.id, draft)}
                      >
                        测试连接
                      </ConfigButton>
                    </div>
                    {probes[draft.id] && (
                      <p
                        className={
                          "mdl-probe" + (probes[draft.id]!.ok ? " is-ok" : " is-bad")
                        }
                      >
                        {probes[draft.id]!.detail}
                      </p>
                    )}
                  </section>
                </>
              )}
            </div>

            <footer className="mdl-dialog-foot">
              {draft && editing !== "new" && (
                <button
                  type="button"
                  className="mdl-danger"
                  onClick={() => remove(draft.id)}
                >
                  删除
                </button>
              )}
              <span className="mdl-foot-spacer" />
              <ConfigButton variant="ghost" onClick={() => setEditing(null)}>
                取消
              </ConfigButton>
              <ConfigButton variant="primary" disabled={!draft || busy} onClick={commit}>
                保存
              </ConfigButton>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}

/** Whether this channel's preset wants a secret, for the missing-key badge. */
function needsKeyFor(channel: Channel): boolean {
  if (channel.piProviderId) return false;
  return getPreset(channel.presetId)?.needsApiKey ?? true;
}

function removeConfirmText(channel: Channel, isDefault: boolean): string {
  const name = channel.name || "这个渠道";
  if (isDefault) {
    return `「${name}」是默认渠道，删除后会改用列表里的第一个。确定删除？`;
  }
  return `删除「${name}」后，使用它的会话将改为跟随默认渠道。确定删除？`;
}
