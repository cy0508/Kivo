import fs from "node:fs";
import path from "node:path";
import PptxGenJS from "pptxgenjs";
import { atomicWriteFile } from "./atomicWrite";
import type { GeneratedArtifact } from "./sessionTypes";
import { parsePresentationSpec, type PresentationSpec, type PresentationSlide } from "./presentation";

const PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const STORYBOARD_MIME = "application/json";
const MAX_PRESENTATION_SPEC_CHARS = 250_000;
const COLORS = { ink: "172033", muted: "5E6B7E", accent: "1264A3", pale: "EAF2F8", line: "CBD5E1", white: "FFFFFF" };

function safeStem(value: string): string {
  const stem = value.trim().replace(/\.[^.]*$/, "").replace(/[<>:"|?*\u0000-\u001f]/g, "-").replace(/[. ]+$/g, "").slice(0, 100).trim();
  return stem && stem !== "." && stem !== ".." ? stem : "Kivo-演示文稿";
}

function reserveTarget(directory: string, filename: string): string {
  const extension = path.extname(filename);
  const stem = filename.slice(0, -extension.length);
  let candidate = filename;
  let suffix = 2;
  while (true) {
    const target = path.join(directory, candidate);
    try {
      const descriptor = fs.openSync(target, "wx");
      fs.closeSync(descriptor);
      return target;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      candidate = `${stem} (${suffix++})${extension}`;
    }
  }
}

function addText(slide: PptxGenJS.Slide, text: string, x: number, y: number, w: number, h: number, options: Record<string, unknown> = {}) {
  slide.addText(text, {
    x, y, w, h, fontFace: "Aptos", color: COLORS.ink, margin: 0,
    breakLine: false, fit: "shrink", valign: "mid", ...options,
  } as any);
}

function addBullets(slide: PptxGenJS.Slide, items: string[], x: number, y: number, w: number, h: number, fontSize = 20) {
  if (!items.length) return;
  const runs = items.flatMap((item) => [{ text: item, options: { bullet: { indent: fontSize }, breakLine: true } }]);
  slide.addText(runs as any, { x, y, w, h, fontFace: "Aptos", fontSize, color: COLORS.ink, margin: 0.04, breakLine: false, fit: "shrink", valign: "top" } as any);
}

function addHeader(slide: PptxGenJS.Slide, title: string, index: number) {
  slide.background = { color: COLORS.white };
  slide.addShape("rect", { x: 0, y: 0, w: 13.333, h: 0.16, line: { color: COLORS.accent, transparency: 100 }, fill: { color: COLORS.accent } } as any);
  addText(slide, title, 0.65, 0.48, 11.8, 0.72, { fontSize: 28, bold: true });
  addText(slide, `${String(index + 1).padStart(2, "0")}`, 12.3, 0.54, 0.4, 0.3, { fontSize: 11, color: COLORS.muted, align: "right" });
}

function addSources(slide: PptxGenJS.Slide, sources: string[]) {
  if (!sources.length) return;
  addText(slide, `来源：${sources.join("；")}`, 0.65, 7.12, 12, 0.25, { fontSize: 9, color: COLORS.muted, valign: "bottom" });
}

function renderSlide(deck: PptxGenJS, spec: PresentationSpec, item: PresentationSlide, index: number) {
  const slide = deck.addSlide();
  if (item.layout === "title") {
    slide.background = { color: COLORS.pale };
    slide.addShape("rect", { x: 0, y: 0, w: 13.333, h: 7.5, line: { color: COLORS.pale, transparency: 100 }, fill: { color: COLORS.pale } } as any);
    addText(slide, spec.title, 0.8, 1.4, 11.7, 1.0, { fontSize: 38, bold: true, color: COLORS.accent });
    addText(slide, item.actionTitle, 0.85, 2.65, 10.8, 0.8, { fontSize: 24, bold: true });
    if (spec.subtitle) addText(slide, spec.subtitle, 0.85, 3.55, 10.5, 0.55, { fontSize: 18, color: COLORS.muted });
    addBullets(slide, item.body, 0.85, 4.45, 10.8, 1.4, 18);
    if (spec.author) addText(slide, spec.author, 0.85, 6.65, 6, 0.3, { fontSize: 12, color: COLORS.muted });
    addSources(slide, item.sources);
    return;
  }
  addHeader(slide, item.actionTitle, index);
  if (item.layout === "section") {
    slide.addShape("line", { x: 0.85, y: 2.1, w: 4.2, h: 0, line: { color: COLORS.accent, width: 2 } } as any);
    addBullets(slide, item.body, 0.85, 2.45, 10.8, 2.5, 24);
  } else if (item.layout === "two-column") {
    slide.addShape("roundRect", { x: 0.65, y: 1.55, w: 5.85, h: 4.9, rectRadius: 0.06, line: { color: COLORS.line, width: 1 }, fill: { color: "F8FAFC" } } as any);
    slide.addShape("roundRect", { x: 6.83, y: 1.55, w: 5.85, h: 4.9, rectRadius: 0.06, line: { color: COLORS.line, width: 1 }, fill: { color: "F8FAFC" } } as any);
    addBullets(slide, item.left ?? [], 0.95, 1.95, 5.1, 4.1, 18);
    addBullets(slide, item.right ?? [], 7.13, 1.95, 5.1, 4.1, 18);
  } else if (item.layout === "data" && item.data) {
    const d = item.data;
    slide.addChart("bar", [{ name: d.series ?? "数据", labels: d.labels, values: d.values }], {
      x: 0.8, y: 1.55, w: 8.0, h: 4.95, catAxisLabelFontFace: "Aptos", catAxisLabelFontSize: 12,
      valAxisLabelFontFace: "Aptos", valAxisLabelFontSize: 11, showLegend: false, showTitle: false,
      chartColors: [COLORS.accent], showValue: true, dataLabelPosition: "outEnd", valGridLine: { color: "E2E8F0", width: 1 },
    } as any);
    addBullets(slide, item.body, 9.25, 1.75, 3.2, 3.8, 17);
    if (d.unit) addText(slide, `单位：${d.unit}`, 9.25, 5.85, 3.2, 0.3, { fontSize: 11, color: COLORS.muted });
  } else if (item.layout === "quote") {
    addText(slide, `“${item.quote ?? ""}”`, 1.0, 1.75, 11.2, 2.15, { fontSize: 30, italic: true, color: COLORS.accent, align: "center", valign: "mid" });
    if (item.attribution) addText(slide, `— ${item.attribution}`, 2.0, 4.35, 9.3, 0.4, { fontSize: 16, color: COLORS.muted, align: "center" });
    addBullets(slide, item.body, 1.0, 5.25, 11.2, 0.9, 15);
  } else if (item.layout === "closing") {
    slide.addShape("roundRect", { x: 0.85, y: 1.55, w: 11.6, h: 4.65, rectRadius: 0.06, line: { color: COLORS.accent, width: 1 }, fill: { color: COLORS.pale } } as any);
    addBullets(slide, item.body, 1.25, 2.0, 10.8, 2.5, 24);
    addText(slide, "下一步", 1.25, 5.15, 2.0, 0.3, { fontSize: 14, bold: true, color: COLORS.accent });
  } else {
    addBullets(slide, item.body, 0.85, 1.65, 11.4, 4.8, 21);
  }
  addSources(slide, item.sources);
}

export async function createPresentationArtifact(
  artifactDir: string,
  input: { filename: string; specJson: string },
): Promise<{ artifact: GeneratedArtifact; storyboard: GeneratedArtifact; content: string }> {
  if (typeof input.specJson !== "string" || input.specJson.length > MAX_PRESENTATION_SPEC_CHARS) {
    throw new Error(`演示规格过长，上限 ${MAX_PRESENTATION_SPEC_CHARS} 个字符`);
  }
  const parsed = parsePresentationSpec(input.specJson);
  if (!parsed.ok) throw new Error(parsed.error);
  const spec = parsed.value;
  const directory = path.resolve(artifactDir);
  fs.mkdirSync(directory, { recursive: true });
  const pptxName = `${safeStem(input.filename || spec.title)}.pptx`;
  const storyboardName = `${safeStem(input.filename || spec.title)}.storyboard.json`;
  const pptxPath = reserveTarget(directory, pptxName);
  const storyboardPath = reserveTarget(directory, storyboardName);
  try {
    const deck = new PptxGenJS();
    deck.layout = "LAYOUT_WIDE";
    deck.author = spec.author ?? "Kivo";
    deck.subject = spec.title;
    deck.title = spec.title;
    deck.company = "Kivo";
    deck.theme = { headFontFace: "Aptos Display", bodyFontFace: "Aptos", lang: "zh-CN" } as any;
    spec.slides.forEach((slide, index) => renderSlide(deck, spec, slide, index));
    await deck.writeFile({ fileName: pptxPath });
    const storyboard = `${JSON.stringify(spec, null, 2)}\n`;
    const storyboardWrite = await atomicWriteFile(storyboardPath, storyboard);
    if (!storyboardWrite.ok) throw new Error(`storyboard 写入失败：${storyboardWrite.error}`);
    const pptxSize = fs.statSync(pptxPath).size;
    const artifact: GeneratedArtifact = { path: path.basename(pptxPath), name: path.basename(pptxPath), mediaType: PPTX_MIME, size: pptxSize };
    const storyboardArtifact: GeneratedArtifact = { path: path.basename(storyboardPath), name: path.basename(storyboardPath), mediaType: STORYBOARD_MIME, size: storyboardWrite.bytes };
    return { artifact, storyboard: storyboardArtifact, content: `已生成原生 PPTX「${artifact.name}」并保留 storyboard「${storyboardArtifact.name}」，可在回复下方下载。` };
  } catch (error) {
    try { fs.unlinkSync(pptxPath); } catch { /* clean up reservation or partial output */ }
    try { fs.unlinkSync(storyboardPath); } catch { /* clean up reservation or partial output */ }
    throw error instanceof Error ? error : new Error(String(error));
  }
}
