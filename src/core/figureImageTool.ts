import path from "node:path";
import type { Channel } from "./models";
import type { GeneratedArtifact } from "./sessionTypes";
import { generateImage } from "./imageGeneration";
import type { ToolResult } from "./tools";
import { getWorkspaceFileInfo, MAX_WORKSPACE_DOWNLOAD_BYTES } from "./workspaceFiles";

/**
 * Build the image-generation capability exposed to agents that declare
 * `generate_image`.
 *
 * The main process supplies the resolved channel and its already-unlocked image
 * credential; the tool never returns either value to the renderer or model.
 *
 * Two destinations are supported. Workspace agents save under
 * `generated-images/` so the file sits beside the user's data; chat-only agents
 * (no workspace) save into the app artifact directory so the reply still has a
 * real, downloadable image instead of a data URL.
 */
export function createFigureImageGenerator(input: {
  channel: Channel | null;
  workspace?: string;
  /** App-owned directory used when `workspace` is absent. */
  outputDir?: string;
  apiKey?: string;
  generate?: typeof generateImage;
}): (prompt: string) => Promise<ToolResult> {
  return async (prompt) => {
    const { channel } = input;
    if (!channel?.image?.enabled || !channel.image.model) {
      return { ok: false, error: "当前模型渠道尚未启用图片生成，请在模型设置中开启并填写生图模型" };
    }
    if (!input.apiKey) {
      return { ok: false, error: "图片 API Key 未配置，请在模型设置中保存图片密钥" };
    }

    const workspace = input.workspace?.trim() ? input.workspace : undefined;
    if (!workspace && !input.outputDir) {
      return { ok: false, error: "当前运行环境没有可写入的图片目录" };
    }

    try {
      const generated = await (input.generate ?? generateImage)({
        channel,
        prompt,
        workspace: workspace ?? "",
        outputDir: workspace ? undefined : input.outputDir,
        apiKey: input.apiKey,
      });

      let artifact: GeneratedArtifact;
      if (workspace) {
        const info = getWorkspaceFileInfo(workspace, generated.path);
        if (info.size > MAX_WORKSPACE_DOWNLOAD_BYTES) {
          return { ok: false, error: "生成图片超过 24 MB 聊天下载限制，请从工作区打开。" };
        }
        if (info.mediaType !== generated.mediaType) {
          return { ok: false, error: "生成图片格式与文件扩展名不一致，无法附加下载卡片。" };
        }
        artifact = {
          ...info,
          path: generated.path,
          source: "workspace",
          workspace: path.resolve(workspace),
        };
      } else {
        const info = getWorkspaceFileInfo(input.outputDir!, generated.path);
        if (info.size > MAX_WORKSPACE_DOWNLOAD_BYTES) {
          return { ok: false, error: "生成图片超过 24 MB 聊天下载限制。" };
        }
        artifact = { ...info, path: generated.path };
      }

      return {
        ok: true,
        content: `已生成图片「${artifact.name}」，保存到 ${artifact.path}，已附加下载卡片。`,
        artifact,
      };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  };
}
