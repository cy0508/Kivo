import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createPresentationArtifact } from "../src/core/presentationExport";
import { parsePresentationSpec } from "../src/core/presentation";
import type { GeneratedArtifact } from "../src/core/sessionTypes";
import { getAgent } from "../src/core/agents";
import { buildTools } from "../src/core/agentTools";

// Original 4 × 2 grayscale PNG. Check the actual media, relationships and geometry.
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAAAAABawyK/AAAAEklEQVR4nGNgUGj4z/C/QYEBABBAAz9AmvE9AAAAAElFTkSuQmCC", "base64");
const slide = { layout: "content", actionTitle: "结果", body: ["图示"], sources: ["测试数据"] };

describe("storyboard images", () => {
  let root: string, workspace: string, output: string;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "kivo-image-"));
    workspace = path.join(root, "workspace");
    output = path.join(root, "artifacts");
    fs.mkdirSync(path.join(workspace, "图表"), { recursive: true });
    fs.mkdirSync(output);
    fs.writeFileSync(path.join(workspace, "图表", "结果.png"), png);
    fs.writeFileSync(path.join(root, "outside.png"), png);
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  const spec = (image: unknown) => JSON.stringify({ title: "报告", slides: [{ ...slide, image }] });
  const write = (image: unknown, artifacts: GeneratedArtifact[] = []) =>
    createPresentationArtifact(output, { filename: "报告", specJson: spec(image), workspace, artifacts });

  it("embeds the source bytes and preserves aspect ratio, editable text and the relative reference", async () => {
    const image = "图表/结果.png";
    const result = await write(image);
    const zip = await JSZip.loadAsync(fs.readFileSync(path.join(output, result.artifact.path)));
    const xml = await zip.file("ppt/slides/slide1.xml")!.async("string");
    expect(xml).toContain("图示");
    expect(xml).toContain("测试数据");
    const picture = xml.match(/<p:pic>[\s\S]*?<\/p:pic>/)?.[0] ?? "";
    const id = picture.match(/r:embed="([^"]+)"/)?.[1];
    expect(id).toBeTruthy();
    const rels = await zip.file("ppt/slides/_rels/slide1.xml.rels")!.async("string");
    const target = rels.match(new RegExp(`<Relationship [^>]*Id="${id}"[^>]*Target="([^"]+)"`))?.[1];
    expect(target).toMatch(/^\.\.\/media\//);
    expect(await zip.file(path.posix.join("ppt/slides", target!))!.async("nodebuffer")).toEqual(png);
    const [, w, h] = picture.match(/<a:ext cx="(\d+)" cy="(\d+)"/) ?? [];
    expect(Number(h)).toBeGreaterThan(0);
    expect(Number(w) / Number(h)).toBeCloseTo(2, 5);
    const json = fs.readFileSync(path.join(output, result.storyboard.path), "utf8");
    expect(JSON.parse(json).slides[0].image).toEqual(image);
    expect(json).not.toContain("base64");
    expect(json).not.toContain(workspace);
  });

  it("only accepts image artifacts explicitly supplied by the current session", async () => {
    const name = "diagram.png";
    fs.writeFileSync(path.join(output, name), png);
    const ref = { artifactId: name };
    await expect(write(ref)).rejects.toThrow(/产物/);
    const result = await write(ref, [{ name, path: name, mediaType: "image/png", size: png.length }]);
    const zip = await JSZip.loadAsync(fs.readFileSync(path.join(output, result.artifact.path)));
    expect(zip.file(/^ppt\/media\/.+\.png$/)).toHaveLength(1);
  });

  it("checks the active workspace and tool permissions at export time", async () => {
    const image = "图表/结果.png";
    const agent = getAgent("slides");
    const artifacts: GeneratedArtifact[] = [];
    const ctx = { workspace, roots: [], artifactDir: output, getArtifacts: () => artifacts };
    const tool = buildTools(agent, ctx).find(t => t.name === "export_presentation")!;
    const args = { filename: "报告", spec: spec({ artifactId: image }) };
    expect((await tool.execute("missing", args)).isError).toBe(true);
    artifacts.push({ name: "结果.png", path: image, mediaType: "image/png", size: png.length, source: "workspace", workspace: root });
    expect((await tool.execute("other", args)).isError).toBe(true);
    artifacts.push({ ...artifacts[0]!, workspace });
    const denied = buildTools({ ...agent, tools: ["export_presentation"] }, ctx)[0]!;
    expect((await denied.execute("denied", { ...args, spec: spec(image) })).isError).toBe(true);
    expect(fs.readdirSync(output)).toEqual([]);
    expect((await tool.execute("ok", args)).isError).toBe(false);
  });

  it("reports the failing slide without a partial export", async () => {
    const slides = [{ ...slide, image: "图表/结果.png" }, { ...slide, image: "missing.jpg" }];
    const specJson = JSON.stringify({ title: "报告", slides });
    await expect(createPresentationArtifact(output, { filename: "双页", workspace, specJson }))
      .rejects.toThrow(/第 2 页.*不存在/);
    expect(fs.readdirSync(output)).toEqual([]);
  });

  it("keeps a portrait JPEG beside an editable chart and confines the output name", async () => {
    // A solid blue 8 × 16 JPEG.
    const jpeg = Buffer.from("/9j/4AAQSkZJRgABAgAAAQABAAD//gAQTGF2YzYyLjI4LjEwMQD/2wBDAAgEBAQEBAUFBQUFBQYGBgYGBgYGBgYGBgYHBwcICAgHBwcGBgcHCAgICAkJCQgICAgJCQoKCgwMCwsODg4RERT/xABMAAEBAAAAAAAAAAAAAAAAAAAABQEBAQAAAAAAAAAAAAAAAAAABQYQAQAAAAAAAAAAAAAAAAAAAAARAQAAAAAAAAAAAAAAAAAAAAD/wAARCAAQAAgDASIAAhEAAxEA/9oADAMBAAIRAxEAPwCOAqAb/9k=", "base64");
    fs.writeFileSync(path.join(workspace, "portrait.jpg"), jpeg);
    const data = { labels: ["甲", "乙"], values: [20, 30], unit: "个" };
    const slides = [{ ...slide, layout: "data", data, image: "portrait.jpg" }];
    const specJson = JSON.stringify({ title: "报告", slides });
    const result = await createPresentationArtifact(output, { filename: "图表/结果", workspace, specJson });
    const zip = await JSZip.loadAsync(fs.readFileSync(path.join(output, result.artifact.path)));
    expect(zip.file("ppt/charts/chart1.xml")).toBeTruthy();
    const xml = await zip.file("ppt/slides/slide1.xml")!.async("string");
    const [, w, h] = xml.match(/<p:pic>[\s\S]*?<a:ext cx="(\d+)" cy="(\d+)"/) ?? [];
    expect(Number(w) / Number(h)).toBeCloseTo(0.5, 5);
    expect(xml).toContain("单位：个");
  });

  it("refuses ambiguous session references and oversized files", async () => {
    const name = "both.png";
    fs.writeFileSync(path.join(workspace, name), png);
    fs.writeFileSync(path.join(output, name), png);
    const image = { path: name, name, size: png.length, mediaType: "image/png" };
    await expect(write({ artifactId: name }, [image, { ...image, source: "workspace", workspace }]))
      .rejects.toThrow(/同名/);
    fs.truncateSync(path.join(workspace, name), 8 * 1024 * 1024 + 1);
    await expect(write(name)).rejects.toThrow(/大小|限制/);
    expect(fs.readdirSync(output)).toEqual([name]);
  });

  it("counts repeated images towards the deck budget", async () => {
    const file = "large.png";
    fs.writeFileSync(path.join(workspace, file), Buffer.concat([png, Buffer.alloc(6 * 1024 * 1024)]));
    const slides = Array.from({ length: 3 }, () => ({ ...slide, image: file }));
    const specJson = JSON.stringify({ title: "报告", slides });
    await expect(createPresentationArtifact(output, { filename: "大图", workspace, specJson }))
      .rejects.toThrow(/第 3 页.*总大小/);
    expect(fs.readdirSync(output)).toEqual([]);
  });

  it.each([
    ["missing.png", /不存在/], ["../outside.png", /工作区|相对路径/],
    ["..\\outside.png", /工作区|相对路径/], ["https://example.test/a.png", /相对路径/],
    ["a.svg", /PNG|JPEG/],
  ] as const)("rejects %s before reserving output files", async (name, message) => {
    await expect(write(name)).rejects.toThrow(message);
    expect(fs.readdirSync(output)).toEqual([]);
  });

  it("rejects absolute paths and directory links outside the workspace", async () => {
    await expect(write(path.join(root, "outside.png"))).rejects.toThrow(/相对路径/);
    fs.symlinkSync(root, path.join(workspace, "linked"), process.platform === "win32" ? "junction" : "dir");
    await expect(write("linked/outside.png")).rejects.toThrow(/工作区|符号链接/);
    expect(fs.readdirSync(output)).toEqual([]);
  });

  it("checks the bytes and pixel budget even for a small file with a PNG extension", async () => {
    const file = path.join(workspace, "large.png");
    fs.writeFileSync(file, "not a PNG");
    await expect(write("large.png")).rejects.toThrow(/格式|损坏/);
    const large = Buffer.from(png);
    large.writeUInt32BE(10000, 16);
    large.writeUInt32BE(10000, 20);
    fs.writeFileSync(file, large);
    await expect(write("large.png")).rejects.toThrow(/像素/);
    expect(fs.readdirSync(output)).toEqual([]);
  });

  it.each(["", null, {}, { artifactId: 7 }, { artifactId: "a.png", path: "b.png" }])(
    "rejects invalid image references during parsing (%j)", (image) => {
      const result = parsePresentationSpec(spec(image));
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toContain("slides[0].image");
    },
  );
});
