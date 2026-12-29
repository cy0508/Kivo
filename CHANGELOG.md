# 更新日志

本项目的所有重要变更都会记录在此文件。

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [未发布]

### 新增

- PPTX 导出支持通过 storyboard 的 `image` 嵌入工作区或当前会话中的 PNG、JPEG 配图。按版式等比缩放，图片缺失、越界、尺寸过大或格式不符时提示页码并停止导出（#11）。

### 计划中

- 安装包代码签名与 SHA256 校验文件
- 基于真实 tokenizer 的上下文占用统计

## [0.1.0] - 2026-10-30

首个公开版本：Windows x64 桌面工作台，八个内置智能体，本地优先的会话与凭据存储。

### 新增

- 八个专用智能体：自然润色、科研绘图、资料整理、日程编排、灵感发散、贴心闲聊、论文写作、演示文稿。
- 智能体级别的工具白名单：未在 `tools` 中声明的工具不会注册给模型。
- 工作区路径边界校验：拒绝 `..` 逃逸、越界绝对路径与目录链接逃逸。
- 流式对话与 `unix:turn-state` 会话实时全文回填。
- 导出器：DOCX、Markdown、TXT、HTML、CSV、JSON、TeX、XML、PPTX、ICS、图片。
- 长对话上下文压缩。
- 模型渠道管理：Base URL、密钥、文本 / 视觉 / 图片模型槽位，支持模型探测与回退。
- 凭据通过系统安全存储加密保存在本机，不随安装包分发任何密钥。

### 修复

- 切换到其他会话后返回，正在生成的回复只剩提问：新增 `unix:turn-state`，打开会话时向主进程索取本轮实时全文。
- 侧栏会话操作菜单与下方会话行叠字：为打开菜单的行提升 `z-index`。
- 中文输入法组字期间，候选框与输入框提示语重叠：用 `compositionstart/end` 与内容状态驱动 `data-typing`。
- 从资源管理器复制文件后粘贴无反应、拖拽到窗口外触发 `file://` 导航：新增 `unix:read-local-file` 按路径读取，并在窗口级与主进程侧拦截导航。
- 扫描版 PDF 被误判为解析失败：文字层为空时把页面图交给视觉模型，未配置视觉模型时给出明确提示。
- 视觉模型留空却提示「没有视觉模型」：新增 `visionModelOf()` 回退到主模型。
- 视觉模型留空时未向 provider 声明图片输入，图片被静默替换为占位文本：新增 `src/core/visionDeclaration.ts`，`modelInputFor()` 恒返回 `["text","image"]`。

### 已知限制

完整清单见 [docs/KNOWN_LIMITS.md](docs/KNOWN_LIMITS.md)。

[未发布]: https://github.com/cy0508/Kivo/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/cy0508/Kivo/releases/tag/v0.1.0
