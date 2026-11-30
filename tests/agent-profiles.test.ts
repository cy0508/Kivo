import { describe, expect, it } from "vitest";
import {
  AGENT_AVATAR_OPTIONS,
  defaultAgentAvatar,
  parseAgentProfiles,
} from "../src/renderer/src/agentProfiles";

describe("agent avatar options", () => {
  it("offers the eight front-facing source images and no back-facing image", () => {
    expect(AGENT_AVATAR_OPTIONS).toHaveLength(8);
    expect(AGENT_AVATAR_OPTIONS.map((option) => option.label)).not.toContain("背面");
    expect(AGENT_AVATAR_OPTIONS.every((option) => option.src.endsWith(".webp"))).toBe(true);
  });

  it("assigns distinct defaults to the built-in agents", () => {
    const ids = ["humanize", "figure", "files", "schedule", "inspiration", "companion", "paper", "slides"];
    const defaults = ids.map(defaultAgentAvatar);
    expect(new Set(defaults).size).toBe(ids.length);
    expect(defaults.every((src) => AGENT_AVATAR_OPTIONS.some((option) => option.src === src))).toBe(true);
  });
});

describe("stored agent profiles", () => {
  it("returns an empty profile set for malformed or non-object data", () => {
    expect(parseAgentProfiles("not json")).toEqual({});
    expect(parseAgentProfiles("[]")).toEqual({});
  });

  it("trims names and accepts only bundled avatar paths", () => {
    const [firstAvatar] = AGENT_AVATAR_OPTIONS;
    expect(parseAgentProfiles(JSON.stringify({
      figure: { name: "  研究绘图  ", avatar: firstAvatar.src },
      files: { name: "   ", avatar: "https://example.com/avatar.png" },
    }))).toEqual({
      figure: { name: "研究绘图", avatar: firstAvatar.src },
    });
  });
});
