/**
 * Design tokens — the single source of truth for the visual system.
 *
 * The palette is PI-Web’s: 13 themes, each specified as 18 base values. Two
 * defaults, four light variants, four dark variants, a high-contrast pair and
 * Zenburn (Jani Nurminen’s low-contrast scheme).
 *
 * Why a catalogue rather than two schemes: colour is the one setting users
 * disagree about most, and a theme that is wrong for someone makes the whole app
 * tiring to look at. The cost is that every theme has to stay readable, which is
 * what tests/contrast.test.ts enforces across the whole set.
 *
 * Everything downstream refers to `--ds-*` and the type/radius ramp below. Raw
 * px values for font-size, line-height, letter-spacing and border-radius in
 * component CSS are a bug: they do not follow `--font-scale`, so the Appearance
 * size control silently stops working for whatever hardcodes them.
 */

/** Every concrete theme, in picker order. `auto` resolves to one of these. */
export const THEME_IDS = [
  "light",
  "dark",
  "mist",
  "rose",
  "sand",
  "lilac",
  "pine",
  "slate",
  "dusk",
  "ember",
  "zenburn",
  "contrast-light",
  "contrast-dark",
] as const;

export type ResolvedTheme = (typeof THEME_IDS)[number];

export type ThemeId = "auto" | ResolvedTheme;

/**
 * One palette, expressed in the same semantic slots PI-Web uses.
 *
 * The alpha-based secondary/muted/faint ramp is deliberate: flat greys measured
 * 2.7:1 and 1.7:1 on a dark plate, so row meta and tool chips were unreadable.
 * Alpha keeps each step consistent over hover and elevated fills.
 */
export type ThemePalette = {
  scheme: "light" | "dark";
  /** Large flat field behind everything. */
  bgPrimary: string;
  /** Sidebar rail — one step off the background. */
  bgSidebar: string;
  bgSecondary: string;
  bgTertiary: string;
  /** Inset wells (code blocks, fields). */
  bgInset: string;
  /** Behind the window — the sidebar seam sits against this. */
  bgUnder: string;
  bgElevated: string;
  bgElevatedOpaque: string;
  bgHover: string;
  bgActive: string;
  /** The composer plate. */
  bgComposer: string;
  bgChip: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textFaint: string;
  borderDefault: string;
  borderSubtle: string;
  borderStrong: string;
  /** Tonal layers used instead of dividers for in-flow structure. */
  tile: string;
  tileHover: string;
  tileDeep: string;
  raised: string;
  raisedShadow: string;
  accent: string;
  accentHover: string;
  accentSoft: string;
  /** Field and switch surfaces. */
  fieldBg: string;
  fieldInsetBg: string;
  switchTrackOff: string;
  switchKnobOff: string;
  switchKnobOn: string;
  /**
   * The top-bar light/dark switch (ThemeToggle.tsx).
   *
   * The control's two states are the two modes, so both ends must stay legible
   * whichever palette is painted. Its artwork fixes the mapping: the moon sits
   * on the dark end, the sun on the pale end. So the *moon* end is always the
   * near-black pill with pale ink on it, and the *sun* end is always the pale
   * pill with dark ink on it — independently of which palette is active. That
   * is what makes the control readable as "night / day" at a glance instead of
   * as a switch that is merely on or off.
   */
  /** The night end: the pill the crescent moon sits on. */
  themeToggleTrackNight: string;
  /** The day end: the pill the sun sits on. */
  themeToggleTrackDay: string;
  /** Ink for the moon/sun discs drawn on either pill. */
  themeToggleInk: string;
  /**
   * The sun's ink on the *day* pill.
   *
   * `themeToggleInk` is near-white, which is what a crescent moon needs against
   * the night pill. On the day pill (#d8dbe0) a near-white disc has a contrast
   * ratio of about 1.2:1 — technically drawn, effectively invisible, which is
   * exactly how the switch shipped a blank circle for its light state. The sun
   * therefore needs its own, much darker ink.
   */
  themeToggleSunInk: string;
  /**
   * Small inner ring on the sun, punched in the pill's own colour.
   *
   * Without it the sun is a featureless dot; the ring is what makes the shape
   * read as a sun rather than "a filled circle".
   */
  themeToggleSunCore: string;
  /** Sun-centre colour, one step down from the track so the disc reads as a disc. */
  themeToggleSun: string;
  /** Ring around the sun disc and the moon, for the light-on-light case. */
  themeToggleRing: string;
  /** Prose and code chrome. */
  thinkingCodeBg: string;
  codeHeadBg: string;
  codeHoverBg: string;
  scrim: string;
  modalVeil: string;
  toolRowBg: string;
  sendDisabledBg: string;
  sendDisabledFg: string;
  placeholderInk: string;
  /** Semantic states, used sparingly. */
  success: string;
  warning: string;
  error: string;
  info: string;
  purple: string;
  shadowDialog: string;
  shadowComposer: string;
};

