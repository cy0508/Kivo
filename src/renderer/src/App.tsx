import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { AgentRow, ChannelRow, SessionMeta, StoredMessage } from "./env";
import { DEFAULT_REASONING_LEVEL, normalizeReasoningLevel, type ReasoningLevel } from "../../core/sessionTypes";
import { agentNeedsWorkspace } from "../../core/agents";
import { DEFAULT_CONTEXT_WINDOW } from "../../core/contextUsage";
import { buildSessionMarkdown, exportFilenameStem } from "../../core/sessionExport";
import {
  NOTIFY_MIN_TURN_MS,
  notificationPreview,
  readNotifyPreference,
  writeNotifyPreference,
} from "./notifyPreference";
import {
  BUILTIN_TEMPLATES,
  TEMPLATE_STORAGE_KEY,
  parseSavedTemplates,
  type PromptTemplate,
} from "../../core/promptTemplates";
import type { ContextSnapshot } from "./ContextMeter";
import Settings from "./Settings.lazy";
import Message from "./Message";
import type { ToolCallState } from "./ToolCall";
import EmptyState from "./EmptyState";
import AgentSessionTree from "./AgentSessionTree";
import WorkPanel, { toWorkEntry, type WorkEntry } from "./WorkPanel";
import Minimap, { collectAnchors, type MinimapAnchor } from "./Minimap";
import Toasts, { makeToast, type ToastItem, type ToastKind } from "./Toast";
import CommandPalette, { type Command } from "./CommandPalette";
import SessionSearchResults from "./SessionSearchResults";
import SidebarSearch from "./SidebarSearch";
import WindowControls from "./WindowControls";
import Composer, { type ComposerAttachment } from "./Composer";
import ScheduleTimeline from "./ScheduleTimeline";
import type { ScheduleFeedbackRating } from "../../core/schedule";
import FigureFilesPopover from "./FigureFilesPopover";
import FigureLibraryPopover from "./FigureLibraryPopover";
import ImageGenerationDialog from "./ImageGenerationDialog";
import {
  defaultAgentAvatar,
  readAgentProfiles,
  writeAgentProfiles,
  type AgentProfile,
  type AgentProfiles,
} from "./agentProfiles";
import {
  ArrowDownIcon,
  ChevronIcon,
  CloseIcon,
  FolderIcon,
  PanelIcon,
  SearchIcon,
} from "./Icons";
import {
  readAppearance,
  applyAppearance,
  type AppearanceSettings,
} from "./AppearanceSettings";
import Skeleton from "./Skeleton";
import AuroraBackground from "./AuroraBackground";
import ThemeToggle from "./ThemeToggle";
import WelcomeGuide, { hasSeenWelcome, markWelcomeSeen } from "./WelcomeGuide";
import { isNearBottom, canScroll } from "../../core/scroll";
import { useTheme } from "./useTheme";

type ModelStatus = Record<
  string,
  { model: string; channel: string; ready: boolean; detail: string }
>;

/**
 * Settings rows the palette can jump to.
 *
 * Kept as data rather than derived from the dialog: the palette needs a stable
 * label and keywords to rank against, and reading them out of rendered JSX would
 * make search depend on whether the dialog happens to be mounted.
 */
const SETTINGS_ROWS = [
  { id: "general", label: "通用", keywords: ["general", "about", "关于", "数据"] },
  { id: "models", label: "模型与密钥", keywords: ["model", "api", "key", "密钥", "模型"] },
  { id: "appearance", label: "外观与主题", keywords: ["theme", "dark", "light", "主题", "配色"] },
  { id: "sessions", label: "会话管理", keywords: ["sessions", "archive", "pinned", "trash", "会话", "归档", "置顶", "回收站"] },
] as const;

