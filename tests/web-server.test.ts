import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * Web server contract.
 *
 * The browser build reuses every core module; only the transport differs. These
 * checks guard the properties that would silently break that: the server must not
 * be reachable off-host, it must refuse cross-origin page loads, and the renderer
 * must install its bridge before React mounts.
 */

const ROOT = path.resolve(__dirname, "..");
const server = fs.readFileSync(path.join(ROOT, "server/index.mjs"), "utf8");
const core = fs.readFileSync(path.join(ROOT, "server/core-entry.ts"), "utf8");
const bridge = fs.readFileSync(path.join(ROOT, "src/renderer/src/bridge.ts"), "utf8");
const main = fs.readFileSync(path.join(ROOT, "src/renderer/src/main.tsx"), "utf8");

describe("server safety", () => {
  it("binds to loopback only", () => {
    // This process reads and writes the user's files.
    expect(server).toMatch(/HOST\s*=\s*"127\.0\.0\.1"/);
    expect(server).not.toMatch(/0\.0\.0\.0/);
  });

  it("rejects a mismatched Host header", () => {
    // Stops the simplest DNS-rebinding shape against a local server.
    expect(server).toMatch(/forbidden host/);
  });

  it("rejects cross-origin browser writes", () => {
    expect(server).toMatch(/req\.headers\.origin/);
    expect(server).toMatch(/sec-fetch-site/);
    expect(server).toMatch(/application\/json/);
  });

  it("exposes per-session model selection through the web transport", () => {
    expect(server).toContain("/api/session-channel");
    expect(core).toContain("export function setSessionChannel");
    expect(bridge).toContain("setSessionChannel:");
    expect(server).toContain("/api/session-reasoning");
    expect(core).toContain("export function setSessionReasoning");
    expect(bridge).toContain("setSessionReasoning:");
  });

  it("exposes session archive, pin, and restore views through the web transport", () => {
    for (const route of [
      "/api/sessions-view",
      "/api/session-archive",
      "/api/session-pin",
      "/api/session-restore-archive",
      "/api/session-restore-deleted",
    ]) {
      expect(server, route).toContain(route);
    }
    expect(core).toContain("export function sessionsView");
    expect(core).toContain("export function archiveSession");
    expect(core).toContain("export function pinSession");
    expect(bridge).toContain("restoreDeletedSession:");
  });

  it("validates a browser-selected workspace path on the local server", () => {
    expect(server).toContain('case "/api/pick-workspace"');
    expect(core).toContain("return requireWorkspaceDirectory(body.path)");
    expect(bridge).toContain('call("/api/pick-workspace", { path: path.trim() })');
  });

  it("allows chat-only agents without a workspace while protecting tool agents", () => {
    expect(core).toContain("agentNeedsWorkspace(agent)");
    expect(core).toContain('if (typeof body.workspace !== "string") throw new Error("工作区无效")');
    expect(core).toContain('if (agentNeedsWorkspace(agent) && !body.workspace) throw new Error("未选择工作区")');
    expect(core).toContain('if (agentNeedsWorkspace(agent) && !workspace) throw new Error("未选择工作区")');
  });

  it("confines static serving to the build directory", () => {
    expect(server).toMatch(/startsWith\(path\.resolve\(dist\)/);
    expect(server).toMatch(/403/);
  });

  it("caps request bodies", () => {
    expect(server).toMatch(/2 \* 1024 \* 1024/);
    expect(server).toContain("const MAX_SEND_BODY_BYTES = 176 * 1024 * 1024");
    expect(server).toContain('url.pathname === "/api/send" ? MAX_SEND_BODY_BYTES');
  });

  it("sends a heartbeat so idle streams are not dropped", () => {
    expect(server).toMatch(/setInterval\(.*ping/s);
  });

  it("protects SSE streams with the same origin and session guards as API calls", () => {
    expect(server).toContain('if (!isTrustedBrowserApiRequest(req))');
    expect(server).toContain('invalid session id');
  });

  it("wires the web chat through the shared trash directory", () => {
    expect(core).toContain('trashDir: path.join(DATA_DIR, "trash")');
  });

  it("cleans up closed SSE responses before the next heartbeat", () => {
    expect(server).toContain('res.destroyed || res.writableEnded');
    expect(server).toContain('res.on("error", cleanup)');
  });

  it("waits for the web event stream before sending a turn", () => {
    expect(bridge).toContain("setTimeout(() => {");
    expect(bridge).toContain("实时连接建立超时，请重试");
    expect(bridge).toContain("await waitForStream(stream)");
  });
});

describe("bridge parity", () => {
  it("installs the bridge before React mounts", () => {
    const bridgeAt = main.indexOf("createWebBridge()");
    const mountAt = main.indexOf("createRoot(");
    expect(bridgeAt).toBeGreaterThan(-1);
    expect(bridgeAt).toBeLessThan(mountAt);
  });

  it("does not override an existing window.unix", () => {
    // Electron's preload already installed one; replacing it would route IPC
    // calls over HTTP from inside the desktop app.
    expect(main).toMatch(/!window\.unix/);
  });

  it("covers every method the desktop surface exposes", () => {
    const envTypes = fs.readFileSync(path.join(ROOT, "src/renderer/src/env.d.ts"), "utf8");
    const declared = [...envTypes.matchAll(/^\s{6}(\w+):/gm)].map((m) => m[1]!);
    expect(declared.length).toBeGreaterThan(15);
    for (const name of declared) {
      expect(bridge, `bridge missing ${name}`).toContain(name);
    }
  });
});
