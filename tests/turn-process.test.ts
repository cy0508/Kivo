import { describe, it, expect } from "vitest";
import { summariseCalls } from "../src/renderer/src/TurnProcess";
import type { ToolCallState } from "../src/renderer/src/ToolCall";

/**
 * Turn summary line.
 *
 * This is the only thing visible for a settled turn, so it has to answer "what
 * did the agent do" without being opened. It must never overstate: a count that
 * does not match the rows inside is worse than no summary.
 */

const call = (
  name: string,
  status: ToolCallState["status"] = "ok",
): ToolCallState => ({ id: Math.random().toString(36), name, status });

describe("summariseCalls", () => {
  it("returns an empty string for no calls", () => {
    expect(summariseCalls([])).toBe("");
  });

  it("reports the step count", () => {
    expect(summariseCalls([call("read"), call("read")])).toContain("2 个步骤");
  });

  it("counts writes and edits together", () => {
    const out = summariseCalls([call("read"), call("write"), call("edit")]);
    expect(out).toContain("2 次写入");
  });

  it("does not mention writes when there were none", () => {
    expect(summariseCalls([call("read"), call("ls")])).not.toContain("写入");
  });

  it("counts failures", () => {
    expect(summariseCalls([call("read", "error")])).toContain("1 个失败");
  });

  it("counts running calls", () => {
    expect(summariseCalls([call("read", "running")])).toContain("1 个进行中");
  });

  it("omits zero-count categories entirely", () => {
    const out = summariseCalls([call("read")]);
    expect(out).not.toContain("0 ");
  });
});
