/**
 * Renderer-side transport.
 *
 * The UI calls `window.unix` and must not care whether it runs inside Electron
 * (IPC) or a browser tab (HTTP + SSE). This module is the only place that knows
 * the difference, so every component stays identical between the two builds.
 *
 * Two capabilities genuinely differ in a browser and are marked as such below:
 * the native folder picker, and knowing the platform. Both degrade to something
 * usable rather than throwing, because the web build exists to iterate on the UI.
 */

type Json = Record<string, unknown>;

async function call(path: string, body?: Json): Promise<any> {
  const response = await fetch(path, {
    method: body ? "POST" : "GET",
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  const parsed = text ? JSON.parse(text) : null;
  if (!response.ok) throw new Error(parsed?.error ?? `HTTP ${response.status}`);
  return parsed;
}

type SessionStream = {
  source: EventSource;
  ready: Promise<void>;
  deltaHandlers: Set<(chunk: string) => void>;
  toolHandlers: Set<(call: any) => void>;
  thinkingHandlers: Set<(chunk: string) => void>;
  noticeHandlers: Set<(message: string) => void>;
};

/** One stream per active session; handlers receive the same payload as Electron IPC. */
const sessionStreams = new Map<string, SessionStream>();

function streamFor(sessionId: string): SessionStream {
  const existing = sessionStreams.get(sessionId);
  if (existing) return existing;

  const source = new EventSource(`/events?sessionId=${encodeURIComponent(sessionId)}`);
  let markReady!: () => void;
  const ready = new Promise<void>((resolve) => { markReady = resolve; });
  const stream: SessionStream = {
    source,
    ready,
    deltaHandlers: new Set(),
    toolHandlers: new Set(),
    thinkingHandlers: new Set(),
    noticeHandlers: new Set(),
  };
  sessionStreams.set(sessionId, stream);

  source.addEventListener("open", markReady, { once: true });
  if (source.readyState === 1) markReady();
  source.addEventListener("delta", (message) => {
    const payload = JSON.parse((message as MessageEvent).data) as string;
    for (const handler of stream.deltaHandlers) handler(payload);
  });
  source.addEventListener("tool", (message) => {
    const payload = JSON.parse((message as MessageEvent).data);
    for (const handler of stream.toolHandlers) handler(payload);
  });
  source.addEventListener("thinking", (message) => {
    const payload = JSON.parse((message as MessageEvent).data) as string;
    for (const handler of stream.thinkingHandlers) handler(payload);
  });
  source.addEventListener("notice", (message) => {
    const payload = JSON.parse((message as MessageEvent).data) as string;
    for (const handler of stream.noticeHandlers) handler(payload);
  });
  return stream;
}

function closeWhenUnused(sessionId: string, stream: SessionStream) {
  if (stream.deltaHandlers.size || stream.toolHandlers.size || stream.thinkingHandlers.size || stream.noticeHandlers.size) return;
  if (sessionStreams.get(sessionId) !== stream) return;
  stream.source.close();
  sessionStreams.delete(sessionId);
}

function waitForStream(stream: SessionStream): Promise<void> {
  if (stream.source.readyState === 1) return Promise.resolve();
  return new Promise((resolve, reject) => {
    // Sending before SSE is open loses the first thinking/delta events. Fail
    // visibly instead of issuing a request whose response the UI cannot render.
    let settled = false;
    const timeout = setTimeout(() => {
      settled = true;
      reject(new Error("实时连接建立超时，请重试"));
    }, 10_000);
    function finish() {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolve();
    }
    void stream.ready.then(finish);
  });
}

export function createWebBridge(): typeof window.unix {
  const bridge = {
    // ---- capabilities that differ in a browser ----------------------------
    appInfo: async () => {
      const info = await call("/api/app-info");
      return {
        version: info.version,
        platform: "web",
        dataDir: info.dataDir,
        workspace: info.workspace,
      };
    },

    /**
     * No caption buttons in a browser tab, and no window to move: the desktop
     * preload supplies `windowControl` / `windowState`, this bridge leaves them
     * out so WindowControls renders nothing.
     */
    platform: "web",

    /**
     * A browser tab uses the Notification API, which asks for permission on the
     * first call. Refused permission is not an error: the turn still finished,
     * the user just does not get a banner.
     */
    notify: async ({ title, body }: { title: string; body: string }) => {
      try {
        if (typeof Notification === "undefined") return false;
        if (Notification.permission === "default") await Notification.requestPermission();
        if (Notification.permission !== "granted") return false;
        if (document.hasFocus()) return false;
        new Notification(title, { body });
        return true;
      } catch {
        return false;
      }
    },

    /**
     * The web UI collects a path because browser APIs do not reveal the absolute
     * path behind a selected directory handle. The loopback server validates it.
     */    pickWorkspace: async (path?: string): Promise<string | null> => {
      if (!path?.trim()) return null;
      const result = await call("/api/pick-workspace", { path: path.trim() });
      return typeof result.path === "string" ? result.path : null;
    },

    // ---- everything else maps 1:1 onto the desktop surface ----------------
    agents: () => call("/api/agents"),
    skills: () => call("/api/skills"),
    promptPreview: (agentId: string, workspace?: string) =>
      call("/api/prompt-preview", { agentId, workspace }),
    modelStatus: () => call("/api/model-status"),
    listFiles: (workspace: string, query?: string) =>
      call("/api/list-files", { workspace, query }),
    listDir: (workspace: string, dir?: string) =>
      call("/api/list-dir", { workspace, path: dir }),
    readWorkspaceFile: (workspace: string, path: string, purpose?: "preview" | "download") =>
      call("/api/read-workspace-file", { workspace, path, purpose }),
    readGeneratedArtifact: (filename: string) =>
      call("/api/read-generated-artifact", { filename }),
    figureLibrary: () => call("/api/figure-library"),
    createFigureFolder: (name: string) => call("/api/figure-folder-create", { name }),
    renameFigureFolder: (id: string, name: string) => call("/api/figure-folder-rename", { id, name }),
    deleteFigureFolder: (id: string) => call("/api/figure-folder-delete", { id }),
    saveFigureImage: (folderId: string, input: { name: string; mediaType: string; data: string }) =>
      call("/api/figure-image-save", { folderId, input }),
    readFigureImage: (folderId: string, imageId: string) =>
      call("/api/figure-image-read", { folderId, imageId }),
    deleteFigureImage: (folderId: string, imageId: string) =>
      call("/api/figure-image-delete", { folderId, imageId }),
    setCredential: (key: string, value: string) => call("/api/set-credential", { key, value }),
    generateImage: (payload: { channelId: string; workspace: string; prompt: string; reference?: { name: string; mediaType: string; data: string } }) =>
      call("/api/generate-image", payload),
    sessions: () => call("/api/sessions"),
    sessionsView: (mode: "active" | "archived" | "deleted") => call("/api/sessions-view", { mode }),
    createSession: (agentId: string, workspace: string, title?: string) =>
      call("/api/session-create", { agentId, workspace, title }),
    sessionMessages: (id: string) => call("/api/session-messages", { id }),
    sessionSearch: (query: string) => call("/api/session-search", { query }),
    // A body makes `call` POST; the route table has no GET entry for this one.
    usageStats: () => call("/api/usage-stats", {}),
    /**
     * A browser cannot open a native save dialog. Hand the text to the browser's
     * download machinery instead, so the same menu entry works in both builds.
     */
    saveTextFile: async ({ suggestedName, content }: { suggestedName: string; content: string }) => {
      try {
        const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = suggestedName;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
        return { ok: true as const, name: suggestedName };
      } catch (error) {
        return { ok: false as const, reason: String(error) };
      }
    },
    setSessionChannel: (sessionId: string, channelId: string | null) =>
      call("/api/session-channel", { sessionId, channelId }),
    setSessionReasoning: (sessionId: string, reasoningLevel: string) =>
      call("/api/session-reasoning", { sessionId, reasoningLevel }),
    setSessionContextWindow: (sessionId: string, contextWindow: number | null) =>
      call("/api/session-context-window", { sessionId, contextWindow }),
    setScheduleStep: (sessionId: string, stepId: string, completed: boolean) =>
      call("/api/schedule-step", { sessionId, stepId, completed }),
    submitScheduleFeedback: (sessionId: string, rating: string, note: string) =>
      call("/api/schedule-feedback", { sessionId, rating, note }),
    deleteSession: (id: string) => call("/api/session-delete", { id }),
    archiveSession: (id: string, archived = true) => call("/api/session-archive", { id, archived }),
    pinSession: (id: string, pinned = true) => call("/api/session-pin", { id, pinned }),
    restoreArchivedSession: (id: string) => call("/api/session-restore-archive", { id }),
    restoreDeletedSession: (id: string) => call("/api/session-restore-deleted", { id }),
    truncateSession: (id: string, keep: number) => call("/api/session-truncate", { id, keep }),
    renameSession: (id: string, title: string) => call("/api/session-rename", { id, title }),
    probeChannel: (id: string) => call("/api/probe-channel", { id }),
  channelModels: (id: string) => call("/api/channel-models", { id }),
    piProviderCatalog: () => call("/api/pi-providers"),
    piProviderModels: (providerId: string) => call("/api/pi-provider-models", { providerId }),
    piProviderAuthStatus: (providerId: string) =>
      call("/api/pi-provider-auth-status", { providerId }),
    piAuthStart: async (providerId: string, type: "api_key" | "oauth") =>
      (await call("/api/pi-auth-start", { providerId, type })).id as string,
    piAuthRead: (id: string, cursor: number) => call("/api/pi-auth-read", { id, cursor }),
    piAuthAnswer: (id: string, promptId: number, value: string) =>
      call("/api/pi-auth-answer", { id, promptId, value }),
    piAuthCancel: (id: string) => call("/api/pi-auth-cancel", { id }),
    piAuthLogout: (providerId: string) => call("/api/pi-auth-logout", { providerId }),
  saveAgentChannel: (agentId: string, channelId: string | null) =>
    call("/api/agent-channel", { agentId, channelId }),
  setActiveChannel: (channelId: string | null) =>
    call("/api/active-channel", { channelId }),
  contextUsage: (input: { agentId: string; sessionId?: string | null; draft?: string }) =>
    call("/api/context-usage", input),
    abort: (sessionId: string) => call("/api/abort", { sessionId }),
    // The HTTP bridge runs the turn inside the request, so there is no separate
    // state to report: a reload is the only way to see progress there.
    turnState: async () => ({ streaming: false, text: "", thinking: "", startedAt: null }),
    readLocalFile: async () => {
      throw new Error("网页版无法读取本机文件，请改用上传按钮");
    },
    toolManifest: (agentId: string, workspace: string) =>
      call("/api/tool-manifest", { agentId, workspace }),
    send: async (payload: Json) => {
      const sessionId = typeof payload.sessionId === "string" ? payload.sessionId : "";
      const stream = sessionStreams.get(sessionId);
      if (stream) await waitForStream(stream);
      return call("/api/send", payload);
    },
    compactSession: (payload: Json) => call("/api/compact", payload),
    settings: () => call("/api/settings"),
    saveSettings: (patch: Json) => call("/api/settings", patch),
    credentialStatus: () => call("/api/credential-status"),
    credentialEncryption: () => call("/api/credential-encryption"),
    trashList: () => call("/api/trash"),
    trashRestore: (name: string, destination?: string) =>
      call("/api/trash/restore", { name, destination }),
    trashPurge: () => call("/api/trash/purge", {}),
    exportIcs: (payload: Json) => call("/api/export-ics", payload),

    onDelta: (sessionId: string, handler: (chunk: string) => void) => {
      const stream = streamFor(sessionId);
      stream.deltaHandlers.add(handler);
      return () => {
        stream.deltaHandlers.delete(handler);
        closeWhenUnused(sessionId, stream);
      };
    },

    onTool: (sessionId: string, handler: (call: any) => void) => {
      const stream = streamFor(sessionId);
      stream.toolHandlers.add(handler);
      return () => {
        stream.toolHandlers.delete(handler);
        closeWhenUnused(sessionId, stream);
      };
    },
    onThinkingDelta: (sessionId: string, handler: (chunk: string) => void) => {
      const stream = streamFor(sessionId);
      stream.thinkingHandlers.add(handler);
      return () => {
        stream.thinkingHandlers.delete(handler);
        closeWhenUnused(sessionId, stream);
      };
    },
    onCompatibilityNotice: (sessionId: string, handler: (message: string) => void) => {
      const stream = streamFor(sessionId);
      stream.noticeHandlers.add(handler);
      return () => {
        stream.noticeHandlers.delete(handler);
        closeWhenUnused(sessionId, stream);
      };
    },
  };

  return bridge as unknown as typeof window.unix;
}

/** True when running in a browser rather than the Electron shell. */
export function isWebMode(): boolean {
  return typeof window !== "undefined" && !window.unix;
}
