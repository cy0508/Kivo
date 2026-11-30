/**
 * Appearance controls: text size, chat width, code size.
 *
 * PI-Web shapes this section as rows of label + control + value, one row per
 * dimension, rather than a wall of sliders. That is the right shape here because
 * each setting is independent and the user is usually changing exactly one.
 *
 * Everything writes to a CSS custom property on <html>, so the whole UI scales at
 * once. A setting that only half-applies is worse than no setting: the user
 * spends time looking for the part that did not follow.
 */

export type AppearanceSettings = {
  /** Multiplier applied to the whole type ramp. */
  fontScale: number;
  /** Composer and transcript column width, in px. */
  chatWidth: number;
  /** Extra px on code and monospace text. */
  codeScale: number;
};

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  fontScale: 1,
  chatWidth: 760,
  codeScale: 0,
};

export const APPEARANCE_STORAGE_KEY = "unix.appearance";

const ROWS = [
  {
    key: "fontScale" as const,
    label: "文字大小",
    min: 0.85,
    max: 1.3,
    step: 0.05,
    format: (v: number) => Math.round(v * 100) + "%",
    hint: "整个界面的字号，包括对话、侧栏和设置。",
  },
  {
    key: "chatWidth" as const,
    label: "对话宽度",
    min: 560,
    max: 1100,
    step: 20,
    format: (v: number) => v + " px",
    hint: "再宽的行会让人在换行处丢行。",
  },
  {
    key: "codeScale" as const,
    label: "代码字号",
    min: 0,
    max: 4,
    step: 1,
    format: (v: number) => (v > 0 ? "+" + v + " px" : "跟随正文"),
    hint: "代码比正文小一点更易读；这里可以补回来。",
  },
];

export function readAppearance(): AppearanceSettings {
  try {
    const raw = localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (!raw) return DEFAULT_APPEARANCE;
    const parsed = JSON.parse(raw) as Partial<AppearanceSettings>;
    return {
      fontScale: typeof parsed.fontScale === "number" ? parsed.fontScale : DEFAULT_APPEARANCE.fontScale,
      chatWidth: typeof parsed.chatWidth === "number" ? parsed.chatWidth : DEFAULT_APPEARANCE.chatWidth,
      codeScale: typeof parsed.codeScale === "number" ? parsed.codeScale : DEFAULT_APPEARANCE.codeScale,
    };
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

export function applyAppearance(settings: AppearanceSettings): void {
  const root = document.documentElement;
  root.style.setProperty("--font-scale", String(settings.fontScale));
  root.style.setProperty("--ds-chat-max-width", settings.chatWidth + "px");
  root.style.setProperty("--mono-extra", settings.codeScale + "px");
}

export default function AppearanceSettingsPanel({
  settings,
  onChange,
}: {
  settings: AppearanceSettings;
  onChange: (next: AppearanceSettings) => void;
}) {
  return (
    <section className="settings-group" aria-labelledby="appearance-type">
      <h3 className="settings-group-title" id="appearance-type">
        排版
      </h3>
      {ROWS.map((row) => {
        const value = settings[row.key];
        const isDefault = value === DEFAULT_APPEARANCE[row.key];
        return (
          <div className="settings-row settings-range-row" key={row.key}>
            <div className="settings-range-head">
              <label htmlFor={`ap-${row.key}`}>{row.label}</label>
              <output htmlFor={`ap-${row.key}`} className="settings-range-value">
                {row.format(value)}
              </output>
              <button
                type="button"
                className="settings-reset"
                disabled={isDefault}
                onClick={() => onChange({ ...settings, [row.key]: DEFAULT_APPEARANCE[row.key] })}
                title="恢复默认"
                aria-label={`恢复${row.label}默认值`}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5" />
                </svg>
              </button>
            </div>
            <input
              id={`ap-${row.key}`}
              type="range"
              min={row.min}
              max={row.max}
              step={row.step}
              value={value}
              aria-describedby={`ap-${row.key}-hint`}
              onChange={(e) => onChange({ ...settings, [row.key]: Number(e.target.value) })}
            />
            <p className="settings-hint" id={`ap-${row.key}-hint`}>
              {row.hint}
            </p>
          </div>
        );
      })}
    </section>
  );
}
