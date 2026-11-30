import type { ThemePalette } from "./themes";

export const THEME_ACCENT_STORAGE_KEY = "unix.theme-accent";

export const THEME_ACCENT_SWATCHES = [
  { label: "海蓝", color: "#245bce" },
  { label: "松绿", color: "#1e6559" },
  { label: "莓红", color: "#914360" },
  { label: "琥珀", color: "#7a4f10" },
  { label: "紫藤", color: "#6a43a8" },
  { label: "湖青", color: "#087e96" },
] as const;

type Rgb = { r: number; g: number; b: number };
export type Hsv = { h: number; s: number; v: number };

function parseHex(value: string): Rgb | null {
  const match = /^#?([\da-f]{3}|[\da-f]{6})$/i.exec(value.trim());
  if (!match) return null;
  const digits = match[1]!;
  const full = digits.length === 3
    ? digits.split("").map((digit) => digit + digit).join("")
    : digits;
  return {
    r: Number.parseInt(full.slice(0, 2), 16),
    g: Number.parseInt(full.slice(2, 4), 16),
    b: Number.parseInt(full.slice(4, 6), 16),
  };
}

function toHex({ r, g, b }: Rgb): string {
  return `#${[r, g, b].map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;
}

function linearChannel(channel: number): number {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function luminance({ r, g, b }: Rgb): number {
  return 0.2126 * linearChannel(r) + 0.7152 * linearChannel(g) + 0.0722 * linearChannel(b);
}

function contrastRatio(a: Rgb, b: Rgb): number {
  const first = luminance(a);
  const second = luminance(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

export function normalizeThemeColor(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const parsed = parseHex(value);
  return parsed ? toHex(parsed) : null;
}

export function themeColorToHsv(color: string): Hsv {
  const rgb = parseHex(color);
  if (!rgb) return { h: 0, s: 0, v: 0 };
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const maximum = Math.max(r, g, b);
  const minimum = Math.min(r, g, b);
  const delta = maximum - minimum;
  let h = 0;
  if (delta !== 0) {
    if (maximum === r) h = 60 * (((g - b) / delta) % 6);
    else if (maximum === g) h = 60 * ((b - r) / delta + 2);
    else h = 60 * ((r - g) / delta + 4);
  }
  return { h: (h + 360) % 360, s: maximum === 0 ? 0 : delta / maximum * 100, v: maximum * 100 };
}

export function hsvToThemeColor(h: number, saturation: number, value: number): string {
  const hue = ((h % 360) + 360) % 360;
  const s = Math.max(0, Math.min(100, saturation)) / 100;
  const v = Math.max(0, Math.min(100, value)) / 100;
  const chroma = v * s;
  const sector = hue / 60;
  const secondary = chroma * (1 - Math.abs((sector % 2) - 1));
  let rgb: Rgb;
  if (sector < 1) rgb = { r: chroma, g: secondary, b: 0 };
  else if (sector < 2) rgb = { r: secondary, g: chroma, b: 0 };
  else if (sector < 3) rgb = { r: 0, g: chroma, b: secondary };
  else if (sector < 4) rgb = { r: 0, g: secondary, b: chroma };
  else if (sector < 5) rgb = { r: secondary, g: 0, b: chroma };
  else rgb = { r: chroma, g: 0, b: secondary };
  const offset = v - chroma;
  return toHex({ r: (rgb.r + offset) * 255, g: (rgb.g + offset) * 255, b: (rgb.b + offset) * 255 });
}

export function readThemeAccent(): string | null {
  try {
    return normalizeThemeColor(localStorage.getItem(THEME_ACCENT_STORAGE_KEY));
  } catch {
    return null;
  }
}

/** Adjusts toward black or white only as much as needed to preserve contrast. */
export function ensureThemeAccentContrast(
  color: string,
  backgrounds: readonly string[],
  minimum = 4.5,
): string {
  const source = parseHex(color);
  const surfaces = backgrounds.map(parseHex).filter((item): item is Rgb => item !== null);
  if (!source || surfaces.length === 0) return color;

  const meets = (candidate: Rgb, target = minimum) => surfaces.every((surface) => contrastRatio(candidate, surface) >= target);
  if (meets(source)) return toHex(source);
  // Keep a small margin so rounding the interpolated channels to an 8-bit hex
  // color cannot slip just below the requested contrast threshold.
  const contrastTarget = minimum + 0.05;

  const directions: Rgb[] = [
    { r: 0, g: 0, b: 0 },
    { r: 255, g: 255, b: 255 },
  ];
  const candidates = directions.map((targetRgb) => {
    let low = 0;
    let high = 1;
    for (let index = 0; index < 24; index += 1) {
      const amount = (low + high) / 2;
      const mixed = {
        r: source.r + (targetRgb.r - source.r) * amount,
        g: source.g + (targetRgb.g - source.g) * amount,
        b: source.b + (targetRgb.b - source.b) * amount,
      };
      if (meets(mixed, contrastTarget)) high = amount;
      else low = amount;
    }
    return {
      amount: high,
      color: {
        r: source.r + (targetRgb.r - source.r) * high,
        g: source.g + (targetRgb.g - source.g) * high,
        b: source.b + (targetRgb.b - source.b) * high,
      },
    };
  });
  candidates.sort((a, b) => a.amount - b.amount);
  return toHex(candidates[0]!.color);
}

export function themeAccentTokens(color: string, palette: ThemePalette): Record<string, string> {
  const surfaces = [
    palette.bgPrimary,
    palette.bgSidebar,
    palette.bgSecondary,
    palette.bgTertiary,
    palette.bgInset,
    palette.bgHover,
  ];
  const accent = ensureThemeAccentContrast(color, surfaces);
  const hover = ensureThemeAccentContrast(color, surfaces, 5.2);
  return {
    "--ds-bg-sidebar": `color-mix(in oklab, ${accent} 2%, ${palette.bgSidebar})`,
    "--ds-bg-secondary": `color-mix(in oklab, ${accent} 2%, ${palette.bgSecondary})`,
    "--ds-bg-tertiary": `color-mix(in oklab, ${accent} 3%, ${palette.bgTertiary})`,
    "--ds-bg-hover": `color-mix(in oklab, ${accent} 5%, ${palette.bgHover})`,
    "--ds-accent": accent,
    "--ds-accent-hover": hover,
    "--ds-accent-soft": `color-mix(in oklab, ${accent} 58%, ${palette.textMuted})`,
    "--ds-bg-active": `color-mix(in oklab, ${accent} 14%, ${palette.bgSecondary})`,
    "--ds-bg-chip": `color-mix(in oklab, ${accent} 7%, transparent)`,
    "--ds-border-strong": `color-mix(in oklab, ${accent} 24%, ${palette.borderStrong})`,
  };
}
