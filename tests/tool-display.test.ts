import { describe, it, expect } from "vitest";
import { errorHeadline, ERROR_HEADLINE_MAX } from "../src/core/toolDisplay";

describe("errorHeadline", () => {
  it("returns null for a missing or blank output", () => {
    expect(errorHeadline(undefined)).toBeNull();
    expect(errorHeadline("")).toBeNull();
    expect(errorHeadline("\n\n   \n")).toBeNull();
  });

  it("takes the first non-empty line", () => {
    expect(errorHeadline("\npath rejected: outside workspace\nstack…")).toBe(
      "path rejected: outside workspace",
    );
  });

  it("keeps a short message intact", () => {
    expect(errorHeadline("old text not found in file")).toBe("old text not found in file");
  });

  it("truncates a long line with an ellipsis", () => {
    const long = "x".repeat(400);
    const out = errorHeadline(long)!;
    expect(out.length).toBe(ERROR_HEADLINE_MAX + 1);
    expect(out.endsWith("…")).toBe(true);
  });

  it("does not truncate exactly at the limit", () => {
    const exact = "y".repeat(ERROR_HEADLINE_MAX);
    expect(errorHeadline(exact)).toBe(exact);
  });

  it("handles windows line endings", () => {
    expect(errorHeadline("first\r\nsecond")).toBe("first");
  });

  it("preserves Chinese text without splitting a character", () => {
    const out = errorHeadline("文件过大，edit 会整份读入内存")!;
    expect(out).toBe("文件过大，edit 会整份读入内存");
  });

  it("accepts a custom limit", () => {
    expect(errorHeadline("abcdefgh", 4)).toBe("abcd…");
  });
});
