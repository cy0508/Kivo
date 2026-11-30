/**
 * The General section, following PI-Web’s GeneralSettings.
 *
 * PI-Web shapes this section as groups with a heading, then rows of
 * "label on the left, control on the right". That shape is why it works: the eye
 * scans the left column for the thing it wants to change and finds the control in
 * a fixed place, instead of reading every row to find the one that matters.
 *
 * What is in it is ours: PI-Web puts chat width and font size here, this app keeps
 * those in Appearance where they belong next to the theme, and keeps the facts a
 * user actually asks about - where the data is, whether credentials are encrypted
 * - as rows rather than as a wall of text.
 */

import { ConfigSwitch } from "./SettingsUi";

export default function GeneralSettings({
  dataDir,
  encrypted,
  version,
  notifyOnComplete,
  onNotifyChange,
  onShowWelcome,
}: {
  dataDir: string;
  encrypted: boolean | null;
  version: string;
  notifyOnComplete: boolean;
  onNotifyChange: (enabled: boolean) => void;
  onShowWelcome: () => void;
}) {
  return (
    <div className="settings-general">
      <section className="settings-general-section">
        <h3 className="settings-general-heading">对话</h3>
        <p className="settings-general-description">
          Enter 发送消息，Shift+Enter 换行。输入法候选窗打开时，Enter 只确认候选，
          不会发送。
        </p>
        <div className="settings-chat-options">
          <div className="settings-chat-option">
            <span>长任务完成时通知</span>
            <ConfigSwitch
              checked={notifyOnComplete}
              label="长任务完成时发送系统通知"
              onChange={onNotifyChange}
            />
          </div>
        </div>
        <p className="settings-general-description">
          超过 15 秒的回复完成、且窗口不在前台时，弹出一条系统通知。窗口在前台时不打扰。
        </p>
      </section>

      <section className="settings-general-section">
        <h3 className="settings-general-heading">帮助</h3>
        <div className="settings-chat-options">
          <div className="settings-chat-option">
            <span>新手指引</span>
            <button type="button" className="quiet-button" onClick={onShowWelcome}>
              重新查看
            </button>
          </div>
        </div>
        <p className="settings-general-description">
          智能体分工、模型配置和工作区选择的说明。
        </p>
      </section>

      <section className="settings-general-section">
        <h3 className="settings-general-heading">本机</h3>
        <div className="settings-chat-options">
          <div className="settings-chat-option">
            <span>数据目录</span>
            <span className="settings-general-value mono" title={dataDir}>
              {dataDir || "读取中…"}
            </span>
          </div>
          <div className="settings-chat-option">
            <span>凭据加密</span>
            <span
              className={`settings-general-value${encrypted === false ? " is-warn" : ""}`}
            >
              {encrypted === null
                ? "检测中…"
                : encrypted
                  ? "已加密（系统密钥库）"
                  : "未加密（当前环境没有可用的系统密钥库）"}
            </span>
          </div>
          <div className="settings-chat-option">
            <span>版本</span>
            <span className="settings-general-value mono">{version || "—"}</span>
          </div>
        </div>
        <p className="settings-general-description">
          会话、凭据与设置都保存在这台机器上，不上传任何服务器。删掉数据目录即
          清除全部内容。
        </p>
      </section>
    </div>
  );
}