export default function App() {
  const [agents, setAgents] = useState<AgentRow[]>([]);
  const [agentProfiles, setAgentProfiles] = useState<AgentProfiles>(readAgentProfiles);
  /**
   * Prompt templates: the built-ins plus whatever the student saved.
   *
   * localStorage rather than settings.json: the list is small, personal, and has
   * to work identically in the web build, where there is no IPC to a settings
   * file. A corrupt entry is dropped by the parser, not repaired.
   */
  const [savedTemplates, setSavedTemplates] = useState<PromptTemplate[]>(() => {
    try {
      return parseSavedTemplates(localStorage.getItem(TEMPLATE_STORAGE_KEY));
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(TEMPLATE_STORAGE_KEY, JSON.stringify(savedTemplates));
    } catch {
      // Storage may be blocked; templates still work for this session.
    }
  }, [savedTemplates]);
  const templates = useMemo(
    () => [...BUILTIN_TEMPLATES, ...savedTemplates],
    [savedTemplates],
  );
  const saveTemplate = useCallback((title: string, body: string) => {
    setSavedTemplates((current) => {
      // Re-saving the same body under the same title replaces it rather than
      // filling the list with duplicates from repeated clicks.
      const existing = current.find((item) => item.title === title && item.body === body);
      if (existing) return current;
      const id = `saved-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      return [...current, { id, title, body, source: "saved" as const }];
    });
  }, []);
  const deleteTemplate = useCallback((id: string) => {
    setSavedTemplates((current) => current.filter((item) => item.id !== id));
  }, []);
  /**
   * First-run guide.
   *
   * Seeded from localStorage, but only actually rendered once the app has
   * finished booting: showing it over the launch screen would hide the very
   * thing it is explaining. `welcomeSeen` is read once; dismissing it writes
   * through so the next launch goes straight to the app.
   */
  const [welcomeOpen, setWelcomeOpen] = useState(() => !hasSeenWelcome());
  const dismissWelcome = useCallback(() => {
    setWelcomeOpen(false);
    markWelcomeSeen();
  }, []);
  const [notifyOnComplete, setNotifyOnComplete] = useState(readNotifyPreference);
  useEffect(() => {
    writeNotifyPreference(notifyOnComplete);
  }, [notifyOnComplete]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [workspace, setWorkspace] = useState<string | null>(null);
  const [workspacePickerOpen, setWorkspacePickerOpen] = useState(false);
  const [workspaceDraft, setWorkspaceDraft] = useState("");
  const [workspacePickerBusy, setWorkspacePickerBusy] = useState(false);
  const [appearance, setAppearance] = useState<AppearanceSettings>(readAppearance);

  // Appearance is a set of CSS custom properties on <html>, so one effect applies
  // the whole thing at once and nothing has to thread values through the tree.
  useEffect(() => {
    applyAppearance(appearance);
    try {
      localStorage.setItem("unix.appearance", JSON.stringify(appearance));
    } catch {
      // Storage may be blocked; the setting still applies for this session.
    }
  }, [appearance]);

  useEffect(() => {
    writeAgentProfiles(agentProfiles);
  }, [agentProfiles]);
  const [sessions, setSessions] = useState<SessionMeta[]>([]);
  const [current, setCurrent] = useState<SessionMeta | null>(null);
  const [messages, setMessages] = useState<StoredMessage[]>([]);
  /**
   * Bumped on every navigation (agent switch, open session, new draft).
   *
   * It is the React key of the transcript, so the view remounts and its entry
   * animation replays. Keying on the session id instead would also fire the
   * animation the moment a draft turns into a real session — mid-send, with the
   * transcript already on screen — which is exactly when it must not move.
   */
  const [viewSeq, setViewSeq] = useState(0);
  const [status, setStatus] = useState<ModelStatus>({});
  const [input, setInput] = useState("");
  const [reasoningLevel, setReasoningLevel] = useState<ReasoningLevel>(DEFAULT_REASONING_LEVEL);
  const [contextWindow, setContextWindow] = useState<number | null>(null);
  const [defaultContextWindow, setDefaultContextWindow] = useState(DEFAULT_CONTEXT_WINDOW);
  const [version, setVersion] = useState("");
  const [streaming, setStreaming] = useState(false);
  /** A /compact run is in flight; the panel button shows progress and refuses repeats. */
  const [compacting, setCompacting] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [imageDialogChannelId, setImageDialogChannelId] = useState<string | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleBusy, setScheduleBusy] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  /**
   * One notice channel.
   *
   * Toasts replace the old single-line banner: the banner could only ever show one
   * message and silently swallowed the second, so a failure that arrived while
   * another notice was visible disappeared.
   */
  const notify = useCallback((kind: ToastKind, text: string) => {
    setToasts((list) => {
      // Cap the stack: three at once is already more than anyone reads.
      const next = [...list, makeToast(kind, text)];
      return next.slice(-3);
    });
  }, []);
  const [toolCalls, setToolCalls] = useState<Record<string, ToolCallState[]>>({});
  const { preference: themePreference, resolved: resolvedTheme, setTheme, accentColor, setAccentColor } = useTheme();

  /**
   * The caption buttons are the renderer's now (WindowControls), so the theme
   * reaches them through CSS like everything else. The IPC round-trip that used
   * to repaint the OS-drawn strip is gone with `titleBarOverlay`.
   */
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [stickToBottom, setStickToBottom] = useState(true);
  const [showJump, setShowJump] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  /**
   * Sidebar view.
   *
   * PI-Web's sidebar header is tabbed; there is only one view here today, but the
   * tab is what gives the header its cell structure and its selected state. Leaving
   * it out means the row has nothing to anchor the accent colour to.
   */
  const [sidebarTab, setSidebarTab] = useState<"sessions">("sessions");
  /** Search lives behind the toolbar toggle, not as a permanent input. */
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [panelOpen, setPanelOpen] = useState(false);
  const [work, setWork] = useState<WorkEntry[]>([]);
  const [figureFilesRevision, setFigureFilesRevision] = useState(0);
  const [minimapAnchors, setMinimapAnchors] = useState<MinimapAnchor[]>([]);
  const [activeAnchorId, setActiveAnchorId] = useState<string | null>(null);
  const [settingsAnchor, setSettingsAnchor] = useState<string | null>(null);
  const [booting, setBooting] = useState(true);
  const currentSessionIdRef = useRef<string | null>(null);
  const streamingSessionIdRef = useRef<string | null>(null);
  const sessionLoadRequestRef = useRef(0);

  // A provider stream can outlive the view that started it. Keep late events
  // attached to their original session instead of writing into a newly opened
  // conversation.
  useEffect(() => {
    const nextId = current?.id ?? null;
    currentSessionIdRef.current = nextId;
    if (streamingSessionIdRef.current && streamingSessionIdRef.current !== nextId) {
      streamingSessionIdRef.current = null;
      setStreaming(false);
    }
  }, [current?.id]);

  useEffect(() => {
    /**
     * Minimum time the launch screen stays up.
     *
     * The first IPC round-trip finishes in about 70ms on a warm local cache, so the
     * launch screen would flash for less than a frame and the user would never see
     * it — which makes it decoration rather than a launch screen. Holding it for a
     * fixed floor means the brand frame is actually legible, and the cost is that a
     * fast start waits this long before showing the workspace.
     *
     * 620ms sits under the ~1s threshold where a wait starts to feel like a delay,
     * and is long enough to read one line of status.
     */
    const MIN_LAUNCH_MS = 620;
    const startedAt = performance.now();
    void (async () => {
      const [list, st, info] = await Promise.all([
        window.unix.agents(),
        window.unix.modelStatus(),
        window.unix.appInfo(),
      ]);
      setAgents(list.map((agent) => ({
        ...agent,
        name: agentProfiles[agent.id]?.name ?? agent.name,
      })));
      setStatus(st);
      setVersion(info.version);
      setActiveId(list[0]?.id ?? null);
      setSessions(await window.unix.sessions());

      const saved = await window.unix.settings();
      if (saved.lastWorkspace) setWorkspace(saved.lastWorkspace);
      else if (info.workspace) setWorkspace(info.workspace);
      setChannels(saved.channels ?? []);
      setActiveChannelId(saved.activeChannelId ?? null);
      setDefaultContextWindow(saved.defaultContextWindow ?? DEFAULT_CONTEXT_WINDOW);
      // Which channels have a stored secret decides the dot in the picker, so it is
      // fetched with the rest of the launch state rather than when the menu opens.
      setCreds(await window.unix.credentialStatus());

      const elapsed = performance.now() - startedAt;
      if (elapsed < MIN_LAUNCH_MS) {
        await new Promise((r) => setTimeout(r, MIN_LAUNCH_MS - elapsed));
      }
      setBooting(false);
    })();
  }, []);
  const active = useMemo(() => agents.find((a) => a.id === activeId) ?? null, [agents, activeId]);
  const workspaceRequired = active ? agentNeedsWorkspace(active) : true;

  /**
   * Channel state for the composer picker.
   *
   * Held here rather than read on open: the picker shows a key dot per channel, and
   * a menu that has to wait for two round-trips before it can draw is a menu that
   * looks broken on first click.
   */
  const [channels, setChannels] = useState<ChannelRow[]>([]);
  const [activeChannelId, setActiveChannelId] = useState<string | null>(null);
  const [creds, setCreds] = useState<Record<string, boolean>>({});

  const channelIdForComposer = useMemo(() => {
    const sessionChannel = current?.modelChannelId;
    if (sessionChannel && channels.some((c) => c.id === sessionChannel)) return sessionChannel;
    return channels.some((c) => c.id === activeChannelId) ? activeChannelId : null;
  }, [activeChannelId, channels, current?.modelChannelId]);

  /** An existing conversation keeps its own model; a fresh composer changes the default. */
  const pickChannel = useCallback(
    async (id: string) => {
      if (current) {
        try {
          const updated = await window.unix.setSessionChannel(current.id, id);
          if (!updated) return;
          setCurrent(updated);
          setSessions(await window.unix.sessions());
        } catch (error) {
          notify("error", `无法保存此会话的模型：${String(error)}`);
        }
        return;
      }
      const res = await window.unix.setActiveChannel(id);
      if (!res.ok) return;
      setActiveChannelId(res.activeChannelId);
      // The per-agent badge shows the resolved model, so it is re-read rather than
      // guessed from the new id.
      setStatus(await window.unix.modelStatus());
    },
    [current, notify],
  );

  const pickReasoningLevel = useCallback(async (level: ReasoningLevel) => {
    const previousLevel = reasoningLevel;
    setReasoningLevel(level);
    if (!current || current.reasoningLevel === level) return;

    const sessionId = current.id;
    setCurrent((session) => session?.id === sessionId ? { ...session, reasoningLevel: level } : session);
    try {
      const updated = await window.unix.setSessionReasoning(sessionId, level);
      setCurrent((session) => session?.id === sessionId ? updated : session);
      setSessions(await window.unix.sessions());
    } catch (error) {
      setCurrent((session) =>
        session?.id === sessionId && session.reasoningLevel === level
          ? { ...session, reasoningLevel: previousLevel }
          : session,
      );
      setReasoningLevel((selected) => selected === level ? previousLevel : selected);
      notify("error", `无法保存此会话的推理等级：${String(error)}`);
    }
  }, [current, notify, reasoningLevel]);

  /**
   * Context usage, recomputed when the draft or the reply count changes.
   *
   * Debounced because it runs on every keystroke otherwise, and each call assembles
   * the system prompt: a thousand characters a second would be a thousand prompt
   * builds. 250ms is below the point where a user notices the number lag.
   */
  const [context, setContext] = useState<ContextSnapshot | null>(null);
  const [contextLoading, setContextLoading] = useState(false);
  useEffect(() => {
    let alive = true;
    setContextLoading(true);
    const timer = setTimeout(() => {
      void window.unix
        .contextUsage({
          agentId: activeId ?? "humanize",
          sessionId: current?.id ?? null,
          draft: input,
        })
        .then((snap) => {
          if (alive) setContext(snap);
        })
        .catch(() => {
          // A failed count is not worth an error banner; the ring simply stays as it
          // was, which is honest about not having a fresh number.
        })
        .finally(() => {
          if (alive) setContextLoading(false);
        });
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [activeId, contextWindow, current?.id, current?.modelChannelId, current?.schedule?.updatedAt, input, messages.length]);

  const chooseWorkspace = useCallback(async () => {
    try {
      const info = await window.unix.appInfo();
      if (info.platform === "web") {
        setWorkspaceDraft(workspace ?? info.workspace ?? "");
        setWorkspacePickerOpen(true);
        return;
      }
      const picked = await window.unix.pickWorkspace();
      if (picked) {
        await window.unix.saveSettings({ lastWorkspace: picked });
        setWorkspace(picked);
      }
    } catch (error) {
      notify("error", `选择工作区失败：${String(error)}`);
    }
  }, [notify, workspace]);

  const submitWorkspace = useCallback(async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!workspaceDraft.trim() || workspacePickerBusy) return;
    setWorkspacePickerBusy(true);
    try {
      const picked = await window.unix.pickWorkspace(workspaceDraft);
      if (!picked) throw new Error("请输入有效的文件夹路径");
      await window.unix.saveSettings({ lastWorkspace: picked });
      setWorkspace(picked);
      setWorkspacePickerOpen(false);
      notify("success", `工作区已切换：${picked}`);
    } catch (error) {
      notify("error", `无法选择该工作区：${String(error)}`);
    } finally {
      setWorkspacePickerBusy(false);
    }
  }, [notify, workspaceDraft, workspacePickerBusy]);

  const refreshStatus = useCallback(async () => {
    const [nextStatus, saved] = await Promise.all([
      window.unix.modelStatus(),
      window.unix.settings(),
    ]);
    setStatus(nextStatus);
    setChannels(saved.channels ?? []);
    setActiveChannelId(saved.activeChannelId ?? null);
    setDefaultContextWindow(saved.defaultContextWindow ?? DEFAULT_CONTEXT_WINDOW);
    setCreds(await window.unix.credentialStatus());
  }, []);

  const refreshSessions = useCallback(async () => {
    setSessions(await window.unix.sessions());
  }, []);

  const exportCalendar = useCallback(async () => {
    const dates = current?.schedule
      ? current.schedule.steps.flatMap((step) => {
          const date = step.dueAt?.match(/\d{4}-\d{2}-\d{2}/)?.[0];
          return date ? [{ summary: step.title, date }] : [];
        })
      : [...[...messages].reverse().find((m) => m.role === "assistant")?.text.matchAll(/(\d{4}-\d{2}-\d{2})[^\n]{0,40}/g) ?? []].map((m) => ({
          summary: m[0].trim().slice(0, 60),
          date: m[1]!,
        }));
    if (dates.length === 0) {
      notify("info", current?.schedule ? "这份时间线还没有明确日期，无法生成日历文件。" : "回复里没有识别到日期，无法生成日历文件。");
      return;
    }
    const r = await window.unix.exportIcs({ events: dates });
    if (r.ok) {
      notify("success", `已写入 ${r.written} 个事件到 ${r.path}${r.skipped?.length ? `，跳过 ${r.skipped.length} 个` : ""}`);
    } else if (r.reason !== "cancelled") {
      notify("error", `导出失败：${r.reason}`);
    }
  }, [current, messages, notify]);

  const toggleScheduleStep = useCallback(async (stepId: string, completed: boolean) => {
    if (!current?.schedule || scheduleBusy) return;
    setScheduleBusy(true);
    try {
      const schedule = await window.unix.setScheduleStep(current.id, stepId, completed);
      setCurrent((meta) => meta?.id === current.id ? { ...meta, schedule } : meta);
      setSessions(await window.unix.sessions());
    } catch (error) {
      notify("error", `更新时间节点失败：${String(error)}`);
    } finally {
      setScheduleBusy(false);
    }
  }, [current, notify, scheduleBusy]);

  const submitScheduleFeedback = useCallback(async (rating: ScheduleFeedbackRating, note: string) => {
    if (!current?.schedule || scheduleBusy) return;
    setScheduleBusy(true);
    try {
      const schedule = await window.unix.submitScheduleFeedback(current.id, rating, note);
      setCurrent((meta) => meta?.id === current.id ? { ...meta, schedule } : meta);
      setSessions(await window.unix.sessions());
      setScheduleOpen(false);
      notify("success", "反馈已保存，日程计划已归档。");
    } catch (error) {
      notify("error", `提交反馈失败：${String(error)}`);
    } finally {
      setScheduleBusy(false);
    }
  }, [current, notify, scheduleBusy]);

  const openSession = useCallback(async (meta: SessionMeta, jumpToMessage?: number) => {
    const requestId = ++sessionLoadRequestRef.current;
    setViewSeq((n) => n + 1);
    setCurrent(meta);
    setActiveId(meta.agentId);
    setReasoningLevel(normalizeReasoningLevel(meta.reasoningLevel));
    setContextWindow(meta.contextWindow ?? null);
    const loaded = await window.unix.sessionMessages(meta.id);
    if (sessionLoadRequestRef.current !== requestId) return;

    /*
     * A turn keeps running in the main process while the user looks at another
     * conversation. Its text is not in the transcript until the turn finishes, so
     * reading from disk here showed nothing but the question — which reads as
     * "the task stopped". Ask what the turn has produced so far and adopt it; the
     * deltas that follow append to it as usual.
     */
    let streamingHere = false;
    let partial: { text: string; thinking: string } | null = null;
    const readTurnState = window.unix.turnState;
    if (readTurnState) {
      try {
        const state = await readTurnState(meta.id);
        if (sessionLoadRequestRef.current !== requestId) return;
        streamingHere = state.streaming;
        if (state.streaming && (state.text || state.thinking)) {
          partial = { text: state.text, thinking: state.thinking };
        }
      } catch {
        // Older main processes have no turn-state channel; show what is on disk.
      }
    }

    setMessages(partial ? [...loaded, { role: "assistant", ...partial }] : loaded);
    streamingSessionIdRef.current = streamingHere ? meta.id : null;
    setStreaming(streamingHere);
    setScheduleOpen(false);

    // A search hit is only useful if it lands on the passage that matched.
    // Deferred by two frames: the transcript has to paint before the element
    // exists, and the stick-to-bottom effect runs on the same commit. Following
    // the newest message would undo the jump, so the follow is released first.
    if (jumpToMessage !== undefined) {
      setStickToBottom(false);
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          const target = document.getElementById(`msg-${jumpToMessage}`);
          target?.scrollIntoView({ block: "center", behavior: "smooth" });
          target?.classList.add("is-search-target");
          window.setTimeout(() => target?.classList.remove("is-search-target"), 1800);
        });
      });
    }
  }, []);

  /**
   * Start a conversation without writing one.
   *
   * This used to create the session file immediately, which meant every click on
   * "+" left a row titled 「新的对话」 in the sidebar — the same words as the
   * button that made it, next to the conversation the user was actually having.
   * Nothing needs the file until there is a message in it: `send()` creates the
   * session and takes the first prompt as its title. Clearing `current` is what
   * the rest of the screen already understands (a fresh install looks the same).
   */
  const newSession = useCallback(async (agentId = activeId) => {
    if (!agentId) return;
    const targetAgent = agents.find((agent) => agent.id === agentId);
    if (targetAgent && agentNeedsWorkspace(targetAgent) && !workspace) {
      notify("info", "请先选择一个工作区目录，再为这个智能体新建会话。");
      return;
    }
    // Invalidate any in-flight session load so it cannot land in the new draft.
    sessionLoadRequestRef.current += 1;
    setViewSeq((n) => n + 1);
    setActiveId(agentId);
    setCurrent(null);
    setReasoningLevel(DEFAULT_REASONING_LEVEL);
    setContextWindow(null);
    setMessages([]);
    setScheduleOpen(false);
    // A draft belongs to no session, so no turn can be streaming into it.
    streamingSessionIdRef.current = null;
    setStreaming(false);
  }, [activeId, agents, workspace, notify]);

  /**
   * Write one conversation to a Markdown file.
   *
   * The renderer builds the document (it already has the agent display names the
   * user chose) and the platform saves it: Electron through a native save dialog,
   * the browser through a download link. A cancelled dialog is not an error.
   */
  const exportSession = useCallback(async (meta: SessionMeta) => {
    try {
      const [messages, agent] = await Promise.all([
        window.unix.sessionMessages(meta.id),
        Promise.resolve(agents.find((item) => item.id === meta.agentId)),
      ]);
      const markdown = buildSessionMarkdown(meta, messages, agent?.name);
      const result = await window.unix.saveTextFile({
        suggestedName: `${exportFilenameStem(meta.title)}.md`,
        content: markdown,
        filterName: "Markdown",
        extension: "md",
      });
      if (result.ok) notify("success", `已导出到 ${result.path ?? result.name}`);
      else if (result.reason !== "cancelled") notify("error", `导出失败：${result.reason}`);
    } catch (error) {
      notify("error", `导出失败：${String(error)}`);
    }
  }, [agents, notify]);

  const send = useCallback(async (override?: string, attachments: ComposerAttachment[] = []) => {
    const typedPrompt = (override ?? input).trim();
    const prompt = typedPrompt || (attachments.length ? "请阅读我上传的文件，并根据文件内容回答。" : "");
    if (!activeId || (workspaceRequired && !workspace) || !prompt) return;
    // Wall-clock start, for deciding whether a finished turn is worth a banner.
    const turnStartedAt = Date.now();
    const selectedReasoningLevel = reasoningLevel;
    const selectedContextWindow = contextWindow;
    if (!override) setInput("");

    let meta = current;
    if (!meta) {
      meta = await window.unix.createSession(activeId, workspace ?? "", prompt.slice(0, 20));
      meta = await window.unix.setSessionReasoning(meta.id, selectedReasoningLevel);
      if (selectedContextWindow !== null) {
        meta = await window.unix.setSessionContextWindow(meta.id, selectedContextWindow);
      }
      currentSessionIdRef.current = meta.id;
      setCurrent(meta);
      setSessions(await window.unix.sessions());
    }

    const displayPrompt = attachments.length
      ? `${prompt}\n\n【已添加资料】${attachments.map((file) => file.name).join("、")}`
      : prompt;
    setMessages((prev) => [
      ...prev,
      { role: "user", text: displayPrompt },
      { role: "assistant", text: "" },
    ]);
    currentSessionIdRef.current = meta.id;
    streamingSessionIdRef.current = meta.id;
    setStreaming(true);

    const sessionId = meta.id;
    let sendSettled = false;
    // Kept outside the try so the completion banner can quote the real answer
    // rather than reading a state variable that has not re-rendered yet.
    let finalReply = "";
    const offTool = window.unix.onTool(sessionId, (call) => {
      if (currentSessionIdRef.current !== sessionId) return;
      setToolCalls((prev) => {
        const list = prev[sessionId] ?? [];
        const index = list.findIndex((c) => c.id === call.id);
        const next = index >= 0 ? list.map((c, i) => (i === index ? call : c)) : [...list, call];
        return { ...prev, [sessionId]: next };
      });
    });

    const off = window.unix.onDelta(meta.id, (chunk) => {
      if (sendSettled || currentSessionIdRef.current !== sessionId) return;
      setMessages((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        if (last && last.role === "assistant") {
          next[next.length - 1] = { ...last, text: last.text + chunk };
        } else {
          next.push({ role: "assistant", text: chunk });
        }
        return next;
      });
    });
    const offThinking = window.unix.onThinkingDelta(sessionId, (chunk) => {
      if (sendSettled || currentSessionIdRef.current !== sessionId) return;
      setMessages((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        if (last?.role === "assistant") {
          next[next.length - 1] = { ...last, thinking: (last.thinking ?? "") + chunk };
        }
        return next;
      });
    });
    const offNotice = window.unix.onCompatibilityNotice(sessionId, (message) => {
      if (currentSessionIdRef.current !== sessionId) return;
      notify("info", message);
    });

    try {
      const reply = await window.unix.send({
        sessionId: meta.id,
        agentId: activeId,
        prompt,
        workspace: workspace ?? "",
        reasoningLevel: selectedReasoningLevel,
        contextWindow: selectedContextWindow ?? undefined,
        attachments,
      });
      sendSettled = true;
      if (typeof reply === "string") {
        finalReply = reply;
        if (currentSessionIdRef.current === sessionId) {
          setMessages((prev) => {
            const next = [...prev];
            const last = next[next.length - 1];
            if (last?.role === "assistant") {
              next[next.length - 1] = { ...last, text: reply };
            } else {
              next.push({ role: "assistant", text: reply });
            }
            return next;
          });
        }
      }
      if (currentSessionIdRef.current === sessionId) {
        try {
          setMessages(await window.unix.sessionMessages(sessionId));
        } catch {
          // The streamed reply remains usable if reloading the persisted metadata fails.
        }
      }
    } catch (error) {
      sendSettled = true;
      notify("error", `发送失败：${String(error)}`);
    } finally {
      off();
      offTool();
      offThinking();
      offNotice();
      if (activeId === "figure") setFigureFilesRevision((revision) => revision + 1);
      if (streamingSessionIdRef.current === sessionId) {
        streamingSessionIdRef.current = null;
        setStreaming(false);
        if (currentSessionIdRef.current === sessionId) {
          setMessages((prev) => {
            const last = prev[prev.length - 1];
            return last?.role === "assistant" && !last.text.trim() ? prev.slice(0, -1) : prev;
          });
        }
      }
      const refreshed = await window.unix.sessions();
      setSessions(refreshed);
      const updated = refreshed.find((session) => session.id === sessionId);
      if (updated?.schedule) {
        setCurrent((meta) => meta?.id === sessionId ? updated : meta);
        if (!current?.schedule) setScheduleOpen(true);
      }

      // A long turn that finished while the user was elsewhere gets a banner.
      // Short turns do not: the answer is already on screen, and the OS
      // notification is suppressed while the window is focused anyway.
      if (notifyOnComplete && sendSettled && finalReply && Date.now() - turnStartedAt >= NOTIFY_MIN_TURN_MS) {
        void window.unix
          .notify({
            title: `${agents.find((agent) => agent.id === activeId)?.name ?? "Kivo"} 已完成`,
            body: notificationPreview(finalReply),
          })
          .catch(() => {
            // A refused notification is not a failure of the turn.
          });
      }
    }
  }, [activeId, workspace, workspaceRequired, input, current, reasoningLevel, contextWindow, notify, notifyOnComplete, agents]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const mod = event.ctrlKey || event.metaKey;

      if (mod && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if (mod && event.key === ",") {
        event.preventDefault();
        setShowSettings((v) => !v);
        return;
      }
      if (mod && event.key.toLowerCase() === "n") {
        event.preventDefault();
        void newSession();
        return;
      }
      if (mod && event.shiftKey && event.key.toLowerCase() === "b") {
        event.preventDefault();
        setPanelOpen((v) => !v);
        return;
      }
      if (mod && event.key.toLowerCase() === "b") {
        event.preventDefault();
        setSidebarOpen((v) => !v);
        return;
      }
      if (mod && event.key.toLowerCase() === "f") {
        // Focus the sidebar search instead of the browser's find bar, which does
        // not exist in a packaged Electron window anyway.
        event.preventDefault();
        setSidebarOpen(true);
        setSearchOpen(true);
        return;
      }
      // Escape closes whichever overlay is on top, innermost first.
      if (event.key === "Escape") {
        if (workspacePickerOpen) setWorkspacePickerOpen(false);
        else if (scheduleOpen) setScheduleOpen(false);
        else if (paletteOpen) setPaletteOpen(false);
        else if (showSettings) setShowSettings(false);
        else if (toasts.length > 0) setToasts([]);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [paletteOpen, scheduleOpen, showSettings, toasts.length, newSession, workspacePickerOpen]);

  const chatRef = useRef<HTMLElement | null>(null);
  /**
   * 粒子背景的定位基准，也是"前景/背景"判定的根节点。
   *
   * 用它当根而不是 document：背景只覆盖聊天区，鼠标落在侧边栏或顶栏上时
   * 不应该有任何连线反馈，从 .chat-wrap 往上走不到就自然不算前景。
   */
  const chatWrapRef = useRef<HTMLDivElement | null>(null);

  /** The sidebar element, used to delegate the glass rows' pointer sheen. */
  const sidebarRef = useRef<HTMLElement | null>(null);

  /**
   * Pointer-following sheen for the glass sidebar rows.
   *
   * Delegated from the sidebar rather than attached per row, because rows are
   * mounted and unmounted constantly (every expand, every "show more"): one
   * listener on the container survives all of that, and thirty listeners would
   * have to be re-attached on every render.
   *
   * The handler writes two custom properties — --ds-glass-mx/my — onto the row
   * being pointed at, and the CSS radial-gradient in layout.css reads them. The
   * write is coalesced into a requestAnimationFrame so a burst of pointermove
   * events produces at most one style write per frame; it never calls setState,
   * so React never re-renders because the mouse moved.
   */
  useEffect(() => {
    const sidebar = sidebarRef.current;
    if (!sidebar) return;

    let frame = 0;
    let pending: { row: HTMLElement; x: number; y: number } | null = null;

    const onPointerMove = (event: PointerEvent) => {
      if (!(event.target instanceof Element)) return;
      const row = event.target.closest<HTMLElement>(".agent-group-head");
      if (!row) return;
      const rect = row.getBoundingClientRect();
      pending = {
        row,
        x: ((event.clientX - rect.left) / (rect.width || 1)) * 100,
        y: ((event.clientY - rect.top) / (rect.height || 1)) * 100,
      };
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        if (!pending) return;
        pending.row.style.setProperty("--ds-glass-mx", `${pending.x.toFixed(1)}%`);
        pending.row.style.setProperty("--ds-glass-my", `${pending.y.toFixed(1)}%`);
      });
    };

    sidebar.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => {
      sidebar.removeEventListener("pointermove", onPointerMove);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  // Follow the newest message only while the user is already at the bottom.
  // Scrolling up to re-read must not be undone by the next streamed token.
  useEffect(() => {
    const el = chatRef.current;
    if (!el || !stickToBottom) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, streaming, stickToBottom]);

  useEffect(() => {
    const el = chatRef.current;
    if (!el) return;
    function onScroll() {
      const near = isNearBottom({
        scrollTop: el!.scrollTop,
        scrollHeight: el!.scrollHeight,
        clientHeight: el!.clientHeight,
      });
      setStickToBottom(near);
      setShowJump(canScroll({
        scrollTop: el!.scrollTop,
        scrollHeight: el!.scrollHeight,
        clientHeight: el!.clientHeight,
      }) && !near);
    }
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  // Anchors are derived from the rendered transcript, not from a separate index:
  // an anchor that does not map to a real element would be worse than no rail.
  useEffect(() => {
    const el = chatRef.current;
    if (!el) return;
    setMinimapAnchors(collectAnchors(el));
  }, [messages]);

  /**
   * Which prompt is nearest the viewport centre.
   *
   * Measured on a 120-message transcript: reading 60 anchors' offsetTop costs
   * 1.3 ms, while the same rows through a forced rect read costs 0.1 ms once but
   * forces a synchronous layout each time it is done mid-scroll. So the answer is
   * computed from offsets, once the scroll settles, rather than on every frame.
   */
  useEffect(() => {
    const el = chatRef.current;
    if (!el) return;

    let timer = 0;
    function update() {
      timer = 0;
      const rows = el!.querySelectorAll<HTMLElement>("[data-anchor-id]");
      if (rows.length === 0) {
        setActiveAnchorId(null);
        return;
      }
      // scrollTop and offsetTop are layout-independent reads: no reflow.
      const centre = el!.scrollTop + el!.clientHeight / 2;
      let best: { id: string; distance: number } | null = null;
      for (const row of rows) {
        const distance = Math.abs(row.offsetTop + row.offsetHeight / 2 - centre);
        if (!best || distance < best.distance) {
          best = { id: row.dataset.anchorId!, distance };
        }
      }
      setActiveAnchorId(best?.id ?? null);
    }

    function onScroll() {
      // Debounce: the highlight only has to be right when the user stops, and
      // updating during the scroll is what made it expensive.
      if (timer) clearTimeout(timer);
      timer = window.setTimeout(update, 90);
    }

    update();
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      if (timer) clearTimeout(timer);
    };
  }, [messages]);

  function jumpToBottom() {
    const el = chatRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    setStickToBottom(true);
    setShowJump(false);
  }

  const commands: Command[] = useMemo(() => {
    const list: Command[] = [];

    list.push({
      id: "new-session",
      label: "新建任务",
      hint: "Ctrl+N",
      group: "操作",
      keywords: ["new", "chat", "新对话"],
      run: () => void newSession(),
    });
    list.push({
      id: "pick-workspace",
      label: workspace ? "更换工作区目录" : "选择工作区目录",
      group: "操作",
      keywords: ["folder", "directory", "目录"],
      run: () => void chooseWorkspace(),
    });
    list.push({
      id: "settings",
      label: "打开设置",
      hint: "Ctrl+,",
      group: "操作",
      keywords: ["settings", "config", "配置"],
      run: () => setShowSettings(true),
    });
    list.push({
      id: "toggle-sidebar",
      label: sidebarOpen ? "收起侧栏" : "展开侧栏",
      hint: "Ctrl+B",
      group: "操作",
      keywords: ["sidebar", "panel", "侧边栏"],
      run: () => setSidebarOpen((v) => !v),
    });

    if (active?.id === "schedule" && messages.length > 0) {
      list.push({
        id: "export-ics",
        label: "导出日历 .ics",
        group: "操作",
        keywords: ["calendar", "ics", "日历"],
        run: () => void exportCalendar(),
      });
    }

    for (const agent of agents) {
      list.push({
        id: `agent-${agent.id}`,
        label: `切换到「${agent.name}」`,
        hint: "切换助手",
        group: "助手",
        keywords: [agent.id, ...agent.tools],
        run: () => {
          setActiveId(agent.id);
          sessionLoadRequestRef.current += 1;
          setCurrent(null);
          setReasoningLevel(DEFAULT_REASONING_LEVEL);
          setContextWindow(null);
          setMessages([]);
        },
      });
    }

    // Every session is searchable, not just the recent eight: the whole point of a
    // palette is finding the one you cannot see in the sidebar.
    for (const session of sessions) {
      list.push({
        id: `session-${session.id}`,
        label: session.title,
        hint: session.workspace,
        group: "会话",
        keywords: [session.agentId, session.workspace],
        run: () => void openSession(session),
      });
    }

    // Settings rows, so Ctrl+K answers "where is that option" too.
    for (const row of SETTINGS_ROWS) {
      list.push({
        id: `settings-${row.id}`,
        label: row.label,
        hint: "设置",
        group: "设置",
        keywords: row.keywords,
        run: () => {
          setShowSettings(true);
          setSettingsAnchor(row.id);
        },
      });
    }

    return list;
  }, [agents, sessions, active, messages.length, workspace, newSession, chooseWorkspace, openSession, exportCalendar, sidebarOpen]);

  /** Re-run the last user turn, replacing the previous assistant reply. */
  const regenerate = useCallback(async () => {
    if (!current) return;
    const stored = await window.unix.sessionMessages(current.id);
    const lastUser = [...stored].reverse().find((m) => m.role === "user");
    if (!lastUser) return;

    // Drop the trailing assistant entry so the transcript does not accumulate
    // discarded answers.
    await window.unix.truncateSession(current.id, stored.length - 1);
    const trimmed = stored.slice(0, stored.length - 1);
    setMessages(trimmed);
    await send(lastUser.text);
  }, [current, send]);

  const modelOf = active ? status[active.id] : undefined;
  const imageDialogChannel = channels.find((channel) => channel.id === imageDialogChannelId) ?? null;
  const composerModel = context?.model
    ?? channels.find((channel) => channel.id === channelIdForComposer)?.model
    ?? modelOf?.model
    ?? "";

  // Slash commands are the composer-level subset of the palette: the actions a
  // user reaches for mid-sentence, not every setting.
  const slashCommands = [
    { id: "compact", label: "压缩对话", hint: "总结较早的对话，保留最近几轮" },
    { id: "agent-humanize", label: "切换到 自然润色", hint: "改写语气" },
    { id: "agent-figure", label: "切换到 科研绘图", hint: "出图导出" },
    { id: "agent-files", label: "切换到 资料整理", hint: "归类归档" },
    { id: "agent-schedule", label: "切换到 日程编排", hint: "编排日程" },
    { id: "agent-inspiration", label: "切换到 灵感发散", hint: "梳理想法" },
    { id: "agent-companion", label: "切换到 贴心闲聊", hint: "聊聊心情" },
    { id: "new-session", label: "新建任务", hint: "Ctrl+N" },
    { id: "pick-workspace", label: "更换工作区", hint: "" },
    { id: "settings", label: "打开设置", hint: "" },
  ];

  /**
   * Compact the current conversation.
   *
   * Runs against the persisted session rather than the in-memory transcript: the
   * main process owns the file, and reloading afterwards is what makes the
   * replaced history visible without a second source of truth in the renderer.
   */
  async function compactSession() {
    if (!current || compacting) return;
    if (streaming) {
      notify("info", "请等这一轮回答结束后再压缩。");
      return;
    }
    setCompacting(true);
    try {
      const result = await window.unix.compactSession({
        sessionId: current.id,
        agentId: current.agentId,
        workspace: workspace ?? "",
      });
      setMessages(await window.unix.sessionMessages(current.id));
      notify(
        "success",
        `已压缩 ${result.compactedCount} 条较早的对话，保留最近 ${result.keptCount} 条。`,
      );
    } catch (error) {
      notify("error", `压缩失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setCompacting(false);
    }
  }

  function runSlashCommand(id: string) {
    if (id === "compact") {
      void compactSession();
      return;
    }
    if (id.startsWith("agent-")) {
      setActiveId(id.slice("agent-".length));
      sessionLoadRequestRef.current += 1;
      setCurrent(null);
      setReasoningLevel(DEFAULT_REASONING_LEVEL);
      setContextWindow(null);
      setMessages([]);
      setWork([]);
      return;
    }
    if (id === "new-session") void newSession();
    else if (id === "pick-workspace") void chooseWorkspace();
    else if (id === "settings") setShowSettings(true);
  }

  function openImageGenerator() {
    if (!workspace) {
      notify("info", "请先选择一个工作区目录。");
      return;
    }
    const channel = channels.find((item) => item.id === channelIdForComposer);
    if (!channel?.image?.enabled || !channel.image.model) {
      setSettingsAnchor("models");
      setShowSettings(true);
      notify("info", "先在当前模型渠道中启用图片生成并配置模型。");
      return;
    }
    setImageDialogChannelId(channel.id);
  }

  if (booting) return <Skeleton />;

  return (
    <>
    <div
      className={`shell${sidebarOpen ? "" : " sidebar-collapsed"}${panelOpen ? " panel-open" : ""}`}
    >
      {/*
       * The aurora now covers the whole window, not just the transcript.
       *
       * It has to: the sidebar is a frosted-glass surface, and frosted glass is
       * only visible when there is something behind it to blur. Painting the
       * aurora only inside .chat-wrap left the sidebar sitting on flat colour,
       * where backdrop-filter is a no-op.
       *
       * It is the first child of .shell and sits at z-index 0; the sidebar and
       * main column are lifted above it in AuroraBackground.css.
       */}
      <AuroraBackground />
      <aside className="sidebar" ref={sidebarRef}>
        {/*
         * Cell toolbar, not a stack of loose buttons.
         *
         * PI-Web lays the sidebar header out as cells sharing one 36px row: the
         * Sessions/Files tabs, a spacer, New, and the search toggle — each with a
         * right border and a 2px top border that takes the accent when active. The
         * single row reads as one piece of chrome, and every control keeps a
         * predictable place no matter how long the labels get.
         */}
        {/* Brand row: the app mark and name, then the sidebar collapse control.
            PI-Web puts its mark in this row; keeping it means the window has a
            visible identity even when every panel is scrolled. */}
        <div className="sidebar-brand">
          <img className="sidebar-brand-mark" src="./icon.png" alt="" aria-hidden="true" />
          <span className="sidebar-brand-name">Kivo</span>
          <button
            type="button"
            className="icon-btn sidebar-brand-collapse"
            onClick={() => setSidebarOpen(false)}
            title="收起侧栏 (Ctrl+B)"
            aria-label="收起侧栏"
          >
            <PanelIcon />
          </button>
        </div>

        {/* Keep search in the header; creating a conversation belongs to each agent.
            It sits at the start of the row, above the list it searches. */}
        <div className="sidebar-header">
          <SidebarSearch
            open={searchOpen}
            query={query}
            onOpenChange={setSearchOpen}
            onQueryChange={setQuery}
          />
        </div>

        {searchOpen && (
          <SessionSearchResults
            query={query}
            sessions={sessions}
            onOpen={(session, messageIndex) => void openSession(session, messageIndex)}
          />
        )}

        {/*
         * Sessions are nested under their agent, not flattened into one date list.
         *
         * Each agent keeps its own context, so "what was I doing with this agent"
         * is the question that actually comes up. A flat list answers "what did I do
         * recently" and mixes four unrelated threads together.
         */}
        <div className="sidebar-scroll">
          <AgentSessionTree
            agents={agents.map((agent) => ({
              id: agent.id,
              name: agent.name,
              avatar: agentProfiles[agent.id]?.avatar ?? defaultAgentAvatar(agent.id),
            }))}
            sessions={sessions}
            activeAgentId={activeId ?? agents[0]?.id ?? ""}
            activeSessionId={current?.id ?? null}
            query={query}
            onPickAgent={(id) => {
              setActiveId(id);
              sessionLoadRequestRef.current += 1;
              setViewSeq((n) => n + 1);
              setCurrent(null);
              setReasoningLevel(DEFAULT_REASONING_LEVEL);
              setContextWindow(null);
              setMessages([]);
              setWork([]);
            }}
            onOpen={(s) => void openSession(s)}
            onRename={async (s, title) => {
              await window.unix.renameSession(s.id, title);
              setSessions(await window.unix.sessions());
              if (current?.id === s.id) setCurrent({ ...current, title });
            }}
            onDelete={async (s) => {
              try {
                await window.unix.deleteSession(s.id);
                await refreshSessions();
                if (current?.id === s.id) {
                  sessionLoadRequestRef.current += 1;
                  setCurrent(null);
                  setReasoningLevel(DEFAULT_REASONING_LEVEL);
                  setContextWindow(null);
                  setMessages([]);
                  setWork([]);
                }
              } catch (error) {
                notify("error", `删除会话失败：${String(error)}`);
              }
            }}
            onArchive={async (s) => {
              try {
                await window.unix.archiveSession(s.id, true);
                await refreshSessions();
                if (current?.id === s.id) {
                  sessionLoadRequestRef.current += 1;
                  setCurrent(null);
              setReasoningLevel(DEFAULT_REASONING_LEVEL);
                  setContextWindow(null);
                  setMessages([]);
                  setWork([]);
                }
              } catch (error) {
                notify("error", `归档会话失败：${String(error)}`);
              }
            }}
            onPin={async (s) => {
              try {
                await window.unix.pinSession(s.id, !s.pinned);
                await refreshSessions();
              } catch (error) {
                notify("error", `更新置顶状态失败：${String(error)}`);
              }
            }}
            onExport={(s) => void exportSession(s)}
            onNew={(agentId) => void newSession(agentId)}
            onSaveAgent={(agentId, profile: AgentProfile) => {
              setAgentProfiles((currentProfiles) => ({ ...currentProfiles, [agentId]: profile }));
              setAgents((currentAgents) => currentAgents.map((agent) =>
                agent.id === agentId ? { ...agent, name: profile.name?.trim() || agent.name } : agent,
              ));
            }}
          />
        </div>

        <button
          type="button"
          className="sidebar-workspace"
          onClick={chooseWorkspace}
          title={workspace ?? "选择工作区"}
          aria-label={`工作区：${workspace ?? "未选择，点击选择工作区"}`}
        >
          <FolderIcon />
          <span>{workspace ? workspace.split(/[\\/]/).filter(Boolean).slice(-1)[0] : "选择工作区"}</span>
          <ChevronIcon open={false} />
        </button>

        {/* Footer contains app-level controls only. */}
        <div className="sidebar-foot">
          <button type="button" className="icon-btn" onClick={() => setShowSettings(true)} title="设置">
            ⚙
          </button>
          <button
            type="button"
            className={`icon-btn${panelOpen ? " on" : ""}`}
            onClick={() => setPanelOpen((v) => !v)}
            title="工作区面板 (Ctrl+Shift+B)"
            aria-label="工作区面板"
            aria-pressed={panelOpen}
          >
            <PanelIcon />
          </button>
          <button type="button" className="icon-btn" onClick={() => setPaletteOpen(true)} title="搜索 (Ctrl+K)">
            <SearchIcon />
          </button>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          {!sidebarOpen && (
            <button
              type="button"
              className="icon-btn topbar-sidebar-toggle"
              onClick={() => setSidebarOpen(true)}
              title="展开侧栏 (Ctrl+B)"
              aria-label="展开侧栏"
            >
              <PanelIcon />
            </button>
          )}
          <div className="topbar-title" key={activeId ?? "none"}>{active?.name ?? "Kivo"}</div>
          <ThemeToggle resolved={resolvedTheme} onChange={setTheme} />
          {(active?.id === "figure" || (active?.produces === "files" && active.id === "schedule")) && (
            <div className="topbar-actions">
              {active?.id === "figure" && (
                <>
                  <FigureLibraryPopover workspace={workspace} />
                  <FigureFilesPopover
                    workspace={workspace}
                    refreshKey={figureFilesRevision}
                    onChooseWorkspace={() => void chooseWorkspace()}
                  />
                </>
              )}
              {active?.produces === "files" && active.id === "schedule" && (
                <>
                  {current?.schedule && (
                    <button
                      type="button"
                      className={`schedule-open-button${scheduleOpen ? " is-open" : ""}`}
                      onClick={() => setScheduleOpen(true)}
                      title="打开时间线"
                    >
                      时间线 <span>{current.schedule.steps.filter((step) => step.completed).length}/{current.schedule.steps.length}</span>
                    </button>
                  )}
                  <button type="button" className="icon-btn" onClick={() => void exportCalendar()} title="导出 .ics 日历">
                    ⤓
                  </button>
                </>
              )}
            </div>
          )}
          {/* Windows only: macOS keeps its traffic lights on the left. */}
          {window.unix?.platform === "win32" && <WindowControls />}
        </header>

        <div className="chat-wrap" ref={chatWrapRef}>
        <section className="chat" ref={chatRef} key={activeId ?? "none"}>
          {messages.length === 0 ? (
            <EmptyState
              key={viewSeq}
              agent={active}
              workspace={workspace}
              onPick={(p) => {
                if (workspaceRequired && !workspace) {
                  notify("info", "请先在左下角选择一个工作区目录，工具只能在该目录内读写。");
                  return;
                }
                setInput(p);
              }}
            />
          ) : (
            <div className="message-list" key={viewSeq}>
              {messages.map((m, i) => (
                <Message
                  key={i}
                  index={i}
                  message={m}
                  workspace={current?.workspace}
                  streaming={streaming && i === messages.length - 1 && m.role === "assistant"}
                  toolCalls={
                    m.role === "assistant" && current ? toolCalls[current.id] : undefined
                  }
                  canRegenerate={
                    i === messages.length - 1 &&
                    m.role === "assistant" &&
                    messages.some((x) => x.role === "user")
                  }
                  onRegenerate={() => void regenerate()}
                  onEdit={(next) => {
                    setInput(next);
                    void send(next);
                  }}
                />
              ))}
            </div>
          )}
          {showJump && (
            <button className="jump-bottom" onClick={jumpToBottom} title="回到底部">
              <ArrowDownIcon /> 回到底部
            </button>
          )}
        </section>

        <Minimap
          anchors={minimapAnchors}
          activeId={activeAnchorId}
          onJump={(id) => {
            const el = document.getElementById(id);
            if (!el) return;
            el.scrollIntoView({ behavior: "smooth", block: "center" });
            el.classList.add("flash");
            setTimeout(() => el.classList.remove("flash"), 1400);
          }}
        />

        <Composer
          value={input}
          onChange={setInput}
          onSend={(attachments) => void send(undefined, attachments)}
          disabled={workspaceRequired && !workspace}
          streaming={streaming}
          workspace={workspace}
          workspaceRequired={workspaceRequired}
          modelLabel={modelOf?.model ?? "—"}
          channels={channels.map((c) => ({
            id: c.id,
            name: c.name,
            model: c.model,
            keyed: Boolean(creds[c.credentialKey]),
            imageEnabled: Boolean(c.image?.enabled && c.image.model),
          }))}
          activeChannelId={channelIdForComposer}
          onPickChannel={(id) => void pickChannel(id)}
          reasoningLevel={reasoningLevel}
          onPickReasoningLevel={(level) => void pickReasoningLevel(level)}
          context={context}
          contextLoading={contextLoading}
          onCompact={current ? () => void compactSession() : undefined}
          compacting={compacting}
          onOpenSettings={() => setShowSettings(true)}
          onOpenImageGenerator={openImageGenerator}
          imageEnabled={Boolean(channels.find((c) => c.id === channelIdForComposer)?.image?.enabled)}
          onStop={() => {
            if (current) void window.unix.abort(current.id);
          }}
          commands={slashCommands}
          onCommand={(id) => {
            if (id === "__hint_slash") {
              setInput((v) => (v.endsWith("/") ? v : v + "/"));
              return;
            }
            const found = slashCommands.find((c) => c.id === id);
            if (found) runSlashCommand(id);
          }}
          templates={templates}
          agentId={activeId}
          onSaveTemplate={saveTemplate}
          onDeleteTemplate={deleteTemplate}
        />
        </div>

      </main>

      {scheduleOpen && current?.schedule && active?.id === "schedule" && (
        <ScheduleTimeline
          plan={current.schedule}
          busy={scheduleBusy}
          onClose={() => setScheduleOpen(false)}
          onToggleStep={(stepId, completed) => void toggleScheduleStep(stepId, completed)}
          onSubmitFeedback={(rating, note) => void submitScheduleFeedback(rating, note)}
        />
      )}

      {panelOpen && (
        <WorkPanel
          entries={work}
          onClose={() => setPanelOpen(false)}
          workspace={workspace}
        />
      )}

      {workspacePickerOpen && (
        <div
          className="workspace-picker-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !workspacePickerBusy) setWorkspacePickerOpen(false);
          }}
        >
          <form
            className="workspace-picker-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="workspace-picker-title"
            onSubmit={(event) => void submitWorkspace(event)}
          >
            <div className="workspace-picker-heading">
              <div>
                <h2 id="workspace-picker-title">选择工作区</h2>
                <p>网页预览需要填写运行 Kivo 本地服务的电脑上的绝对路径。</p>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setWorkspacePickerOpen(false)}
                aria-label="关闭"
                disabled={workspacePickerBusy}
              >
                <CloseIcon />
              </button>
            </div>
            <label className="workspace-picker-label" htmlFor="workspace-picker-path">文件夹路径</label>
            <input
              id="workspace-picker-path"
              className="workspace-picker-input"
              value={workspaceDraft}
              onChange={(event) => setWorkspaceDraft(event.target.value)}
              placeholder="例如：D:\\Projects\\my-work"
              autoFocus
              spellCheck={false}
              required
            />
            <div className="workspace-picker-footer">
              <button type="button" className="quiet-button" onClick={() => setWorkspacePickerOpen(false)} disabled={workspacePickerBusy}>取消</button>
              <button type="submit" className="quiet-button primary" disabled={!workspaceDraft.trim() || workspacePickerBusy}>
                {workspacePickerBusy ? "正在检查…" : "选择文件夹"}
              </button>
            </div>
          </form>
        </div>
      )}

      {imageDialogChannel && workspace && (
        <ImageGenerationDialog
          channelId={imageDialogChannel.id}
          channelName={imageDialogChannel.name}
          workspace={workspace}
          onClose={() => setImageDialogChannelId(null)}
          onComplete={(result) => {
            setWork((currentWork) => [
              { path: result.path, action: "write", at: Date.now() },
              ...currentWork.filter((item) => item.path !== result.path),
            ]);
            notify("success", `图片已保存：${result.path}`);
          }}
        />
      )}

      <Toasts
        items={toasts}
        onDismiss={(id) => setToasts((list) => list.filter((t) => t.id !== id))}
      />

      {paletteOpen && (
        <CommandPalette commands={commands} onClose={() => setPaletteOpen(false)} />
      )}

      {showSettings && (
        // Settings is a lazy chunk. A backdrop-only fallback keeps the click
        // from looking ignored while the chunk streams in — the panel slides
        // over the same scrim it will get anyway, so there is no jump when the
        // real content mounts.
        <Suspense
          fallback={<div className="settings-dialog-backdrop" role="presentation" />}
        >
          <Settings
            initialSection={settingsAnchor}
            onClose={() => {
              setShowSettings(false);
              // Clear the anchor so reopening from the toolbar does not replay the
              // flash on a row the user is no longer searching for.
              setSettingsAnchor(null);
            }}
            onSaved={() => void refreshStatus()}
            onSessionsChanged={() => void refreshSessions()}
            agentNames={Object.fromEntries(agents.map((agent) => [agent.id, agent.name]))}
            notifyOnComplete={notifyOnComplete}
            onNotifyChange={setNotifyOnComplete}
            onShowWelcome={() => {
              setShowSettings(false);
              setWelcomeOpen(true);
            }}
            appearance={appearance}
            onAppearance={setAppearance}
            theme={themePreference}
            onTheme={setTheme}
            accentColor={accentColor}
            onAccentChange={setAccentColor}
            resolvedTheme={resolvedTheme}
          />
        </Suspense>
      )}

      {welcomeOpen && !showSettings && (
        <WelcomeGuide
          agents={agents}
          onClose={dismissWelcome}
          onOpenSettings={() => {
            dismissWelcome();
            setShowSettings(true);
          }}
        />
      )}
    </div>
    </>
  );
}
