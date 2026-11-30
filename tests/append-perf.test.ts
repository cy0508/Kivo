import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SessionStore } from "../src/core/session";

/**
 * The trailing-newline repair must not cost anything in the normal case.
 *
 * It reads one byte at the tail before every append; if that ever turns into a
 * full-file scan the append path regresses by an order of magnitude.
 */

describe("append performance", () => {
  it("scales linearly, not quadratically, with message count", () => {
    // An absolute millisecond bound is unreliable here: the suite runs files in
    // parallel, and a loaded machine pushed a 500 ms measurement past 1500 ms
    // without any code change. The property that actually matters is the growth
    // rate — a regression to the old full-file rewrite makes each append cost
    // proportionally more, so the ratio explodes while absolute numbers merely
    // wobble.
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-perf-"));

    const measure = (count: number) => {
      const store = new SessionStore(path.join(tmp, "s" + count));
      const meta = store.create("files", tmp);
      // Warm the header cache so the first append is not paying for setup.
      store.append(meta.id, { role: "user", text: "warm" });
      const started = Date.now();
      for (let i = 0; i < count; i++) store.append(meta.id, { role: "user", text: `m${i}` });
      return Date.now() - started;
    };

    const small = Math.max(measure(50), 1);
    const large = measure(200);

    // Four times the messages must not cost more than ~12x the time. A quadratic
    // path would be ~16x; the extra headroom absorbs scheduling noise.
    expect(large).toBeLessThan(small * 12);

    fs.rmSync(tmp, { recursive: true, force: true });
  }, 30_000);

  it("repairs exactly once, not on every append", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "unix-perf2-"));
    const store = new SessionStore(path.join(tmp, "s"));
    const meta = store.create("files", tmp);
    const file = path.join(tmp, "s", meta.id + ".jsonl");

    fs.appendFileSync(file, '{"broken');
    store.append(meta.id, { role: "user", text: "a" });

    const raw = fs.readFileSync(file, "utf8");
    // No blank lines were introduced by repeated repairs.
    expect(raw.includes("\n\n")).toBe(false);
    expect(raw.endsWith("\n")).toBe(true);

    fs.rmSync(tmp, { recursive: true, force: true });
  });
});
