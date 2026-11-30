#!/usr/bin/env node
/**
 * Build preflight.
 *
 * The installer build failed silently once because the C: drive had 0.4 GB free:
 * NSIS wrote a truncated payload, the installed app exited on launch with no
 * window and no message, and the missing files looked like a packaging
 * configuration bug. Nothing in the build log mentioned disk space.
 *
 * This runs before packaging and refuses to start with an actionable message.
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

/** Bytes the packaging step needs beyond what is already on disk. */
const REQUIRED_FREE_BYTES = 3 * 1024 * 1024 * 1024; // 3 GB

function freeBytesOf(dir) {
  try {
    if (process.platform === "win32") {
      const drive = path.parse(path.resolve(dir)).root.replace(/\\$/, "");
      const out = execFileSync(
        "powershell",
        ["-NoProfile", "-Command", `(Get-PSDrive -Name '${drive.replace(":", "")}').Free`],
        { encoding: "utf8" },
      ).trim();
      return Number(out);
    }
    const stat = fs.statfsSync(dir);
    return Number(stat.bavail) * Number(stat.bsize);
  } catch {
    return null;
  }
}

const target = process.cwd();
const free = freeBytesOf(target);

if (free === null) {
  console.log("preflight: 无法读取磁盘剩余空间，跳过检查");
  process.exit(0);
}

const gb = (free / 1024 ** 3).toFixed(2);
if (free < REQUIRED_FREE_BYTES) {
  console.error(
    `\n打包中止：磁盘剩余 ${gb} GB，至少需要 ${REQUIRED_FREE_BYTES / 1024 ** 3} GB。\n\n` +
      `空间不足时 NSIS 会写出残缺的安装包，症状是安装后应用启动即退、\n` +
      `无窗口无报错，看起来像打包配置问题，实际与配置无关。\n\n` +
      `可清理: %LOCALAPPDATA%\\electron, %LOCALAPPDATA%\\npm-cache, %TEMP%\n`,
  );
  process.exit(1);
}

console.log(`preflight: 磁盘剩余 ${gb} GB，通过`);
