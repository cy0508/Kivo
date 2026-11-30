import { checkBaseUrl } from "./urlCheck";
import { isReasoningSupport } from "./reasoningSupport";
import { DEFAULT_CONTEXT_WINDOW } from "./contextUsage";
import { isContextWindow } from "./sessionTypes";
import fs from "node:fs";
import path from "node:path";
import {
  emptyChannelConfig,
  isApiFormat,
  isAuthStrategy,
  normalizeImage,
  channelCredentialKey,
  type Channel,
  type ChannelConfig,
} from "./models";
import { atomicWriteFileSync } from "./atomicWrite";
import { requireCredentialKey } from "./ipcGuards";

/**
 * User settings, persisted as one JSON file next to the credential store.
 *
 * Channel definitions live here rather than in the credential file so a user can
 * share their settings without leaking keys — a channel stores a *name* for its key,
 * and the secret stays in the credential store. Anything unreadable falls back to
 * empty instead of failing to start: a corrupt settings file must never make the
 * app unusable.
 */

export type Settings = {
  /** Ordered channel list. Order is the user's, not sorted on load. */
  channels: Channel[];
  /** Channel a new agent gets when nothing more specific applies. */
  activeChannelId: string | null;
  /**
   * Per-agent channel overrides.
   *
   * A map rather than a field on the agent definition: the agent list is code, and
   * a user's choice must not require editing code to persist.
   */
  agentChannels: Record<string, string>;
  /** Last workspace, so a restart does not force a re-pick. */
  lastWorkspace?: string;
  /** Context window used by new conversations and sessions without an override. */
  defaultContextWindow: number;
  // The theme is deliberately NOT here. It lives in localStorage so the inline
  // script in index.html can apply it before first paint; persisting it in
  // settings.json would require an IPC round-trip and reintroduce the flash.
};

export function defaultSettings(): Settings {
  return {
    channels: [],
    activeChannelId: null,
    agentChannels: {},
    defaultContextWindow: DEFAULT_CONTEXT_WINDOW,
  };
}

/**
 * Read one channel defensively.
 *
 * settings.json is hand-editable, so every field is checked. A channel missing its
 * id is dropped rather than repaired: an id invented here would not match the
 * credential key that was stored against the real one, and the user would see a
 * channel that silently cannot authenticate.
 */
/**
 * Read one channel from untrusted input.
 *
 * Exported so the IPC layer can persist a channel list edited in the UI without
 * a second, drifting copy of this validation.
 */
