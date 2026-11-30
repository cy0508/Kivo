import { useEffect, useRef, useState } from "react";
import ThemePicker from "./ThemePicker";
import AppearanceSettingsPanel, { type AppearanceSettings } from "./AppearanceSettings";
import ModelsConfig from "./ModelsConfig";
import GeneralSettings from "./GeneralSettings";
import { CloseIcon } from "./Icons";
import SessionConfig from "./SessionConfig";
import UsageStatsPanel from "./UsageStatsPanel";
import PiAuthDialog from "./PiAuthDialog";
import type { ChannelRow } from "./env";
import type { ResolvedTheme, ThemeId } from "../../core/themes";
import { DEFAULT_CONTEXT_WINDOW } from "../../core/contextUsage";
import { isContextWindow } from "../../core/sessionTypes";

type CredStatus = Record<string, boolean>;
type ModelStatus = Record<
  string,
  { model: string; channel: string; ready: boolean; detail: string }
>;
type ProbeResult = { ok: boolean; detail: string } | null;
type PiProviderOption = NonNullable<Awaited<ReturnType<typeof window.unix.piProviderCatalog>>>[number];
type PiAuthState = Awaited<ReturnType<typeof window.unix.piProviderAuthStatus>>;

export default function Settings({
  onClose,
  onSaved,
  onSessionsChanged,
  theme,
  onTheme,
  accentColor,
  onAccentChange,
  appearance,
  onAppearance,
  resolvedTheme,
  initialSection,
  agentNames,
  notifyOnComplete,
  onNotifyChange,
  onShowWelcome,
}: {
  onClose: () => void;
  onSaved: () => void;
  onSessionsChanged?: () => void;
  /** Display names the user gave agents, so the usage split matches the sidebar. */
  agentNames?: Record<string, string>;
  /** Whether a finished long turn raises a system notification. */
  notifyOnComplete: boolean;
  onNotifyChange: (enabled: boolean) => void;
  /** Reopens the first-run guide from 通用. */
  onShowWelcome: () => void;
  theme: ThemeId;
  onTheme: (next: ThemeId) => void;
  accentColor: string | null;
  onAccentChange: (next: string | null) => void;
  appearance: AppearanceSettings;
  onAppearance: (next: AppearanceSettings) => void;
  resolvedTheme?: ResolvedTheme;
  /**
   * Section to open, set when the row is chosen from the palette.
   *
   * This is an initial value, not a controlled prop: the user is free to switch tabs
   * afterwards, and re-applying it on every render would fight them.
   */
  initialSection?: string | null;
}) {
  const [creds, setCreds] = useState<CredStatus>({});
  const [models, setModels] = useState<ModelStatus>({});
  const [channels, setChannels] = useState<ChannelRow[]>([]);
  /** agent id -> channel id, for agents pinned to one channel. */
  const [agentChannels, setAgentChannels] = useState<Record<string, string>>({});
  const [activeChannelId, setActiveChannelId] = useState<string | null>(null);
  const [defaultContextWindow, setDefaultContextWindow] = useState(DEFAULT_CONTEXT_WINDOW);
  const [busy, setBusy] = useState(false);
  const [probes, setProbes] = useState<Record<string, ProbeResult>>({});
  const [dataDir, setDataDir] = useState("");
  const [version, setVersion] = useState("");
  const [encrypted, setEncrypted] = useState<boolean | null>(null);
  /** A failed channel write. Rendered on the model page, next to the save button. */
  const [channelsError, setChannelsError] = useState<string | null>(null);
  // The roster is static at runtime, so it is fetched once with the rest of the
  // panel state rather than on each tab switch. Only the names are needed here:
  // the model page shows which agents run on each channel.
  const [piProviders, setPiProviders] = useState<PiProviderOption[]>([]);
  const [piAuth, setPiAuth] = useState<Record<string, PiAuthState>>({});
  const [piLogin, setPiLogin] = useState<{ provider: PiProviderOption; type: "api_key" | "oauth" } | null>(null);
  /**
   * Which section is showing, and which have been opened at least once.
   *
   * A visited section stays mounted and is hidden rather than unmounted: remounting
   * on every tab change would refetch the credential and model status and drop a
   * half-typed API key, so the tabs would feel like separate pages.
   */
  const START = (initialSection ?? "general") as (typeof SECTIONS)[number]["id"];
  const [section, setSection] = useState<SectionId>(START);
  const [mounted, setMounted] = useState<ReadonlySet<SectionId>>(() => new Set([START]));
  // See the backdrop's onClick: only a press that began on the backdrop dismisses.
  const backdropPressRef = useRef(false);

  async function refreshPiProviderStatus(providerIds = Object.keys(piAuth)) {
    const next = await Promise.all(
      providerIds.map(async (providerId) => {
        try {
          return [providerId, await window.unix.piProviderAuthStatus(providerId)] as const;
        } catch {
          return null;
        }
      }),
    );
    setPiAuth((current) => ({
      ...current,
      ...Object.fromEntries(next.filter((item): item is NonNullable<typeof item> => item !== null)),
    }));
  }

  async function refreshPiProviders() {
    const providers = await window.unix.piProviderCatalog();
    setPiProviders(providers);
    await refreshPiProviderStatus(providers.map((provider) => provider.id));
  }

  useEffect(() => {
    void window.unix
      .appInfo()
      .then((info) => {
        setDataDir(info.dataDir);
        setVersion(info.version);
      })
      .catch(() => {});
    void window.unix
      .credentialEncryption()
      .then(setEncrypted)
      .catch(() => setEncrypted(null));
    void refreshPiProviders().catch(() => setPiProviders([]));
  }, []);

  async function refresh() {
    const [c, m, s] = await Promise.all([
      window.unix.credentialStatus(),
      window.unix.modelStatus(),
      window.unix.settings(),
    ]);
    setCreds(c);
    setModels(m);
    setChannels((s.channels ?? []) as ChannelRow[]);
    setActiveChannelId(s.activeChannelId ?? null);
    setAgentChannels(s.agentChannels ?? {});
    setDefaultContextWindow(s.defaultContextWindow ?? DEFAULT_CONTEXT_WINDOW);
  }

  useEffect(() => {
    void refresh();
  }, []);

  /** Save a key typed for a specific channel, not the one currently selected. */
  async function saveKeyWith(key: string, value: string) {
    const trimmed = value.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      await window.unix.setCredential(key, trimmed);
      setChannelsError(null);
      await refresh();
      onSaved();
    } catch (error) {
      setChannelsError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function saveChannels(override?: ChannelRow[]): Promise<boolean> {
    setBusy(true);
    // Channels and the active id travel together: saving the list without the
    // active id would leave an install where every agent resolves to nothing.
    //
    // The override matters because ModelsConfig calls onChange and onSave together:
    // the setState has not committed yet, so the state snapshot here is still the
    // list before the edit, and saving it would silently discard the user's change.
    //
    // Wrapped because a failed write used to leave busy=true forever: the dialog
    // had already closed, so the panel looked saved while the list was unchanged
    // on disk - the exact symptom of "I filled the form and it would not save".
    try {
      const nextChannels = override ?? channels;
      const nextActiveChannelId =
        activeChannelId && nextChannels.some((channel) => channel.id === activeChannelId)
          ? activeChannelId
          : nextChannels[0]?.id ?? null;
      await window.unix.saveSettings({
        channels: nextChannels,
        activeChannelId: nextActiveChannelId,
      });
      setChannelsError(null);
      await refresh();
      onSaved();
      return true;
    } catch (error) {
      setChannelsError(error instanceof Error ? error.message : String(error));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function saveDefaultContextWindow(contextWindow: number): Promise<boolean> {
    if (!isContextWindow(contextWindow)) {
      setChannelsError("默认上下文必须是 1K 至 1M 之间的整数");
      return false;
    }
    setBusy(true);
    try {
      await window.unix.saveSettings({ defaultContextWindow: contextWindow });
      setChannelsError(null);
      await refresh();
      onSaved();
      return true;
    } catch (error) {
      setChannelsError(error instanceof Error ? error.message : String(error));
      return false;
    } finally {
      setBusy(false);
    }
  }

  /** Activating is its own action: it applies immediately, not on save. */
  async function activateChannel(id: string) {
    setActiveChannelId(id);
    setBusy(true);
    try {
      await window.unix.saveSettings({ activeChannelId: id });
      setChannelsError(null);
      await refresh();
      onSaved();
    } catch (error) {
      setChannelsError(error instanceof Error ? error.message : String(error));
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  /**
   * Remove a channel and close everything that referenced it.
   *
   * Dropping only the channel leaves activeChannelId and the agent pins dangling:
   * resolveChannel then returns null, and every agent reports "未配置渠道" while the
   * settings page still shows a default that no longer exists. Closing them here
   * keeps what the user sees and what the resolver sees identical.
   */
  async function removeChannel(id: string, updated: ChannelRow[]) {
    setBusy(true);
    // Deleting the default hands the role to whatever is first, so the app never
    // sits in a configured-but-unresolved state.
    const nextActiveId =
      id === activeChannelId ? (updated[0]?.id ?? null) : activeChannelId;
    const nextAgentChannels = Object.fromEntries(
      Object.entries(agentChannels).filter(([, cid]) => cid !== id),
    );
    setChannels(updated);
    setActiveChannelId(nextActiveId);
    setAgentChannels(nextAgentChannels);
    try {
      await window.unix.saveSettings({
        channels: updated,
        activeChannelId: nextActiveId,
        agentChannels: nextAgentChannels,
      });
      setChannelsError(null);
      await refresh();
      onSaved();
    } catch (error) {
      setChannelsError(error instanceof Error ? error.message : String(error));
      try {
        await refresh();
      } catch {
        // Keep the failure visible even when the service cannot refresh state.
      }
    } finally {
      setBusy(false);
    }
  }

  /**
   * Fetch a channel's model ids.
   *
   * The result is persisted on the channel in the main process, so the datalist
   * still offers the right names next session, with no network.
   */
  async function fetchChannelModels(id: string) {
    const result = await window.unix.channelModels(id);
    await refresh();
    return result;
  }

  /** Ask the main process to actually reach the channel's endpoint. */
  async function probe(id: string) {
    setProbes((p) => ({ ...p, [id]: null }));
    const result = await window.unix.probeChannel(id);
    setProbes((p) => ({ ...p, [id]: result }));
    return result;
  }

  const SECTIONS = [
    { id: "general", label: "通用", icon: "general" },
    { id: "models", label: "模型", icon: "models" },
    { id: "usage", label: "用量", icon: "usage" },
    { id: "appearance", label: "外观", icon: "appearance" },
    { id: "sessions", label: "会话", icon: "sessions" },
  ] as const;
  type SectionId = (typeof SECTIONS)[number]["id"];

  return (
    <div
      className="settings-dialog-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
      onClick={(e) => {
        // A drag that starts in an input and ends over the backdrop fires its
        // click on the backdrop; dismissing then would throw away the edit the
        // user was in the middle of selecting.
        const startedOnBackdrop = backdropPressRef.current;
        backdropPressRef.current = false;
        if (startedOnBackdrop && e.target === e.currentTarget) onClose();
      }}
      onPointerDown={(e) => {
        backdropPressRef.current = e.target === e.currentTarget;
      }}
    >
      <div className="settings-dialog-surface">
        {/*
         * Header: title, then the section tabs as a horizontal strip, then close.
         *
         * PI-Web puts the sections across the top rather than down a left column.
         * Four sections is few enough that a strip costs one row and saves the
         * whole left edge; a vertical nav at this count is mostly empty space.
         */}
        <div className="settings-dialog-header">
          <strong className="settings-dialog-title" id="settings-title">设置</strong>
          <nav className="settings-section-tabs" aria-label="设置分区">
            {SECTIONS.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`settings-section-tab${section === s.id ? " is-selected" : ""}`}
                aria-current={section === s.id ? "page" : undefined}
                onClick={() => {
                  setMounted((m) => new Set(m).add(s.id));
                  setSection(s.id);
                }}
              >
                <SectionIcon id={s.icon} />
                <span>{s.label}</span>
              </button>
            ))}
          </nav>
          <button
            type="button"
            className="settings-dialog-close"
            onClick={onClose}
            title="关闭"
            aria-label="关闭"
          >
            <CloseIcon size={14} />
          </button>
        </div>

        <main className="settings-dialog-main">
          {/*
           * A visited section stays mounted and is hidden rather than unmounted.
           * Remounting on every tab change would refetch the credential and model
           * status and drop a half-typed API key — the tabs would feel like pages
           * instead of one panel.
           */}
          {mounted.has("general") && (
            <div className="settings-section-host" hidden={section !== "general"}>
              <div className="settings-page">
                <GeneralSettings
                  dataDir={dataDir}
                  encrypted={encrypted}
                  version={version}
                  notifyOnComplete={notifyOnComplete}
                  onNotifyChange={onNotifyChange}
                  onShowWelcome={onShowWelcome}
                />
              </div>
            </div>
          )}

          {mounted.has("models") && (
            <div className="settings-section-host" hidden={section !== "models"}>
              <div className="settings-page settings-page-flush">
                <ModelsConfig
                  channels={channels}
                  activeId={activeChannelId}
                  creds={creds}
                  providers={piProviders}
                  piAuth={piAuth}
                  busy={busy}
                  onChange={setChannels}
                  onSetDefault={(id) => void activateChannel(id)}
                  onSaveKey={saveKeyWith}
                  onProbe={probe}
                  onFetchModels={fetchChannelModels}
                  onRefreshPiProvider={async (providerId) => {
                    const provider = await window.unix.piProviderModels(providerId);
                    setPiProviders((current) => current.map((item) => item.id === providerId
                      ? { ...item, models: provider.models, modelCount: provider.modelCount }
                      : item));
                    return provider;
                  }}
                  onPiAuth={(providerId, type) => {
                    const provider = piProviders.find((item) => item.id === providerId);
                    if (provider) setPiLogin({ provider, type });
                  }}
                  onPiLogout={async (providerId) => {
                    setBusy(true);
                    try {
                      await window.unix.piAuthLogout(providerId);
                      await refreshPiProviderStatus([providerId]);
                      await refresh();
                      onSaved();
                    } finally {
                      setBusy(false);
                    }
                  }}
                  onRemoveChannel={(id, updated) => void removeChannel(id, updated)}
                  onSave={(override) => saveChannels(override)}
                  error={channelsError}
                  defaultContextWindow={defaultContextWindow}
                  onSaveDefaultContextWindow={saveDefaultContextWindow}
                />

              </div>
            </div>
          )}

          {mounted.has("usage") && (
            <div className="settings-section-host" hidden={section !== "usage"}>
              <div className="settings-page">
                <UsageStatsPanel agentNames={agentNames} />
              </div>
            </div>
          )}

          {mounted.has("appearance") && (
            <div className="settings-section-host" hidden={section !== "appearance"}>
              <div className="settings-page">
                <section className="settings-group">
                  <h3 className="settings-group-heading">主题</h3>
                  <p className="settings-group-hint">
                    主题只影响界面配色，不改变任何功能行为。
                  </p>
                  <ThemePicker
                    value={theme}
                    onChange={onTheme}
                    resolved={resolvedTheme}
                    accentColor={accentColor}
                    onAccentChange={onAccentChange}
                  />
                </section>

                <AppearanceSettingsPanel
                  settings={appearance}
                  onChange={onAppearance}
                />
              </div>
            </div>
          )}

          {mounted.has("sessions") && (
            <div className="settings-section-host" hidden={section !== "sessions"}>
              <div className="settings-page settings-page-flush">
                <SessionConfig onChanged={onSessionsChanged} />
              </div>
            </div>
          )}
        </main>
      </div>
      {piLogin && (
        <PiAuthDialog
          provider={piLogin.provider}
          type={piLogin.type}
          onClose={() => setPiLogin(null)}
          onComplete={() => {
            void refreshPiProviderStatus([piLogin.provider.id]);
            void refresh();
            onSaved();
          }}
        />
      )}
    </div>
  );
}

/** Section icons, inline SVG like PI-Web's: no icon font, no emoji, one stroke weight. */
function SectionIcon({ id }: { id: string }) {
  const common = {
    width: 14,
    height: 14,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    className: "settings-section-icon",
  };
  if (id === "general") {
    return (
      <svg {...common}>
        <path d="M20 7h-9M14 17H5" />
        <circle cx="7" cy="7" r="3" />
        <circle cx="17" cy="17" r="3" />
      </svg>
    );
  }
  if (id === "models") {
    return (
      <svg {...common}>
        <rect x="4" y="4" width="16" height="16" rx="2" />
        <rect x="9" y="9" width="6" height="6" />
        <path d="M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 15h3M1 9h3M1 15h3" />
      </svg>
    );
  }
  if (id === "appearance") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 3v18" />
      </svg>
    );
  }
  if (id === "sessions") {
    return (
      <svg {...common}>
        <path d="M5 5h14M5 12h14M5 19h8" />
        <circle cx="3.5" cy="5" r=".75" fill="currentColor" stroke="none" />
        <circle cx="3.5" cy="12" r=".75" fill="currentColor" stroke="none" />
        <circle cx="3.5" cy="19" r=".75" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (id === "usage") {
    return (
      <svg {...common}>
        <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M3 7v13a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7" />
      <path d="M8 3h8l2 4H6l2-4Z" />
      <path d="M10 12h4" />
    </svg>
  );
}
