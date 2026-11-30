import { describe, it, expect } from "vitest";
import { runOfflineTurn, type ChatDeps } from "../src/main/chat";
import { getAgent } from "../src/core/agents";

/**
 * Cancellation.
 *
 * The offline path is scripted, which makes it the only turn that can be tested
 * without a provider. It still exercises the same contract the UI relies on:
 * aborting stops delivery of further deltas and the text already shown is
 * returned so it can be persisted.
 */

function deps(signal?: AbortSignal) {
  const deltas: string[] = [];
  let done = "";
  const d: ChatDeps = {
    agent: getAgent("humanize"),
    skills: {},
    workspace: process.cwd(),
    onDelta: (t) => deltas.push(t),
    onDone: (full) => (done = full),
    onError: () => {},
    signal,
  };
  return { d, deltas, getDone: () => done };
}

describe("offline turn cancellation", () => {
  it("delivers every chunk when not aborted", async () => {
    const { d, deltas } = deps();
    const reply = await runOfflineTurn(d, "测试");
    expect(deltas.length).toBeGreaterThan(1);
    expect(deltas.join("")).toBe(reply);
  }, 20_000);

  it("stops delivering chunks once aborted", async () => {
    const controller = new AbortController();
    const { d, deltas } = deps(controller.signal);

    const promise = runOfflineTurn(d, "测试");
    // Let a few chunks through, then cancel.
    await new Promise((r) => setTimeout(r, 60));
    const atAbort = deltas.length;
    controller.abort();
    await promise;

    expect(deltas.length).toBeLessThanOrEqual(atAbort + 1);
    // Some text was produced before the stop, so the user keeps what they saw.
    expect(deltas.length).toBeGreaterThan(0);
  }, 20_000);

  it("returns immediately when the signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const { d, deltas } = deps(controller.signal);

    await runOfflineTurn(d, "测试");
    expect(deltas.length).toBeLessThanOrEqual(1);
  }, 20_000);
});
