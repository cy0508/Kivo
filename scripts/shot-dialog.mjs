import { app, BrowserWindow } from "electron";
import fs from "node:fs";

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1783, height: 1048, show: false });
  await win.loadURL("http://127.0.0.1:5178");
  await new Promise((r) => setTimeout(r, 2500));
  await win.webContents.executeJavaScript('(()=>{const b=[...document.querySelectorAll("button")].find(x=>(x.title||"").includes("设置"));b&&b.click();return 1;})()');
  await new Promise((r) => setTimeout(r, 700));
  await win.webContents.executeJavaScript('(()=>{const t=[...document.querySelectorAll(".settings-section-tab")].find(x=>x.textContent.includes("模型"));t&&t.click();return 1;})()');
  await new Promise((r) => setTimeout(r, 800));
  await win.webContents.executeJavaScript('(()=>{const btn=[...document.querySelectorAll(".mdl-action")].find(x=>x.textContent.includes("编辑"));btn&&btn.click();return 1;})()');
  await new Promise((r) => setTimeout(r, 700));
  await win.webContents.executeJavaScript("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))");
  const info = await win.webContents.executeJavaScript(
    'JSON.stringify({dialog: !!document.querySelector(".mdl-dialog"), inputs: document.querySelectorAll(".mdl-dialog input").length, selects: document.querySelectorAll(".mdl-dialog select").length, agents: document.querySelectorAll(".mdl-agent-chip").length})'
  );
  console.log("dialog:", info);
  const img = await win.webContents.capturePage();
  fs.writeFileSync("build/shot-dialog.png", img.toPNG());
  console.log("saved");
  app.exit(0);
});
