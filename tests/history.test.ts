import { describe, it, expect } from "vitest";
import { toHistory } from "../src/core/history";

describe("toHistory", () => {
  it("keeps user and assistant turns in order", () => {
    const h = toHistory([
      { role: "user", text: "问" },
      { role: "assistant", text: "答" },
    ]);
    expect(h).toEqual([
      { role: "user", text: "问" },
      { role: "assistant", text: "答" },
    ]);
  });

  it("drops tool entries", () => {
    const h = toHistory([
      { role: "user", text: "问" },
      { role: "tool", text: "工具输出" },
      { role: "assistant", text: "答" },
    ]);
    expect(h.map((m) => m.role)).toEqual(["user", "assistant"]);
  });

  it("drops recorded failures so the model does not imitate them", () => {
    const h = toHistory([
      { role: "user", text: "问" },
      { role: "assistant", text: "本次生成失败：network down" },
    ]);
    expect(h).toHaveLength(1);
    expect(h[0]!.role).toBe("user");
  });

  it("drops blank entries", () => {
    const h = toHistory([
      { role: "user", text: "问" },
      { role: "assistant", text: "   " },
    ]);
    expect(h).toHaveLength(1);
  });

  it("returns an empty list for an empty transcript", () => {
    expect(toHistory([])).toEqual([]);
  });

  it("preserves a message that merely mentions failure", () => {
    const h = toHistory([{ role: "assistant", text: "这次实验失败了，原因如下" }]);
    expect(h).toHaveLength(1);
  });
});
