# 第三方资源清单

本清单对应赛题要求的《开源及第三方资源使用清单》。"自主实现"一列说明该资源在 Kivo 中的作用边界。

## 运行时依赖

| 资源 | 版本 | 许可证 | 用途 | 自主实现边界 |
|---|---|---|---|---|
| @earendil-works/pi-agent-core | 1.3.0 | MIT | agent loop、工具调用协议、流式事件 | 工具层全部自研（见 `src/core/tools.ts`），仅复用循环与协议 |
| @earendil-works/pi-ai | 1.3.0 | MIT | 多厂商模型传输适配 | 仅作为传输层，模型配置、权限与工作流自研 |
| @skyastrall/mentions-react | 0.5.0 | MIT | 输入框提及交互 | 在产品 UI 中集成 |
| docx | 9.14.0 | MIT | DOCX 文档生成 | 使用库 API 生成产品文档 |
| image-size | 2.0.4 | MIT | 读取 PNG 和 JPEG 尺寸 | PPTX 图片来源校验、像素预算与版面适配自研 |
| officeparser | 8.2.0 | MIT | 常见 Office/PDF 文档内容提取 | 附件选择、边界、提示和后续流程自研 |
| pptxgenjs | 4.0.1 | MIT | PPTX 文件生成 | 演示文稿工作流和内容组织自研 |
| react / react-dom | 19.3.1 | MIT | 界面渲染 | 界面组件全部自研 |
| react-markdown | 10.1.0 | MIT | Markdown 渲染 | 对话呈现和产品样式自研 |

## 开发依赖

| 资源 | 版本 | 许可证 |
|---|---|---|
| @types/node / @types/react / @types/react-dom | 26.6.5 / 19.3.0 / 19.3.0 | MIT |
| @vitejs/plugin-react | 6.1.2 | MIT |
| autoprefixer | 10.6.1 | MIT |
| class-variance-authority | 0.7.1 | Apache-2.0 |
| clsx | 2.1.1 | MIT |
| electron | 44.9.1 | MIT |
| electron-vite | 6.0.0 | MIT |
| electron-builder | 26.15.3 | MIT |
| lucide-react | 1.61.0 | ISC |
| postcss | 8.5.31 | MIT |
| tailwind-merge | 3.7.0 | MIT |
| tailwindcss | 3.4.19 | MIT |
| typescript | 7.0.2 | Apache-2.0 |
| vite | 8.3.4 | MIT |
| vitest | 5.0.5 | MIT |

## 资产

| 资源 | 来源 | 许可证 |
|---|---|---|
| 应用图标 `build/icon.png` | 团队自绘 | 随本项目 MIT |

## 上游致谢

Kivo 的 agent 内核基于 [pi](https://github.com/earendil-works/pi)（MIT）。界面信息架构参考 [pi-web](https://github.com/agegr/pi-web)（MIT）的组织方式，命令面板交互参考 21st.dev 的公开示例，代码均为独立实现。

渠道与对话交互形态、上下文用量指示与对话压缩的功能设计参考 [cc-haha](https://github.com/NanmiCoder/cc-haha)。该项目采用 cc-haha Community Source License 1.0（自定义源码可见许可，非 OSI 开源许可），允许非商业使用、研究与修改，对再分发设有条件并要求署名。本作品未复制其代码，未将其作为依赖分发，压缩阈值按窗口比例另行计算，不构成对其代码的分发。

日程规划技能的高层思路参考 [Mishu-skill](https://github.com/T0nyN1/Mishu-skill)（MIT），未包含其脚本、hooks、面板或工作流文件。

论文与演示 skills 的工作流原则参考以下 MIT 项目；Kivo 仅以自有中文规则重述，不包含其仓库代码：

- [cLin-c/paper-skill](https://github.com/cLin-c/paper-skill)
- [Marazii/research-co-pilot](https://github.com/Marazii/research-co-pilot)
- [BESSER-PEARL/research-agent-skills](https://github.com/BESSER-PEARL/research-agent-skills)
- [SlideSpeak/slide-design-skill](https://github.com/SlideSpeak/slide-design-skill)
- [vedraut/slidesage](https://github.com/vedraut/slidesage)
- [myunwang/ppt-report-skills](https://github.com/myunwang/ppt-report-skills)
- [hugohe3/ppt-master](https://github.com/hugohe3/ppt-master)

新增的原生 PPTX 导出使用 [PptxGenJS](https://github.com/gitbrent/PptxGenJS)（MIT）。

## 合规声明

- 所有第三方依赖均通过 `package-lock.json` 锁定精确版本。
- 本清单列出直接依赖及主要参考资源；传递依赖版本和许可证元数据以 `package-lock.json` 为准。
- 未使用任何无许可证（all rights reserved）的代码。
- 未包含任何 API Key、账号凭据或他人数据。
- 模型调用产生的数据仅在你配置的端点与你的机器之间传输。
