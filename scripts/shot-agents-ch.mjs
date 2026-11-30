import { app, BrowserWindow } from "electron";
import fs from "node:fs";

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1783, height: 1048, show: false });
  await win.loadURL("http://127.0.0.1:5178");
  await new Promise((r) => setTimeout(r, 2500));
  await win.webContents.executeJavaScript("(()=>{const b=[...document.querySelectorAll('button')].find(x=>(x.title||'').includes('设置'));b&&b.click();return 1;})()");
  await new Promise((r) => setTimeout(r, 700));
  await win.webContents.executeJavaScript("(()=>{const t=[...document.querySelectorAll('.settings-section-tab')].find(x=>x.textContent.includes('助手'));t&&t.click();return 1;})()");
  await new Promise((r) => setTimeout(r, 900));
  await win.webContents.executeJavaScript("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))");
  const info = await win.webContents.executeJavaScript(
    "JSON.stringify({selects: document.querySelectorAll('.config-detail select').length, options: [...document.querySelectorAll('.config-detail select option')].map(o=>o.textContent.trim())})"
  );
  console.log("agents:", info);
  const img = await win.webContents.capturePage();
  fs.writeFileSync("build/shot-agents-channel.png", img.toPNG());
  console.log("saved");
  app.exit(0);
});