export type ThemeOption = {
  id: ThemeId;
  label: string;
  scheme: "light" | "dark" | null;
  /** Grouping in the picker: "跟随系统" then the palettes by scheme. */
  group: "system" | "light" | "dark";
};

export const THEME_OPTIONS: readonly ThemeOption[] = [
  { id: "auto", label: "跟随系统", scheme: null, group: "system" },
  { id: "light", label: "浅色", scheme: "light", group: "light" },
  { id: "mist", label: "薄雾", scheme: "light", group: "light" },
  { id: "rose", label: "玫瑰", scheme: "light", group: "light" },
  { id: "sand", label: "沙丘", scheme: "light", group: "light" },
  { id: "lilac", label: "紫丁香", scheme: "light", group: "light" },
  { id: "contrast-light", label: "高对比浅色", scheme: "light", group: "light" },
  { id: "dark", label: "深色", scheme: "dark", group: "dark" },
  { id: "pine", label: "松林", scheme: "dark", group: "dark" },
  { id: "slate", label: "石板", scheme: "dark", group: "dark" },
  { id: "dusk", label: "暮色", scheme: "dark", group: "dark" },
  { id: "ember", label: "余烬", scheme: "dark", group: "dark" },
  { id: "zenburn", label: "Zenburn", scheme: "dark", group: "dark" },
  { id: "contrast-dark", label: "高对比深色", scheme: "dark", group: "dark" },
];

export function isThemeId(value: unknown): value is ThemeId {
  if (value === "auto") return true;
  return typeof value === "string" && (THEME_IDS as readonly string[]).includes(value);
}

/**
 * Turn a stored choice into the scheme that is actually painted.
 *
 * `auto` needs the OS preference, which only the renderer can read, so the caller
 * passes it in rather than this module reaching for `matchMedia` — that keeps the
 * function usable from a test and from the main process.
 */
export function resolveTheme(id: ThemeId, prefersDark: boolean): ResolvedTheme {
  if (id === "auto") return prefersDark ? "dark" : "light";
  return id;
}

/** localStorage key. The inline script in index.html reads the same string. */
export const THEME_STORAGE_KEY = "unix.theme";

/** The 18 values PI-Web actually specifies per theme. */
type ThemeSeed = {
  scheme: "light" | "dark";
  bg: string;
  bgPanel: string;
  bgHover: string;
  bgSelected: string;
  border: string;
  text: string;
  textMuted: string;
  textDim: string;
  accent: string;
  accentHover: string;
  accentContrast: string;
  userBg: string;
  assistantBg: string;
  toolBg: string;
};

/**
 * Build the full palette from a seed.
 *
 * PI-Web specifies 18 values per theme; this palette has 44 slots. Deriving the
 * rest is not laziness — hand-writing 44 values thirteen times is 572
 * hand-typed colours, and the first typo shows up as one wrong border in one
 * theme that nobody notices for months. The rules below are visible in one place.
 *
 * Two primitives do most of the work:
 *
 *   wash(pct)  the seed’s text colour at low alpha. Used for hover and selected
 *              fills so a tint follows the theme rather than being a hardcoded
 *              grey that only works on one background.
 *   veil(pct)  the seed’s background at high alpha, for surfaces that sit over
 *              content (elevated panels, the modal veil).
 *
 * Semantic colours are the one thing not derived from the seed: they are
 * signals, not tints, and recolouring them per theme would make "red" stop
 * meaning "failed". The high-contrast pair overrides them because at AAA the
 * default green and orange are too dim.
 */
