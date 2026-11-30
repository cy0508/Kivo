import { app, BrowserWindow } from "electron";
import fs from "node:fs";

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1783, height: 1048, show: false });
  await win.loadURL("http://127.0.0.1:5178");
  await new Promise((r) => setTimeout(r, 2600));
  const info = await win.webContents.executeJavaScript('JSON.stringify({chip: !!document.querySelector(".chan-picker"), ctx: !!document.querySelector(".ctx"), chipText: document.querySelector(".chan-picker-label")?.textContent, ctxText: document.querySelector(".ctx-percent")?.textContent})');
  console.log("probe:", info);
  await win.webContents.executeJavaScript("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))");
  const img = await win.webContents.capturePage();
  fs.writeFileSync("build/shot-composer.png", img.toPNG());

  // 打开渠道菜单
  await win.webContents.executeJavaScript('(()=>{document.querySelector(".chan-picker button")?.click();return 1})()');
  await new Promise((r) => setTimeout(r, 500));
  await win.webContents.executeJavaScript("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))");
  const menu = await win.webContents.executeJavaScript('JSON.stringify({open: !!document.querySelector(".chan-menu"), items: [...document.querySelectorAll(".chan-item-name")].map(x=>x.textContent)})');
  console.log("menu:", menu);
  const img2 = await win.webContents.capturePage();
  fs.writeFileSync("build/shot-chanmenu.png", img2.toPNG());

  // 关菜单，开上下文面板
  await win.webContents.executeJavaScript('(()=>{document.querySelector(".chan-picker button")?.click();return 1})()');
  await new Promise((r) => setTimeout(r, 300));
  await win.webContents.executeJavaScript('(()=>{document.querySelector(".ctx-trigger")?.click();return 1})()');
  await new Promise((r) => setTimeout(r, 500));
  await win.webContents.executeJavaScript("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))");
  const panel = await win.webContents.executeJavaScript('JSON.stringify({open: !!document.querySelector(".ctx-panel"), remaining: document.querySelector(".ctx-remaining-value")?.textContent, numbers: document.querySelector(".ctx-numbers")?.textContent})');
  console.log("panel:", panel);
  const img3 = await win.webContents.capturePage();
  fs.writeFileSync("build/shot-ctxpanel.png", img3.toPNG());
  app.exit(0);
});
