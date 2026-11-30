import { describe, it, expect } from "vitest";
import { toWorkEntry, summarise, type WorkEntry } from "../src/renderer/src/WorkPanel";
import type { ToolCallState } from "../src/renderer/src/ToolCall";

/**
 * Work panel derivation.
 *
 * The panel answers "what changed on disk", which is the question a transcript
 * cannot. Its value depends on being exact: a row that never happened is worse
 * than no panel at all, because the user would go looking for a file.
 */

const call = (name: string, target?: string): ToolCallState => ({
  id: "1",
  name,
  target,
  status: "ok",
});

describe("toWorkEntry", () => {
  it("maps each tool onto an action", () => {
    expect(toWorkEntry(call("read", "a.txt"))!.action).toBe("read");
    expect(toWorkEntry(call("write", "a.txt"))!.action).toBe("write");
    expect(toWorkEntry(call("edit", "a.txt"))!.action).toBe("edit");
    expect(toWorkEntry(call("delete", "a.txt"))!.action).toBe("delete");
    expect(toWorkEntry(call("run_script", "plot.py"))!.action).toBe("script");
    expect(toWorkEntry(call("ls", "."))!.action).toBe("list");
    expect(toWorkEntry(call("find", "*.md"))!.action).toBe("search");
    expect(toWorkEntry(call("grep", "TODO"))!.action).toBe("search");
  });

  it("returns null when there is no target to show", () => {
    // A row with no path would be unclickable and meaningless.
    expect(toWorkEntry(call("read"))).toBeNull();
    expect(toWorkEntry(call("read", "   "))).toBeNull();
  });

  it("keeps the path as given", () => {
    expect(toWorkEntry(call("write", "figures/plot.png"))!.path).toBe("figures/plot.png");
  });
});

describe("summarise", () => {
  const entry = (path: string, action: WorkEntry["action"], at: number): WorkEntry => ({
    path,
    action,
    at,
  });

  it("collapses repeated touches to the latest action", () => {
    const out = summarise([
      entry("a.txt", "read", 1),
      entry("a.txt", "write", 2),
      entry("a.txt", "read", 3),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]!.action).toBe("read");
  });

  it("keeps a delete even if the file is touched again", () => {
    // The file is gone; a later read of the same path is not a resurrection.
    const out = summarise([entry("a.txt", "delete", 1), entry("a.txt", "read", 2)]);
    expect(out).toHaveLength(1);
    expect(out[0]!.action).toBe("delete");
  });

  it("lets a write override an earlier delete", () => {
    const out = summarise([entry("a.txt", "delete", 1), entry("a.txt", "write", 2)]);
    expect(out[0]!.action).toBe("write");
  });

  it("orders newest first", () => {
    const out = summarise([entry("a", "read", 1), entry("b", "write", 5), entry("c", "edit", 3)]);
    expect(out.map((e) => e.path)).toEqual(["b", "c", "a"]);
  });

  it("returns an empty list for no calls", () => {
    expect(summarise([])).toEqual([]);
  });
});
