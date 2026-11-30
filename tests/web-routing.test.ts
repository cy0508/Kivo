import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * Web server routing.
 *
 * The routes table calls its handlers with no arguments, so a POST handler placed
 * there receives `undefined` for its body and fails at `body.name` with a 500 that
 * says nothing about the cause. That is exactly what happened to trash/restore:
 * the endpoint existed, the UI called it, and it always answered "回收站中没有这一项".
 */

const SRC = path.resolve(__dirname, "../server/index.mjs");
const src = fs.readFileSync(SRC, "utf8");

describe("route table", () => {
  it("only holds GET handlers", () => {
    // A POST key here would be called without a body and silently misbehave.
    const table = src.slice(src.indexOf("const routes = {"), src.indexOf("async function handleApi"));
    const keys = [...table.matchAll(/"([A-Z]+) \/api\/[^"]*"/g)].map((m) => m[1]);
    expect(keys.length).toBeGreaterThan(5);
    expect(keys.every((k) => k === "GET")).toBe(true);
  });

  it("every POST path in the table also appears in the switch", () => {
    const table = src.slice(src.indexOf("const routes = {"), src.indexOf("async function handleApi"));
    const posts = [...table.matchAll(/"POST \/api\/([^"]*)"/g)].map((m) => m[1]);
    const switchBody = src.slice(src.indexOf("if (req.method === \"POST\")"));
    const missing = posts.filter((p) => !switchBody.includes(`case "/api/${p}"`));
    expect(missing, `POST without a switch case: ${missing.join(", ")}`).toEqual([]);
  });

  it("the trash endpoints are reachable both ways", () => {
    // Listing is a GET; restore and purge need a body or side effect handling.
    expect(src).toContain('"GET /api/trash"');
    expect(src).toContain('case "/api/trash/restore"');
    expect(src).toContain('case "/api/trash/purge"');
  });

  it("routes bounded workspace file reads through the shared core", () => {
    const core = fs.readFileSync(path.resolve(__dirname, "../server/core-entry.ts"), "utf8");
    const bridge = fs.readFileSync(path.resolve(__dirname, "../src/renderer/src/bridge.ts"), "utf8");
    expect(src).toContain('case "/api/read-workspace-file"');
    expect(core).toContain("readWorkspaceFile");
    expect(bridge).toContain("readWorkspaceFile:");
  });
});

describe("request body", () => {
  it("is decoded as utf-8, not latin1", () => {
    // A Chinese filename in the trash would otherwise never match its entry.
    expect(src).toContain('Buffer.concat(chunks).toString("utf8")');
  });

  it("is capped so a runaway body cannot fill memory", () => {
    expect(src).toMatch(/async function readJson\(req, maxBytes = 2 \* 1024 \* 1024\)/);
    expect(src).toContain("if (size > maxBytes) throw new Error(\"请求体过大\")");
    expect(src).toContain('url.pathname === "/api/generate-image" ? 18 * 1024 * 1024');
    expect(src).toContain("const MAX_SEND_BODY_BYTES = 176 * 1024 * 1024");
    expect(src).toContain('url.pathname === "/api/send" ? MAX_SEND_BODY_BYTES');
  });
});