function derive(seed: ThemeSeed, overrides: Partial<ThemePalette> = {}): ThemePalette {
  const wash = (pct: number) => `color-mix(in oklab, ${seed.text} ${pct}%, transparent)`;
  const veil = (pct: number) => `color-mix(in oklab, ${seed.bg} ${pct}%, transparent)`;
  const dark = seed.scheme === "dark";

  return {
    scheme: seed.scheme,
    bgPrimary: seed.bg,
    // The rail is the panel tone: the seam is a step in tone, not a drawn line.
    bgSidebar: seed.bgPanel,
    bgSecondary: seed.bgPanel,
    bgTertiary: seed.bgHover,
    bgInset: seed.bgPanel,
    bgUnder: seed.bgPanel,
    bgElevated: veil(96),
    bgElevatedOpaque: seed.bgHover,
    bgHover: seed.bgHover,
    bgActive: seed.bgSelected,
    bgComposer: veil(96),
    bgChip: wash(dark ? 6 : 4),
    textPrimary: seed.text,
    textSecondary: seed.textMuted,
    textMuted: seed.textDim,
    // The faint tier is one alpha step below dim so it keeps the theme’s hue.
    //
    // 58% rather than a lower value because this tier still carries text, not
    // decoration: at 48% Zenburn measured 2.46:1 and the four tinted light themes
    // sat at 2.80:1, all below the 3:1 floor where small text stops being
    // readable. 58% clears 3.6:1 on every palette in the catalogue.
    textFaint: wash(dark ? 58 : 58),
    borderDefault: seed.border,
    borderSubtle: wash(dark ? 5 : 5),
    borderStrong: wash(dark ? 14 : 12),
    tile: wash(3.5),
    tileHover: wash(6),
    tileDeep: wash(8),
    raised: seed.bgPanel,
    raisedShadow: dark
      ? "0 1px 2px rgba(0, 0, 0, 0.35)"
      : "0 1px 2px rgba(0, 0, 0, 0.1), 0 0 0 0.5px rgba(0, 0, 0, 0.04)",
    accent: seed.accent,
    accentHover: seed.accentHover,
    accentSoft: seed.textDim,
    fieldBg: seed.bgPanel,
    fieldInsetBg: seed.toolBg,
    switchTrackOff: wash(10),
    switchKnobOff: seed.textDim,
    switchKnobOn: seed.accentContrast,
    // A slate rather than pure black: pure black on the dark theme's #1a1a1a
    // page has no edge of its own, so the "on" end would dissolve into the
    // title bar behind it. This is dark enough to be unmistakably "night" on
    // every light palette and still separated from the darkest one.
    /*
     * The two pill ends are fixed, not derived from the seed: they depict night
     * and day, and a "night" pill that turns pale because the user picked the
     * `sand` theme stops depicting night. Fixed values also guarantee the moon
     * always has pale ink on a dark pill and the sun always has dark ink on a
     * pale one, in all thirteen palettes.
     *
     * #28292c rather than pure black so the pill keeps an edge of its own
     * against the darkest page (#1a1a1a). #d8dbe0 is the source artwork's
     * `--light`.
     */
    themeToggleTrackNight: "#28292c",
    themeToggleTrackDay: "#d8dbe0",
    /* The moon is pale ink on the night pill; the sun is the same pale ink, so
       one value serves both. */
    themeToggleInk: "#f2f4f7",
    /* The sun needs the opposite: a dark ink on the pale day pill. Fixed like
       the two tracks, for the same reason — the sun must not turn sand-coloured
       because the page theme did. */
    themeToggleSunInk: "#3a3f47",
    themeToggleSunCore: "#d8dbe0",
    themeToggleSun: wash(dark ? 18 : 8),
    themeToggleRing: wash(dark ? 14 : 10),
    thinkingCodeBg: seed.toolBg,
    codeHeadBg: wash(4),
    codeHoverBg: wash(8),
    scrim: "color-mix(in oklab, #000000 45%, transparent)",
    modalVeil: veil(78),
    toolRowBg: seed.toolBg,
    sendDisabledBg: wash(18),
    sendDisabledFg: veil(70),
    placeholderInk: wash(dark ? 42 : 58),
    success: dark ? "#40c977" : "#00a240",
    warning: dark ? "#ff8549" : "#e25507",
    error: dark ? "#ff6764" : "#e02e2a",
    info: seed.textDim,
    purple: dark ? "#c27aff" : "#7c3aed",
    shadowDialog: dark
      ? "0 16px 48px rgba(0, 0, 0, 0.55)"
      : "0 16px 48px rgba(0, 0, 0, 0.12)",
    shadowComposer: "0 3px 7.5px #0000000a, 0 0 20px #0000000d",
    ...overrides,
  };
}

