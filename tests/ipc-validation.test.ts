import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * IPC input validation coverage.
 *
 * The renderer is untrusted input: a compromised or buggy renderer can call any
 * handler with any shape. A handler that trusts its arguments either throws an
 * opaque error or, worse, does something wrong with a coerced value (a session id
 * of `undefined` becomes the string "undefined" and deletes nothing, or
 * everything, depending on the code).
 *
 * This checks the source rather than behaviour because the goal is coverage: a
 * new handler must not slip in without a guard.
 */

const SRC = path.resolve(__dirname, "../src/main/ipc.ts");
const src = fs.readFileSync(SRC, "utf8");

/** Handlers that take no arguments need no validation. */
const NO_ARGS = new Set([
  "unix:agents",
  "unix:skills",
  "unix:model-status",
  "unix:settings",
  "unix:credential-status",
  "unix:credential-encryption",
  "unix:sessions",
  "unix:trash-list",
  "unix:trash-purge",
]);

type Handler = { channel: string; params: string; body: string };

function handlers(): Handler[] {
  const out: Handler[] = [];
  const re = /ipcMain\.handle\("([^"]+)",\s*(?:async\s*)?\(([^)]*)\)\s*=>\s*\{/g;
  let match: RegExpExecArray | null;

  while ((match = re.exec(src))) {
    const channel = match[1]!;
    const params = match[2]!;
    // Slice to the next handler so the body is scoped.
    const start = match.index + match[0].length;
    const next = src.indexOf("ipcMain.handle(", start);
    out.push({ channel, params, body: src.slice(start, next === -1 ? undefined : next) });
  }
  return out;
}

const all = handlers();

describe("ipc handlers", () => {
  it("finds the expected number of handlers", () => {
    expect(all.length).toBeGreaterThan(10);
  });

  it("every handler that takes arguments validates them", () => {
    const unvalidated: string[] = [];

    for (const h of all) {
      if (NO_ARGS.has(h.channel)) continue;
      // A guard is a typeof check, a named validator (isValidX / requireX), an
      // array check, or an explicit throw.
      const guarded =
        /typeof\s+[\w.]+\s*[!=]==?\s*"(string|number|object)"/.test(h.body) ||
        /isValid\w+\(/.test(h.body) ||
        /require[A-Z]\w*\(/.test(h.body) ||
        /Array\.isArray\(/.test(h.body) ||
        /throw new Error\(/.test(h.body);

      if (!guarded) unvalidated.push(h.channel);
    }

    expect(unvalidated, `missing validation: ${unvalidated.join(", ")}`).toEqual([]);
  });

  it("no handler is typed as taking a raw string without a check", () => {
    // A bare `(id: string)` signature documents intent but enforces nothing.
    const bare = all
      .filter((h) => /:\s*string\b/.test(h.params))
      .filter(
        (h) =>
          !/typeof\s+[\w.]+\s*[!=]==?\s*"string"/.test(h.body) &&
          !/require[A-Z]\w*\(/.test(h.body),
      )
      .map((h) => h.channel);

    expect(bare, `typed but unchecked: ${bare.join(", ")}`).toEqual([]);
  });

  it("channels are namespaced", () => {
    for (const h of all) {
      expect(h.channel, h.channel).toMatch(/^unix:/);
    }
  });

  it("allows workspace-free sends only for chat-only agents", () => {
    const start = src.indexOf('"unix:send"');
    const end = src.indexOf("ipcMain.handle(", start);
    const sendHandler = src.slice(start, end < 0 ? undefined : end);
    expect(start).toBeGreaterThan(-1);
    expect(sendHandler).toContain("agentNeedsWorkspace(agent)");
    expect(sendHandler).toContain('typeof payload.workspace !== "string"');
    expect(sendHandler).toContain('throw new Error("未选择工作区")');
  });

  it("channel names are unique", () => {
    const names = all.map((h) => h.channel);
    expect(new Set(names).size).toBe(names.length);
  });
});