export function readChannel(raw: unknown): Channel | null {
  if (typeof raw !== "object" || raw === null) return null;
  const c = raw as Record<string, unknown>;
  if (typeof c.id !== "string" || !c.id) return null;
  const piProviderId =
    typeof c.piProviderId === "string" && /^[A-Za-z0-9._-]{1,100}$/.test(c.piProviderId)
      ? c.piProviderId
      : undefined;
  if (c.presetId === "pi_builtin" && !piProviderId) return null;

  const baseUrl = typeof c.baseUrl === "string" ? c.baseUrl : "";
  const checked = baseUrl ? checkBaseUrl(baseUrl) : null;

  const image = normalizeImage(
    typeof c.image === "object" && c.image !== null
      ? (c.image as Record<string, unknown>) as never
      : undefined,
  );

  const fallbackCredentialKey = channelCredentialKey(c.id)
    .toLowerCase()
    .replace(/[^a-z0-9:_-]/g, "_");
  let credentialKey = fallbackCredentialKey;
  if (typeof c.credentialKey === "string" && c.credentialKey) {
    try {
      credentialKey = requireCredentialKey(c.credentialKey);
    } catch {
      // Fall back to the channel-owned slot rather than accepting an arbitrary
      // key name from a hand-edited settings file.
    }
  }

  return {
    id: c.id,
    ...(piProviderId ? { piProviderId } : {}),
    presetId: typeof c.presetId === "string" && c.presetId ? c.presetId : "custom",
    name: typeof c.name === "string" && c.name ? c.name : c.id,
    // Normalise here rather than at every call site: a trailing slash produces a
    // double slash once a caller appends "/chat/completions", which some gateways
    // reject as a confusing 404. An invalid URL passes through unchanged, since
    // rejecting it would make the whole settings file unloadable and the panel is
    // where the user can see and fix it.
    baseUrl: checked?.ok ? checked.normalized : baseUrl,
    apiFormat: isApiFormat(c.apiFormat) ? c.apiFormat : "openai_chat",
    auth: isAuthStrategy(c.auth) ? c.auth : "bearer",
    credentialKey,
    model: typeof c.model === "string" ? c.model : "",
    ...(isReasoningSupport(c.reasoningSupport) ? { reasoningSupport: c.reasoningSupport } : {}),
    ...(typeof c.visionModel === "string" && c.visionModel ? { visionModel: c.visionModel } : {}),
    // The cached model list is what lets the form suggest names offline. Only
    // strings survive: a number in there would render as an option value the
    // user could not have chosen.
    ...(Array.isArray(c.knownModels)
      ? { knownModels: c.knownModels.filter((m): m is string => typeof m === "string") }
      : {}),
    ...(image ? { image } : {}),
    ...(typeof c.notes === "string" && c.notes ? { notes: c.notes } : {}),
    ...(checked && !checked.ok && checked.kind === "insecure" ? { unusableReason: checked.reason } : {}),
  };
}

/** Read a whole list, dropping entries that cannot be trusted. */
export function readChannels(raw: unknown): Channel[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(readChannel).filter((c): c is Channel => c !== null);
}

export function loadSettings(file: string): Settings {
  try {
    // Strip a BOM before parsing.
    //
    // A hand-edited settings.json saved by an editor that writes a BOM - Windows
    // PowerShell's UTF8 encoding is one - makes JSON.parse throw, and the catch
    // below then returns defaults. That silently discards every channel the user
    // configured, with no message, which looks exactly like the app forgetting
    // them.
    const text = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
    const parsed = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null) return defaultSettings();
    const raw = parsed as Record<string, unknown>;
    const channels = readChannels(raw.channels);
    const active = typeof raw.activeChannelId === "string" ? raw.activeChannelId : null;
    // A pin to a deleted channel is dropped for the same reason as a dangling
    // active id: it would make that one agent resolve to nothing while the rest work.
    const rawAgentChannels =
      typeof raw.agentChannels === "object" && raw.agentChannels !== null
        ? (raw.agentChannels as Record<string, unknown>)
        : {};
    const agentChannels: Record<string, string> = {};
    for (const [agentId, channelId] of Object.entries(rawAgentChannels)) {
      if (typeof channelId === "string" && channels.some((c) => c.id === channelId)) {
        agentChannels[agentId] = channelId;
      }
    }
    return {
      channels,
      // An active id pointing at a deleted channel is dropped, not kept: resolving
      // it would return null everywhere and look like a bug.
      activeChannelId: active && channels.some((c) => c.id === active) ? active : null,
      agentChannels,
      lastWorkspace: typeof raw.lastWorkspace === "string" ? raw.lastWorkspace : undefined,
      defaultContextWindow: isContextWindow(raw.defaultContextWindow)
        ? raw.defaultContextWindow
        : DEFAULT_CONTEXT_WINDOW,
    };
  } catch {
    return defaultSettings();
  }
}

export function saveSettings(file: string, settings: Settings): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const written = atomicWriteFileSync(file, JSON.stringify(settings, null, 2));
  if (!written.ok) throw new Error(`无法保存设置：${written.error}`);
}

/** The view the resolver works against. */
export function channelConfig(settings: Settings): ChannelConfig {
  if (settings.channels.length === 0) return emptyChannelConfig();
  return { channels: settings.channels, activeId: settings.activeChannelId };
}
