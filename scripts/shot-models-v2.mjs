import { app, BrowserWindow } from "electron";
import fs from "node:fs";

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1783, height: 1048, show: false });
  await win.loadURL("http://127.0.0.1:5178");
  await new Promise((r) => setTimeout(r, 2500));
  // Open the dialog, then the models tab.
  await win.webContents.executeJavaScript("(()=>{const b=[...document.querySelectorAll('button')].find(x=>(x.title||'').includes('设置'));b&&b.click();return 1;})()");
  await new Promise((r) => setTimeout(r, 700));
  await win.webContents.executeJavaScript("(()=>{const t=[...document.querySelectorAll('.settings-section-tab')].find(x=>x.textContent.includes('模型'));t&&t.click();return 1;})()");
  await new Promise((r) => setTimeout(r, 900));
  // Two rAFs: a hidden window's capturePage otherwise returns the pre-click frame.
  await win.webContents.executeJavaScript("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))");
  const info = await win.webContents.executeJavaScript(
    "JSON.stringify({tabs:[...document.querySelectorAll('.settings-section-tab')].map(x=>x.textContent.trim()), inputs: document.querySelectorAll('.models-with-fetch input').length, switch: !!document.querySelector('.config-switch'), footer: !!document.querySelector('.config-footer')})"
  );
  console.log("probe:", info);
  const img = await win.webContents.capturePage();
  fs.writeFileSync("build/shot-models-v2.png", img.toPNG());
  console.log("saved", img.toPNG().length);
  app.exit(0);
});