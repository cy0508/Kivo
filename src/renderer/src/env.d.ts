/// <reference types="vite/client" />

import type { ReasoningLevel, TokenUsage } from "../../core/sessionTypes";
import type { SchedulePlan } from "../../core/schedule";
import type { FigureFolder, FigureImage, FigureImageData } from "../../core/figureLibraryTypes";
import type { GeneratedArtifact } from "../../core/sessionTypes";
import type { SearchHit } from "../../core/sessionSearch";
import type { UsageStats } from "../../core/usageStats";

/** Alias so the global declaration reads naturally at the call site. */
export type SessionSearchHit = SearchHit;

export type AgentRow = {
  id: string;
  name: string;
  tagline: string;
  tools: string[];
  skills: string[];
  /** Channel this agent runs on; null means the active channel. */
  channelId: string | null;
  needsVision: boolean;
  produces: string;
};

/** A model endpoint plus the key it authenticates with. */
export type ChannelRow = {
  id: string;
  presetId: string;
  piProviderId?: string;
  name: string;
  baseUrl: string;
  apiFormat: "openai_chat" | "openai_responses" | "anthropic" | "gemini";
  auth: "bearer" | "x_api_key" | "both_with_empty_key" | "query_param";
  credentialKey: string;
  model: string;
  reasoningSupport?: "auto" | "supported" | "unsupported";
  visionModel?: string;
  knownModels?: string[];
  image?: {
    enabled: boolean;
    model?: string;
    protocol?: "openai_images" | "gemini_native";
    baseUrl?: string;
    credentialKey?: string;
  };
  notes?: string;
  unusableReason?: string;
};

export type SkillRow = {
  id: string;
  /** The first heading of SKILL.md. */
  title: string;
  /** Agent ids that load this skill. */
  usedBy: string[];
};

export type SessionMeta = {
  id: string;
  agentId: string;
  workspace: string;
  modelChannelId?: string;
  reasoningLevel?: ReasoningLevel;
  contextWindow?: number;
  title: string;
  createdAt: string;
  updatedAt: string;
  archived?: boolean;
  pinned?: boolean;
  deletedAt?: string;
  schedule?: SchedulePlan;
};

export type StoredMessage = {
  role: "user" | "assistant" | "tool";
  text: string;
  at?: string;
  thinking?: string;
  usage?: TokenUsage;
  usageStatus?: "reported" | "not_reported";
  artifacts?: GeneratedArtifact[];
};

