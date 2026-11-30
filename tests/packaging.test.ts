import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * Packaging configuration guards.
 *
 * These check the builder config, not the produced installer - building one in a
 * test would be far too slow.
 *
 * Note on what is deliberately NOT asserted: an earlier version of this file
 * required explicit vk_swiftshader/vulkan rules, because those DLLs were missing
 * after installation. They were missing for a different reason - the C: drive
 * had 0.4 GB free and NSIS wrote an incomplete payload. Adding files globs to
 * "fix" it did nothing useful and risked changing the file set. The real guard
 * is the disk-space note in KNOWN_LIMITS, not a config assertion.
 */

const config = fs.readFileSync(path.resolve(__dirname, "../electron-builder.yml"), "utf8");

describe("builder config", () => {
  it("ships the renderer and main output", () => {
    expect(config).toMatch(/out\/\*\*/);
  });

  it("ships skills as loose files so users can read them", () => {
    expect(config).toMatch(/extraResources:/);
    expect(config).toMatch(/from:\s*skills/);
  });

  it("names the artifact after the product and version", () => {
    expect(config).toMatch(/artifactName:.*\$\{version\}/);
  });

  it("does not request per-machine install by default", () => {
    expect(config).toMatch(/perMachine:\s*false/);
  });

  it("does not narrow the payload with glob rules", () => {
    // Narrowing the file set is how a packaging bug gets introduced: it becomes
    // a thing to reason about instead of "everything electron-builder produces".
    // Only source maps are excluded.
    const filesBlock = config.slice(config.indexOf("files:"), config.indexOf("extraResources:"));
    const globs = [...filesBlock.matchAll(/^\s*-\s*"(.+)"$/gm)].map((m) => m[1]!);
    const narrowing = globs.filter(
      (g) => !g.startsWith("!") && g !== "out/**/*" && g !== "package.json",
    );
    expect(narrowing).toEqual([]);
  });
});
