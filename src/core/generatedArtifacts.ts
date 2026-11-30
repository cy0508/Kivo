import fs from "node:fs";
import path from "node:path";
import {
  BorderStyle,
  Document,
  HeadingLevel,
  LevelFormat,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { atomicWriteFile } from "./atomicWrite";
import { readWorkspaceFile } from "./workspaceFiles";
import type { GeneratedArtifact } from "./sessionTypes";

export const ARTIFACT_FORMATS = ["docx", "md", "txt", "html", "csv", "json", "tex", "xml"] as const;
export type ArtifactFormat = (typeof ARTIFACT_FORMATS)[number];

const MIME_TYPES: Record<ArtifactFormat, string> = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  md: "text/markdown",
  txt: "text/plain",
  html: "text/html",
  csv: "text/csv",
  json: "application/json",
  tex: "application/x-tex",
  xml: "application/xml",
};

const MAX_CONTENT_CHARS = 1_000_000;
const PAGE_WIDTH = 11_906;
const PAGE_HEIGHT = 16_838;
const PAGE_MARGIN = 1_440;
const TABLE_WIDTH = PAGE_WIDTH - PAGE_MARGIN * 2;

function safeStem(value: string): string {
  const lastPart = value.trim().split(/[\\/]/).filter(Boolean).at(-1) ?? "";
  const stem = lastPart.replace(/\.[^.]*$/, "")
    .replace(/[<>:"|?*\u0000-\u001f]/g, "-")
    .replace(/[. ]+$/g, "")
    .slice(0, 100)
    .trim();
  return stem && stem !== "." && stem !== ".." ? stem : "Kivo-生成文件";
}

function reserveTarget(directory: string, filename: string): string {
  const extension = path.extname(filename);
  const stem = filename.slice(0, -extension.length);
  let candidateName = filename;
  let suffix = 2;
  while (true) {
    const candidate = path.join(directory, candidateName);
    try {
      const descriptor = fs.openSync(candidate, "wx");
      fs.closeSync(descriptor);
      return candidate;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      candidateName = `${stem} (${suffix++})${extension}`;
    }
  }
}

function inlineRuns(text: string): TextRun[] {
  const runs: TextRun[] = [];
  const token = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let cursor = 0;
  for (const match of text.matchAll(token)) {
    const start = match.index ?? 0;
    if (start > cursor) runs.push(new TextRun(text.slice(cursor, start)));
    const value = match[0];
    if (value.startsWith("**")) runs.push(new TextRun({ text: value.slice(2, -2), bold: true }));
    else if (value.startsWith("`")) runs.push(new TextRun({ text: value.slice(1, -1), font: "Consolas" }));
    else runs.push(new TextRun({ text: value.slice(1, -1), italics: true }));
    cursor = start + value.length;
  }
  if (cursor < text.length) runs.push(new TextRun(text.slice(cursor)));
  return runs.length ? runs : [new TextRun("")];
}

function tableFromMarkdown(rows: string[][]): Table {
  const columns = Math.max(1, ...rows.map((row) => row.length));
  const baseWidth = Math.floor(TABLE_WIDTH / columns);
  const widths = Array.from({ length: columns }, (_, index) =>
    index === columns - 1 ? TABLE_WIDTH - baseWidth * (columns - 1) : baseWidth,
  );
  const border = { style: BorderStyle.SINGLE, size: 1, color: "D8DEE8" };
  const borders = { top: border, bottom: border, left: border, right: border };

  return new Table({
    width: { size: TABLE_WIDTH, type: WidthType.DXA },
    columnWidths: widths,
    rows: rows.map((row, rowIndex) => new TableRow({
      children: widths.map((width, columnIndex) => new TableCell({
        borders,
        width: { size: width, type: WidthType.DXA },
        margins: { top: 80, bottom: 80, left: 120, right: 120 },
        ...(rowIndex === 0 ? { shading: { fill: "EEF2F7", type: ShadingType.CLEAR } } : {}),
        children: [new Paragraph({
          children: inlineRuns(row[columnIndex]?.trim() ?? ""),
        })],
      })),
    })),
  });
}

function markdownBlocks(markdown: string): (Paragraph | Table)[] {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const blocks: (Paragraph | Table)[] = [];
  let inCode = false;
  let codeLines: string[] = [];

  for (let i = 0; i < lines.length;) {
    const line = lines[i]!;
    if (/^\s*```/.test(line)) {
      if (inCode) {
        blocks.push(...codeLines.map((code) => new Paragraph({
          shading: { fill: "F3F5F8", type: ShadingType.CLEAR },
          children: [new TextRun({ text: code || " ", font: "Consolas", size: 19 })],
        })));
        codeLines = [];
        inCode = false;
      } else {
        inCode = true;
      }
      i++;
      continue;
    }
    if (inCode) {
      codeLines.push(line);
      i++;
      continue;
    }
    if (!line.trim()) {
      i++;
      continue;
    }

    if (line.trimStart().startsWith("|") && i + 1 < lines.length && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1]!)) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i]!.trimStart().startsWith("|")) {
        const cells = lines[i]!.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());
        if (!cells.every((cell) => /^:?-{3,}:?$/.test(cell))) rows.push(cells);
        i++;
      }
      if (rows.length) blocks.push(tableFromMarkdown(rows));
      continue;
    }

    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      const level = heading[1]!.length;
      blocks.push(new Paragraph({
        heading: level === 1 ? HeadingLevel.HEADING_1 : level === 2 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3,
        children: inlineRuns(heading[2]!),
      }));
      i++;
      continue;
    }

    const bullet = /^\s*[-*+]\s+(.+)$/.exec(line);
    const numbered = /^\s*\d+[.)]\s+(.+)$/.exec(line);
    if (bullet || numbered) {
      blocks.push(new Paragraph({
        numbering: { reference: bullet ? "bullets" : "numbers", level: 0 },
        children: inlineRuns((bullet ?? numbered)![1]!),
      }));
      i++;
      continue;
    }

    blocks.push(new Paragraph({ children: inlineRuns(line) }));
    i++;
  }

  if (inCode) {
    blocks.push(...codeLines.map((code) => new Paragraph({
      shading: { fill: "F3F5F8", type: ShadingType.CLEAR },
      children: [new TextRun({ text: code || " ", font: "Consolas", size: 19 })],
    })));
  }
  return blocks.length ? blocks : [new Paragraph("")];
}

async function toDocx(markdown: string): Promise<Buffer> {
  const document = new Document({
    numbering: {
      config: [
        { reference: "bullets", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: "left", style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] },
        { reference: "numbers", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: "left", style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] },
      ],
    },
    styles: {
      default: { document: { run: { font: "Arial", size: 22 } } },
      paragraphStyles: [
        { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: "Arial", size: 34, bold: true }, paragraph: { spacing: { before: 280, after: 200 }, outlineLevel: 0 } },
        { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: "Arial", size: 28, bold: true }, paragraph: { spacing: { before: 220, after: 140 }, outlineLevel: 1 } },
        { id: "Heading3", name: "Heading 3", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: "Arial", size: 24, bold: true }, paragraph: { spacing: { before: 180, after: 100 }, outlineLevel: 2 } },
      ],
    },
    sections: [{
      properties: {
        page: {
          size: { width: PAGE_WIDTH, height: PAGE_HEIGHT },
          margin: { top: PAGE_MARGIN, right: PAGE_MARGIN, bottom: PAGE_MARGIN, left: PAGE_MARGIN },
        },
      },
      children: markdownBlocks(markdown),
    }],
  });
  return Packer.toBuffer(document);
}

export async function createGeneratedArtifact(
  artifactDir: string,
  input: { filename: string; format: ArtifactFormat; content: string },
): Promise<{ artifact: GeneratedArtifact; content: string }> {
  if (!ARTIFACT_FORMATS.includes(input.format)) throw new Error("不支持此文件格式");
  if (typeof input.content !== "string" || !input.content.trim()) throw new Error("文件内容不能为空");
  if (input.content.length > MAX_CONTENT_CHARS) throw new Error("文件内容过长，请分成多个文件生成");

  const directory = path.resolve(artifactDir);
  fs.mkdirSync(directory, { recursive: true });
  const filename = `${safeStem(input.filename)}.${input.format}`;
  let bytes: string | Uint8Array = input.content;
  if (input.format === "docx") bytes = await toDocx(input.content);
  if (input.format === "json") {
    try {
      bytes = `${JSON.stringify(JSON.parse(input.content), null, 2)}\n`;
    } catch {
      throw new Error("JSON 内容无效，请修正后重试");
    }
  }

  const target = reserveTarget(directory, filename);
  const written = await atomicWriteFile(target, bytes);
  if (!written.ok) {
    try { fs.unlinkSync(target); } catch { /* the placeholder was replaced or removed */ }
    throw new Error(`文件写入失败：${written.error}`);
  }
  const artifact: GeneratedArtifact = {
    path: path.basename(target),
    name: path.basename(target),
    mediaType: MIME_TYPES[input.format],
    size: written.bytes,
  };
  return { artifact, content: `已生成文件「${artifact.name}」（${written.bytes} 字节），可在回复下方下载。` };
}

export function readGeneratedArtifact(artifactDir: string, filename: unknown) {
  if (typeof filename !== "string" || !filename || path.basename(filename) !== filename || filename.startsWith(".")) {
    throw new Error("生成文件名无效");
  }
  return readWorkspaceFile(artifactDir, filename, "download");
}
