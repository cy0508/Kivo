# Kivo

**简体中文** | [English](README.en.md)

**面向高校学生的本地 AI 工作台** —— 把模型对话、文件处理、科研绘图、日程编排、论文写作和演示文稿制作放进同一个 Windows 桌面应用。

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11%20x64-0078D6.svg)](#安装)
[![Electron](https://img.shields.io/badge/Electron-44-47848F.svg)](https://www.electronjs.org/)
[![Tests](https://img.shields.io/badge/tests-1103%20passed-brightgreen.svg)](docs/KNOWN_LIMITS.md)
[![Node](https://img.shields.io/badge/node-%3E%3D22.19.0-339933.svg)](package.json)

学生在写作、科研绘图、资料整理和进度管理之间反复切换工具，同一份材料要在窗口之间搬运，AI 的回答也很难直接变成可用文件。Kivo 把这些环节收进一个本地工作区：读资料、跑脚本、导出成果都在原地完成，会话与凭据保存在本机，只有调用云端模型时才发送必要内容。

> Kivo 不附带任何模型或 API Key。你需要配置自己的模型渠道（OpenAI 兼容接口）才能开始对话。

## 功能

### 八个内置智能体

| 智能体 | 主要工作 | 典型产出 |
|---|---|---|
| 自然润色 | 保留事实、数据和结论强度，按指定语气改写中文 | 正文、DOCX、Markdown |
| 科研绘图 | 区分真实图片生成与数据图表绘制；图表使用 Python + Matplotlib | PNG、PDF、图片文件 |
| 资料整理 | 读取目录与内容，提出整理方案，按明确授权执行文本文件操作 | 整理清单、工作区文件 |
| 日程编排 | 从通知、课程和任务资料中提取时间节点，保存为可勾选时间线 | 时间线、ICS 日历文件 |
| 灵感发散 | 通过逐步提问、假设和反例帮助推进想法 | 灵感卡片、文本 |
| 贴心闲聊 | 先倾听和确认感受，必要时提供低压力建议 | 对话文本 |
| 论文写作 | 依据可核验资料组织提纲、文献证据和论文段落 | 论文草稿、DOCX/TeX/Markdown |
| 演示文稿 | 先确定 brief 与 storyboard，再导出可编辑的原生 PPTX | PPTX、storyboard JSON |

### 工作区能力

- **多智能体配置**：每个智能体有独立的提示词、技能包和工具白名单，未声明的工具不会注册给模型。
- **流式对话**：切换会话后回到原对话，仍能看到主进程正在生成的实时全文。
- **文件进出**：拖拽、粘贴（含资源管理器复制）、按路径读取，统一走工作区边界校验。
- **成果导出**：DOCX、Markdown、TXT、HTML、CSV、JSON、TeX、XML、PPTX、ICS、图片。
- **上下文压缩**：长对话自动压缩，保留结论与未完成事项。
- **模型渠道管理**：自定义 Base URL / Key / 文本模型 / 视觉模型 / 图片模型，支持模型探测。
- **本地优先**：会话、设置、加密凭据全部存放在本机，无账号体系、无默认云同步。

## 安装

### 方式一：安装包（推荐）

到 [Releases](https://github.com/cy0508/Kivo/releases) 下载：

| 文件 | 说明 |
|---|---|
| `Kivo-0.1.0-setup.exe` | Windows x64 安装包，安装后生成开始菜单与桌面快捷方式 |
| `Kivo-0.1.0-win64.zip` | 免安装便携包，解压后双击 `Kivo.exe` 即可运行 |

安装包未做代码签名，Windows 可能提示"未知发布者"，选择"更多信息 → 仍要运行"。

### 方式二：从源码运行

环境要求：Node.js `>= 22.19.0`，Windows 10 1809+ 或 Windows 11。

```bash
git clone https://github.com/cy0508/Kivo.git
cd Kivo
npm ci
npm run dev        # Electron 开发模式
```

## 快速开始

1. 启动后进入 **模型配置**，新增一个渠道，填写自己的 API Base URL、API Key 和文本模型。
2. 需要科研绘图或图片理解时，再补填视觉模型与图片模型（留空则回退到主模型）。
3. 回到主界面选择智能体，输入问题，或粘贴、拖入资料文件。
4. 回复完成后，在产物卡片中下载 DOCX、Markdown、图片、PPTX 或 ICS；日程编排可在时间线中勾选节点并提交反馈。

更完整的体验路径见 [评审运行说明](docs/REVIEW-GUIDE.md)，界面与配置说明见 [用户指南](docs/USER-GUIDE.md)。

## 构建

```bash
npm ci
npm run typecheck   # TypeScript 检查（主进程 + 渲染进程）
npm test            # 完整回归测试，146 个测试文件
npm run build       # 生产构建，产物在 out/
npm run dist:win    # Windows x64 NSIS 安装包
```

打包前会执行磁盘空间预检。NSIS 缓存位于 `.eb-cache/nsis/`，不随源码提供，可按 `scripts/package/README.md` 的说明重建。

当前基线：TypeScript 类型检查通过，146 个测试文件、1103 项断言通过、3 项需要真实模型配置的测试跳过。

## 项目结构

```
src/main/       Electron 主进程：窗口、IPC、会话存储、模型调用
src/preload/    window.unix 预加载桥接，显式白名单，无 nodeIntegration
src/renderer/   React 19 界面与交互（手写 CSS，无 UI 框架）
src/core/       与进程无关的业务逻辑：智能体、提示词、工具、导出、迁移
skills/         随应用分发的技能提示词
server/         网页预览桥接
tests/          单元、集成与界面逻辑回归测试
docs/           架构、技能、用户指南、已知边界、交付说明
lab/            界面组件实验室
scripts/        构建、打包、诊断与截图脚本
```

## 设计边界与安全

- 每个智能体只被授予该任务需要的工具；工具清单即权限清单。
- 工作区读写经过路径边界校验，拒绝 `..` 逃逸、越界绝对路径和目录链接逃逸。
- 脚本工具只允许运行工作区内的 `.py`、`.js`、`.mjs`，不执行任意 shell 命令。
- 图片附件交给当前渠道的视觉模型；图片生成使用配置的图片模型，不用代码替代真实图片生成。
- API Key 由桌面端通过系统安全存储处理，不写入仓库、不上传到开发者服务器。

架构细节见 [ARCHITECTURE.md](docs/ARCHITECTURE.md)，能力边界与未验证项见 [KNOWN_LIMITS.md](docs/KNOWN_LIMITS.md)。

## 文档

| 文档 | 内容 |
|---|---|
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | 三层结构、core 模块划分、数据流 |
| [SKILLS.md](docs/SKILLS.md) | 技能包格式与编写方式 |
| [USER-GUIDE.md](docs/USER-GUIDE.md) | 界面、配置与常见操作 |
| [REVIEW-GUIDE.md](docs/REVIEW-GUIDE.md) | 评审体验路径与常见问题 |
| [FAQ.md](docs/FAQ.md) | 常见问题与排查顺序 |
| [KNOWN_LIMITS.md](docs/KNOWN_LIMITS.md) | 已知边界、验证范围、未覆盖能力 |
| [DELIVERY-NOTES.md](docs/DELIVERY-NOTES.md) | 源码接手说明与本版修复记录 |
| [OPEN_SOURCE_INVENTORY.md](docs/OPEN_SOURCE_INVENTORY.md) | 开源及第三方资源使用清单 |
| [THIRD_PARTY_NOTICES.md](docs/THIRD_PARTY_NOTICES.md) | 第三方许可证汇总 |

## 参与贡献

欢迎提交 Issue 与 Pull Request。开始之前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)；安全问题请按 [SECURITY.md](SECURITY.md) 私下报告，不要开公开 Issue。

## 许可证

项目代码采用 [MIT 许可证](LICENSE)。第三方依赖及其许可证见 [NOTICE.md](NOTICE.md) 与 [完整依赖许可证附录](docs/THIRD_PARTY_NOTICES.md)。
