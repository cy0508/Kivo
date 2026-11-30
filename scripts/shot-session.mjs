#!/usr/bin/env node
/** Open a specific session and screenshot it, for visual checks of the transcript. */
import { app, BrowserWindow } from "electron";
import fs from "node:fs";
import path from "node:path";

const OUT = process.env.UNIX_SHOT ?? path.join(process.cwd(), "build", "session.png");
const TITLE = process.env.UNIX_SESSION_TITLE ?? "";

const SCRIPT = [
  "(async () => {",
  "  const rows = [...document.querySelectorAll('.session-open')];",
  "  const target = rows.find(r => r.textContent.includes(" + JSON.stringify(TITLE) + "));",
  "  if (!target) return JSON.stringify({ opened: false, rows: rows.map(r => r.textContent) });",
  "  target.click();",
  "  await new Promise(r => setTimeout(r, 1600));",
  "  const rail = document.querySelector('.minimap');",
  "  return JSON.stringify({",
  "    opened: true,",
  "    rail: !!rail,",
  "    anchors: rail ? rail.querySelectorAll('.minimap-anchor').length : 0,",
  "    active: rail ? rail.querySelectorAll('.minimap-anchor.active').length : 0,",
  "  });",
  "})()",
].join("\n");

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1440, height: 900, show: false });
  win.webContents.on("console-message", (_e, l, m) => console.log("[r" + l + "] " + m));
  await win.loadURL("http://127.0.0.1:5178/");
  await new Promise((r) => setTimeout(r, 2200));
  console.log(await win.webContents.executeJavaScript(SCRIPT));
  await new Promise((r) => setTimeout(r, 600));
  const image = await win.webContents.capturePage();
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, image.toPNG());
  console.log("saved", OUT);
  app.exit(0);
});
