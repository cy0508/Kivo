import { describe, expect, it } from "vitest";
import { prepareAttachments } from "../src/core/attachments";
import {
  MAX_ATTACHMENTS,
  MAX_ATTACHMENT_TOTAL_MB,
  MAX_ATTACHMENT_TOTAL_BYTES,
  validateUploadBatch,
} from "../src/core/attachmentLimits";

const asData = (value: string) => Buffer.from(value).toString("base64");

describe("chat attachments", () => {
  it("extracts common text locally and keeps the source name", async () => {
    const prepared = await prepareAttachments([{
      name: "notice.txt",
      mediaType: "text/plain",
      size: 28,
      data: asData("报名截止时间：2026-11-03"),
    }]);
    expect(prepared.names).toEqual(["notice.txt"]);
    expect(prepared.text).toContain("报名截止时间：2026-11-03");
    expect(prepared.images).toEqual([]);
  });

  it("passes supported images as vision inputs", async () => {
    const prepared = await prepareAttachments([{
      name: "schedule.png",
      mediaType: "image/png",
      data: asData("png-bytes"),
    }]);
    expect(prepared.images).toHaveLength(1);
    expect(prepared.images[0]?.mimeType).toBe("image/png");
  });

  it("extracts SVG source as text instead of treating it as an unsupported bitmap", async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><text>实验数据趋势</text></svg>';
    const prepared = await prepareAttachments([{
      name: "chart.svg",
      mediaType: "image/svg+xml",
      data: asData(svg),
    }]);
    expect(prepared.text).toContain("实验数据趋势");
    expect(prepared.images).toEqual([]);
    expect(prepared.unreadable).toEqual([]);
  });

  it("extracts text from a valid DOCX through the Office parser", async () => {
    const docx = "UEsDBBQAAAAIABmpV133S4B1wgAAAHYBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbH2QuQ7CMAyGX6XKiqgRAwOiLMAKDLyAlbptRC7F5np7Uq4BFUb7Pz7Li8MtEhdXZz1XqhOJcwDWHTnkMkTyWWlCcih5TC1E1EdsCaaTyQx08EJextJ3qOViTQ2erBSba16zCb5SiSyrYvU09qxKYYzWaJSsw9nXX5Txi1Dm5MPDnYk8ygYFg4Re+Q145XZnSsnUVOwxyRZddsElpBrqoE8uJ8v/NQN3hqYxmj75vi2moInZ+NbZ8qM4NP59PzzevbwDUEsDBBQAAAAIABmpV11hey9DiAAAAPIAAAALAAAAX3JlbHMvLnJlbHONzzkOwjAQBdCrRD5AJlBQoNgVTVrEBSx7vIh40XgQcHtcUBBEQTmL3tefz7hqjiW3EGsbHmnNTYrAXI8AzQRMuo2lYu4XVyhp7iN5qNpctUfYT9MB6NMQamMOi5WCFrsTw+VZ8R+7OBcNnoq5Jcz8I+Lro8uaPLIU90IW7Hs9dlaAmmFTUb0AUEsDBBQAAAAIABmpV13iPRyFngAAALwAAAARAAAAd29yZC9kb2N1bWVudC54bWyzKbdKyU8uzU3NK1GoyM3JK7Yqt1XKKCkpsNLXL07OSM1NLNbLL0jNA8ql5RflJpYAuUXp+uX5RSkFRfnJqcXFmXnpuTn6RgYGZvq5iZl5SnZAI5PyUypBdAGIKAIRJXbPupY+ndD7rGPVs7WLnk3f9nL6lvd7ZhkZGJnpGhrqGhjb6IMUgUigeiAJ1lqcmlwSUKQPFoCYCWTA3GsHAFBLAQIUABQAAAAIABmpV133S4B1wgAAAHYBAAATAAAAAAAAAAAAAAAAAAAAAABbQ29udGVudF9UeXBlc10ueG1sUEsBAhQAFAAAAAgAGalXXWF7L0OIAAAA8gAAAAsAAAAAAAAAAAAAAAAA8wAAAF9yZWxzLy5yZWxzUEsBAhQAFAAAAAgAGalXXeI9HIWeAAAAvAAAABEAAAAAAAAAAAAAAAAApAEAAHdvcmQvZG9jdW1lbnQueG1sUEsFBgAAAAADAAMAuQAAAHECAAAAAA==";
    const prepared = await prepareAttachments([{
      name: "notice.docx",
      mediaType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      data: docx,
    }]);
    expect(prepared.text).toContain("报名截止时间：2026-11-03");
  });

  it("keeps arbitrary file formats attached and reports when content is unreadable", async () => {
    const prepared = await prepareAttachments([{
      name: "recording.mp4",
      mediaType: "video/mp4",
      data: asData("\u0000\u00ff\u0001"),
    }]);
    expect(prepared.names).toEqual(["recording.mp4"]);
    expect(prepared.unreadable[0]).toMatchObject({ name: "recording.mp4", mediaType: "video/mp4" });
    expect(prepared.unreadable[0]?.reason).toContain("无法提取可读文本");
  });

  it("accepts a file larger than the former single-file limit", async () => {
    const size = Math.ceil(17.37 * 1024 * 1024);
    const prepared = await prepareAttachments([{
      name: "source-package.zip",
      mediaType: "application/zip",
      size,
      data: Buffer.alloc(size, 0xff).toString("base64"),
    }]);

    expect(prepared.names).toEqual(["source-package.zip"]);
  });

  it("extracts source files even when their MIME type is missing", async () => {
    const prepared = await prepareAttachments([{
      name: "analysis.ts",
      data: asData("export const answer = 42;"),
    }]);
    expect(prepared.text).toContain("export const answer = 42;");
    expect(prepared.unreadable).toEqual([]);
  });

  it("rejects oversized batches with actionable errors", async () => {

    const tooMany = Array.from({ length: MAX_ATTACHMENTS + 1 }, (_, index) => ({
      name: `${index}.txt`,
      data: asData("x"),
    }));
    await expect(prepareAttachments(tooMany)).rejects.toThrow(`最多添加 ${MAX_ATTACHMENTS} 个文件`);
  });
});

