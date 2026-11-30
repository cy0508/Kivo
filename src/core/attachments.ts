import type { SupportedFileType } from "officeparser";
import {
  MAX_ATTACHMENTS,
  MAX_ATTACHMENT_TOTAL_MB,
  MAX_ATTACHMENT_TOTAL_BYTES,
} from "./attachmentLimits";

export type AttachmentInput = {
  name: string;
  mediaType?: string;
  size?: number;
  data: string;
};

export type PreparedAttachments = {
  names: string[];
  text: string;
  images: { type: "image"; data: string; mimeType: string }[];
  unreadable: { name: string; mediaType: string; reason: string }[];
};

const MAX_EXTRACTED_CHARS = 50_000;
const IMAGE_MIME_TYPES = new Set(["image/gif", "image/jpeg", "image/png", "image/webp"]);
const IMAGE_TYPES: Record<string, string> = {
  ".gif": "image/gif",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};
const OFFICE_TYPES = new Set([
  ".docx", ".epub", ".html", ".htm", ".odg", ".odp", ".ods", ".odt",
  ".pdf", ".pptx", ".rtf", ".tex", ".xlsx",
]);
const TEXT_TYPES = new Set([
  ".txt", ".md", ".markdown", ".csv", ".tsv", ".json", ".jsonl", ".xml",
  ".yaml", ".yml", ".toml", ".ini", ".conf", ".log", ".ipynb", ".sql",
  ".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".py", ".java", ".c",
  ".h", ".cc", ".cpp", ".hpp", ".cs", ".go", ".rs", ".rb", ".php",
  ".swift", ".kt", ".scala", ".sh", ".bash", ".zsh", ".ps1", ".bat",
  ".cmd", ".css", ".scss", ".sass", ".less", ".graphql", ".proto",
  ".svg",
]);
const MIME_EXTENSIONS: Record<string, string> = {
  "application/pdf": ".pdf",
  "application/epub+zip": ".epub",
  "application/rtf": ".rtf",
  "application/vnd.oasis.opendocument.text": ".odt",
  "application/vnd.oasis.opendocument.spreadsheet": ".ods",
  "application/vnd.oasis.opendocument.presentation": ".odp",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": ".pptx",
};

function safeName(name: string): string {
  const cleaned = name.replace(/[\\/\0]/g, "_").trim().slice(0, 180);
  return cleaned || "未命名文件";
}

function decodeData(data: string, name: string, maxBytes: number): Buffer {
  const base64 = data.replace(/^data:[^,]*;base64,/i, "");
  if (!base64) throw new Error(`文件「${name}」为空`);
  if (base64.length > Math.ceil(maxBytes * 4 / 3) + 8) {
    throw new Error(`附件总大小不能超过 ${MAX_ATTACHMENT_TOTAL_MB} MB`);
  }
  const buffer = Buffer.from(base64, "base64");
  if (!buffer.length) throw new Error(`文件「${name}」为空`);
  if (buffer.length > maxBytes) throw new Error(`附件总大小不能超过 ${MAX_ATTACHMENT_TOTAL_MB} MB`);
  return buffer;
}

function decodeText(buffer: Buffer, mediaType: string): string | null {
  if (buffer.includes(0)) return null;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    const isTextMime = mediaType.startsWith("text/") || /(?:json|xml|javascript|yaml)/i.test(mediaType);
    if (isTextMime || !text.length || /[^\x09\x0a\x0d\x20-\uFFFF]/u.test(text)) return text;
    return null;
  } catch {
    return null;
  }
}

