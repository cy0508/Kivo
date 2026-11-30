import { app, BrowserWindow } from "electron";

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1783, height: 1048, show: false });
  const errors = [];
  win.webContents.on("console-message", (_e, _level, message) => {
    if (/error|Error|Failed|TypeError|ReferenceError/i.test(message)) {
      errors.push(String(message).slice(0, 220));
    }
  });
  await win.loadURL("http://127.0.0.1:5178");
  await new Promise((r) => setTimeout(r, 2500));
  await win.webContents.executeJavaScript("(()=>{const b=[...document.querySelectorAll('button')].find(x=>(x.title||'').includes('设置'));b&&b.click();return 1;})()");
  await new Promise((r) => setTimeout(r, 900));
  const info = await win.webContents.executeJavaScript(
    "JSON.stringify({tabs: [...document.querySelectorAll('.settings-section-tab')].map(x=>x.textContent.trim())})"
  );
  console.log("tabs:", info);
  console.log("errors:", JSON.stringify(errors.slice(0, 5), null, 1));
  app.exit(0);
});