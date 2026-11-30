# 交付说明

这是 Kivo 0.1.0 的完整源码。下面是接手时最省时间的那几件事。

## 环境

- Node.js 22.x（本项目在 22.22.2 上开发和测试）
- Windows 10 1809+ / 11（Electron 44 的下限）
- 首次安装依赖：`npm ci`（用 `package-lock.json` 锁定版本）

## 跑起来

```bash
npm ci
npm run dev      # 开发模式，热更新
npm run build    # 生产构建，产物在 out/
npm run typecheck
npx vitest run   # 当前 146 个测试文件，1103 项通过
```

打包 Windows 安装包需要 NSIS 工具链，`npm run dist:win` 依赖
`.eb-cache/nsis/makensis.exe`；这个目录没有随源码一起给（体积大且可重建），
获取方式见 `scripts/package/README.md`。

## 目录导览

| 目录 | 是什么 |
|---|---|
| `src/main` | 主进程：窗口、IPC、会话存储、模型调用 |
| `src/preload` | 预加载脚本，`window.unix` 的能力边界 |
| `src/renderer` | 界面（React + 手写 CSS，没有 UI 框架） |
| `src/core` | 与进程无关的业务逻辑：智能体定义、提示词、导出、迁移 |
| `server` | 网页版桥接（同一套界面跑在浏览器里） |
| `skills` | 技能包 |
| `tests` | 结构测试为主：断言"某个行为还在"，不是覆盖率测试 |

## 命名上的一件事（很重要）

产品叫 **Kivo**，但**内部标识仍叫 `unix`**，这是有意的，不是漏改：

- `window.unix`（渲染进程访问主进程的入口）
- `unix:` 前缀的 IPC 通道名
- npm 包名 `unix-desktop`

改这些不会让用户看到任何不同，只会引入 bug。用户可见的名字（窗口标题、
侧栏品牌、安装包、快捷方式）已经是 Kivo。

数据目录是 `%APPDATA%\Kivo`；更早版本遗留的数据目录会在首次启动时自动迁移一次。

## 这一版修掉的六个问题

| 现象 | 原因 | 改动 |
|---|---|---|
| 切到别的对话后，前一个对话看起来"停了"，回来只有自己的提问 | 生成在主进程继续跑，但渲染层把"当前不是这个会话"的增量全丢了；回来时从磁盘读，磁盘里只有提问 | 新增 `unix:turn-state`：打开会话时向主进程要这一轮的实时全文，补一条 assistant 消息，后续增量继续追加 |
| 侧栏点对话右边的「…」，弹出的菜单和下面的对话行互相叠字 | `.session-row` 是玻璃底（52% 透明），后面的行盖住了前面行里绝对定位的菜单 | 给"有菜单打开的行"抬 `z-index`（`:has(.session-action-menu)`） |
| 新对话一打字，输入法候选框和提示语重叠 | 中文组字期间组字串在 Chromium 合成层里，contenteditable 仍是空的，`:empty` 成立，提示语继续画 | 用 `compositionstart/end` + 有无内容统一报给 `data-typing`，CSS 关掉 `::before` |
| 拖拽、复制粘贴文件都进不来 | ① 从资源管理器复制文件再粘贴，Chromium 只给 `text/uri-list`，没有 `File` 对象，旧逻辑拿到 0 个文件就静默返回；② 拖到输入框外会把整个窗口导航到 `file://` | 新增 `unix:read-local-file` 按路径读取；窗口级拦掉 `dragover`/`drop`；主进程加 `will-navigate` 兜底；没识别到文件时给明确提示 |
| 扫描版 PDF 上传后 AI 说读不出内容 | 这类 PDF 没有文字层（`/Font` 数为 0），文本提取本来就只能是空字符串——不是解析失败 | 解析时打开 `extractAttachments`，文字为空就把页面图交给视觉模型；渠道没有视觉模型时明确提示"扫描版文件，需要视觉模型" |
| 视觉模型那一栏"留空则与主模型相同"，但留空就报没有视觉模型 | 代码把空值当成"没有视觉模型"，而表单写的是"等于主模型" | 新增 `visionModelOf()`：空值回退到主模型；三处调用统一；不支持识图的模型改为接口报错并翻译成人话 |

### 视觉模型留空的第二处缺陷（本次修复）

上一版只修了"要不要把图片交给模型"这道检查（`visionModelOf`），**漏了给
provider 声明能力那一步**。`chat.ts` 里注册模型时用的是原始的
`spec.visionModel`：

```ts
input: ["text", ...(spec.visionModel ? ["image"] : [])]
```

留空时它声明成 `["text"]`。pi-ai 不会因此报错——`transform-messages.js` 的
`downgradeUnsupportedImages` 会把每个图片块**静默替换**成一行文字：

```
(image omitted: model does not support images)
```

于是模型回一句"我看不到图片"，看起来像模型能力问题，实际是配置声明问题。

修法：新增 `src/core/visionDeclaration.ts`，`modelInputFor()` 恒返回
`["text","image"]`。不按模型名猜是否支持识图——猜错成"不支持"会悄悄吞掉图片，
猜错成"支持"则由接口报一个用户能据此行动的错。端点才是权威。

回归测试：`tests/vision-declaration.test.ts`（决策）、
`tests/vision-provider-input.test.ts`（拦截 `createProvider`，读实际注册的
`input` 数组）。把 `declaresImageInput` 改回旧逻辑，后者立即失败。

## 两个环境坑（踩过）

1. **命令行直接启动打包后的 exe 会闪退**（退出码 0）。要用资源管理器双击，
   或 `explorer.exe <路径>` 拉起。开发模式 `npm run dev` 不受影响。
2. **makensis 的 LZMA 字典不能超过 32**。32 位的 makensis 配 246MB 的
   Electron 启动器会顶到地址空间上限：有时报 `error creating mmap`，有时退出码
   0 却写出一个所有机器都拒装的安装包（双击弹 NSIS Error）。`installer.nsi`
   里已经设成 32，别调大。
