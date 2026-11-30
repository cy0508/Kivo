import { afterEach, describe, expect, it, vi } from "vitest";
import { createWebBridge } from "../src/renderer/src/bridge";

class MockEventSource {
  static instances: MockEventSource[] = [];

  readonly listeners = new Map<string, ((event: { data: string }) => void)[]>();
  closed = false;
  readyState = 0;

  constructor(readonly url: string) {
    MockEventSource.instances.push(this);
  }

  addEventListener(event: string, listener: (event: { data: string }) => void, _options?: unknown) {
    const listeners = this.listeners.get(event) ?? [];
    listeners.push(listener);
    this.listeners.set(event, listeners);
  }

  close() {
    this.closed = true;
    this.readyState = 2;
  }

  emit(event: string, payload: unknown) {
    if (event === "open") this.readyState = 1;
    for (const listener of this.listeners.get(event) ?? []) {
      listener({ data: JSON.stringify(payload) });
    }
  }
}

describe("web bridge event delivery", () => {
  afterEach(() => {
    MockEventSource.instances = [];
    vi.unstubAllGlobals();
  });

  it("delivers only the event payload to subscribers for that session", () => {
    vi.stubGlobal("EventSource", MockEventSource);
    const bridge = createWebBridge();
    const firstSession: string[] = [];
    const secondSession: string[] = [];

    const stopFirst = bridge.onDelta("session-one", (chunk) => firstSession.push(chunk));
    const stopSecond = bridge.onDelta("session-two", (chunk) => secondSession.push(chunk));

    MockEventSource.instances[0]!.emit("delta", "first reply");
    MockEventSource.instances[1]!.emit("delta", "second reply");

    expect(firstSession).toEqual(["first reply"]);
    expect(secondSession).toEqual(["second reply"]);
    stopFirst();
    stopSecond();
  });

  it("delivers tool payloads and closes the stream after the last listener leaves", () => {
    vi.stubGlobal("EventSource", MockEventSource);
    const bridge = createWebBridge();
    const calls: { id: string; name: string }[] = [];
    const stop = bridge.onTool("session-tool", (call) => calls.push(call));
    const source = MockEventSource.instances[0]!;

    source.emit("tool", { id: "tool-1", name: "read_file" });
    stop();

    expect(calls).toEqual([{ id: "tool-1", name: "read_file" }]);
    expect(source.closed).toBe(true);
  });

  it("delivers real thinking deltas to the matching session", () => {
    vi.stubGlobal("EventSource", MockEventSource);
    const bridge = createWebBridge();
    const thoughts: string[] = [];
    const stop = bridge.onThinkingDelta("session-thought", (chunk) => thoughts.push(chunk));

    MockEventSource.instances[0]!.emit("thinking", "checking the input");

    expect(thoughts).toEqual(["checking the input"]);
    stop();
  });

  it("delivers compatibility notices through the session stream", () => {
    vi.stubGlobal("EventSource", MockEventSource);
    const bridge = createWebBridge();
    const notices: string[] = [];
    const stop = bridge.onCompatibilityNotice("session-notice", (notice) => notices.push(notice));

    MockEventSource.instances[0]!.emit("notice", "推理参数已自动关闭并重试。");

    expect(notices).toEqual(["推理参数已自动关闭并重试。"]);
    stop();
  });

  it("waits for the event stream and returns the complete HTTP reply", async () => {
    vi.stubGlobal("EventSource", MockEventSource);
    const fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify("complete reply"),
    }));
    vi.stubGlobal("fetch", fetch);
    const bridge = createWebBridge();
    const stop = bridge.onDelta("session-send", () => {});
    const source = MockEventSource.instances[0]!;
    const pending = bridge.send({
      sessionId: "session-send",
      agentId: "humanize",
      prompt: "hello",
      workspace: "",
    });

    expect(fetch).not.toHaveBeenCalled();
    source.emit("open", null);
    await expect(pending).resolves.toBe("complete reply");
    expect(fetch).toHaveBeenCalledOnce();
    stop();
  });

});
