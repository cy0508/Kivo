import path from "node:path";
import { imageSize } from "image-size";
import { normalizeForCompare, resolveWithinRoots } from "./paths";
import type { PresentationSpec } from "./presentation";
import type { GeneratedArtifact } from "./sessionTypes";
import { readWorkspaceFile } from "./workspaceFiles";

export type SlideImage = { data: string; width: number; height: number };
export type ImageSources = {
  workspace?: string;
  artifacts?: readonly GeneratedArtifact[];
};

function readImage(root: string, name: string) {
  const relative = name.replace(/\\/g, "/");
  if (/[:\x00-\x1f]/.test(relative) || relative.split("/").some(part => !part || part === ".." || part === ".")) {
    throw new Error("请使用工作区相对路径，不接受绝对路径、网址或 ..");
  }
  if (!/\.(png|jpe?g)$/i.test(relative)) throw new Error("仅支持 PNG 或 JPEG 图片");
  const resolved = resolveWithinRoots(relative, [root]);
  if (!resolved.ok) throw new Error("图片路径超出了工作区范围");
  // Use the same bounded, non-symlink read as the workspace preview. Pass the
  // inspected bytes to PptxGenJS so it never reopens a path or fetches a URL.
  const file = readWorkspaceFile(root, relative, "preview");
  const bytes = Buffer.from(file.dataUrl.slice(file.dataUrl.indexOf(",") + 1), "base64");
  const png = file.mediaType === "image/png";
  if (png ? !bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))
          : bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    throw new Error("图片格式与扩展名不符");
  }

  let size;
  try {
    size = imageSize(bytes);
  } catch {
    throw new Error("图片格式无效或文件已损坏");
  }
  if (!size.width || !size.height || size.width * size.height > 16_000_000) {
    throw new Error("图片尺寸无效或超过 1600 万像素");
  }
  return { data: file.dataUrl, width: size.width, height: size.height, bytes: file.size };
}

// Artifact paths are relative, so the same string can appear in two workspaces
// or in both the workspace and the application download directory.
function artifactRoot(name: string, workspace: string, artifactDir: string, artifacts: readonly GeneratedArtifact[]) {
  const matches = artifacts.filter(a => a.path === name && a.mediaType.startsWith("image/"));
  const local = matches.some(a => a.source === "workspace" && a.workspace &&
    normalizeForCompare(path.resolve(a.workspace)) === normalizeForCompare(path.resolve(workspace)));
  const app = matches.some(a => !a.source);
  if (local && app) throw new Error("存在同名图片产物，请直接指定工作区相对路径");
  if (local) return workspace;
  if (!app) throw new Error("找不到当前会话和工作区中的图片产物");
  if (/[/\\]/.test(name) || name.startsWith(".")) throw new Error("无效的图片产物名称");
  return artifactDir;
}

export function loadSlideImages(
  spec: PresentationSpec, artifactDir: string, { workspace, artifacts }: ImageSources,
): (SlideImage | undefined)[] {
  let total = 0;
  return spec.slides.map(({ image }, index) => {
    if (!image) return undefined;
    try {
      if (!workspace?.trim()) throw new Error("需要可读取的工作区");
      const loaded = typeof image === "string"
        ? readImage(workspace, image)
        : readImage(artifactRoot(image.artifactId, workspace, artifactDir, artifacts ?? []), image.artifactId);
      total += loaded.bytes;
      if (total > 16 * 1024 * 1024) throw new Error("演示文稿的图片总大小超过 16 MiB");
      return loaded;
    } catch (error) {
      throw new Error(`第 ${index + 1} 页图片：${error instanceof Error ? error.message : String(error)}`);
    }
  });
}
