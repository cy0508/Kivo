import { app, BrowserWindow } from "electron";
import fs from "node:fs";

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1783, height: 1048, show: false });
  await win.loadURL("http://127.0.0.1:5178");
  await win.webContents.executeJavaScript("localStorage.setItem('unix.theme','dark');location.reload();");
  await new Promise((r) => setTimeout(r, 2000));
  await win.webContents.executeJavaScript("(()=>{const b=[...document.querySelectorAll('button')].find(x=>(x.title||'').includes('设置'));b?.click();return 1;})()");
  await new Promise((r) => setTimeout(r, 600));
  const report = await win.webContents.executeJavaScript(
    "JSON.stringify({sections: [...document.querySelectorAll('.settings-section-tab')].map(x=>x.textContent.trim()), switches: document.querySelectorAll('.config-switch').length, segments: document.querySelectorAll('.config-segment-option').length, rows: document.querySelectorAll('.settings-chat-option').length})"
  );
  console.log("general:", report);
  await win.webContents.executeJavaScript("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))");
  const img = await win.webContents.capturePage();
  fs.writeFileSync("build/shot-general.png", img.toPNG());
  console.log("saved", img.toPNG().length);
  app.exit(0);
});
