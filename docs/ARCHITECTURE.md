# 架构

## 三层结构

```
┌──────────────────────────────────────────────┐
│ 渲染层 (React 19)                             │
│  侧栏：助手列表 / 工作区 / 最近会话             │
│  主区：对话流 + 输入框                        │
│  只通过 window.unix 调用，不碰文件系统          │
├──────────────────────────────────────────────┤
│ preload (contextBridge)                       │
│  显式白名单的方法表，无 nodeIntegration         │
├──────────────────────────────────────────────┤
│ 主进程 (Node)                                  │
│  ipc.ts     ── 每个 handle 是对 core 的薄封装   │
│  chat.ts    ── 动态 import pi（ESM-only）      │
│  core/      ── 纯逻辑，全部有单测              │
└──────────────────────────────────────────────┘
```

## core/ 各模块

| 模块 | 职责 | 为什么单独成文件 |
|---|---|---|
| `agents.ts` | 八个助手的声明 | 助手即配置，改它不改代码 |
| `capability.ts` | 工具可见性判定 | 权限逻辑要能单独测 |
| `paths.ts` | 工作区边界 | 安全边界必须可穷举测试 |
| `tools.ts` | 工作区文件与导出工具实现 | 每个工具都经过输入与路径边界校验 |
| `agentTools.ts` | 工具 → AgentTool 桥接 | 隔离 pi 的类型依赖 |
| `prompt.ts` | 系统提示词组装 | 拼接顺序是行为，需要测试 |
| `skillLoader.ts` | skill 读取与路径解析 | 开发态与打包态路径不同 |
| `models.ts` | 模型槽位、回退、凭据 | 无网络也要能算清"该用哪个" |
| `session.ts` | JSONL 会话存储 | 追加写，单行损坏不影响历史 |
| `ics.ts` | iCalendar 生成 | 纯函数，输出可逐字节断言 |

## 为什么主进程用动态 import

`pi-ai` 与 `pi-agent-core` 是 ESM-only，而 Electron 主进程产物是 CJS。静态 import 会在启动时报
`ERR_PACKAGE_PATH_NOT_EXPORTED`。`src/main/chat.ts` 因此在调用时才 `await import(...)`，
顺带把约 2MB 的 provider 代码延迟到首次发送消息时才加载。

## 为什么不用 pi-coding-agent

`pi-coding-agent` 依赖 `pi-tui`，后者带 win32/darwin/linux 的 `.node` 原生模块。这些模块是为终端
差分渲染和剪贴板准备的，对桌面 GUI 无用，但会让 Electron 打包必须 `electron-rebuild`，且 ABI 不匹配
时启动即崩。只取 `pi-agent-core` + `pi-ai`，工具层自研，依赖树干净。

## 数据流：一次发送

```
用户按 Enter
  → App.tsx 建会话（若尚无）
  → window.unix.send({sessionId, agentId, prompt, workspace})
  → ipc.ts: 写用户消息 → runOfflineTurn / runAgentTurn
  → 每产生一个 chunk: sender.send('unix:delta:<id>', chunk)
  → 渲染层 onDelta 追加到最后一条 assistant 消息
  → 结束时写 assistant 消息，刷新会话列表
```

## 安全边界

| 边界 | 位置 | 拦截什么 |
|---|---|---|
| 工作区 | `paths.ts` | `..` 逃逸、兄弟目录、越界绝对路径 |
| 助手根目录 | `agents.ts` + `tools.ts` | 助手只能在自己声明的子目录写 |
| 工具可见性 | `capability.ts` | 未声明的工具不进模型上下文 |
| 解释器白名单 | `tools.ts` | 只跑 `.py` / `.js`，不执行任意 shell |
| 渲染隔离 | preload | 渲染层无 Node 访问权 |