/** Extract common document/text formats locally and pass supported images to vision models. */
export async function prepareAttachments(
  attachments: readonly AttachmentInput[],
  options: { allowImages?: boolean } = {},
): Promise<PreparedAttachments> {
  const allowImages = options.allowImages ?? true;
  if (attachments.length > MAX_ATTACHMENTS) throw new Error(`一次最多添加 ${MAX_ATTACHMENTS} 个文件`);

  let totalBytes = 0;
  let textBudget = MAX_EXTRACTED_CHARS;
  const names: string[] = [];
  const textParts: string[] = [];
  const images: PreparedAttachments["images"] = [];
  const unreadable: PreparedAttachments["unreadable"] = [];

  for (const item of attachments) {
    if (!item || typeof item.name !== "string" || typeof item.data !== "string") {
      throw new Error("附件数据格式无效，请重新添加文件");
    }
    const name = safeName(item.name);
    const declaredMediaType = typeof item.mediaType === "string" ? item.mediaType.toLowerCase() : "";
    const buffer = decodeData(item.data, name, MAX_ATTACHMENT_TOTAL_BYTES - totalBytes);
    totalBytes += buffer.length;
    if (totalBytes > MAX_ATTACHMENT_TOTAL_BYTES) {
      throw new Error(`附件总大小不能超过 ${MAX_ATTACHMENT_TOTAL_MB} MB`);
    }

    names.push(name);
    const extension = name.slice(name.lastIndexOf(".")).toLowerCase();
    const isSvg = extension === ".svg" || declaredMediaType === "image/svg+xml";
    const imageType = isSvg ? "" : IMAGE_TYPES[extension] ?? (declaredMediaType.startsWith("image/") ? declaredMediaType : "");
    if (imageType) {
      if (IMAGE_MIME_TYPES.has(imageType)) {
        images.push({ type: "image", data: buffer.toString("base64"), mimeType: imageType });
      } else {
        unreadable.push({ name, mediaType: imageType, reason: "当前视觉模型接口不支持这种图片编码" });
      }
      continue;
    }

    let text: string | null = null;
    let pageImages: PreparedAttachments["images"] = [];
    const officeExtension = OFFICE_TYPES.has(extension)
      ? extension
      : MIME_EXTENSIONS[declaredMediaType];
    if (officeExtension) {
      try {
        const { OfficeParser } = await import("officeparser");
        const ast = await OfficeParser.parseOffice(buffer, {
          fileType: officeExtension.slice(1) as SupportedFileType,
          // Scanned PDFs are pages of images with no text layer at all. Pulling
          // the embedded images out is the only way to read them — the text pass
          // returns an empty string and looks like a parse failure.
          extractAttachments: true,
          ocr: false,
        });
        text = (await ast.to("text", { includeImages: false })).value;
        if (!text.trim()) pageImages = collectPageImages(ast);
      } catch {
        unreadable.push({ name, mediaType: declaredMediaType || "application/octet-stream", reason: "文档解析失败" });
        continue;
      }
    } else if (TEXT_TYPES.has(extension) || declaredMediaType.startsWith("text/")) {
      text = decodeText(buffer, declaredMediaType || "text/plain");
    } else {
      text = decodeText(buffer, declaredMediaType);
    }

    if (text === null || !text.trim()) {
      if (pageImages.length && allowImages) {
        // Hand the pages to the vision model instead of claiming the file is
        // unreadable: it is readable, just not as text.
        images.push(...pageImages);
        continue;
      }
      if (pageImages.length) {
        unreadable.push({
          name,
          mediaType: declaredMediaType || "application/pdf",
          reason: "扫描版文件：没有文字层，当前渠道没有配置视觉模型，无法读取",
        });
        continue;
      }
      unreadable.push({
        name,
        mediaType: declaredMediaType || "application/octet-stream",
        reason: "无法提取可读文本；可能是二进制、扫描件或暂不支持的格式",
      });
      continue;
    }

    const excerpt = text.trim().slice(0, textBudget);
    textBudget -= excerpt.length;
    if (excerpt) {
      textParts.push(`【文件：${name}】\n${excerpt}${text.trim().length > excerpt.length ? "\n（文件内容过长，已截取前段）" : ""}`);
    } else {
      unreadable.push({ name, mediaType: declaredMediaType || "text/plain", reason: "本轮可提取文本额度已用完" });
    }
  }

  return { names, text: textParts.join("\n\n"), images, unreadable };
}

/** Page images pulled out of a document that has no text layer. */
const MAX_PAGE_IMAGES = 6;
const VISION_MIME = /^image\/(?:png|jpe?g|webp|gif)$/i;

function collectPageImages(ast: unknown): PreparedAttachments["images"] {
  const list = (ast as { attachments?: unknown })?.attachments;
  if (!Array.isArray(list)) return [];
  const images: PreparedAttachments["images"] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const entry = item as { mimeType?: unknown; data?: unknown };
    const mimeType = typeof entry.mimeType === "string" ? entry.mimeType : "";
    const data = typeof entry.data === "string" ? entry.data : "";
    if (!data || !VISION_MIME.test(mimeType)) continue;
    images.push({ type: "image", data, mimeType });
    // A 30-page scan would blow past every provider's image budget, and the
    // first pages carry the title, dates and requirements.
    if (images.length >= MAX_PAGE_IMAGES) break;
  }
  return images;
}
