#!/usr/bin/env node
/** Open the palette, type a query, and report what matched. */
import { app, BrowserWindow } from "electron";
import fs from "node:fs";
import path from "node:path";

const OUT = process.env.UNIX_SHOT ?? path.join(process.cwd(), "build", "search.png");
const QUERY = process.env.UNIX_QUERY ?? "";

const SCRIPT = [
  "(async () => {",
  "  const btn = [...document.querySelectorAll('.icon-btn')].find(b => (b.title || '').includes('搜索'));",
  "  if (btn) btn.click();",
  "  await new Promise(r => setTimeout(r, 500));",
  "  const input = document.querySelector('.cmd-input');",
  "  if (!input) return JSON.stringify({ opened: false });",
  "  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;",
  "  setter.call(input, " + JSON.stringify(QUERY) + ");",
  "  input.dispatchEvent(new Event('input', { bubbles: true }));",
  "  await new Promise(r => setTimeout(r, 500));",
  "  const items = [...document.querySelectorAll('.cmd-item')];",
  "  return JSON.stringify({",
  "    opened: true,",
  "    count: items.length,",
  "    groups: [...new Set([...document.querySelectorAll('.cmd-group')].map(g => g.textContent))],",
  "    labels: items.slice(0, 6).map(i => i.querySelector('.cmd-label')?.textContent),",
  "  });",
  "})()",
].join("\n");

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1440, height: 900, show: false });
  await win.loadURL("http://127.0.0.1:5178/");
  await new Promise((r) => setTimeout(r, 2200));
  console.log(await win.webContents.executeJavaScript(SCRIPT));
  await new Promise((r) => setTimeout(r, 400));
  const image = await win.webContents.capturePage();
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, image.toPNG());
  console.log("saved", OUT);
  app.exit(0);
});
