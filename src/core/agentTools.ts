import type { AgentTool, AgentToolResult } from "@earendil-works/pi-agent-core";
import type { AgentDef } from "./agents";
import { visibleTools } from "./capability";
import type { ToolContext } from "./tools";
import type { GeneratedArtifact } from "./sessionTypes";
import * as impl from "./tools";

/**
 * Bridge from the tool implementations to pi's AgentTool contract.
 *
 * Only tools the agent declares are constructed at all. That is the whole
 * permission story: the model cannot call what was never registered, so there
 * is no rejection path to forget to write.
 *
 * Parameters are plain JSON Schema objects. TypeBox's `Type.*` helpers produce
 * exactly this shape, so using literals keeps the main process free of a
 * runtime dependency on the ESM-only pi-ai package.
 */

type JsonSchema = Record<string, unknown>;

function text(
  content: string,
  isError = false,
  artifact?: GeneratedArtifact,
): AgentToolResult<{ artifact?: GeneratedArtifact }> {
  return {
    content: [{ type: "text", text: content }],
    details: artifact ? { artifact } : {},
    isError,
  };
}

function wrap(
  name: string,
  label: string,
  description: string,
  parameters: JsonSchema,
  run: (args: Record<string, unknown>) => Promise<impl.ToolResult>,
): AgentTool<any> {
  const required = Array.isArray(parameters.required) ? (parameters.required as string[]) : [];

  return {
    name,
    label,
    description,
    parameters: parameters as any,
    execute: async (_id: string, params: unknown) => {
      const args = (params ?? {}) as Record<string, unknown>;

      // Validate required arguments here rather than letting String(undefined)
      // turn a missing path into the literal filename "undefined". The model
      // gets a precise error and can retry, instead of silently writing a junk
      // file that the user then has to find and delete.
      const missing = required.filter((key) => {
        const value = args[key];
        return value === undefined || value === null || value === "";
      });
      if (missing.length > 0) {
        return text(`缺少必需参数：${missing.join(", ")}`, true);
      }

      const result = await run(args);
      return result.ok ? text(result.content, false, result.artifact) : text(result.error, true);
    },
  };
}

const str = (description: string) => ({ type: "string", description });

