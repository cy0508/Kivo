import { app, BrowserWindow } from "electron";
import fs from "node:fs";

const TABS = ["通用", "模型", "助手", "技能", "外观", "存储"];

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1783, height: 1048, show: false });
  await win.loadURL("http://127.0.0.1:5178");
  await win.webContents.executeJavaScript("localStorage.setItem('unix.theme','dark');location.reload();");
  await new Promise((r) => setTimeout(r, 2200));
  await win.webContents.executeJavaScript("(()=>{const b=[...document.querySelectorAll('button')].find(x=>(x.title||'').includes('设置'));b?.click();return 1;})()");
  await new Promise((r) => setTimeout(r, 600));

  for (const [i, tab] of TABS.entries()) {
    const ok = await win.webContents.executeJavaScript(
      "(()=>{const t=[...document.querySelectorAll('.settings-section-tab')].find(x=>x.textContent.includes(" + JSON.stringify(tab) + "));if(!t)return false;t.click();return true;})()"
    );
    await new Promise((r) => setTimeout(r, 500));
    await win.webContents.executeJavaScript("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))");
    const img = await win.webContents.capturePage();
    fs.writeFileSync(`build/tab-${i}.png`, img.toPNG());
    console.log(tab, ok, img.toPNG().length);
  }
  app.exit(0);
});
