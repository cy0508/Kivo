import fs from "node:fs";
import path from "node:path";
import { atomicWriteFileSync } from "./atomicWrite";

/**
 * Credential storage.
 *
 * API keys are the most sensitive thing this app touches. Storing them as plain
 * JSON is what most small tools do, and it is wrong: any process running as the
 * user can read the file, and `mode: 0o600` does nothing on Windows, where the
 * mode is ignored by NTFS.
 *
 * When a platform key store is available the values are encrypted with it — DPAPI
 * on Windows, Keychain on macOS, libsecret on Linux. The encryption is delegated
 * to the host through a small interface rather than imported here, so this module
 * stays testable outside Electron.
 *
 * If no key store is available the store still works, but it records that the
 * values are not encrypted so the UI can say so instead of implying safety it
 * does not have.
 */

export type CredentialStore = {
  get(key: string): string | undefined;
  set(key: string, value: string): void;
  delete(key: string): void;
  has(key: string): boolean;
  /**
   * Whether a secret is usable here, and why not when it is not.
   *
   * `get()` collapses "never saved" and "saved by another machine" into the same
   * `undefined`, which the UI could only report as "not configured" — wrong and
   * unhelpful for the common case of a data folder copied between PCs.
   */
  status(key: string): "ok" | "missing" | "unreadable";
  /** True when values on disk are encrypted by the host key store. */
  isEncrypted(): boolean;
};

/** What the host must provide; Electron wires this to safeStorage. */
export type CredentialCipher = {
  available(): boolean;
  encrypt(plain: string): string;
  decrypt(cipher: string): string;
};

type Stored = {
  version: 1;
  /** True when the values went through the host cipher. */
  encrypted: boolean;
  values: Record<string, string>;
};

/** Environment fallback: useful in CI and for users who prefer env vars. */
function fromEnv(key: string): string | undefined {
  const name = key.toUpperCase().replace(/[^A-Z0-9]/g, "_") + "_API_KEY";
  return process.env[name] || undefined;
}

export function createCredentialStore(file: string, cipher?: CredentialCipher): CredentialStore {
  const usable = Boolean(cipher && cipher.available());

  function read(): Stored {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
      if (!parsed || typeof parsed !== "object") return { version: 1, encrypted: false, values: {} };

      // An older file was a bare key/value map; keep it readable so an upgrade
      // does not silently lose the user's keys.
      if (!("values" in parsed)) {
        return { version: 1, encrypted: false, values: parsed as Record<string, string> };
      }
      return {
        version: 1,
        encrypted: Boolean(parsed.encrypted),
        values: typeof parsed.values === "object" && parsed.values !== null ? parsed.values : {},
      };
    } catch {
      return { version: 1, encrypted: false, values: {} };
    }
  }

  function write(data: Stored) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // Atomic: a crash mid-write must not leave an unreadable credential file,
    // which would look like "my API key disappeared".
    const result = atomicWriteFileSync(file, JSON.stringify(data, null, 2));
    if (!result.ok) throw new Error("无法写入凭据文件：" + result.error);
  }

  function decode(stored: Stored, key: string): string | undefined {
    const raw = stored.values[key];
    if (raw === undefined) return undefined;
    if (!stored.encrypted) return raw;
    if (!usable) {
      // The file was encrypted on another machine or in another session; the key
      // is unreadable here. Returning undefined is honest — a wrong key would
      // produce a confusing 401 instead.
      return undefined;
    }
    try {
      return cipher!.decrypt(raw);
    } catch {
      return undefined;
    }
  }

  return {
    get(key) {
      return decode(read(), key) || fromEnv(key);
    },

    set(key, value) {
      const stored = read();
      // Re-encrypt the whole file when moving to a new cipher state, so it is
      // never a mix of plain and encrypted values that no single flag describes.
      if (usable && !stored.encrypted) {
        const plain = { ...stored.values };
        const encrypted: Record<string, string> = {};
        for (const [k, v] of Object.entries(plain)) encrypted[k] = cipher!.encrypt(v);
        stored.values = encrypted;
        stored.encrypted = true;
      }

      stored.values[key] = usable ? cipher!.encrypt(value) : value;
      write(stored);
    },

    delete(key) {
      const stored = read();
      if (!Object.prototype.hasOwnProperty.call(stored.values, key)) return;
      delete stored.values[key];
      write(stored);
    },

    has(key) {
      return Boolean(decode(read(), key) || fromEnv(key));
    },

    status(key) {
      const stored = read();
      // An env var wins over the file, exactly as it does in get().
      if (fromEnv(key)) return "ok";
      const raw = stored.values[key];
      if (raw === undefined) return "missing";
      if (!stored.encrypted) return raw ? "ok" : "missing";
      // Encrypted on disk but no usable key store here: the value cannot be read
      // by anyone in this session, which is not the same as "never saved".
      if (!usable) return "unreadable";
      try {
        return cipher!.decrypt(raw) ? "ok" : "missing";
      } catch {
        return "unreadable";
      }
    },

    isEncrypted() {
      return read().encrypted && usable;
    },
  };
}
