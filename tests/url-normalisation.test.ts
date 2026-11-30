import { describe, it, expect } from "vitest";
import { readChannels } from "../src/core/settings";

/**
 * Base URL normalisation.
 *
 * A trailing slash is invisible in the settings field but produces a double slash
 * once the client appends a path, and some gateways answer that with a 404 that
 * says nothing about the slash.
 */

describe("base url normalisation", () => {
  it("strips a trailing slash", () => {
    const [c] = readChannels([{ id: "a", baseUrl: "https://api.example.com/v1/" }]);
    expect(c?.baseUrl).toBe("https://api.example.com/v1");
  });

  it("strips several", () => {
    const [c] = readChannels([{ id: "a", baseUrl: "https://api.example.com/v1///" }]);
    expect(c?.baseUrl).toBe("https://api.example.com/v1");
  });

  it("passes an invalid url through so the user can see and fix it", () => {
    // Rejecting it here would make the whole settings file unloadable.
    const [c] = readChannels([{ id: "a", baseUrl: "not-a-url" }]);
    expect(c?.baseUrl).toBe("not-a-url");
  });

  it("leaves other fields untouched", () => {
    const [c] = readChannels([
      { id: "a", model: "m", baseUrl: "https://a.example/v1/", name: "主" },
    ]);
    expect(c?.model).toBe("m");
    expect(c?.name).toBe("主");
    expect(c?.baseUrl).toBe("https://a.example/v1");
  });
});
