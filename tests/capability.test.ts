import { describe, it, expect } from "vitest";
import { checkToolAllowed, visibleTools, type AgentPolicy } from "../src/core/capability";

const ROOT = process.platform === "win32" ? "C:\\work\\proj" : "/work/proj";

const policy = (over: Partial<AgentPolicy> = {}): AgentPolicy => ({
  name: "资料整理",
  tools: ["read", "write", "edit", "delete", "ls"],
  roots: [ROOT],
  ...over,
});

describe("checkToolAllowed", () => {
  it("allows a declared tool", () => {
    expect(checkToolAllowed(policy(), "read")).toEqual({ ok: true });
  });

  it("rejects a tool the agent never declared", () => {
    const r = checkToolAllowed(policy(), "bash");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("tool-not-allowed");
  });

  it("treats deny as authoritative even when also allowed", () => {
    const r = checkToolAllowed(policy({ tools: ["read", "write"], deny: ["write"] }), "write");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("tool-denied");
  });

  it("supports scoped bash variants", () => {
    const p = policy({ tools: ["bash:python"] });
    expect(checkToolAllowed(p, "bash:python")).toEqual({ ok: true });
    expect(checkToolAllowed(p, "bash").ok).toBe(false);
  });
});

describe("visibleTools", () => {
  it("exposes only declared tools to the model", () => {
    const p = policy({ tools: ["read", "ls"] });
    expect(visibleTools(p)).toEqual(["read", "ls"]);
  });

  it("hides denied tools from the model", () => {
    const p = policy({ tools: ["read", "write"], deny: ["write"] });
    expect(visibleTools(p)).toEqual(["read"]);
  });

  it("returns an empty list for a chat-only agent", () => {
    expect(visibleTools(policy({ tools: [] }))).toEqual([]);
  });
});
