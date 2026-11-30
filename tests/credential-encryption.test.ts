import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * Credential encryption wiring.
 *
 * API keys are the most sensitive thing this app touches. The failure mode that
 * matters is not "encryption is missing" — it is claiming encryption that is not
 * there, or leaving the plain-JSON path in place after adding an encrypted one.
 */

const ROOT = path.resolve(__dirname, "..");
const ipc = fs.readFileSync(path.join(ROOT, "src/main/ipc.ts"), "utf8");
const settings = fs.readFileSync(path.join(ROOT, "src/renderer/src/Settings.tsx"), "utf8");
const credentials = fs.readFileSync(path.join(ROOT, "src/core/credentials.ts"), "utf8");

describe("host key store", () => {
  it("uses Electron safeStorage, not a home-grown cipher", () => {
    // A key baked into the app would protect nothing.
    expect(ipc).toContain("safeStorage.encryptString");
    expect(ipc).toContain("safeStorage.isEncryptionAvailable");
  });

  it("degrades when the platform has no key store", () => {
    // available() is checked, not assumed.
    expect(ipc).toContain("isEncryptionAvailable()");
    expect(credentials).toContain("usable");
  });

  it("the old plain-JSON writer is gone from models.ts", () => {
    const models = fs.readFileSync(path.join(ROOT, "src/core/models.ts"), "utf8");
    // Two implementations would be two sources of truth for where keys live.
    expect(models).not.toContain("fs.writeFileSync(file, JSON.stringify(data");
    expect(models).not.toContain("createCredentialStore");
    // The re-export moved out: models.ts is imported by the renderer, and
    // credentials.ts pulls in node:fs.
    expect(credentials).toContain("export function createCredentialStore");
  });
});

describe("honest reporting", () => {
  it("the settings panel states the real encryption status", () => {
    expect(settings).toContain("credentialEncryption");
    // The copy moved to the General section; the honesty rule did not:
    // both outcomes must be described, since only claiming the good one is a
    // lie by omission.
    const general = fs.readFileSync(
      path.resolve(__dirname, "../src/renderer/src/GeneralSettings.tsx"),
      "utf8",
    );
    expect(general).toContain("已加密");
    expect(general).toContain("未加密");
    expect(general).toContain("系统密钥库");
  });

  it("the status is fetched rather than assumed", () => {
    expect(settings).toContain("setEncrypted");
  });
});
