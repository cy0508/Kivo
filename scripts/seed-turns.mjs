#!/usr/bin/env node
/**
 * Seed a session with several turns so the minimap has anchors to show.
 *
 * Writes through the server's HTTP API rather than touching the store directly, so
 * the seeded data goes through the same validation a real turn does.
 */

const BASE = process.env.UNIX_WEB_URL ?? "http://127.0.0.1:5178";

async function post(path, body) {
  const res = await fetch(BASE + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(path + ": " + text);
  return text ? JSON.parse(text) : null;
}

const agents = await (await fetch(BASE + "/api/agents")).json();
const info = await (await fetch(BASE + "/api/app-info")).json();
const workspace = info.workspace;

const meta = await post("/api/session-create", {
  agentId: agents[0].id,
  workspace,
  title: "长对话测试",
});

const prompts = [
  "帮我把这段摘要去掉 AI 味",
  "第二段也改一下，语气再口语一点",
  "这个开头太像模板了",
  "结尾能收得更自然吗",
  "整体再读一遍，有没有翻译腔",
  "把专业术语保留，其他改白话",
];

for (const prompt of prompts) {
  await post("/api/send", {
    sessionId: meta.id,
    agentId: agents[0].id,
    prompt,
    workspace,
  });
}

console.log(JSON.stringify({ sessionId: meta.id, turns: prompts.length }));
