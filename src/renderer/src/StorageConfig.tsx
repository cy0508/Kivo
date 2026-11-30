import { useState } from "react";
import {
  ConfigSplitView,
  ConfigSidebar,
  ConfigSidebarList,
  ConfigSidebarItem,
  ConfigSidebarText,
  ConfigDetail,
  ConfigDetailStack,
  ConfigDetailHeader,
  ConfigSectionTitle,
  ConfigEmptyState,
  ConfigFooter,
  ConfigButton,
} from "./SettingsUi";

/**
 * Storage, in the same list/detail shape as every other config section.
 *
 * PI-Web has no storage panel, so this one is shaped after its MCP and Plugins
 * panels: a list of entries on the left, the selected entry on the right, and the
 * actions that apply to the whole panel in a footer.
 *
 * The trash is Kivo's own feature - deletion moves files here instead of unlinking
 * them - so it keeps its own wording, but not its own layout. A settings dialog
 * where five sections are list/detail and the sixth is a growing column of rows
 * looks like two different applications.
 */

export type TrashEntry = { name: string; original: string; deletedAt: string };

/** Relative time. Exact timestamps are noise in a row. */
function formatWhen(iso: string): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "";
  const minutes = Math.floor((Date.now() - then) / 60_000);
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  return `${Math.floor(hours / 24)} 天前`;
}

export default function StorageConfig({
  trash,
  busy,
  onRestore,
  onPurge,
  error,
}: {
  trash: TrashEntry[];
  busy: boolean;
  onRestore: (name: string) => void;
  onPurge: () => void;
  /** Why the last action failed; a silent failure reads as a broken button. */
  error?: string | null;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const entry = trash.find((t) => t.name === selected) ?? trash[0];

  return (
    <div className="config-panel">
      <ConfigSplitView>
        <ConfigSidebar label="回收站文件">
          <ConfigSidebarList>
            {trash.map((t) => (
              <ConfigSidebarItem
                key={t.name}
                active={t.name === entry?.name}
                onClick={() => setSelected(t.name)}
              >
                <ConfigSidebarText className="is-grow" title={t.original}>
                  {t.original}
                </ConfigSidebarText>
              </ConfigSidebarItem>
            ))}
          </ConfigSidebarList>
        </ConfigSidebar>

        <ConfigDetail>
          {!entry ? (
            <ConfigEmptyState>
              回收站是空的。助手删除的文件会先移到这里，可以随时恢复。
            </ConfigEmptyState>
          ) : (
            <ConfigDetailStack>
              <ConfigDetailHeader
                title={entry.original}
                subtitle={`删除于 ${formatWhen(entry.deletedAt)}`}
              />

              <section>
                <ConfigSectionTitle>恢复</ConfigSectionTitle>
                <p className="config-note">
                  恢复到原路径。若同名文件已经存在，恢复会失败而不会覆盖它 —
                  静默覆盖一个更新的文件比让恢复失败更糟。
                </p>
                <ConfigButton
                  variant="primary"
                  disabled={busy}
                  onClick={() => onRestore(entry.name)}
                >
                  恢复到原位置
                </ConfigButton>
              </section>

              <section>
                <ConfigSectionTitle>位置</ConfigSectionTitle>
                <p className="config-note mono">{entry.original}</p>
                <p className="config-note mono">{entry.name}</p>
              </section>
            </ConfigDetailStack>
          )}
        </ConfigDetail>
      </ConfigSplitView>

      {/*
       * The count is stated, not implied by the list: a user about to clear the
       * trash should know how much is in it before clicking, not count rows.
       */}
      {error && (
        <p className="config-alert" role="alert">
          {error}
        </p>
      )}

      <ConfigFooter
        status={
          <span className="config-footer-note">
            {trash.length === 0 ? "回收站是空的" : `${trash.length} 个文件`}
            {" · 超过 200 项后自动清理最早的"}
          </span>
        }
      >
        <ConfigButton
          variant="danger"
          disabled={busy || trash.length === 0}
          onClick={onPurge}
        >
          清空回收站
        </ConfigButton>
      </ConfigFooter>
    </div>
  );
}