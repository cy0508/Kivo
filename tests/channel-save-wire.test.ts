import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "..", "src", "renderer", "src");
const read = (name: string) => fs.readFileSync(path.join(root, name), "utf8");

/**
 * The save wire.
 *
 * Reported live: a fully filled channel form, press save, nothing happens. The
 * dialog closed, the panel looked fine, and the list on disk was unchanged.
 *
 * Cause: Settings passed onSave as `() => void saveChannels()`. An arrow with no
 * parameter accepts the override and then drops it, so saveChannels fell back to
 * the state snapshot it had before the edit. TypeScript allows a function to
 * declare fewer parameters than its type, so nothing complained.
 */

describe("channel save wire", () => {
  const settings = read("Settings.tsx");
  const models = read("ModelsConfig.tsx");

  it("forwards the override into saveChannels", () => {
    // The whole point: the list computed in commit(), not the stale state.
    expect(settings).toContain("onSave={(override) => saveChannels(override)}");
    // A parameterless arrow is exactly the shape that silently discarded it.
    expect(settings).not.toContain("onSave={() => void saveChannels()}");
  });

  it("does not leave the panel busy when the write fails", () => {
    // busy=true used to be set before the await with no finally, so a rejected
    // write froze the button and the failure had nowhere to surface.
    expect(settings).toMatch(/try \{[\s\S]*?await window\.unix\.saveSettings\(\{[\s\S]*?\} finally \{/);
    expect(settings).toMatch(/finally \{\s*setBusy\(false\);/);
  });

  it("surfaces a failed save on the page the user came back to", () => {
    // The dialog is closed by the time the write resolves, so a toast would land
    // on a screen with no context; the error belongs above the channel list.
    expect(models).toContain("保存失败");
    expect(models).toMatch(/role="alert"/);
  });
});
