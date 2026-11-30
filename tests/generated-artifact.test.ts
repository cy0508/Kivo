import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { OfficeParser } from "officeparser";
import {
  createGeneratedArtifact,
  readGeneratedArtifact,
} from "../src/core/generatedArtifacts";

let artifactDir: string;

beforeEach(() => {
  artifactDir = fs.mkdtempSync(path.join(os.tmpdir(), "unix-generated-"));
});

afterEach(() => {
  fs.rmSync(artifactDir, { recursive: true, force: true });
});

describe("generated artifacts", () => {
  it("creates a valid, readable DOCX from Markdown", async () => {
    const result = await createGeneratedArtifact(artifactDir, {
      filename: "课程计划.docx",
      format: "docx",
      content: "# 课程计划\n\n按时完成以下事项：\n\n- 复习第一章\n- 整理实验数据",
    });
    const bytes = fs.readFileSync(path.join(artifactDir, result.artifact.path));
    const document = await OfficeParser.parseOffice(bytes, {
      fileType: "docx",
      extractAttachments: false,
      ocr: false,
    });
    const text = (await document.to("text", { includeImages: false })).value;

    expect(result.artifact.name).toBe("课程计划.docx");
    expect(result.artifact.mediaType).toContain("wordprocessingml");
    expect(text).toContain("课程计划");
    expect(text).toContain("复习第一章");
  });

  it("normalizes JSON and avoids overwriting an earlier artifact", async () => {
    const first = await createGeneratedArtifact(artifactDir, {
      filename: "数据.json",
      format: "json",
      content: "{\"ok\":true,\"count\":2}",
    });
    const second = await createGeneratedArtifact(artifactDir, {
      filename: "数据.json",
      format: "json",
      content: "{\"ok\":false}",
    });

    expect(first.artifact.name).toBe("数据.json");
    expect(second.artifact.name).toBe("数据 (2).json");
    expect(fs.readFileSync(path.join(artifactDir, first.artifact.path), "utf8")).toContain("\n  \"ok\"");
  });

  it("returns a downloadable data URL and rejects path traversal", async () => {
    const created = await createGeneratedArtifact(artifactDir, {
      filename: "summary",
      format: "md",
      content: "# Summary",
    });
    const downloaded = readGeneratedArtifact(artifactDir, created.artifact.path);

    expect(downloaded.name).toBe("summary.md");
    expect(downloaded.dataUrl).toContain("base64,");
    expect(() => readGeneratedArtifact(artifactDir, "../settings.json")).toThrow("文件名无效");
  });

  it("rejects oversized generated content", async () => {
    await expect(createGeneratedArtifact(artifactDir, {
      filename: "too-large",
      format: "docx",
      content: "x".repeat(1_000_001),
    })).rejects.toThrow("文件内容过长");
    expect(fs.readdirSync(artifactDir)).toEqual([]);
  });
});
