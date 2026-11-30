import { app, BrowserWindow } from "electron";
import fs from "node:fs";

/**
 * Multi-step screenshot: run a list of JS snippets, then capture.
 *
 * The single-click shot-panel covers most cases; this exists for screens that
 * need a second interaction (open settings, then switch tab) where the 1.4s
 * between two separate runs is not enough to keep the same DOM state.
 *
 * Same constraint as shot-panel: the window stays hidden. Showing it hangs the
 * run, and capturePage on a hidden window returns the pre-click frame unless we
 * wait for two animation frames.
 */

const STEPS = JSON.parse(process.env.UNIX_SHOT_STEPS || "[]");
const OUT = process.env.UNIX_SHOT || "build/shot.png";
const THEME = process.env.UNIX_SHOT_THEME;

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1783, height: 1048, show: false });
  await win.loadURL("http://127.0.0.1:5178");

  if (THEME) {
    await win.webContents.executeJavaScript(
      "localStorage.setItem('unix.theme'," + JSON.stringify(THEME) + ");location.reload();"
    );
    await new Promise((r) => setTimeout(r, 1800));
  }
  await new Promise((r) => setTimeout(r, 1200));

  for (const [i, code] of STEPS.entries()) {
    const result = await win.webContents.executeJavaScript(code);
    console.log("step", i, "->", JSON.stringify(result));
    await new Promise((r) => setTimeout(r, 500));
  }

  await win.webContents.executeJavaScript(
    "new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))"
  );
  const img = await win.webContents.capturePage();
  fs.mkdirSync("build", { recursive: true });
  fs.writeFileSync(OUT, img.toPNG());
  console.log("saved", OUT, img.toPNG().length);
  app.exit(0);
});
