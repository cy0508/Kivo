import { contextBridge, ipcRenderer } from "electron";

const api = {
  /** Host platform, read synchronously so the caption buttons can be decided on
   *  the first render instead of after an IPC round-trip. */
  platform: process.platform,
  pickWorkspace: (): Promise<string | null> => ipcRenderer.invoke("unix:pick-workspace"),
  appInfo: (): Promise<{ version: string; platform: string; dataDir: string }> =>
    ipcRenderer.invoke("unix:app-info"),

  /**
   * Window controls. The renderer owns the buttons on Windows, so minimise /
   * maximise / close travel over IPC instead of being handled by the OS frame.
   */
  windowControl: (action: "minimize" | "maximize" | "close"): Promise<{ maximized: boolean } | null> =>
    ipcRenderer.invoke("unix:window-control", action),
  windowState: (): Promise<{ maximized: boolean }> => ipcRenderer.invoke("unix:window-state"),
  /** Fires when Windows maximises or restores the window behind the renderer's back. */
  onWindowState: (handler: (state: { maximized: boolean }) => void): (() => void) => {
    const listener = (_event: unknown, state: { maximized: boolean }) => handler(state);
    ipcRenderer.on("unix:window-state", listener);
    return () => ipcRenderer.removeListener("unix:window-state", listener);
  },

  /** Announce a finished turn; the main process suppresses it while focused. */
  notify: (input: { title: string; body: string }): Promise<boolean> =>
    ipcRenderer.invoke("unix:notify", input),

  agents: () => ipcRenderer.invoke("unix:agents"),
  skills: () => ipcRenderer.invoke("unix:skills"),
  promptPreview: (agentId: string, workspace?: string) =>
    ipcRenderer.invoke("unix:prompt-preview", agentId, workspace),
  modelStatus: () => ipcRenderer.invoke("unix:model-status"),
  setCredential: (key: string, value: string) =>
    ipcRenderer.invoke("unix:set-credential", key, value),
  generateImage: (payload: { channelId: string; workspace: string; prompt: string; reference?: { name: string; mediaType: string; data: string } }) =>
    ipcRenderer.invoke("unix:generate-image", payload),

  sessions: () => ipcRenderer.invoke("unix:sessions"),
  sessionsView: (mode: "active" | "archived" | "deleted") =>
    ipcRenderer.invoke("unix:sessions-view", mode),
  createSession: (agentId: string, workspace: string, title?: string) =>
    ipcRenderer.invoke("unix:session-create", agentId, workspace, title),
  sessionMessages: (id: string) => ipcRenderer.invoke("unix:session-messages", id),
  sessionSearch: (query: string) => ipcRenderer.invoke("unix:session-search", query),
  usageStats: () => ipcRenderer.invoke("unix:usage-stats"),
  /** Save a renderer-built text file through the native save dialog. */
  saveTextFile: (payload: {
    suggestedName: string;
    content: string;
    filterName?: string;
    extension?: string;
  }) => ipcRenderer.invoke("unix:save-text-file", payload),
  setSessionChannel: (sessionId: string, channelId: string | null) =>
    ipcRenderer.invoke("unix:session-channel", sessionId, channelId),
  setSessionReasoning: (sessionId: string, reasoningLevel: string) =>
    ipcRenderer.invoke("unix:session-reasoning", sessionId, reasoningLevel),
  setSessionContextWindow: (sessionId: string, contextWindow: number | null) =>
    ipcRenderer.invoke("unix:session-context-window", sessionId, contextWindow),
  deleteSession: (id: string) => ipcRenderer.invoke("unix:session-delete", id),
  archiveSession: (id: string, archived = true) =>
    ipcRenderer.invoke("unix:session-archive", id, archived),
  pinSession: (id: string, pinned = true) =>
    ipcRenderer.invoke("unix:session-pin", id, pinned),
  restoreArchivedSession: (id: string) =>
    ipcRenderer.invoke("unix:session-restore-archive", id),
  restoreDeletedSession: (id: string) =>
    ipcRenderer.invoke("unix:session-restore-deleted", id),
  probeChannel: (id: string) => ipcRenderer.invoke("unix:probe-channel", id),
  channelModels: (id: string) => ipcRenderer.invoke("unix:channel-models", id),
  piProviderCatalog: () => ipcRenderer.invoke("unix:pi-provider-catalog"),
  piProviderModels: (providerId: string) => ipcRenderer.invoke("unix:pi-provider-models", providerId),
  piProviderAuthStatus: (providerId: string) =>
    ipcRenderer.invoke("unix:pi-provider-auth-status", providerId),
  piAuthStart: (providerId: string, type: "api_key" | "oauth") =>
    ipcRenderer.invoke("unix:pi-auth-start", providerId, type),
  piAuthRead: (id: string, cursor: number) => ipcRenderer.invoke("unix:pi-auth-read", id, cursor),
  piAuthAnswer: (id: string, promptId: number, value: string) =>
    ipcRenderer.invoke("unix:pi-auth-answer", id, promptId, value),
  piAuthCancel: (id: string) => ipcRenderer.invoke("unix:pi-auth-cancel", id),
  piAuthLogout: (providerId: string) => ipcRenderer.invoke("unix:pi-auth-logout", providerId),
  saveAgentChannel: (agentId: string, channelId: string | null) =>
    ipcRenderer.invoke("unix:agent-channel", agentId, channelId),
  setActiveChannel: (channelId: string | null) =>
    ipcRenderer.invoke("unix:active-channel", channelId),
  contextUsage: (input: { agentId: string; sessionId?: string | null; draft?: string }) =>
    ipcRenderer.invoke("unix:context-usage", input),
  listFiles: (workspace: string, query?: string) =>
    ipcRenderer.invoke("unix:list-files", workspace, query),
  listDir: (workspace: string, dir?: string) =>
    ipcRenderer.invoke("unix:list-dir", workspace, dir),
  readWorkspaceFile: (workspace: string, path: string, purpose?: "preview" | "download") =>
    ipcRenderer.invoke("unix:read-workspace-file", workspace, path, purpose),
  readGeneratedArtifact: (filename: string) =>
    ipcRenderer.invoke("unix:read-generated-artifact", filename),
  figureLibrary: () => ipcRenderer.invoke("unix:figure-library"),
  createFigureFolder: (name: string) => ipcRenderer.invoke("unix:figure-folder-create", name),
  renameFigureFolder: (id: string, name: string) => ipcRenderer.invoke("unix:figure-folder-rename", id, name),
  deleteFigureFolder: (id: string) => ipcRenderer.invoke("unix:figure-folder-delete", id),
  saveFigureImage: (folderId: string, input: { name: string; mediaType: string; data: string }) =>
    ipcRenderer.invoke("unix:figure-image-save", folderId, input),
  readFigureImage: (folderId: string, imageId: string) =>
    ipcRenderer.invoke("unix:figure-image-read", folderId, imageId),
  deleteFigureImage: (folderId: string, imageId: string) =>
    ipcRenderer.invoke("unix:figure-image-delete", folderId, imageId),
  abort: (sessionId: string) => ipcRenderer.invoke("unix:abort", sessionId),
  /** Everything the running turn has streamed so far; see unix:turn-state. */
  turnState: (sessionId: string) => ipcRenderer.invoke("unix:turn-state", sessionId),
  /** Read a local path into an attachment — the paste-a-file path has no File object. */
  readLocalFile: (filePath: string) => ipcRenderer.invoke("unix:read-local-file", filePath),
  truncateSession: (id: string, keep: number) =>
    ipcRenderer.invoke("unix:session-truncate", id, keep),
  renameSession: (id: string, title: string) => ipcRenderer.invoke("unix:session-rename", id, title),

  toolManifest: (agentId: string, workspace: string) =>
    ipcRenderer.invoke("unix:tool-manifest", agentId, workspace),

  send: (payload: {
    sessionId: string;
    agentId: string;
    prompt: string;
    workspace: string;
    reasoningLevel?: string;
    attachments?: { name: string; mediaType: string; size: number; data: string }[];
  }) =>
    ipcRenderer.invoke("unix:send", payload),
  compactSession: (payload: { sessionId: string; agentId: string; workspace: string }) =>
    ipcRenderer.invoke("unix:compact", payload),
  setScheduleStep: (sessionId: string, stepId: string, completed: boolean) =>
    ipcRenderer.invoke("unix:schedule-step", sessionId, stepId, completed),
  submitScheduleFeedback: (sessionId: string, rating: string, note: string) =>
    ipcRenderer.invoke("unix:schedule-feedback", sessionId, rating, note),
  settings: () => ipcRenderer.invoke("unix:settings"),
  saveSettings: (patch: Record<string, unknown>) => ipcRenderer.invoke("unix:settings-save", patch),
  credentialStatus: () => ipcRenderer.invoke("unix:credential-status"),
  credentialEncryption: () => ipcRenderer.invoke("unix:credential-encryption"),
  trashList: () => ipcRenderer.invoke("unix:trash-list"),
  trashRestore: (name: string, destination?: string) =>
    ipcRenderer.invoke("unix:trash-restore", name, destination),
  trashPurge: () => ipcRenderer.invoke("unix:trash-purge"),
  exportIcs: (payload: { events: unknown[] }) =>
    ipcRenderer.invoke("unix:export-ics", payload),

  onTool: (
    sessionId: string,
    handler: (call: {
      id: string;
      name: string;
      target?: string;
      status: "running" | "ok" | "error";
      output?: string;
      durationMs?: number;
      artifact?: import("../core/sessionTypes").GeneratedArtifact;
      diff?: {
        lines: { kind: "context" | "add" | "remove"; text: string }[];
        added: number;
        removed: number;
      };
    }) => void,
  ) => {
    const channel = `unix:tool:${sessionId}`;
    const listener = (_e: unknown, call: any) => handler(call);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },

  onDelta: (sessionId: string, handler: (chunk: string) => void) => {
    const channel = `unix:delta:${sessionId}`;
    const listener = (_e: unknown, chunk: string) => handler(chunk);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
  onThinkingDelta: (sessionId: string, handler: (chunk: string) => void) => {
    const channel = `unix:thinking:${sessionId}`;
    const listener = (_e: unknown, chunk: string) => handler(chunk);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
  onCompatibilityNotice: (sessionId: string, handler: (message: string) => void) => {
    const channel = `unix:notice:${sessionId}`;
    const listener = (_e: unknown, message: string) => handler(message);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
};

contextBridge.exposeInMainWorld("unix", api);

export type UnixApi = typeof api;