declare global {
  interface Window {
    unix: {
      pickWorkspace: (path?: string) => Promise<string | null>;
      appInfo: () => Promise<{ version: string; platform: string; dataDir: string; workspace?: string }>;
      /** `process.platform` of the host. Absent in the browser bridge, which has
       *  no window to control. */
      platform?: string;
      windowControl?: (action: "minimize" | "maximize" | "close") => Promise<{ maximized: boolean } | null>;
      windowState?: () => Promise<{ maximized: boolean }>;
      onWindowState?: (handler: (state: { maximized: boolean }) => void) => () => void;
      /** Announce a finished turn; suppressed while the window is focused. */
      notify: (input: { title: string; body: string }) => Promise<boolean>;
      agents: () => Promise<AgentRow[]>;
      skills: () => Promise<SkillRow[]>;
      promptPreview: (agentId: string, workspace?: string) => Promise<string | null>;
      listFiles: (workspace: string, query?: string) => Promise<{ id: string; label: string }[]>;
      listDir: (workspace: string, dir?: string) => Promise<{
        path: string;
        entries: { name: string; path: string; isDir: boolean; size: number; modified: string }[];
        truncated: boolean;
        error: string | null;
      }>;
      readWorkspaceFile: (
        workspace: string,
        path: string,
        purpose?: "preview" | "download",
      ) => Promise<{ name: string; mediaType: string; size: number; dataUrl: string }>;
      readGeneratedArtifact: (filename: string) => Promise<{
        name: string;
        mediaType: string;
        size: number;
        dataUrl: string;
      }>;
      figureLibrary: () => Promise<FigureFolder[]>;
      createFigureFolder: (name: string) => Promise<FigureFolder>;
      renameFigureFolder: (id: string, name: string) => Promise<FigureFolder>;
      deleteFigureFolder: (id: string) => Promise<{ deleted: true }>;
      saveFigureImage: (
        folderId: string,
        input: { name: string; mediaType: string; data: string },
      ) => Promise<FigureImage>;
      readFigureImage: (folderId: string, imageId: string) => Promise<FigureImageData>;
      deleteFigureImage: (folderId: string, imageId: string) => Promise<{ deleted: true }>;
      modelStatus: () => Promise<
        Record<string, { model: string; channel: string; ready: boolean; detail: string }>
      >;
      setCredential: (key: string, value: string) => Promise<boolean>;
      generateImage: (payload: {
        channelId: string;
        workspace: string;
        prompt: string;
        reference?: { name: string; mediaType: string; data: string };
      }) => Promise<{ path: string; mediaType: string; dataUrl: string }>;
      sessions: () => Promise<SessionMeta[]>;
      sessionsView: (mode: "active" | "archived" | "deleted") => Promise<SessionMeta[]>;
      createSession: (agentId: string, workspace: string, title?: string) => Promise<SessionMeta>;
      sessionMessages: (id: string) => Promise<StoredMessage[]>;
      /** Search inside every stored transcript, returning snippet hits. */
      sessionSearch: (query: string) => Promise<SessionSearchHit[]>;
      /** Token usage aggregated over the last 30 days. */
      usageStats: () => Promise<UsageStats>;
      /** Save renderer-built text; Electron uses a dialog, the browser a download. */
      saveTextFile: (payload: {
        suggestedName: string;
        content: string;
        filterName?: string;
        extension?: string;
      }) => Promise<{ ok: true; path?: string; name: string } | { ok: false; reason: string }>;
      setSessionChannel: (sessionId: string, channelId: string | null) => Promise<SessionMeta>;
      setSessionReasoning: (sessionId: string, reasoningLevel: ReasoningLevel) => Promise<SessionMeta>;
      setSessionContextWindow: (sessionId: string, contextWindow: number | null) => Promise<SessionMeta>;
      setScheduleStep: (sessionId: string, stepId: string, completed: boolean) => Promise<SchedulePlan>;
      submitScheduleFeedback: (sessionId: string, rating: string, note: string) => Promise<SchedulePlan>;
      deleteSession: (id: string) => Promise<boolean>;
      archiveSession: (id: string, archived?: boolean) => Promise<SessionMeta | null>;
      pinSession: (id: string, pinned?: boolean) => Promise<SessionMeta | null>;
      restoreArchivedSession: (id: string) => Promise<boolean>;
      restoreDeletedSession: (id: string) => Promise<boolean>;
      truncateSession: (id: string, keep: number) => Promise<boolean>;
      probeChannel: (id: string) => Promise<{ ok: boolean; detail: string }>;
      /** List the models a channel serves, and cache them on the channel. */
      channelModels: (
        id: string,
      ) => Promise<{ ok: true; models: string[] } | { ok: false; detail: string }>;
      piProviderCatalog: () => Promise<{
        id: string;
        name: string;
        baseUrl?: string;
        apiKeyName?: string;
        oauthName?: string;
        supportsApiKey: boolean;
        supportsOAuth: boolean;
        modelCount: number;
        models: { id: string; name: string }[];
      }[]>;
      piProviderModels: (providerId: string) => Promise<{
        id: string;
        name: string;
        models: { id: string; name: string }[];
        modelCount: number;
      }>;
      piProviderAuthStatus: (providerId: string) => Promise<{
        providerId: string;
        configured: boolean;
        type: "api_key" | "oauth" | null;
        source?: string;
      }>;
      piAuthStart: (providerId: string, type: "api_key" | "oauth") => Promise<string>;
      piAuthRead: (id: string, cursor: number) => Promise<{
        events: {
          id: number;
          kind: "prompt" | "notify";
          prompt?: { type: "text" | "secret" | "select" | "manual_code"; message: string; placeholder?: string; options?: { id: string; label: string; description?: string }[] };
          event?: { type: "info" | "auth_url" | "device_code" | "progress"; message?: string; url?: string; instructions?: string; userCode?: string; verificationUri?: string; intervalSeconds?: number; expiresInSeconds?: number; links?: { url: string; label?: string }[] };
        }[];
        cursor: number;
        status: "running" | "complete" | "failed" | "cancelled";
        error?: string;
      }>;
      piAuthAnswer: (id: string, promptId: number, value: string) => Promise<{ accepted: boolean } | boolean>;
      piAuthCancel: (id: string) => Promise<{ ok: boolean } | boolean>;
      piAuthLogout: (providerId: string) => Promise<{ ok: boolean } | boolean>;
      /** Point one agent at a channel; null means follow the active one. */
      saveAgentChannel: (agentId: string, channelId: string | null) => Promise<boolean>;
      /** Switch the default channel from the composer; applies immediately. */
      setActiveChannel: (
        channelId: string | null,
      ) => Promise<{ ok: boolean; activeChannelId: string | null }>;
      /** Context-window usage for one conversation, including the unsent draft. */
      contextUsage: (input: {
        agentId: string;
        sessionId?: string | null;
        draft?: string;
      }) => Promise<{
        model: string;
        usedTokens: number;
        maxTokens: number;
        percentage: number;
        categories: { name: string; tokens: number; color?: string }[];
        estimated: boolean;
      }>;
      abort: (sessionId: string) => Promise<boolean>;
      readLocalFile?: (filePath: string) => Promise<{ name: string; size: number; mediaType: string; data: string }>;
      turnState?: (sessionId: string) => Promise<{ streaming: boolean; text: string; thinking: string; startedAt: number | null }>;
      renameSession: (id: string, title: string) => Promise<boolean>;
      toolManifest: (
        agentId: string,
        workspace: string,
      ) => Promise<{ name: string; label: string; description: string }[]>;
      send: (payload: {
        sessionId: string;
        agentId: string;
        prompt: string;
        workspace: string;
        reasoningLevel?: ReasoningLevel;
        contextWindow?: number;
        attachments?: { name: string; mediaType: string; size: number; data: string }[];
      }) => Promise<string>;
      /**
       * Summarise older turns and keep only the recent ones (`/compact`).
       * Rejects when the conversation is too short to be worth compressing.
       */
      compactSession: (payload: {
        sessionId: string;
        agentId: string;
        workspace: string;
      }) => Promise<{ summary: string; compactedCount: number; keptCount: number }>;
      onDelta: (sessionId: string, handler: (chunk: string) => void) => () => void;
      onThinkingDelta: (sessionId: string, handler: (chunk: string) => void) => () => void;
      onCompatibilityNotice: (sessionId: string, handler: (message: string) => void) => () => void;
      onTool: (
        sessionId: string,
        handler: (call: {
          id: string;
          name: string;
          target?: string;
          status: "running" | "ok" | "error";
          output?: string;
          durationMs?: number;
          artifact?: GeneratedArtifact;
          /** Present for `edit`: the change itself, already compacted. */
          diff?: {
            lines: { kind: "context" | "add" | "remove"; text: string }[];
            added: number;
            removed: number;
          };
        }) => void,
      ) => () => void;
      settings: () => Promise<{
        channels: ChannelRow[];
        activeChannelId: string | null;
        /** agent id -> channel id, for agents pinned to one channel. */
        agentChannels: Record<string, string>;
        lastWorkspace?: string;
        defaultContextWindow: number;
        theme?: string;
      }>;
      saveSettings: (patch: Record<string, unknown>) => Promise<unknown>;
      credentialStatus: () => Promise<Record<string, boolean>>;
      credentialEncryption: () => Promise<boolean>;
      trashList: () => Promise<{ name: string; original: string; deletedAt: string }[]>;
      trashRestore: (name: string, destination?: string) => Promise<{ restoredTo: string }>;
      trashPurge: () => Promise<{ removed: number }>;
      exportIcs: (payload: {
        events: { summary: string; date: string; start?: string; end?: string; location?: string }[];
      }) => Promise<{
        ok: boolean;
        path?: string;
        written?: number;
        skipped?: { summary: string; reason: string }[];
        reason?: string;
      }>;
    };
  }
}

export {};
