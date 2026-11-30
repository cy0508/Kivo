import { describe, it, expect } from "vitest";
import { buildTools } from "../src/core/agentTools";
import { buildSystemPrompt, toolDisplayName } from "../src/core/prompt";
import { AGENTS } from "../src/core/agents";

/**
 * The prompt and the tool registry must agree on names.
 *
 * If the prompt advertises a name that was never registered, the model emits a
 * call that cannot resolve and the turn fails with a confusing "unknown tool"
 * error — and the transcript gives no hint that the prompt was the cause.
 */

const ctx = { workspace: process.cwd(), roots: [] as string[] };

describe("prompt/registry agreement", () => {
  it("every tool advertised in the prompt is actually registered", () => {
    for (const agent of AGENTS) {
      const registered = new Set(buildTools(agent, ctx).map((t) => t.name));
      const prompt = buildSystemPrompt(agent, {}, "D:/w");

      for (const id of agent.tools) {
        const advertised = toolDisplayName(id);
        expect(registered.has(advertised), `${agent.id}: ${advertised} not registered`).toBe(true);
        expect(prompt).toContain(`- ${advertised}`);
      }
    }
  });

  it("does not advertise the capability id when it differs from the tool name", () => {
    const agent = AGENTS.find((a) => a.tools.includes("bash:python"))!;
    const prompt = buildSystemPrompt(agent, {}, "D:/w");
    expect(prompt).not.toContain("bash:python");
  });

  it("toolDisplayName is identity for names that already match", () => {
    expect(toolDisplayName("read")).toBe("read");
    expect(toolDisplayName("bash:python")).toBe("run_script");
    expect(toolDisplayName("export_file")).toBe("export_file");
    expect(toolDisplayName("attach_file")).toBe("attach_file");
    expect(toolDisplayName("unknown")).toBe("unknown");
  });
});