export const PALETTES: Record<ResolvedTheme, ThemePalette> = {
  light: derive({
    scheme: "light",
    bg: "#ffffff",
    bgPanel: "#f5f5f5",
    bgHover: "#eeeeee",
    bgSelected: "#e8e8e8",
    border: "#e0e0e0",
    text: "#1a1a1a",
    textMuted: "#515c6b",
    textDim: "#5e6673",
    accent: "#245bce",
    accentHover: "#1d4ed8",
    accentContrast: "#ffffff",
    userBg: "#eff6ff",
    assistantBg: "#ffffff",
    toolBg: "#f9fafb",
  }),

  dark: derive({
    scheme: "dark",
    bg: "#1a1a1a",
    bgPanel: "#242424",
    bgHover: "#2e2e2e",
    bgSelected: "#383838",
    border: "#454545",
    text: "#e8e8e8",
    textMuted: "#b7b7b7",
    textDim: "#a4a4a4",
    accent: "#a4c2f4",
    accentHover: "#c3d8fa",
    accentContrast: "#182234",
    userBg: "#292929",
    assistantBg: "#1a1a1a",
    toolBg: "#222222",
  }),

  mist: derive({
    scheme: "light",
    bg: "#f4f8f7",
    bgPanel: "#e9f0ee",
    bgHover: "#e0eae7",
    bgSelected: "#d7e4df",
    border: "#afc4ba",
    text: "#202e2b",
    textMuted: "#455f56",
    textDim: "#52685f",
    accent: "#1e6559",
    accentHover: "#174f46",
    accentContrast: "#ffffff",
    userBg: "#e0efeb",
    assistantBg: "#f4f8f7",
    toolBg: "#ecf3f0",
  }),

  rose: derive({
    scheme: "light",
    bg: "#fcf7f8",
    bgPanel: "#f3edef",
    bgHover: "#eee3e7",
    bgSelected: "#e8dce1",
    border: "#cdb5bf",
    text: "#34282e",
    textMuted: "#65505a",
    textDim: "#705b65",
    accent: "#914360",
    accentHover: "#76324d",
    accentContrast: "#ffffff",
    userBg: "#f3e4eb",
    assistantBg: "#fcf7f8",
    toolBg: "#f7eef2",
  }),

  sand: derive({
    scheme: "light",
    bg: "#faf6ee",
    bgPanel: "#f1ebdf",
    bgHover: "#ebe3d4",
    bgSelected: "#e4dac8",
    border: "#cdbfa6",
    text: "#2e2a22",
    textMuted: "#5c5243",
    textDim: "#665b4b",
    accent: "#7a4f10",
    accentHover: "#613f0b",
    accentContrast: "#ffffff",
    userBg: "#f2e8d5",
    assistantBg: "#faf6ee",
    toolBg: "#f5efe4",
  }),

  lilac: derive({
    scheme: "light",
    bg: "#f8f6fc",
    bgPanel: "#efebf6",
    bgHover: "#e8e2f2",
    bgSelected: "#e0d8ed",
    border: "#c4b8d8",
    text: "#2b2635",
    textMuted: "#574d68",
    textDim: "#625873",
    accent: "#6a43a8",
    accentHover: "#56348c",
    accentContrast: "#ffffff",
    userBg: "#ece4f7",
    assistantBg: "#f8f6fc",
    toolBg: "#f3eff9",
  }),

  pine: derive({
    scheme: "dark",
    bg: "#19201f",
    bgPanel: "#212b28",
    bgHover: "#2b3632",
    bgSelected: "#35433c",
    border: "#4a5f52",
    text: "#e6ede8",
    textMuted: "#c3d0c6",
    textDim: "#afc2b5",
    accent: "#acccb7",
    accentHover: "#d0e2d3",
    accentContrast: "#182b20",
    userBg: "#25382f",
    assistantBg: "#19201f",
    toolBg: "#222d29",
  }),

  slate: derive({
    scheme: "dark",
    bg: "#161b26",
    bgPanel: "#1d2331",
    bgHover: "#262d3d",
    bgSelected: "#2f3749",
    border: "#435069",
    text: "#e3e8f2",
    textMuted: "#bcc5d6",
    textDim: "#a7b1c5",
    accent: "#8ccfe0",
    accentHover: "#b3e2ec",
    accentContrast: "#0f2229",
    userBg: "#232c3f",
    assistantBg: "#161b26",
    toolBg: "#1b2130",
  }),

  dusk: derive({
    scheme: "dark",
    bg: "#1e1a24",
    bgPanel: "#26212e",
    bgHover: "#302a39",
    bgSelected: "#3a3345",
    border: "#54496a",
    text: "#ebe6f0",
    textMuted: "#c9c0d4",
    textDim: "#b5abc3",
    accent: "#cdb4f0",
    accentHover: "#e0d0f7",
    accentContrast: "#261a38",
    userBg: "#2e2638",
    assistantBg: "#1e1a24",
    toolBg: "#241f2b",
  }),

  ember: derive({
    scheme: "dark",
    bg: "#1f1a16",
    bgPanel: "#28211c",
    bgHover: "#322a23",
    bgSelected: "#3d332b",
    border: "#5a4a3d",
    text: "#ede4da",
    textMuted: "#cfc0b0",
    textDim: "#bba996",
    accent: "#e8b27a",
    accentHover: "#f2cba0",
    accentContrast: "#2b1a0c",
    userBg: "#33291f",
    assistantBg: "#1f1a16",
    toolBg: "#251f1a",
  }),

  zenburn: derive({
    scheme: "dark",
    bg: "#3f3f3f",
    bgPanel: "#383838",
    bgHover: "#474747",
    bgSelected: "#4f4f4f",
    border: "#6f6f6f",
    text: "#dcdccc",
    textMuted: "#cfcfbf",
    textDim: "#c6c6b6",
    accent: "#f0dfaf",
    accentHover: "#f8eccb",
    accentContrast: "#3f3f3f",
    userBg: "#4a4a42",
    assistantBg: "#3f3f3f",
    toolBg: "#3a3a3a",
  }),

  "contrast-light": derive({
    scheme: "light",
    bg: "#ffffff",
    bgPanel: "#f3f3f3",
    bgHover: "#e6e6e6",
    bgSelected: "#d9d9d9",
    border: "#5c5c5c",
    text: "#000000",
    textMuted: "#1f1f1f",
    textDim: "#2e2e2e",
    accent: "#0034a0",
    accentHover: "#002678",
    accentContrast: "#ffffff",
    userBg: "#eaf0ff",
    assistantBg: "#ffffff",
    toolBg: "#f7f7f7",
  }),

  "contrast-dark": derive({
    scheme: "dark",
    bg: "#000000",
    bgPanel: "#0f0f0f",
    bgHover: "#1f1f1f",
    bgSelected: "#2e2e2e",
    border: "#a3a3a3",
    text: "#ffffff",
    textMuted: "#ebebeb",
    textDim: "#d6d6d6",
    accent: "#ffd60a",
    accentHover: "#ffe566",
    accentContrast: "#000000",
    userBg: "#1a1a1a",
    assistantBg: "#000000",
    toolBg: "#0d0d0d",
  }),
};
﻿/**
 * The type and radius ramp.
 *
 * Values are the only legal ones for typography and radii; a component that
 * hardcodes `13px` instead of `var(--text-md)` stops following `--font-scale`
 * and breaks the Appearance size control for that element only.
 */
