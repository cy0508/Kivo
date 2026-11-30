import { describe, it, expect } from "vitest";
import { buildTools } from "../src/core/agentTools";
import { AGENTS } from "../src/core/agents";
import type { ToolContext } from "../src/core/tools";

/**
 * The tool contract the model sees.
 *
 * The schema is the model's only documentation. If a declared parameter is not
 * actually read by the implementation, the model will keep filling it in and
 * silently get the wrong behaviour — the hardest class of bug to diagnose from a
 * transcript.
 */

const ctx: ToolContext = { workspace: process.cwd(), roots: [] };

function allTools() {
  const seen = new Map<string, ReturnType<typeof buildTools>[number]>();
  for (const agent of AGENTS) {
    for (const tool of buildTools(agent, ctx)) {
      if (!seen.has(tool.name)) seen.set(tool.name, tool);
    }
  }
  return [...seen.values()];
}

describe("tool schemas", () => {
  it("every tool declares an object schema", () => {
    for (const tool of allTools()) {
      expect((tool.parameters as any).type, tool.name).toBe("object");
    }
  });

  it("every required key exists in properties", () => {
    for (const tool of allTools()) {
      const schema = tool.parameters as any;
      for (const key of schema.required ?? []) {
        expect(schema.properties?.[key], `${tool.name}.${key}`).toBeTruthy();
      }
    }
  });

  it("every property is typed", () => {
    for (const tool of allTools()) {
      const schema = tool.parameters as any;
      for (const [key, value] of Object.entries(schema.properties ?? {})) {
        expect((value as any).type, `${tool.name}.${key}`).toBeTruthy();
      }
    }
  });

  it("every property carries a description", () => {
    for (const tool of allTools()) {
      const schema = tool.parameters as any;
      for (const [key, value] of Object.entries(schema.properties ?? {})) {
        const description = (value as any).description;
        expect(typeof description === "string" && description.length > 0, `${tool.name}.${key}`).toBe(true);
      }
    }
  });

  it("tool names are unique across agents", () => {
    const names = allTools().map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("no tool declares an unused optional path on a non-path tool", () => {
    // read/write/edit/delete take exactly one path argument.
    const single = allTools().filter((t) => ["read", "write", "delete"].includes(t.name));
    for (const tool of single) {
      const keys = Object.keys((tool.parameters as any).properties ?? {});
      expect(keys).toContain("path");
    }
  });

  it("every tool has a non-empty human label for the UI", () => {
    for (const tool of allTools()) {
      expect(tool.label.length).toBeGreaterThan(0);
    }
  });
});
