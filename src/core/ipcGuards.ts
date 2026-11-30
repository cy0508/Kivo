/**
 * Argument guards for IPC handlers.
 *
 * The renderer is untrusted: a bug or a compromised page can call any handler
 * with any shape. Validating here rather than inline keeps the rules in one
 * place and lets them be tested without booting Electron.
 */

/** Session ids this app generates: base36-ish, bounded. */
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** Credential keys are lowercase slugs, so env-var derivation stays predictable. */
const CREDENTIAL_KEY_PATTERN = /^[a-z][a-z0-9:_-]*$/;
const CHANNEL_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_IMAGE_REFERENCE_BASE64 = 17 * 1024 * 1024;

export type ImageGenerationRequest = {
  channelId: string;
  workspace: string;
  prompt: string;
  reference?: { name: string; mediaType: string; data: string };
};

export const MAX_TITLE_LENGTH = 80;
export const MAX_PROMPT_LENGTH = 100_000;

export function requirePrompt(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) throw new Error("消息内容为空");
  if (value.length > MAX_PROMPT_LENGTH) {
    throw new Error(`消息内容不能超过 ${MAX_PROMPT_LENGTH.toLocaleString()} 个字符`);
  }
  return value;
}

export function requireId(value: unknown): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error("缺少会话 id");
  }
  if (!ID_PATTERN.test(value)) {
    throw new Error("会话 id 格式非法");
  }
  return value;
}

export function requireOptionalId(value: unknown): string | null {
  return value === undefined || value === null ? null : requireId(value);
}

export function requireCredentialKey(value: unknown): string {
  if (typeof value !== "string" || !CREDENTIAL_KEY_PATTERN.test(value)) {
    throw new Error("凭据名必须是合法的小写标识符");
  }
  return value;
}

export function requireCredentialValue(value: unknown): string {
  if (typeof value !== "string") throw new Error("凭据值必须是字符串");
  // Surrounding whitespace in a pasted key is always an accident.
  const trimmed = value.trim();
  if (trimmed.length === 0) throw new Error("凭据值不能为空");
  return trimmed;
}

export function requireTitle(value: unknown): string {
  if (typeof value !== "string") throw new Error("标题必须是字符串");
  const trimmed = value.trim().slice(0, MAX_TITLE_LENGTH);
  if (trimmed.length === 0) throw new Error("标题不能为空");
  return trimmed;
}

export function requireKeepCount(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new Error("keep 必须是非负整数");
  }
  return value;
}

export function requirePatchObject(value: unknown): Record<string, unknown> {
  if (value === undefined) return {};
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("设置补丁必须是对象");
  }
  return value as Record<string, unknown>;
}

export function requireImageGenerationRequest(value: unknown): ImageGenerationRequest {
  const input = requirePatchObject(value);
  if (typeof input.channelId !== "string" || !CHANNEL_ID_PATTERN.test(input.channelId)) {
    throw new Error("图片模型渠道无效");
  }
  if (typeof input.workspace !== "string" || !input.workspace.trim() || input.workspace.length > 4096) {
    throw new Error("工作区路径无效");
  }
  if (typeof input.prompt !== "string" || !input.prompt.trim() || input.prompt.length > 4000) {
    throw new Error("图片描述不能为空，且不能超过 4000 个字符");
  }
  if (input.reference === undefined || input.reference === null) {
    return { channelId: input.channelId, workspace: input.workspace, prompt: input.prompt };
  }
  const reference = requirePatchObject(input.reference);
  if (
    typeof reference.name !== "string" || reference.name.length > 255 ||
    typeof reference.mediaType !== "string" || reference.mediaType.length > 64 ||
    typeof reference.data !== "string" || reference.data.length > MAX_IMAGE_REFERENCE_BASE64
  ) throw new Error("参考图片无效或过大");
  return {
    channelId: input.channelId,
    workspace: input.workspace,
    prompt: input.prompt,
    reference: { name: reference.name, mediaType: reference.mediaType, data: reference.data },
  };
}
