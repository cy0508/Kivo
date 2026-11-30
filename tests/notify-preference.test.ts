import { describe, it, expect } from "vitest";
import { NOTIFY_MIN_TURN_MS, notificationPreview } from "../src/renderer/src/notifyPreference";

describe("completion notifications", () => {
  it("only bothers the user for turns long enough to have left the window", () => {
    expect(NOTIFY_MIN_TURN_MS).toBeGreaterThanOrEqual(10_000);
  });

  it("collapses whitespace so the banner is one line", () => {
    expect(notificationPreview("第一行\n\n第二行   第三行")).toBe("第一行 第二行 第三行");
  });

  it("clips a long reply at a word-ish boundary with an ellipsis", () => {
    const preview = notificationPreview("很长的回复".repeat(60), 40);
    expect(preview.length).toBeLessThanOrEqual(41);
    expect(preview.endsWith("…")).toBe(true);
  });

  it("falls back to a status line when the reply is empty", () => {
    expect(notificationPreview("   ")).toBe("回复已完成。");
  });
});
