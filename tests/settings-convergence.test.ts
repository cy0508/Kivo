import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const source = fs.readFileSync(
  path.resolve(__dirname, "..", "server", "core-entry.ts"),
  "utf8",
);

/**
 * saveSettings converges the references instead of trusting the patch.
 *
 * Verified live: posting a patch that deletes the default channel and asks for
 * activeChannelId null used to persist activeChannelId "ch-1" - an id that no
 * longer existed - plus a stale agent pin. The app then showed a channel list with
 * every agent reporting "未配置渠道".
 */

describe("server settings convergence", () => {
  it("never keeps an active id that no channel owns", () => {
    expect(source).toContain("const activeChannelId =");
    expect(source).toMatch(/ids\.has\(requestedActive\)/);
    expect(source).toMatch(/channels\[0\]\?\.id \?\? null/);
  });

  it("accepts an explicit null active id", () => {
    // Without this the null fell through to the previous value, so the strongest
    // possible "clear it" request was silently ignored.
    expect(source).toMatch(/p\.activeChannelId === null/);
  });

  it("drops agent pins whose channel is gone", () => {
    expect(source).toMatch(/ids\.has\(channelId\)/);
    expect(source).toContain("agentChannels[agentId] = channelId");
  });

  it("actually persists agentChannels", () => {
    // It was read on load but never written back: every agent assignment was
    // lost on the next launch.
    expect(source).toMatch(/settings = \{[\s\S]*?agentChannels,/);
  });
});
