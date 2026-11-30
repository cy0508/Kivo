import { describe, it, expect } from "vitest";
import { readChannels, defaultSettings, channelConfig } from "../src/core/settings";
import { resolveChannel } from "../src/core/models";

/**
 * Channel shapes.
 *
 * settings.json is hand-editable and also arrives from the renderer over IPC. A
 * record with the wrong shape must not produce a channel with a missing model name
 * or a bogus protocol - that shows up as an unexplained error mid-turn.
 */

describe("channel shapes", () => {
  it("keeps a partial record but fills required defaults", () => {
    const [c] = readChannels([{ id: "a", model: "my-model" }]);
    expect(c?.model).toBe("my-model");
    expect(c?.apiFormat).toBe("openai_chat");
    expect(c?.auth).toBe("bearer");
    expect(c?.credentialKey).toBe("channel:a");
  });

  it("does not invent a channel for an entry without an id", () => {
    // An invented id would not match the stored credential key.
    expect(readChannels([{ model: "x" }])).toEqual([]);
  });

  it("keeps an image config only when it names a model", () => {
    const [withImage] = readChannels([
      { id: "a", image: { enabled: true, model: "dall-e-3", protocol: "openai_images" } },
    ]);
    expect(withImage?.image?.model).toBe("dall-e-3");

    const [without] = readChannels([{ id: "a", image: { enabled: true, protocol: "openai_images" } }]);
    const [off] = readChannels([{ id: "a", image: { enabled: false, model: "x" } }]);
    expect(off?.image).toBeUndefined();
    expect(without?.image).toBeUndefined();
  });

  it("every loaded channel resolves to a name the UI can show", () => {
    const [c] = readChannels([{ id: "a" }]);
    expect(c?.name).toBe("a");
  });

  it("an empty install resolves to nothing rather than a fake channel", () => {
    expect(resolveChannel(channelConfig(defaultSettings()), null)).toBeNull();
  });
});