export const TYPE_SCALE = {
  "3xs": "10.5px",
  "2xs": "11px",
  xs: "11px",
  "xs-plus": "11.5px",
  sm: "12px",
  "sm-plus": "12.5px",
  md: "13px",
  "md-plus": "13.5px",
  base: "14px",
  "base-plus": "15px",
  lg: "16px",
  "lg-plus": "18px",
  xl: "20px",
  "2xl": "28px",
} as const;

export const RADIUS_SCALE = {
  "3xs": "4px",
  "2xs": "6px",
  xs: "8px",
  sm: "10px",
  md: "12px",
  "md-plus": "14px",
  lg: "16px",
  "lg-plus": "18px",
  xl: "20px",
  "2xl": "24px",
  full: "9999px",
} as const;

/**
 * Font stacks.
 *
 * Prefer each platform's native UI face, matching the restrained sans-serif look
 * used by Codex. CJK-capable system faces follow the Latin UI faces so Chinese
 * text still has a sensible native fallback on Windows and macOS. Code and
 * technical values keep their separate monospace treatment.
 */
export const FONT_STACK = {
  sans: [
    "-apple-system",
    "BlinkMacSystemFont",
    "Segoe UI",
    "Microsoft YaHei UI",
    "Microsoft YaHei",
    "PingFang SC",
    "Noto Sans SC",
    "MiSans",
    "system-ui",
    "sans-serif",
  ].join(", "),
  mono: [
    "ui-monospace",
    "Cascadia Mono",
    "Cascadia Code",
    "SFMono-Regular",
    "Menlo",
    "Monaco",
    "Consolas",
    "Liberation Mono",
    "Courier New",
    "Noto Sans SC",
    "monospace",
  ].join(", "),
} as const;

/** Display and brand text follow the rounded UI face. */
export const FONT_DISPLAY = FONT_STACK.sans;
