import { app, BrowserWindow } from "electron";
import fs from "node:fs";

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1783, height: 1048, show: false });
  await win.loadURL("http://127.0.0.1:5178");
  await new Promise((r) => setTimeout(r, 2500));
  await win.webContents.executeJavaScript("(()=>{const b=[...document.querySelectorAll('button')].find(x=>(x.title||'').includes('设置'));b&&b.click();return 1;})()");
  await new Promise((r) => setTimeout(r, 700));
  await win.webContents.executeJavaScript("(()=>{const t=[...document.querySelectorAll('.settings-section-tab')].find(x=>x.textContent.includes('模型'));t&&t.click();return 1;})()");
  await new Promise((r) => setTimeout(r, 800));
  // Scroll the detail pane to the image section.
  const info = await win.webContents.executeJavaScript("(()=>{const d=document.querySelector('.config-detail');if(!d)return 'no detail';d.scrollTop = d.scrollHeight;return JSON.stringify({scrollTop:d.scrollTop, height:d.scrollHeight})})()");
  await new Promise((r) => setTimeout(r, 500));
  await win.webContents.executeJavaScript("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))");
  console.log("scroll:", info);
  const img = await win.webContents.capturePage();
  fs.writeFileSync("build/shot-image-gen.png", img.toPNG());
  console.log("saved", img.toPNG().length);
  app.exit(0);
});