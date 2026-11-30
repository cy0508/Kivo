import { describe, it, expect } from "vitest";

/**
 * Guards the IPC surface must apply to renderer-supplied values.
 *
 * The renderer is not trusted input: a compromised or buggy renderer can send
 * any shape. These assertions describe the validation each handler needs; they
 * run against the pure validators so they do not need an Electron runtime.
 */

import { isValidAgentId } from "../src/core/agents";
import { isValidDate, isValidTime } from "../src/core/ics";
import { resolveWithinRoots } from "../src/core/paths";

describe("agent id validation", () => {
  it("accepts a known id", () => {
    expect(isValidAgentId("humanize")).toBe(true);
  });

  it("rejects an unknown id", () => {
    expect(isValidAgentId("../../etc")).toBe(false);
    expect(isValidAgentId("")).toBe(false);
    expect(isValidAgentId(null)).toBe(false);
    expect(isValidAgentId({ id: "files" })).toBe(false);
  });
});

describe("calendar payload validation", () => {
  it("rejects an invalid date and time", () => {
    expect(isValidDate("2026-11-05")).toBe(true);
    expect(isValidDate("not-a-date")).toBe(false);
    expect(isValidTime("08:00")).toBe(true);
    expect(isValidTime("8:0")).toBe(false);
  });
});

describe("workspace path validation", () => {
  it("rejects a relative escape", () => {
    const r = resolveWithinRoots("../../secret", ["D:/work/proj"]);
    expect(r.ok).toBe(false);
  });
});
