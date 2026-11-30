/**
 * Turn provider failures into something a student can act on.
 *
 * The chat runtime reports whatever the SDK threw, and the SDKs throw for
 * developers: `Provider is not configured: unix` names an internal provider id,
 * `Error reading response: malformed server-sent event JSON.` names a wire
 * format. Both are correct and both are useless in a transcript — the user
 * cannot tell whether the key is missing, wrong, or never made it to this
 * machine, and the one thing they need to know (where to fix it) is absent.
 *
 * This module is the translation layer only: it takes the raw message plus what
 * the runtime already knows about the channel and returns the sentence that goes
 * into the transcript. Pure, so it can be tested without Electron or a network.
 */

export type ProviderKeyState = "ok" | "missing" | "unreadable";

export type ProviderErrorContext = {
  channelName?: string;
  baseUrl?: string;
  model?: string;
  /**
   * `unreadable` means a value exists on disk but this machine's key store could
   * not decrypt it — the signature of a data folder copied from another PC.
   */
  keyState?: ProviderKeyState;
};

const quoted = (value: string | undefined) => (value ? `「${value}」` : "");

function settingsHint(channelName?: string): string {
  return channelName
    ? `打开「设置 → 模型 → ${channelName}」`
    : "打开「设置 → 模型」";
}

export function explainProviderError(raw: string, context: ProviderErrorContext = {}): string {
  const channel = quoted(context.channelName);
  const where = settingsHint(context.channelName);

  // Checked before the "not configured" rule: both surface the same SDK message,
  // and only the store knows which one actually happened.
  if (context.keyState === "unreadable") {
    return [
      `渠道${channel}的 API Key 在这台电脑上读不出来。`,
      "密钥是用操作系统的密钥库加密的，和当初保存它的那台电脑（以及那个 Windows 账号）绑定，换一台机器就解不开。",
      `${where}重新填一次密钥并保存即可。`,
    ].join("");
  }

  if (/Provider is not configured/i.test(raw)) {
    return [
      `渠道${channel}还没有保存 API Key，请求没有发出去。`,
      `密钥只存在本机、不随安装包分发，所以换电脑后需要重新填一次：${where}填入密钥并保存。`,
    ].join("");
  }

  // An empty vision-model field means "same as the main model", so a channel whose
  // model cannot see images now reaches the provider instead of being refused
  // locally. This is what comes back.
  if (/image|vision|multimodal|content type|image_url/i.test(raw) &&
      /not support|unsupported|invalid|only support|does not accept/i.test(raw)) {
    return [
      `渠道${channel}的模型${quoted(context.model)}不接受图片输入。`,
      `换一个能识图的模型，或者在${where.replace(/^打开/, "")}的「视觉模型」里填一个支持识图的模型名。`,
    ].join("");
  }

  if (/malformed server-sent event|Error reading response/i.test(raw)) {
    return [
      `渠道${channel}返回的内容不是流式数据，无法解析。`,
      "常见原因有三个：Base URL 少了 /v1 或写成了网页地址；模型名和服务商提供的不一致；中间有代理改写了响应。",
      context.baseUrl ? `当前 Base URL：${context.baseUrl}。` : "",
      context.model ? `当前模型：${context.model}。` : "",
      "可以先到「设置 → 模型」点「测试连接」，确认地址和密钥是否可用。",
    ].join("");
  }

  if (/\b(401|403)\b|unauthorized|invalid[_ -]?api[_ -]?key|incorrect api key/i.test(raw)) {
    return [
      `渠道${channel}拒绝了这次请求：密钥无效，或者这个密钥没有该模型的权限。`,
      `${where}检查密钥是否填错、是否过期。`,
    ].join("");
  }

  if (/\b404\b|model[_ ]?not[_ ]?found|does not exist|no such model/i.test(raw)) {
    return [
      `渠道${channel}找不到模型${quoted(context.model)}。`,
      `${where}核对模型名是否和服务商文档一致。`,
    ].join("");
  }

  if (/ECONNREFUSED|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|fetch failed|network|socket hang up/i.test(raw)) {
    return [
      `连不上渠道${channel}的服务器${context.baseUrl ? `（${context.baseUrl}）` : ""}。`,
      "检查网络和代理是否可达；本地模型（Ollama、LM Studio）需要先把它启动起来。",
    ].join("");
  }

  return raw;
}
