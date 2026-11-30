# 参与贡献

## 加一个新助手

不需要改代码。在 `skills/` 下建两个东西：

1. `skills/my-skill/SKILL.md` —— 提示词
2. 在 `src/core/agents.ts` 的 `AGENTS` 数组里加一项，声明工具、根目录、skill 列表、模型槽位

工具清单就是权限清单：**没写进 `tools` 的工具，模型看不见**。

## 加一个新工具

1. 在 `src/core/tools.ts` 实现函数，第一个动作必须是 `resolveWithinRoots`
2. 在 `src/core/agentTools.ts` 里包成 `AgentTool`，参数用 JSON Schema 字面量
3. 在对应助手的 `tools` 数组里声明

## 提交前

```bash
npm test          # 必须全绿
npm run typecheck
npm run build
```

## 测试约定

核心逻辑必须有测试，尤其是：

- 任何路径处理（越界、`..`、符号链接）
- 任何工具的边界行为
- 任何解析或生成（ICS、提示词拼接）

测试写行为，不写实现细节。断言"越界被拒绝"，不断言"调用了哪个函数"。
