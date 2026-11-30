import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "..", "src", "renderer", "src");
const read = (name: string) => fs.readFileSync(path.join(root, name), "utf8");

/**
 * Deleting a channel.
 *
 * Burying the only delete control at the bottom of a twelve-field dialog read as
 * "configured channels cannot be deleted". It also has to close the references or
 * the app lands in a configured-but-unresolved state.
 */

describe("deleting a channel", () => {
  const models = read("ModelsConfig.tsx");
  const settings = read("Settings.tsx");

  it("offers delete on the card, not only at the end of the form", () => {
    // Reaching it used to require opening the dialog and scrolling past every
    // field, which is why it read as missing.
    expect(models).toMatch(/className="mdl-action is-danger"/);
  });

  it("names what breaks before deleting", () => {
    // Existing conversations can still point at a channel even after agents stop
    // carrying a hidden per-agent selection.
    expect(models).toContain("removeConfirmText");
    expect(models).toContain("将改为跟随默认渠道");
    expect(models).toMatch(/window\.confirm/);
  });

  it("closes the references it would otherwise leave dangling", () => {
    // The global default and legacy agent assignments should never dangle after a
    // channel is removed.
    expect(settings).toContain("async function removeChannel");
    expect(settings).toMatch(/cid !== id/);
    expect(settings).toMatch(/updated\[0\]\?\.id \?\? null/);
    expect(settings).toContain("agentChannels: nextAgentChannels");
  });

  it("asks the parent to remove rather than deciding alone", () => {
    // The parent owns the active id, so removal has to go through it.
    expect(models).toContain("onRemoveChannel(id, updated)");
  });
});
