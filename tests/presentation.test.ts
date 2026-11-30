import { describe, expect, it } from "vitest";
import { parsePresentationSpec } from "../src/core/presentation";
import { createPresentationArtifact } from "../src/core/presentationExport";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";

describe("presentation spec", () => {
  it("parses a valid declarative deck", () => {
    const result = parsePresentationSpec(JSON.stringify({
      title: "研究汇报",
      mode: "business",
      theme: "corporate-bright",
      slides: [{ layout: "title", actionTitle: "研究结果支持主要结论", body: ["证据"] }],
    }));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.slides).toHaveLength(1);
  });

  it("rejects unknown layouts and missing action titles", () => {
    const result = parsePresentationSpec(JSON.stringify({
      title: "研究汇报",
      slides: [{ layout: "unknown", body: ["没有标题"] }],
    }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/layout|标题/i);
  });

  it("rejects invalid JSON without creating a deck", () => {
    const result = parsePresentationSpec("{bad json");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("JSON");
  });

  it("writes an editable PPTX and a reviewable storyboard", async () => {
    const artifactDir = fs.mkdtempSync(path.join(os.tmpdir(), "unix-presentation-"));
    try {
      const result = await createPresentationArtifact(artifactDir, {
        filename: "研究汇报",
        specJson: JSON.stringify({
          title: "研究汇报",
          slides: [
            { layout: "title", actionTitle: "证据支持主要结论", body: ["摘要"] },
            { layout: "content", actionTitle: "方法可以复现", body: ["步骤一", "步骤二"], sources: ["data.csv"] },
          ],
        }),
      });
      const pptx = fs.readFileSync(path.join(artifactDir, result.artifact.name));
      expect(pptx.subarray(0, 2).toString()).toBe("PK");
      const zip = await JSZip.loadAsync(pptx);
      expect(zip.file("ppt/presentation.xml")).toBeTruthy();
      expect(zip.file("ppt/slides/slide2.xml")).toBeTruthy();
      expect(JSON.parse(fs.readFileSync(path.join(artifactDir, result.storyboard.name), "utf8")).slides).toHaveLength(2);
    } finally {
      fs.rmSync(artifactDir, { recursive: true, force: true });
    }
  });
});
