import { useEffect, useMemo, useState } from "react";
import type { SessionMeta } from "./env";
import {
  ConfigButton,
  ConfigDetail,
  ConfigDetailHeader,
  ConfigDetailStack,
  ConfigEmptyState,
  ConfigSegment,
  ConfigSidebar,
  ConfigSidebarItem,
  ConfigSidebarList,
  ConfigSidebarText,
  ConfigSplitView,
  ConfigTag,
  ConfigTagRow,
} from "./SettingsUi";

type SessionView = "archived" | "deleted";

function formatDate(iso?: string): string {
  if (!iso) return "时间未知";
  const value = new Date(iso);
  if (Number.isNaN(value.getTime())) return "时间未知";
  return value.toLocaleString("zh-CN", { dateStyle: "medium", timeStyle: "short" });
}

function remainingText(deletedAt?: string): string {
  if (!deletedAt) return "保留时间未知";
  const remaining = Math.max(0, 3 * 24 * 60 * 60 * 1000 - (Date.now() - Date.parse(deletedAt)));
  const hours = Math.ceil(remaining / (60 * 60 * 1000));
  if (hours >= 24) return `还可恢复 ${Math.ceil(hours / 24)} 天`;
  return `还可恢复 ${Math.max(1, hours)} 小时`;
}

export default function SessionConfig({ onChanged }: { onChanged?: () => void }) {
  const [view, setView] = useState<SessionView>("archived");
  const [archived, setArchived] = useState<SessionMeta[]>([]);
  const [deleted, setDeleted] = useState<SessionMeta[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setError(null);
    try {
      const [nextArchived, nextDeleted] = await Promise.all([
        window.unix.sessionsView("archived"),
        window.unix.sessionsView("deleted"),
      ]);
      setArchived(nextArchived);
      setDeleted(nextDeleted);
      setSelectedId((current) => {
        const list = view === "archived" ? nextArchived : nextDeleted;
        return current && list.some((item) => item.id === current) ? current : list[0]?.id ?? null;
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "无法读取会话列表");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const list = view === "archived" ? archived : deleted;
  const selected = useMemo(() => list.find((item) => item.id === selectedId) ?? null, [list, selectedId]);

  async function restore() {
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      if (view === "archived") await window.unix.restoreArchivedSession(selected.id);
      else await window.unix.restoreDeletedSession(selected.id);
      await load();
      onChanged?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "恢复失败");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ConfigSplitView>
      <ConfigSidebar label="会话管理">
        <div className="session-config-sidebar-head">
          <div>
            <strong>会话</strong>
            <span>管理隐藏和删除的对话</span>
          </div>
          <ConfigTag>{list.length}</ConfigTag>
        </div>
        <ConfigSegment
          value={view}
          label="会话分类"
          options={[
            { value: "archived", label: "已归档" },
            { value: "deleted", label: "回收站" },
          ]}
          onChange={(next) => {
            setView(next);
            setSelectedId((next === "archived" ? archived : deleted)[0]?.id ?? null);
          }}
        />
        <ConfigSidebarList>
          {list.length === 0 ? (
            <ConfigEmptyState>{view === "archived" ? "还没有归档会话" : "回收站是空的"}</ConfigEmptyState>
          ) : list.map((session) => (
            <ConfigSidebarItem
              key={session.id}
              active={session.id === selectedId}
              onClick={() => setSelectedId(session.id)}
            >
              <span className="session-config-dot" aria-hidden="true" />
              <ConfigSidebarText>
                <strong>{session.title}</strong>
                <small>{view === "archived" ? formatDate(session.updatedAt) : remainingText(session.deletedAt)}</small>
              </ConfigSidebarText>
            </ConfigSidebarItem>
          ))}
        </ConfigSidebarList>
      </ConfigSidebar>

      <ConfigDetail>
        {selected ? (
          <ConfigDetailStack>
            <ConfigDetailHeader
              title={selected.title}
              subtitle={view === "archived" ? "这条会话已从主侧栏隐藏" : "删除的会话会在三天后自动清理"}
              aside={
                <ConfigButton variant="primary" disabled={busy} onClick={() => void restore()}>
                  {busy ? "正在恢复…" : "恢复会话"}
                </ConfigButton>
              }
            />
            <ConfigTagRow>
              <ConfigTag>{view === "archived" ? "已归档" : "回收站"}</ConfigTag>
              {selected.pinned && <ConfigTag>已置顶</ConfigTag>}
              <ConfigTag>{selected.agentId}</ConfigTag>
            </ConfigTagRow>
            <div className="session-config-facts">
              <div><span>所属工作区</span><strong>{selected.workspace || "未记录"}</strong></div>
              <div><span>{view === "archived" ? "更新时间" : "删除时间"}</span><strong>{formatDate(view === "archived" ? selected.updatedAt : selected.deletedAt)}</strong></div>
              {view === "deleted" && <div><span>保留期限</span><strong>{remainingText(selected.deletedAt)}</strong></div>}
            </div>
            {error && <p className="session-config-error" role="alert">{error}</p>}
          </ConfigDetailStack>
        ) : (
          <ConfigEmptyState>选择一条会话查看详情</ConfigEmptyState>
        )}
      </ConfigDetail>
    </ConfigSplitView>
  );
}
