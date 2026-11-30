import { app, BrowserWindow } from "electron";

// Does the draft clear after a send? Compare the Enter path with the button path.
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1400, height: 900, show: false });
  await win.loadURL("http://127.0.0.1:5178");
  await new Promise((r) => setTimeout(r, 2500));

  const out = await win.webContents.executeJavaScript(`(async () => {
    const el = document.querySelector(".composer-field [contenteditable]");
    el.focus();
    document.execCommand("insertText", false, "按钮测试");
    await new Promise(r => setTimeout(r, 400));
    const btn = document.querySelector(".composer-send");
    const disabledBefore = btn.disabled;
    btn.click();
    await new Promise(r => setTimeout(r, 2500));
    return JSON.stringify({
      disabledBefore,
      textAfter: el.textContent,
      btnDisabledAfter: document.querySelector(".composer-send").disabled,
      msgs: document.querySelectorAll(".msg").length,
    });
  })()`);
  console.log("button path:", out);
  app.exit(0);
});
