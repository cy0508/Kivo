import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createCredentialStore, type CredentialCipher } from "../src/core/credentials";

/**
 * Credential storage.
 *
 * Two properties matter: a key must never sit on disk in clear text when the host
 * can encrypt it, and an unreadable file must degrade to "no key" rather than to a
 * confusing authentication error.
 */

/** A stand-in for Electron safeStorage; reversible, and detectable in the file. */
const cipher: CredentialCipher = {
  available: () => true,
  encrypt: (plain) => "enc:" + Buffer.from(plain, "utf8").toString("base64"),
  decrypt: (cipherText) => {
    if (!cipherText.startsWith("enc:")) throw new Error("not encrypted");
    return Buffer.from(cipherText.slice(4), "base64").toString("utf8");
  },
};

let dir: string;
let file: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "unix-cred-"));
  file = path.join(dir, "credentials.json");
  delete process.env.MY_KEY_API_KEY;
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  delete process.env.MY_KEY_API_KEY;
});

describe("with a cipher", () => {
  it("never writes the key in clear text", () => {
    const store = createCredentialStore(file, cipher);
    store.set("openai", "sk-secret-value");
    const raw = fs.readFileSync(file, "utf8");
    expect(raw).not.toContain("sk-secret-value");
  });

  it("round-trips the value", () => {
    const store = createCredentialStore(file, cipher);
    store.set("openai", "sk-secret-value");
    expect(store.get("openai")).toBe("sk-secret-value");
    expect(store.has("openai")).toBe(true);
  });

  it("reports that values are encrypted", () => {
    const store = createCredentialStore(file, cipher);
    store.set("openai", "x");
    expect(store.isEncrypted()).toBe(true);
  });

  it("migrates a legacy plain file on the next write", () => {
    // An upgrade must not leave a mix of plain and encrypted values that no
    // single flag describes.
    fs.writeFileSync(file, JSON.stringify({ openai: "old-plain-key" }));
    const store = createCredentialStore(file, cipher);
    expect(store.get("openai")).toBe("old-plain-key");

    store.set("other", "second");
    const raw = fs.readFileSync(file, "utf8");
    expect(raw).not.toContain("old-plain-key");
    expect(store.get("openai")).toBe("old-plain-key");
  });

  it("returns undefined rather than a wrong key when decryption fails", () => {
    // The file was encrypted elsewhere; a garbage value would surface as a 401
    // with no explanation.
    fs.writeFileSync(file, JSON.stringify({ version: 1, encrypted: true, values: { openai: "garbage" } }));
    const store = createCredentialStore(file, cipher);
    expect(store.get("openai")).toBeUndefined();
  });
});

describe("without a cipher", () => {
  it("still stores and reads, and says it is not encrypted", () => {
    const store = createCredentialStore(file);
    store.set("openai", "plain");
    expect(store.get("openai")).toBe("plain");
    expect(store.isEncrypted()).toBe(false);
  });
});

describe("environment fallback", () => {
  it("reads KEY_API_KEY from the environment", () => {
    process.env.MY_KEY_API_KEY = "from-env";
    const store = createCredentialStore(file, cipher);
    expect(store.get("my-key")).toBe("from-env");
  });

  it("prefers the stored value over the environment", () => {
    process.env.MY_KEY_API_KEY = "from-env";
    const store = createCredentialStore(file, cipher);
    store.set("my-key", "stored");
    expect(store.get("my-key")).toBe("stored");
  });
});

describe("resilience", () => {
  it("treats a corrupt file as empty instead of throwing", () => {
    fs.writeFileSync(file, "{not json");
    const store = createCredentialStore(file, cipher);
    expect(store.get("openai")).toBeUndefined();
  });

  it("writes atomically, so a crash cannot leave an unreadable file", () => {
    const store = createCredentialStore(file, cipher);
    store.set("a", "1");
    store.set("b", "2");
    expect(JSON.parse(fs.readFileSync(file, "utf8")).values.b).toBeTruthy();
  });
});

/**
 * Why `status` exists.
 *
 * `get()` returns undefined both when nothing was ever saved and when the file
 * was encrypted on another machine. The chat runtime used to report both as
 * "Provider is not configured", which sent the user looking for a setting they
 * had already filled in on the other PC.
 */
describe("status", () => {
  it("reports a saved key as ok", () => {
    const store = createCredentialStore(file, cipher);
    store.set("openai", "sk-secret");
    expect(store.status("openai")).toBe("ok");
  });

  it("reports a key that was never saved as missing", () => {
    const store = createCredentialStore(file, cipher);
    expect(store.status("openai")).toBe("missing");
  });

  it("reports a key encrypted elsewhere as unreadable", () => {
    createCredentialStore(file, cipher).set("openai", "sk-secret");
    // Same file, no key store: this is what a copied %APPDATA% looks like.
    const elsewhere = createCredentialStore(file, {
      ...cipher,
      available: () => false,
    });
    expect(elsewhere.get("openai")).toBeUndefined();
    expect(elsewhere.status("openai")).toBe("unreadable");
  });

  it("counts an environment key as ok even when the file cannot be read", () => {
    createCredentialStore(file, cipher).set("my-key", "sk-secret");
    process.env.MY_KEY_API_KEY = "from-env";
    const elsewhere = createCredentialStore(file, { ...cipher, available: () => false });
    expect(elsewhere.status("my-key")).toBe("ok");
  });
});