export function buildTools(agent: AgentDef, ctx: ToolContext): AgentTool<any>[] {
  const tools: AgentTool<any>[] = [];

  // Single source of truth: whatever `visibleTools` reports is exactly what gets
  // registered. Reading `agent.tools` directly here would silently ignore `deny`
  // and register a tool the policy says is unavailable.
  const allowed = new Set(visibleTools(agent));
  const has = (n: string) => allowed.has(n);

  if (has("read")) {
    tools.push(
      wrap("read", "读取文件", "读取工作区内的文本文件", {
        type: "object",
        properties: { path: str("相对工作区的路径") },
        required: ["path"],
      }, (a) => impl.readFile(ctx, String(a.path))),
    );
  }

  if (has("write")) {
    tools.push(
      wrap("write", "写入文件", "写入或覆盖工作区内的文件", {
        type: "object",
        properties: { path: str("相对工作区的路径"), content: str("完整文件内容") },
        required: ["path", "content"],
      }, (a) => impl.writeFile(ctx, String(a.path), String(a.content))),
    );
  }

  if (has("attach_file")) {
    tools.push(
      wrap("attach_file", "附加文件", "将工作区中的一个现有文件作为本轮回复的下载附件", {
        type: "object",
        properties: { path: str("工作区内的相对文件路径") },
        required: ["path"],
        additionalProperties: false,
      }, (a) => Promise.resolve(impl.attachWorkspaceFile(ctx, String(a.path)))),
    );
  }

  if (has("export_file")) {
    tools.push(
      wrap("export_file", "导出文件", "生成可下载的真实文件。支持 docx（内容使用 Markdown）、md、txt、html、csv、json、tex、xml。DOCX 会生成有效的 Word 文档，不要把纯文本伪装成 docx。", {
        type: "object",
        properties: {
          filename: str("不带扩展名的文件名"),
          format: {
            type: "string",
            enum: ["docx", "md", "txt", "html", "csv", "json", "tex", "xml"],
            description: "导出格式",
          },
          content: str("完整文件内容；docx 使用 Markdown，json 必须是有效 JSON"),
        },
        required: ["filename", "format", "content"],
        additionalProperties: false,
      }, (a) => impl.exportArtifact(ctx, String(a.filename), String(a.format), String(a.content))),
    );
  }

  if (has("export_presentation")) {
    const exportCtx = has("read") ? ctx : { ...ctx, workspace: "", getArtifacts: undefined };
    tools.push(
      wrap("export_presentation", "导出演示文稿", "根据声明式 JSON 生成可编辑的 16:9 原生 PPTX，并保留 storyboard JSON 供复查。导出前会校验布局、标题、文本预算和数据字段。", {
        type: "object",
        properties: {
          filename: str("不带扩展名的文件名"),
          spec: str("PresentationSpec JSON 字符串。每页可选 image 为工作区相对路径，或 { artifactId: 当前会话图片产物的 path }，支持 PNG、JPEG。"),
        },
        required: ["filename", "spec"],
        additionalProperties: false,
      }, (a) => impl.exportPresentation(exportCtx, String(a.filename), String(a.spec))),
    );
  }

  if (has("save_schedule")) {
    tools.push(
      wrap("save_schedule", "保存时间线", "保存用户可勾选的日程时间线", {
        type: "object",
        properties: {
          title: str("计划标题"),
          summary: str("简短计划说明"),
          sources: { type: "array", description: "引用的资料文件名列表", items: str("引用的资料文件名") },
          steps: {
            type: "array",
            description: "按时间排序的节点列表",
            minItems: 1,
            maxItems: 40,
            items: {
              type: "object",
              properties: {
                id: str("稳定的短 id，如 confirm-materials"),
                title: str("节点标题"),
                description: str("执行说明"),
                dueAt: { type: ["string", "null"], description: "明确的日期或时间；未知时为 null" },
                source: { type: ["string", "null"], description: "来源文件或资料段落" },
              },
              required: ["id", "title", "description", "dueAt", "source"],
              additionalProperties: false,
            },
          },
        },
        required: ["title", "steps"],
        additionalProperties: false,
      }, async (args) => {
        try {
          if (!ctx.saveSchedule) return { ok: false, error: "当前运行环境无法保存时间线" };
          const plan = await ctx.saveSchedule({
            title: args.title,
            summary: args.summary,
            sources: args.sources,
            steps: args.steps,
          });
          return { ok: true, content: `已保存「${plan.title}」时间线，共 ${plan.steps.length} 个节点。` };
        } catch (error) {
          return { ok: false, error: `保存时间线失败：${error instanceof Error ? error.message : String(error)}` };
        }
      }),
    );
  }

  if (has("edit")) {
    tools.push(
      wrap("edit", "编辑文件", "把文件中的一段文本替换为另一段", {
        type: "object",
        properties: {
          path: str("相对工作区的路径"),
          oldText: str("要被替换的原文"),
          newText: str("替换后的文本"),
        },
        required: ["path", "oldText", "newText"],
      }, (a) => impl.editFile(ctx, String(a.path), String(a.oldText), String(a.newText))),
    );
  }

  if (has("delete")) {
    tools.push(
      wrap("delete", "删除", "删除工作区内的文件或目录", {
        type: "object",
        properties: { path: str("相对工作区的路径") },
        required: ["path"],
      }, (a) => impl.deleteFile(ctx, String(a.path))),
    );
  }

  if (has("ls")) {
    tools.push(
      wrap("ls", "列出目录", "列出工作区目录内容", {
        type: "object",
        properties: { path: str("默认当前目录") },
      }, (a) => impl.listDir(ctx, a.path ? String(a.path) : ".")),
    );
  }

  if (has("find")) {
    tools.push(
      wrap("find", "查找文件", "按文件名子串递归查找", {
        type: "object",
        properties: { pattern: str("文件名片段"), path: str("默认当前目录") },
        required: ["pattern"],
      }, (a) => impl.findFiles(ctx, String(a.pattern), a.path ? String(a.path) : ".")),
    );
  }

  if (has("grep")) {
    tools.push(
      wrap("grep", "内容检索", "按正则搜索文本文件内容", {
        type: "object",
        properties: { pattern: str("正则表达式"), path: str("默认当前目录") },
        required: ["pattern"],
      }, (a) => impl.grepFiles(ctx, String(a.pattern), a.path ? String(a.path) : ".")),
    );
  }

  if (has("bash:python")) {
    tools.push(
      wrap("run_script", "运行脚本", "运行工作区内的 .py 或 .js 脚本", {
        type: "object",
        properties: { path: str("脚本路径") },
        required: ["path"],
      }, (a) => impl.runScript(ctx, String(a.path))),
    );
  }

  if (has("generate_image")) {
    tools.push(
      wrap(
        "generate_image",
        "生成图片",
        "调用当前模型渠道已配置的图片生成接口，生成真实图片并保存为可下载文件。用户要插画、配图或视觉示意图时使用；不要用 Python、SVG 或代码画图代替。",
        {
          type: "object",
          properties: { prompt: str("图片内容、风格、构图和尺寸要求") },
          required: ["prompt"],
          additionalProperties: false,
        },
        async (args) => {
          if (!ctx.generateImage) {
            return { ok: false, error: "当前运行环境未配置图片生成通道，请先在模型设置中启用图片生成" };
          }
          return ctx.generateImage(String(args.prompt));
        },
      ),
    );
  }

  return tools;
}