describe("upload limits", () => {
  it("accepts a file larger than the former 16 MiB single-file limit", () => {
    const packageFile = {
      id: "source-package",
      name: "AIC-2026-Kivo-source.zip",
      size: Math.ceil(64 * 1024 * 1024),
    };

    expect(validateUploadBatch([], [packageFile])).toMatchObject({
      accepted: [packageFile],
      issues: [],
    });
  });

  it("accepts only the remaining attachment slots and explains rejected files", () => {
    const current = Array.from({ length: MAX_ATTACHMENTS - 1 }, (_, index) => ({
      id: `current-${index}`,
      name: `current-${index}.txt`,
      size: 1,
    }));
    const selected = Array.from({ length: 3 }, (_, index) => ({
      id: `new-${index}`,
      name: `new-${index}.txt`,
      size: 1,
    }));
    const result = validateUploadBatch(current, selected);
    expect(result.accepted.map((file) => file.id)).toEqual(["new-0"]);
    expect(result.issues).toEqual([
      "new-1.txt 超过最多 8 个文件的限制",
      "new-2.txt 超过最多 8 个文件的限制",
    ]);
  });

  it("has no per-file cap and enforces only the aggregate byte safety limit", () => {
    const result = validateUploadBatch(
      [],
      [
        { id: "large", name: "large.pdf", size: MAX_ATTACHMENT_TOTAL_BYTES + 1 },
      ],
    );
    expect(result.accepted).toEqual([]);
    expect(result.issues).toEqual([`large.pdf 会使附件总大小超过 ${MAX_ATTACHMENT_TOTAL_MB} MB`]);

    const withinLimit = { id: "large-within-limit", name: "large.pdf", size: MAX_ATTACHMENT_TOTAL_BYTES };
    expect(validateUploadBatch([], [withinLimit])).toMatchObject({ accepted: [withinLimit], issues: [] });
  });
});
