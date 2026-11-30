# 演示质量检查

这是 Kivo 内置的 PPTX 交付门控，参考 MIT 项目 `hugohe3/ppt-master`、`vedraut/slidesage` 和 `myunwang/ppt-report-skills` 的公开原则。

- 导出前验证 JSON、布局、页数、每页 action title、正文文本预算和来源字段。
- 导出后以工具返回结果确认 PPTX 和 storyboard 文件已生成；核对请求的页数与 storyboard 一致。
- 导出前检查标题层级、文本预算、数据单位和来源字段。当前没有 PPTX 渲染/截图检查工具，不得声称已完成像素级视觉检查或确认不存在实际溢出。
- 发现未核验数据、缺失素材或布局阻塞时标记 `UNVERIFIED` 或 `AUTHOR_INPUT_NEEDED`，不要声称已完成。
- 保留 storyboard JSON，便于用户定位页面问题和再次生成。
