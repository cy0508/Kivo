import { describe, it, expect } from "vitest";
import { checkBaseUrl } from "../src/core/urlCheck";

/**
 * Base URL validation.
 *
 * A mistyped base URL otherwise surfaces as a provider that never answers: the
 * user sees a spinner and no explanation. Each rejection here names the fix.
 */

describe("rejects the mistakes people make", () => {
  it("a missing scheme", () => {
    const r = checkBaseUrl("api.openai.com/v1");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain("https://");
  });

  it("an empty value", () => {
    expect(checkBaseUrl("").ok).toBe(false);
    expect(checkBaseUrl("   ").ok).toBe(false);
    expect(checkBaseUrl(undefined).ok).toBe(false);
  });

  it("plain http to a remote host", () => {
    // The key would travel in clear text.
    const r = checkBaseUrl("http://api.example.com/v1");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain("https");
  });

  it("a non-http protocol", () => {
    expect(checkBaseUrl("file:///etc/passwd").ok).toBe(false);
  });

  it("plain http to a remote IPv6 host", () => {
    const r = checkBaseUrl("http://[2001:db8::1]:11434/v1");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.kind).toBe("insecure");
  });
});

describe("accepts what should work", () => {
  it("an https endpoint", () => {
    const r = checkBaseUrl("https://api.openai.com/v1");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.normalized).toBe("https://api.openai.com/v1");
  });

  it("plain http to localhost, because that is how Ollama works", () => {
    expect(checkBaseUrl("http://127.0.0.1:11434").ok).toBe(true);
    expect(checkBaseUrl("http://localhost:11434").ok).toBe(true);
  });

  it("strips a trailing slash so callers do not build a double slash", () => {
    const r = checkBaseUrl("https://api.example.com/v1/");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.normalized).toBe("https://api.example.com/v1");
  });

  it("a URL with a path prefix", () => {
    expect(checkBaseUrl("https://gw.example.com/openai/v1").ok).toBe(true);
  });

  it("plain http to IPv6 loopback [::1]", () => {
    expect(checkBaseUrl("http://[::1]:11434").ok).toBe(true);
    expect(checkBaseUrl("http://[0:0:0:0:0:0:0:1]:11434").ok).toBe(true);
    const r = checkBaseUrl("http://[::1]:11434/v1/");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.normalized).toBe("http://[::1]:11434/v1");
  });
});
