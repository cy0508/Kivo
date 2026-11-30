import { app, BrowserWindow } from "electron";

const SCRIPT = [
  "(async () => {",
  "  const rows = [...document.querySelectorAll('.session-open')];",
  "  const target = rows.find(r => r.textContent.includes('长对话测试'));",
  "  target.click();",
  "  await new Promise(r => setTimeout(r, 1800));",
  "  const chat = document.querySelector('.chat');",
  "  const wrap = document.querySelector('.chat-wrap');",
  "  const msgs = document.querySelectorAll('.msg');",
  "  return JSON.stringify({",
  "    msgCount: msgs.length,",
  "    chatRect: chat ? chat.getBoundingClientRect().toJSON() : null,",
  "    wrapRect: wrap ? wrap.getBoundingClientRect().toJSON() : null,",
  "    chatScrollHeight: chat ? chat.scrollHeight : 0,",
  "    firstMsg: msgs[0] ? { text: msgs[0].innerText.slice(0,80), rect: msgs[0].getBoundingClientRect().toJSON() } : null,",
  "    chatChildren: chat ? [...chat.children].map(c => c.className).slice(0,5) : [],",
  "  });",
  "})()",
].join("\n");

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1440, height: 900, show: false });
  await win.loadURL("http://127.0.0.1:5178/");
  await new Promise((r) => setTimeout(r, 2200));
  console.log(await win.webContents.executeJavaScript(SCRIPT));
  app.exit(0);
});
