import { app, BrowserWindow } from "electron";

// Verify Enter actually sends: type into the composer, dispatch a real Enter
// keydown, and watch the draft clear (which only happens on send).
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1400, height: 900, show: false });
  await win.loadURL("http://127.0.0.1:5178");
  await new Promise((r) => setTimeout(r, 2500));

  const before = await win.webContents.executeJavaScript(
    "(()=>{const el=document.querySelector('.composer-field [contenteditable]');if(!el)return 'no editor';el.focus();return el.getAttribute('contenteditable');})()"
  );
  console.log("editor:", before);

  // Type through the editor so React state updates, then press Enter.
  const result = await win.webContents.executeJavaScript(`(async () => {
    const el = document.querySelector(".composer-field [contenteditable]");
    el.focus();
    document.execCommand("insertText", false, "回车测试");
    await new Promise(r => setTimeout(r, 300));
    const field = document.querySelector(".composer-field");
    const ev = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    field.dispatchEvent(ev);
    await new Promise(r => setTimeout(r, 2500));
    return JSON.stringify({ text: el.textContent, prevented: ev.defaultPrevented, msgs: document.querySelectorAll(".msg").length });
  })()`);
  console.log("after enter:", result);
  app.exit(0);
});

