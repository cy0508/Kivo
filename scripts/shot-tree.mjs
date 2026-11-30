
import { app, BrowserWindow } from "electron";
import fs from "node:fs";

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1783, height: 1048, show: false });
  await win.loadURL("http://127.0.0.1:5178");
  // Reset to the default dark theme so the shot reflects normal use.
  await win.webContents.executeJavaScript(
    "localStorage.setItem('unix.theme','dark');location.reload();"
  );
  await new Promise((r) => setTimeout(r, 2000));
  await win.webContents.executeJavaScript(
    "(()=>{const b=[...document.querySelectorAll('button')].find(x=>(x.title||'').includes('工作区面板'));b?.click();return !!b;})()"
  );
  await new Promise((r) => setTimeout(r, 800));
  // Expand the first directory by clicking its row.
  const opened = await win.webContents.executeJavaScript(
    "(()=>{const rows=[...document.querySelectorAll('.tree-row')];const d=rows.find(r=>r.getAttribute('aria-expanded')!==null);if(d){d.click();return d.textContent;}return null;})()"
  );
  console.log("expanded:", opened);
  await new Promise((r) => setTimeout(r, 1200));
  const count = await win.webContents.executeJavaScript(
    "document.querySelectorAll('.tree-row').length"
  );
  console.log("rows after expand:", count);
  await win.webContents.executeJavaScript(
    "new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))"
  );
  const img = await win.webContents.capturePage();
  fs.writeFileSync("build/shot-tree2.png", img.toPNG());
  console.log("saved", img.toPNG().length);
  app.exit(0);
});
