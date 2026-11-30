import type { Channel } from "./models";

/**
 * What to tell the provider about a model's input modalities.
 *
 * pi-ai decides whether images reach the model by looking at the model's
 * declared `input` list. When that list is `["text"]`, it does not raise:
 * `downgradeUnsupportedImages` in pi-ai's transform-messages replaces every
 * image block with the literal text
 * "(image omitted: model does not support images)".
 *
 * The settings form says "留空则与主模型相同" — an empty vision-field means the
 * channel's main model also answers images. `visionModelOf` already reads it
 * that way, but the provider registration used to test the raw field, so an
 * empty box declared text-only and every screenshot silently became that
 * placeholder. The model then reported it could not see the image, which looks
 * like a model limitation instead of a configuration bug.
 *
 * Kivo does not maintain a catalogue of which model ids accept images, and
 * guessing from the name is worse than not guessing: a wrong "text only" hides
 * the image, while a wrong "supports image" produces a clear provider error the
 * user can act on. So image input is always declared and the endpoint is the
 * authority.
 */
export function declaresImageInput(_channel: Pick<Channel, "model" | "visionModel">): boolean {
  return true;
}

/** The `input` array handed to pi-ai for a channel's model. */
export function modelInputFor(channel: Pick<Channel, "model" | "visionModel">): ("text" | "image")[] {
  return declaresImageInput(channel) ? ["text", "image"] : ["text"];
}
