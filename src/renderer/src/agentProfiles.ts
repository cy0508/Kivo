export type AgentProfile = {
  name?: string;
  avatar?: string;
};

export type AgentProfiles = Record<string, AgentProfile>;

const STORAGE_KEY = "unix.agentProfiles";

export const AGENT_AVATAR_OPTIONS = [
  { src: "./agent-avatars/avatar-1.webp", label: "挥手" },
  { src: "./agent-avatars/avatar-2.webp", label: "围巾" },
  { src: "./agent-avatars/avatar-3.webp", label: "咖啡" },
  { src: "./agent-avatars/avatar-4.webp", label: "雨衣" },
  { src: "./agent-avatars/avatar-5.webp", label: "趴卧" },
  { src: "./agent-avatars/avatar-6.webp", label: "耳机" },
  { src: "./agent-avatars/avatar-7.webp", label: "花束" },
  { src: "./agent-avatars/avatar-8.webp", label: "针织帽" },
] as const;

const DEFAULT_AVATARS: Record<string, string> = {
  humanize: AGENT_AVATAR_OPTIONS[0].src,
  figure: AGENT_AVATAR_OPTIONS[5].src,
  files: AGENT_AVATAR_OPTIONS[1].src,
  schedule: AGENT_AVATAR_OPTIONS[7].src,
  inspiration: AGENT_AVATAR_OPTIONS[2].src,
  companion: AGENT_AVATAR_OPTIONS[6].src,
  paper: AGENT_AVATAR_OPTIONS[3].src,
  slides: AGENT_AVATAR_OPTIONS[4].src,
};

export function defaultAgentAvatar(agentId: string): string {
  return DEFAULT_AVATARS[agentId] ?? AGENT_AVATAR_OPTIONS[0].src;
}

export function parseAgentProfiles(raw: string | null): AgentProfiles {
  if (!raw) return {};

  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};

  const profiles: AgentProfiles = {};
  for (const [agentId, entry] of Object.entries(value)) {
    if (!agentId || agentId.length > 80 || !entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const profile = entry as Record<string, unknown>;
    const name = typeof profile.name === "string" ? profile.name.trim().slice(0, 32) : "";
    const avatar = typeof profile.avatar === "string" && AGENT_AVATAR_OPTIONS.some((option) => option.src === profile.avatar)
      ? profile.avatar
      : undefined;
    if (name || avatar) profiles[agentId] = { ...(name ? { name } : {}), ...(avatar ? { avatar } : {}) };
  }
  return profiles;
}

export function readAgentProfiles(): AgentProfiles {
  try {
    return parseAgentProfiles(localStorage.getItem(STORAGE_KEY));
  } catch {
    return {};
  }
}

export function writeAgentProfiles(profiles: AgentProfiles): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profiles));
  } catch {
    // Keep the current session usable when browser storage is unavailable.
  }
}
