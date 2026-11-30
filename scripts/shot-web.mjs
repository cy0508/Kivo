#!/usr/bin/env node
/**
 * Screenshot the local web build.
 *
 * Uses Electron’s own Chromium so no extra browser download is needed, and so the
 * rendering matches what the desktop shell will show. The URL is configurable via
 * UNIX_WEB_URL and the output via UNIX_SHOT.
 *
 * UNIX_SHOT_CLICK takes a CSS selector and clicks it before capturing, which is
 * how the panels that only exist after an interaction (settings, the work panel)
 * get verified. It retries for a few seconds because the first IPC round-trip has
 * to finish before the button exists.
 */

import { app, BrowserWindow } from "electron";
import fs from "node:fs";
import path from "node:path";

const URL_TO_LOAD = process.env.UNIX_WEB_URL ?? "http://127.0.0.1:5178/";
const OUT = process.env.UNIX_SHOT ?? path.join(process.cwd(), "build", "web.png");
const WIDTH = Number(process.env.UNIX_SHOT_WIDTH ?? 1440);
const HEIGHT = Number(process.env.UNIX_SHOT_HEIGHT ?? 900);
const CLICK = process.env.UNIX_SHOT_CLICK ?? "";
/** A key chord to send instead of (or after) a click, e.g. "Control+Comma". */
const KEY = process.env.UNIX_SHOT_KEY ?? "";
const THEME = process.env.UNIX_SHOT_THEME ?? "";

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: WIDTH,
    height: HEIGHT,
    show: false,
    webPreferences: { offscreen: false },
  });

  win.webContents.on("console-message", (_e, level, message) => {
    if (process.env.UNIX_DEBUG) console.log(`[renderer:${level}] ${message}`);
  });

  await win.loadURL(URL_TO_LOAD);
  // Let fonts settle and the first IPC round-trip finish.
  await new Promise((r) => setTimeout(r, 2200));

  if (THEME) {
    await win.webContents.executeJavaScript(
      `document.documentElement.dataset.theme = ${JSON.stringify(THEME)};` +
      `document.documentElement.style.colorScheme = ${JSON.stringify(THEME)};`,
    );
    await new Promise((r) => setTimeout(r, 250));
  }

  if (CLICK) {
    // Poll for the element: the app is still booting when the page reports ready.
    const clicked = await win.webContents.executeJavaScript(`
      (async () => {
        for (let i = 0; i < 60; i += 1) {
          const el = document.querySelector(${JSON.stringify(CLICK)});
          if (el) {
            // A bare el.click() does not always reach a React handler; dispatch the
            // full pointer sequence so the synthetic event system sees a real press.
            for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
              el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
            }
            return true;
          }
          await new Promise((r) => setTimeout(r, 100));
        }
        return false;
      })()
    `);
    if (!clicked) console.warn("selector not found:", CLICK);
    // Let the panel mount and its own fetches settle.
    await new Promise((r) => setTimeout(r, 1200));
  }

  if (KEY) {
    // Modifier + key for panels bound to a shortcut. Sent through the input system
    // rather than executeJavaScript so the app's own keydown handler sees it.
    const [modifier, key] = KEY.split("+");
    win.webContents.sendInputEvent({ type: "keyDown", keyCode: modifier });
    win.webContents.sendInputEvent({ type: "keyDown", keyCode: key });
    win.webContents.sendInputEvent({ type: "keyUp", keyCode: key });
    win.webContents.sendInputEvent({ type: "keyUp", keyCode: modifier });
    await new Promise((r) => setTimeout(r, 1200));
  }

  const image = await win.webContents.capturePage();
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, image.toPNG());
  console.log("saved", OUT, image.toPNG().length, "bytes");
  app.exit(0);
});