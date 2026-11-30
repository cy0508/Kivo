import { app, BrowserWindow } from "electron";
import fs from "node:fs";

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1440, height: 900, show: false });
  const errs = [];
  win.webContents.on("console-message", (_e, level, msg) => { if (level >= 2) errs.push(msg); });
  await win.loadURL("http://127.0.0.1:5178");
  await new Promise((r) => setTimeout(r, 2500));

  const sel = process.env.UNIX_SHOT_CLICK;
  if (sel) {
    const ok = await win.webContents.executeJavaScript(
      "(function(){var el=document.querySelector(" + JSON.stringify(sel) + ");" +
      "if(!el)return false;" +
      "['pointerdown','mousedown','pointerup','mouseup','click'].forEach(function(t){" +
      "el.dispatchEvent(new MouseEvent(t,{bubbles:true,cancelable:true,view:window}))});" +
      "return true;})()"
    );
    console.log("click", sel, ok);
    await new Promise((r) => setTimeout(r, 1400));
  }

  // Force a real paint before capturing: a hidden window composites lazily, and
  // capturePage otherwise returns the frame from before the click.
  await win.webContents.executeJavaScript("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))");
  const img = await win.webContents.capturePage();
  const out = process.env.UNIX_SHOT || "build/shot.png";
  fs.mkdirSync("build", { recursive: true });
  fs.writeFileSync(out, img.toPNG());
  console.log("saved", out, img.toPNG().length);
  if (errs.length) console.log("ERRORS", JSON.stringify(errs.slice(0, 4)));
  app.exit(0);
});