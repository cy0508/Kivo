import { app, BrowserWindow } from "electron";
import fs from "node:fs";

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1783, height: 1048, show: false });
  await win.loadURL("http://127.0.0.1:5178");
  await win.webContents.executeJavaScript("localStorage.setItem('unix.theme','dark');location.reload();");
  await new Promise((r) => setTimeout(r, 2000));
  await win.webContents.executeJavaScript(
    "(()=>{const b=[...document.querySelectorAll('button')].find(x=>(x.title||'').includes('设置'));b?.click();return !!b;})()"
  );
  await new Promise((r) => setTimeout(r, 500));
  const tab = await win.webContents.executeJavaScript(
    "(()=>{const t=[...document.querySelectorAll('.settings-section-tab')].find(x=>x.textContent.includes('外观'));t?.click();return !!t;})()"
  );
  console.log("tab:", tab);
  await new Promise((r) => setTimeout(r, 700));
  const state = await win.webContents.executeJavaScript(
    "JSON.stringify({ranges: document.querySelectorAll('input[type=range]').length, scale: getComputedStyle(document.documentElement).getPropertyValue('--font-scale').trim(), width: getComputedStyle(document.documentElement).getPropertyValue('--ds-chat-max-width').trim()})"
  );
  console.log("state:", state);
  await win.webContents.executeJavaScript("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))");
  const img = await win.webContents.capturePage();
  fs.writeFileSync("build/shot-appearance2.png", img.toPNG());
  console.log("saved", img.toPNG().length);
  app.exit(0);
});
