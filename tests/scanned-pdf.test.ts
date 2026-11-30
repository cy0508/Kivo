import { describe, expect, it, vi } from "vitest";

/**
 * Scanned PDFs have no text layer: `to("text")` returns "" and the embedded
 * images are the only content. These cases pin down that the pages are handed to
 * the vision model when one is configured, and reported as a scan (not as an
 * unknown binary) when it is not.
 */
vi.mock("officeparser", () => ({
  OfficeParser: {
    parseOffice: vi.fn(async () => ({
      attachments: [
        { name: "page-1.png", mimeType: "image/png", data: "iVBORw0KGgoAAAANSUhEUg==" },
        { name: "page-2.png", mimeType: "image/png", data: "iVBORw0KGgoAAAANSUhEUg==" },
        // Not something a vision endpoint accepts; must be dropped rather than
        // sent as an image.
        { name: "font.ttf", mimeType: "font/ttf", data: "AAEAAA==" },
      ],
      to: async () => ({ value: "" }),
    })),
  },
}));

const { prepareAttachments } = await import("../src/core/attachments");

const scannedPdf = {
  name: "通知.pdf",
  mediaType: "application/pdf",
  size: 1024,
  data: Buffer.from("%PDF-1.4 fake").toString("base64"),
};

describe("scanned pdf", () => {
  it("sends page images to the vision model when the channel has one", async () => {
    const prepared = await prepareAttachments([scannedPdf], { allowImages: true });
    expect(prepared.text).toBe("");
    expect(prepared.images).toHaveLength(2);
    expect(prepared.images.map((image) => image.mimeType)).toEqual(["image/png", "image/png"]);
    expect(prepared.unreadable).toEqual([]);
  });

  it("says it is a scan instead of calling it unreadable when there is no vision model", async () => {
    const prepared = await prepareAttachments([scannedPdf], { allowImages: false });
    expect(prepared.images).toEqual([]);
    expect(prepared.unreadable).toHaveLength(1);
    expect(prepared.unreadable.map(({ reason }) => reason)).toEqual([
      expect.stringContaining("扫描版"),
    ]);
    expect(prepared.unreadable.map(({ reason }) => reason)).toEqual([
      expect.stringContaining("视觉模型"),
    ]);
  });
});
