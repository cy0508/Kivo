import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * Every tool that can return unbounded data must cap it.
 *
 * Tool output goes straight into the model's context. One uncapped tool is
 * enough to blow the window and inflate the cost of every later turn, so this
 * checks the source for the guard rather than trusting a per-tool test to
 * remember.
 */

const SRC = path.resolve(__dirname, "../src/core/tools.ts");
const src = fs.readFileSync(SRC, "utf8");

/** Tools whose output size is bounded by construction (a fixed message). */
const INHERENTLY_BOUNDED = new Set(["deleteFile", "writeFile"]);
/** Export delegates content validation and size limits to generatedArtifacts. */
const DELEGATED_BOUNDS = new Map([["exportArtifact", /createGeneratedArtifact\(/]]);

function bodyOf(name: string): string {
  const start = src.indexOf(`export async function ${name}`);
  if (start === -1) return "";
  // Crude but sufficient: from the signature to the next export.
  const next = src.indexOf("\nexport ", start + 1);
  return src.slice(start, next === -1 ? undefined : next);
}

describe("output caps", () => {
  const cases: [string, RegExp][] = [
    ["readFile", /MAX_READ_BYTES/],
    ["listDir", /MAX_LIST_ENTRIES/],
    ["findFiles", /MAX_FIND_HITS/],
    ["grepFiles", /MAX_GREP_LINE|GREP_BUDGET_MS|hits\.length/],
    ["runScript", /MAX_SCRIPT_CAPTURE|MAX_OUTPUT|clamp\(/],
    ["editFile", /MAX_READ_BYTES/],
  ];

  for (const [name, guard] of cases) {
    it(`${name} has a size guard`, () => {
      const body = bodyOf(name);
      expect(body.length, `${name} not found`).toBeGreaterThan(50);
      expect(body, `${name} has no output cap`).toMatch(guard);
    });
  }

  it("covers every exported tool function", () => {
    const exported = [...src.matchAll(/export async function (\w+)/g)].map((m) => m[1]!);
    expect(exported.length).toBeGreaterThan(5);
    for (const name of exported) {
      if (INHERENTLY_BOUNDED.has(name)) continue;
      const body = bodyOf(name);
      const delegatedGuard = DELEGATED_BOUNDS.get(name);
      if (delegatedGuard) {
        expect(body, `${name} does not delegate to its bounded generator`).toMatch(delegatedGuard);
        continue;
      }
      const hasCap =
        /MAX_|GREP_BUDGET|clamp\(|truncated|hits\.length|lines\.length/.test(body);
      expect(hasCap, `${name} has no bound`).toBe(true);
    }
  });
});
