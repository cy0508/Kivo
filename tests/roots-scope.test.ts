import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildTools } from "../src/core/agentTools";
import { getAgent } from "../src/core/agents";

/**
 * Agent roots are a write boundary, not a read fence.
 *
 * A figure agent needs to read the data file the student already has in the
 * workspace, then write the plot into its own subdirectory. Fencing reads to
 * `figures/` would make the agent unable to see the input it was asked to plot,
 * which is the whole task. These tests pin that asymmetry deliberately.
 */

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-roots-"));
  fs.writeFileSync(path.join(tmp, "data.csv"), "x,y\n1,2\n");
  fs.mkdirSync(path.join(tmp, "figures"), { recursive: true });
  fs.mkdirSync(path.join(tmp, "calendar"), { recursive: true });
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function tool(agentId: Parameters<typeof getAgent>[0], name: string) {
  const agent = getAgent(agentId);
  return buildTools(agent, { workspace: tmp, roots: agent.roots }).find((t) => t.name === name)!;
}

describe("figure agent scoping", () => {
  it("can read a data file outside its own figures directory", async () => {
    const r = await tool("figure", "read").execute("1", { path: "data.csv" } as any);
    expect(r.isError).toBeFalsy();
  });

  it("can write into figures/", async () => {
    const r = await tool("figure", "write").execute("2", { path: "figures/plot.txt", content: "x" } as any);
    expect(r.isError).toBeFalsy();
  });
});

describe("schedule output root", () => {
  it("anchors a relative schedule export directly inside calendar/", async () => {
    const r = await tool("schedule", "write").execute("schedule-1", {
      path: "schedule.ics",
      content: "BEGIN:VCALENDAR\\r\\nEND:VCALENDAR\\r\\n",
    } as any);

    expect(r.isError).toBeFalsy();
    expect(fs.readFileSync(path.join(tmp, "calendar", "schedule.ics"), "utf8"))
      .toBe("BEGIN:VCALENDAR\\r\\nEND:VCALENDAR\\r\\n");
    expect(fs.existsSync(path.join(tmp, "calendar", "calendar", "schedule.ics"))).toBe(false);
  });
});

describe("write boundary is still enforced", () => {
  it("anchors a relative write inside the agent's own directory", async () => {
    // A bare filename resolves against the agent's root, not the workspace root,
    // so the file lands in figures/ without the model needing to know the path.
    const r = await tool("figure", "write").execute("3", { path: "outside.txt", content: "x" } as any);
    expect(r.isError).toBeFalsy();
    expect(fs.existsSync(path.join(tmp, "figures", "outside.txt"))).toBe(true);
    expect(fs.existsSync(path.join(tmp, "outside.txt"))).toBe(false);
  });

  it("refuses an absolute write outside the agent's directory", async () => {
    const outside = path.join(tmp, "root-level.txt");
    const r = await tool("figure", "write").execute("3b", { path: outside, content: "x" } as any);
    expect(r.isError).toBe(true);
  });

  it("refuses a traversal out of the workspace on write", async () => {
    const r = await tool("figure", "write").execute("4", { path: "../../escape.txt", content: "x" } as any);
    expect(r.isError).toBe(true);
  });

  it("refuses a read outside the workspace", async () => {
    const outside = process.platform === "win32" ? "C:\\Windows\\win.ini" : "/etc/passwd";
    const r = await tool("figure", "read").execute("5", { path: outside } as any);
    expect(r.isError).toBe(true);
  });
});

describe("delete scoping", () => {
  it("only the files agent exposes delete at all", () => {
    expect(buildTools(getAgent("figure"), { workspace: tmp, roots: [] }).map((t) => t.name)).not.toContain("delete");
    expect(buildTools(getAgent("schedule"), { workspace: tmp, roots: [] }).map((t) => t.name)).not.toContain("delete");
  });
});
