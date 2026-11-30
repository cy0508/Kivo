import { describe, it, expect } from "vitest";
import { makeToast } from "../src/renderer/src/Toast";

/**
 * Toast ids.
 *
 * Only the pure part is tested here; the source-shape assertions live in
 * `toast-contract.test.ts` because they need Node types while this file needs JSX.
 */

describe("toast ids", () => {
  it("two toasts in the same tick get different ids", () => {
    // A Date.now()-based id would collide here and React would drop one.
    const a = makeToast("info", "a");
    const b = makeToast("info", "b");
    expect(a.id).not.toBe(b.id);
  });

  it("ids never repeat across many calls", () => {
    const ids = new Set(Array.from({ length: 50 }, () => makeToast("info", "x").id));
    expect(ids.size).toBe(50);
  });

  it("keeps the kind and text it was given", () => {
    const t = makeToast("error", "导出失败");
    expect(t.kind).toBe("error");
    expect(t.text).toBe("导出失败");
  });
});
