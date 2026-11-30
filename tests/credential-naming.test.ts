import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PRESETS } from "../src/core/models";
import { createCredentialStore } from "../src/core/credentials";

/**
 * Credential lookup has two sources: the stored file and an environment
 * variable. The env name is derived from the key, so a key that does not match
 * the documented convention silently never resolves — the user sets the variable
 * and nothing happens.
 */

let tmp: string;
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-cred-"));
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("credential sources", () => {
  it("reads from the file first", () => {
    const store = createCredentialStore(path.join(tmp, "c.json"));
    store.set("openai", "from-file");
    expect(store.get("openai")).toBe("from-file");
  });

  it("falls back to the uppercase env var", () => {
    const store = createCredentialStore(path.join(tmp, "c.json"));
    process.env.OPENAI_API_KEY = "from-env";
    try {
      expect(store.get("openai")).toBe("from-env");
    } finally {
      delete process.env.OPENAI_API_KEY;
    }
  });

  it("prefers the file over the env var", () => {
    const store = createCredentialStore(path.join(tmp, "c.json"));
    store.set("openai", "from-file");
    process.env.OPENAI_API_KEY = "from-env";
    try {
      expect(store.get("openai")).toBe("from-file");
    } finally {
      delete process.env.OPENAI_API_KEY;
    }
  });

  it("treats an empty stored value as absent so env still applies", () => {
    const store = createCredentialStore(path.join(tmp, "c.json"));
    store.set("openai", "");
    process.env.OPENAI_API_KEY = "from-env";
    try {
      expect(store.has("openai")).toBe(true);
      expect(store.get("openai")).toBe("from-env");
    } finally {
      delete process.env.OPENAI_API_KEY;
    }
  });

  it("every preset id is a lowercase slug", () => {
    // A preset id reaches a credential key name and an env-var lookup; capitals
    // or slashes would produce something that resolves nowhere.
    for (const p of PRESETS) expect(p.id, p.name).toMatch(/^[a-z][a-z0-9_-]*$/);
  });
});