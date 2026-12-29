export const PRESENTATION_LAYOUTS = [
  "title",
  "section",
  "content",
  "two-column",
  "data",
  "quote",
  "closing",
] as const;

export type PresentationLayout = (typeof PRESENTATION_LAYOUTS)[number];

export type PresentationData = {
  labels: string[];
  values: number[];
  series?: string;
  unit?: string;
};

export type PresentationSlide = {
  layout: PresentationLayout;
  image?: string | { artifactId: string };
  actionTitle: string;
  body: string[];
  sources: string[];
  left?: string[];
  right?: string[];
  quote?: string;
  attribution?: string;
  data?: PresentationData;
};

export type PresentationSpec = {
  title: string;
  subtitle?: string;
  author?: string;
  mode: string;
  theme: string;
  slides: PresentationSlide[];
};

export type PresentationParseResult =
  | { ok: true; value: PresentationSpec }
  | { ok: false; error: string };

const MAX_TITLE = 160;
const MAX_SUBTITLE = 240;
const MAX_AUTHOR = 120;
const MAX_SLIDES = 40;
const MAX_BODY_ITEMS = 12;
const MAX_BODY_CHARS = 1_600;
const MAX_SOURCE_LENGTH = 400;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function stringValue(value: unknown, label: string, max: number, required = false): string | undefined {
  if (value === undefined || value === null) {
    if (required) throw new Error(`${label}不能为空`);
    return undefined;
  }
  if (typeof value !== "string") throw new Error(`${label}必须是字符串`);
  const result = value.trim();
  if (required && !result) throw new Error(`${label}不能为空`);
  if (result.length > max) throw new Error(`${label}过长，上限 ${max} 个字符`);
  if (/[^\P{C}\t\n\r]/u.test(result)) throw new Error(`${label}包含不可见控制字符`);
  return result || undefined;
}

function stringArray(value: unknown, label: string, maxItems: number, maxLength: number): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new Error(`${label}必须是字符串数组`);
  if (value.length > maxItems) throw new Error(`${label}最多 ${maxItems} 项`);
  return value.map((item, index) => stringValue(item, `${label}[${index}]`, maxLength, true) as string);
}

function parseData(value: unknown): PresentationData | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isRecord(value)) throw new Error("data 必须是对象");
  const labels = stringArray(value.labels, "data.labels", 16, 100);
  const rawValues = value.values;
  if (!Array.isArray(rawValues) || rawValues.length === 0 || rawValues.length !== labels.length) {
    throw new Error("data.labels 和 data.values 必须是等长且非空数组");
  }
  const values = rawValues.map((item, index) => {
    if (typeof item !== "number" || !Number.isFinite(item)) throw new Error(`data.values[${index}] 必须是有限数字`);
    return item;
  });
  const series = stringValue(value.series, "data.series", 100);
  const unit = stringValue(value.unit, "data.unit", 40);
  return { labels, values, ...(series ? { series } : {}), ...(unit ? { unit } : {}) };
}

function parseImage(value: unknown, label: string): PresentationSlide["image"] {
  if (value === undefined) return undefined;
  if (typeof value === "string") return stringValue(value, label, 512, true);
  if (isRecord(value) && Object.keys(value).length === 1 && "artifactId" in value) {
    return { artifactId: stringValue(value.artifactId, `${label}.artifactId`, 512, true)! };
  }
  throw new Error(`${label} 必须是工作区相对路径或含 artifactId 的对象`);
}

function parseSlide(value: unknown, index: number): PresentationSlide {
  if (!isRecord(value)) throw new Error(`slides[${index}] 必须是对象`);
  const layout = stringValue(value.layout, `slides[${index}].layout`, 30, true) as string;
  if (!(PRESENTATION_LAYOUTS as readonly string[]).includes(layout)) {
    throw new Error(`slides[${index}] 的 layout 不支持：${layout}`);
  }
  const actionTitle = stringValue(value.actionTitle, `slides[${index}].actionTitle`, 180, true) as string;
  const body = stringArray(value.body, `slides[${index}].body`, MAX_BODY_ITEMS, 260);
  const left = stringArray(value.left, `slides[${index}].left`, MAX_BODY_ITEMS, 260);
  const right = stringArray(value.right, `slides[${index}].right`, MAX_BODY_ITEMS, 260);
  const sources = stringArray(value.sources, `slides[${index}].sources`, 8, MAX_SOURCE_LENGTH);
  const quote = stringValue(value.quote, `slides[${index}].quote`, 700);
  const attribution = stringValue(value.attribution, `slides[${index}].attribution`, 180);
  const data = parseData(value.data);
  const image = parseImage(value.image, `slides[${index}].image`);
  const totalChars = [...body, ...left, ...right, quote ?? "", attribution ?? ""].join(" ").length;
  if (totalChars > MAX_BODY_CHARS) throw new Error(`slides[${index}] 文本过多，上限 ${MAX_BODY_CHARS} 个字符`);
  if (layout === "two-column" && left.length === 0 && right.length === 0) {
    throw new Error(`slides[${index}] 的 two-column 布局需要 left 或 right 内容`);
  }
  if (layout === "data" && !data) throw new Error(`slides[${index}] 的 data 布局需要 data 字段`);
  if (layout === "quote" && !quote) throw new Error(`slides[${index}] 的 quote 布局需要 quote 字段`);
  return {
    layout: layout as PresentationLayout,
    actionTitle,
    body,
    sources,
    ...(image ? { image } : {}),
    ...(left.length ? { left } : {}),
    ...(right.length ? { right } : {}),
    ...(quote ? { quote } : {}),
    ...(attribution ? { attribution } : {}),
    ...(data ? { data } : {}),
  };
}

export function parsePresentationSpec(input: string): PresentationParseResult {
  if (typeof input !== "string" || !input.trim()) return { ok: false, error: "演示规格不能为空" };
  let raw: unknown;
  try {
    raw = JSON.parse(input);
  } catch {
    return { ok: false, error: "演示规格不是有效 JSON" };
  }
  try {
    if (!isRecord(raw)) throw new Error("演示规格必须是对象");
    const title = stringValue(raw.title, "title", MAX_TITLE, true) as string;
    const subtitle = stringValue(raw.subtitle, "subtitle", MAX_SUBTITLE);
    const author = stringValue(raw.author, "author", MAX_AUTHOR);
    const mode = stringValue(raw.mode, "mode", 50) ?? "business";
    const theme = stringValue(raw.theme, "theme", 80) ?? "corporate-bright";
    if (!Array.isArray(raw.slides) || raw.slides.length === 0) throw new Error("slides 必须是非空数组");
    if (raw.slides.length > MAX_SLIDES) throw new Error(`slides 最多 ${MAX_SLIDES} 页`);
    const slides = raw.slides.map((slide, index) => parseSlide(slide, index));
    return { ok: true, value: { title, ...(subtitle ? { subtitle } : {}), ...(author ? { author } : {}), mode, theme, slides } };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
