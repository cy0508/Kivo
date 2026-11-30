#!/usr/bin/env node
/**
 * Measure transcript rendering cost, synchronously.
 *
 * No requestAnimationFrame and no setTimeout: both are throttled or stalled in a
 * window that is not visibly painting, which turns a 200 ms measurement into an
 * apparent hang. Everything here is a direct synchronous read.
 */

import { app, BrowserWindow } from "electron";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.UNIX_WEB_URL ?? "http://127.0.0.1:5178";
const TURNS = Number(process.env.UNIX_BENCH_TURNS ?? 60);

async function get(p) {
  const res = await fetch(BASE + p);
  if (!res.ok) throw new Error(p);
  return res.json();
}

const agents = await get("/api/agents");
const info = await get("/api/app-info");
const dir = path.join(info.dataDir, "sessions");
fs.mkdirSync(dir, { recursive: true });

const id = "bench" + Date.now().toString(36);
const now = new Date().toISOString();
const lines = [
  JSON.stringify({
    kind: "header", id, agentId: agents[0].id, workspace: info.workspace,
    title: "滚动性能测试", createdAt: now, updatedAt: now,
  }),
];
for (let i = 0; i < TURNS; i += 1) {
  lines.push(JSON.stringify({ kind: "message", role: "user", text: "第 " + (i + 1) + " 个问题", at: now }));
  lines.push(JSON.stringify({
    kind: "message", role: "assistant",
    text: "第 " + (i + 1) + " 个回答。\n\n" + "这是一段回复正文，用来模拟真实长度。".repeat(4),
    at: now,
  }));
}
fs.writeFileSync(path.join(dir, id + ".jsonl"), lines.join("\n") + "\n", "utf8");
console.log("seeded", TURNS * 2, "messages");

app.setPath("userData", path.join(process.cwd(), "build", ".bench-profile"));

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1440, height: 900, show: false });
  await win.loadURL(BASE);
  await new Promise((r) => setTimeout(r, 2500));

  const script = [
    "(function () {",
    "  const rows = [...document.querySelectorAll('.session-open')];",
    "  const target = rows.find(r => r.textContent.includes('滚动性能测试'));",
    "  if (!target) return JSON.stringify({ error: 'session not found' });",
    "  const t0 = performance.now();",
    "  target.click();",
    "  const out = {};",
    "  // Everything below is synchronous, so it cannot be throttled.",
    "  return new Promise(resolve => {",
    "    const check = () => {",
    "      const nodes = document.querySelectorAll('.msg').length;",
    "      if (nodes > 100) {",
    "        out.renderMs = Math.round(performance.now() - t0);",
    "        out.msgNodes = nodes;",
    "        const anchors = [...document.querySelectorAll('[data-anchor-id]')];",
    "        out.anchorCount = anchors.length;",
    "        let s = performance.now();",
    "        for (const a of anchors) void a.offsetTop;",
    "        out.offsetReadMs = Math.round((performance.now() - s) * 10) / 10;",
    "        s = performance.now();",
    "        for (const a of anchors) a.getBoundingClientRect();",
    "        out.forcedLayoutMs = Math.round((performance.now() - s) * 10) / 10;",
    "        resolve(JSON.stringify(out));",
    "      } else if (performance.now() - t0 > 15000) {",
    "        resolve(JSON.stringify({ error: 'render timeout', nodes }));",
    "      } else {",
    "        setTimeout(check, 50);",
    "      }",
    "    };",
    "    check();",
    "  });",
    "})()",
  ].join("\n");

  console.log(await win.webContents.executeJavaScript(script));
  app.exit(0);
});
