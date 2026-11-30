import { describe, it, expect } from "vitest";
import { checkPattern } from "../src/core/regexSafety";

/**
 * ReDoS guard.
 *
 * The measured baseline: `(a+)+$` against 28 characters takes ~22 seconds. A line
 * length cap cannot prevent that, so the pattern shape itself has to be refused.
 */

describe("rejects catastrophic shapes", () => {
  const dangerous = [
    "(a+)+$",
    "(a*)*",
    "(a|a)+",
    "(\\w+)*x",
    "((ab)+)+",
    "(.*a){20}",
  ];

  for (const pattern of dangerous) {
    it(`refuses ${pattern}`, () => {
      expect(checkPattern(pattern).ok).toBe(false);
    });
  }
});

describe("accepts ordinary searches", () => {
  const safe = [
    "TODO",
    "function\\s+\\w+",
    "^import .* from",
    "error|warning",
    "\\d{4}-\\d{2}-\\d{2}",
    "[A-Z][a-z]+",
    "console\\.log\\(",
  ];

  for (const pattern of safe) {
    it(`allows ${pattern}`, () => {
      expect(checkPattern(pattern).ok).toBe(true);
    });
  }
});

describe("bounds", () => {
  it("rejects an over-long pattern", () => {
    expect(checkPattern("a".repeat(600)).ok).toBe(false);
  });

  it("explains why rather than failing silently", () => {
    const result = checkPattern("(a+)+");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason.length).toBeGreaterThan(10);
  });
});
