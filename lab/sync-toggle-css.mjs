/**
 * 把 src/renderer/src/ThemeToggle.css 的**真实样式**同步进实验室页，
 * 避免实验室与产品各维护一份、悄悄跑偏。
 *
 * 替换范围：实验室页 <style> 块里 "/* ==== token 开始 ==== *\/" 到
 * "/* ==== token 结束 ==== *\/" 之间的内容整体重写。
 *
 * 用法：node lab/sync-toggle-css.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");

const realCss = readFileSync(resolve(root, "src/renderer/src/ThemeToggle.css"), "utf8");
const themesCss = readFileSync(resolve(root, "src/renderer/src/themes.css"), "utf8");

// 从 themes.css 的 light 块里抠出 --ds-theme-toggle-* 的定义，实验室只演示浅色底。
const lightBlock = themesCss.match(/html\[data-theme="light"\][\s\S]*?\n\}/)?.[0] ?? "";
const tokens = [...lightBlock.matchAll(/(--ds-theme-toggle-[a-z-]+):\s*([^;]+);/g)]
  .map((m) => `  ${m[1]}: ${m[2].trim()};`)
  .join("\n");

if (!tokens) throw new Error("没有从 themes.css 找到 --ds-theme-toggle-* 定义");

const START = "/* ==== token 开始 ==== */";
const END = "/* ==== token 结束 ==== */";

const labPath = resolve(here, "components/theme-toggle/index.html");
let html = readFileSync(labPath, "utf8");

const startAt = html.indexOf(START);
const endAt = html.indexOf(END);
if (startAt === -1 || endAt === -1) throw new Error("实验室页缺少 token 标记");

const injected = [
  START,
  ":root {",
  tokens,
  "}",
  "",
  "/* 以下整段由 lab/sync-toggle-css.mjs 从产品 CSS 复制，请勿手改。 */",
  realCss,
  "",
  END,
].join("\n");

html = html.slice(0, startAt) + injected + html.slice(endAt + END.length);
writeFileSync(labPath, html, "utf8");

console.log(`已同步：${tokens.split("\n").length} 个 token，CSS ${realCss.length} 字节 → ${labPath}`);
