import { describe, it, expect } from "vitest";
import { AGENTS, agentNeedsWorkspace, getAgent } from "../src/core/agents";
import { visibleTools } from "../src/core/capability";

describe("built-in agents", () => {
  it("ships eight agents with unique ids", () => {
    expect(AGENTS).toHaveLength(8);
    expect(new Set(AGENTS.map((a) => a.id)).size).toBe(8);
  });

  it("gives every built-in agent a four-character name", () => {
    for (const agent of AGENTS) {
      expect([...agent.name].length, agent.id).toBe(4);
    }
  });

  it("lets every agent export a deliverable without exposing workspace writes", () => {
    for (const id of ["inspiration", "companion"] as const) {
      const agent = getAgent(id);
      expect(agent.tools).toEqual(["export_file", "generate_image"]);
      expect(agent.roots).toEqual([]);
      expect(agent.channelId).toBeNull();
      expect(agent.needsVision).toBe(false);
      expect(agent.produces).toBe("text");
    }
    for (const agent of AGENTS) expect(agent.tools).toContain("export_file");
  });

  it("offers image generation to every agent, not just the figure one", () => {
    for (const agent of AGENTS) {
      expect(visibleTools(agent), agent.id).toContain("generate_image");
    }
  });

  it("requires a workspace only for agents with workspace-scoped tools", () => {
    expect(agentNeedsWorkspace(getAgent("humanize"))).toBe(true);
    expect(agentNeedsWorkspace(getAgent("schedule"))).toBe(true);
    expect(agentNeedsWorkspace(getAgent("inspiration"))).toBe(false);
    expect(agentNeedsWorkspace(getAgent("companion"))).toBe(false);
    expect(agentNeedsWorkspace(getAgent("paper"))).toBe(true);
    expect(agentNeedsWorkspace(getAgent("slides"))).toBe(true);
  });

  it("every agent has at least one skill and a resolvable channel policy", () => {
    for (const a of AGENTS) {
      expect(a.skills.length).toBeGreaterThan(0);
      expect(a.channelId === null || typeof a.channelId === "string").toBe(true);
      // Null is the correct default: follow the active channel. A pinned vendor
    }
  });

  it("keeps academic tone out of general polishing and assigns it to paper writing", () => {
    expect(getAgent("humanize").skills).toEqual(["humanize-zh"]);
    expect(getAgent("paper").skills).toContain("tone-academic");
  });

  it("describes the file agent's current plan-only organization capability", () => {
    expect(getAgent("files").tagline).toContain("整理方案");
    expect(getAgent("files").tools).not.toContain("move");
    expect(getAgent("files").tools).not.toContain("rename");
  });

  it("the chat-only agent exposes no file-writing tools", () => {
    const humanize = getAgent("humanize");
    expect(visibleTools(humanize)).not.toContain("write");
    expect(visibleTools(humanize)).not.toContain("delete");
    expect(visibleTools(humanize)).not.toContain("bash");
  });

  it("the figure agent gets python but not a general shell", () => {
    const tools = visibleTools(getAgent("figure"));
    expect(tools).toContain("bash:python");
    expect(tools).not.toContain("bash");
  });

  it("only the file agent may delete", () => {
    const withDelete = AGENTS.filter((a) => visibleTools(a).includes("delete")).map((a) => a.id);
    expect(withDelete).toEqual(["files"]);
  });

  it("every agent that writes files declares a workspace root", () => {
    for (const a of AGENTS) {
      if (visibleTools(a).includes("write")) {
        expect(a.roots.length).toBeGreaterThan(0);
      }
    }
  });

  it("getAgent throws on an unknown id", () => {
    // @ts-expect-error deliberately invalid
    expect(() => getAgent("nope")).toThrow();
  });
});
