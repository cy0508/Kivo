import { describe, expect, it, vi } from "vitest";
import type { CredentialStore } from "../src/core/credentials";
import { AuthFlowManager, createPiCredentialStore, piCredentialStorageKey } from "../src/core/piAuth";

function memoryCredentialStore(): { store: CredentialStore; values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    store: {
      get: (key) => values.get(key),
      set: (key, value) => values.set(key, value),
      delete: (key) => values.delete(key),
      has: (key) => values.has(key),
      status: (key) => (values.has(key) ? "ok" : "missing"),
      isEncrypted: () => true,
    },
  };
}

describe("Pi credential adapter", () => {
  it("round-trips typed credentials but lists only non-secret metadata", async () => {
    const backing = memoryCredentialStore();
    const store = createPiCredentialStore(backing.store, () => ["openai"]);

    await store.modify("openai", async () => ({ type: "api_key", key: "sk-private" }));

    expect(await store.read("openai")).toEqual({ type: "api_key", key: "sk-private" });
    expect(await store.list()).toEqual([{ providerId: "openai", type: "api_key" }]);
    expect(backing.values.get(piCredentialStorageKey("openai"))).toContain("sk-private");
  });

  it("serializes concurrent updates and supports logout", async () => {
    const backing = memoryCredentialStore();
    const store = createPiCredentialStore(backing.store, () => ["anthropic"]);
    const seen: string[] = [];

    await Promise.all([
      store.modify("anthropic", async (current) => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        seen.push(current?.type ?? "empty");
        return { type: "api_key", key: "first" };
      }),
      store.modify("anthropic", async (current) => {
        seen.push(current?.type ?? "empty");
        return { type: "oauth", access: "access", refresh: "refresh", expires: 123 };
      }),
    ]);

    expect(seen).toEqual(["empty", "api_key"]);
    expect(await store.read("anthropic")).toMatchObject({ type: "oauth", access: "access" });
    await store.delete("anthropic");
    expect(await store.read("anthropic")).toBeUndefined();
  });
});

describe("provider login interaction queue", () => {
  it("surfaces provider messages and resolves a secret prompt without returning secrets", async () => {
    const manager = new AuthFlowManager(async (_providerId, _type, interaction) => {
      interaction.notify({
        type: "auth_url",
        url: "https://login.example.test/",
        instructions: "Continue in your browser",
      });
      const value = await interaction.prompt({ type: "secret", message: "API key" });
      return { type: "api_key", key: value };
    });

    const id = manager.start("provider", "api_key");
    await vi.waitFor(() => expect(manager.read(id, 0).events).toHaveLength(2));
    const pending = manager.read(id, 0);
    expect(pending.events[0]).toMatchObject({ kind: "notify", event: { type: "auth_url" } });
    expect(pending.events[1]).toMatchObject({ kind: "prompt", prompt: { type: "secret" } });

    expect(manager.answer(id, pending.events[1]!.id, "sk-private")).toBe(true);
    await vi.waitFor(() => expect(manager.read(id, pending.cursor).status).toBe("complete"));
    expect(JSON.stringify(manager.read(id, 0))).not.toContain("sk-private");
  });

  it("cancels a pending prompt and rejects a prompt id from another flow", async () => {
    const manager = new AuthFlowManager(async (_providerId, _type, interaction) => {
      await interaction.prompt({ type: "manual_code", message: "Enter code" });
    });
    const id = manager.start("provider", "oauth");
    await vi.waitFor(() => expect(manager.read(id, 0).events).toHaveLength(1));
    const prompt = manager.read(id, 0).events[0]!;

    expect(manager.answer(id, prompt.id + 1, "code")).toBe(false);
    manager.cancel(id);
    await vi.waitFor(() => expect(manager.read(id, 0).status).toBe("cancelled"));
  });
});
