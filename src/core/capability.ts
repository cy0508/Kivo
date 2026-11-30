/**
 * Capability layer — pi-native semantics.
 *
 * Pi has no per-call approval prompt. What it does have is: an explicit
 * decision about which tools are enabled, a workspace boundary, and the
 * operating-system permissions of the process. This module mirrors that.
 *
 * The important property is that a tool an agent did not declare is not
 * "rejected when called" — it is never shown to the model at all.
 */

export type AgentPolicy = {
  name: string;
  tools: readonly string[];
  deny?: readonly string[];
  roots: readonly string[];
};

export type ToolCheck = { ok: true } | { ok: false; reason: "tool-not-allowed" | "tool-denied" };

export function checkToolAllowed(policy: AgentPolicy, tool: string): ToolCheck {
  if (policy.deny?.includes(tool)) return { ok: false, reason: "tool-denied" };
  if (!policy.tools.includes(tool)) return { ok: false, reason: "tool-not-allowed" };
  return { ok: true };
}

/** The tool list handed to the model for this agent. */
export function visibleTools(policy: AgentPolicy): string[] {
  const denied = new Set(policy.deny ?? []);
  return policy.tools.filter((tool) => !denied.has(tool));
}
