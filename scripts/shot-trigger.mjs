#!/usr/bin/env node
/**
 * Screenshot the composer trigger menu.
 *
 * Types a trigger character into the real composer and captures the result, so a
 * dropdown that renders nothing (wrong selector, missing styles, library not
 * mounting) is caught by looking at the app rather than by trusting the code.
 */

import { app, BrowserWindow } from "electron";
import fs from "node:fs";
import path from "node:path";

const URL_TO_LOAD = process.env.UNIX_WEB_URL ?? "http://127.0.0.1:5178/";
const OUT = process.env.UNIX_SHOT ?? path.join(process.cwd(), "build", "trigger.png");
const TRIGGER = process.env.UNIX_TRIGGER ?? "/";

const SCRIPT = [
  "(async () => {",
  "  const editor = document.querySelector('.composer-editor [contenteditable]');",
  "  if (!editor) return JSON.stringify({ found: false, reason: 'no editor' });",
  "  editor.focus();",
  "  document.execCommand('insertText', false, " + JSON.stringify(TRIGGER) + ");",
  "  await new Promise(r => setTimeout(r, 800));",
  "  const list = document.querySelector('[data-mentions-portal] ul[role=\"listbox\"]');",
  "  const items = list ? list.querySelectorAll('li[role=\"option\"]').length : -1;",
  "  return JSON.stringify({",
  "    found: !!list,",
  "    items,",
  "    text: (list ? list.innerText : '').slice(0, 300),",
  "  });",
  "})()",
].join("\n");

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    show: false,
    webPreferences: { offscreen: false },
  });

  win.webContents.on("console-message", (_e, level, message) => {
    console.log("[renderer:" + level + "] " + message);
  });

  await win.loadURL(URL_TO_LOAD);
  await new Promise((r) => setTimeout(r, 2000));

  const typed = await win.webContents.executeJavaScript(SCRIPT);
  console.log("trigger:", typed);

  await new Promise((r) => setTimeout(r, 400));
  const image = await win.webContents.capturePage();
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, image.toPNG());
  console.log("saved", OUT);
  app.exit(0);
});
