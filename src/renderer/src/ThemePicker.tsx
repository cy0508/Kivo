import { useEffect, useState, type PointerEvent, type KeyboardEvent } from "react";
import { PALETTES, type ThemeId, type ResolvedTheme } from "../../core/themes";
import {
  THEME_ACCENT_SWATCHES,
  hsvToThemeColor,
  normalizeThemeColor,
  themeColorToHsv,
} from "../../core/themeAccent";

/**
 * Theme picker.
 *
 * Keep luminance mode and accent color independent: changing a color should not
 * unexpectedly switch the user's light/dark preference or surface palette.
 */

export default function ThemePicker({
  value,
  onChange,
  resolved,
  accentColor,
  onAccentChange,
}: {
  value: ThemeId;
  onChange: (next: ThemeId) => void;
  /** The palette actually in effect, including a system-resolved choice. */
  resolved?: ResolvedTheme;
  accentColor: string | null;
  onAccentChange: (next: string | null) => void;
}) {
  const effectiveTheme = resolved ?? (value === "auto" ? "light" : value);
  const defaultAccent = PALETTES[effectiveTheme].accent;
  const selectedColor = accentColor ?? defaultAccent;
  const defaultIsPreset = THEME_ACCENT_SWATCHES.some((swatch) => swatch.color === defaultAccent.toLowerCase());
  const selectedThemeMode = value === "auto" ? "auto" : PALETTES[effectiveTheme].scheme;
  const [hexDraft, setHexDraft] = useState(selectedColor);
  const [hexInvalid, setHexInvalid] = useState(false);
  const [customPickerOpen, setCustomPickerOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const hsv = themeColorToHsv(selectedColor);

  useEffect(() => {
    setHexDraft(selectedColor);
    setHexInvalid(false);
  }, [selectedColor]);

  const chooseHex = (next: string) => {
    setHexDraft(next);
    const normalized = normalizeThemeColor(next);
    if (normalized) {
      setHexDraft(normalized);
      setHexInvalid(false);
      onAccentChange(normalized);
    }
  };

  const updateSaturationValue = (event: PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    if (bounds.width === 0 || bounds.height === 0) return;
    const saturation = Math.max(0, Math.min(100, (event.clientX - bounds.left) / bounds.width * 100));
    const value = Math.max(0, Math.min(100, (1 - (event.clientY - bounds.top) / bounds.height) * 100));
    onAccentChange(hsvToThemeColor(hsv.h, saturation, value));
  };

  const adjustSaturationValue = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 10 : 2;
    let saturation = hsv.s;
    let brightness = hsv.v;
    if (event.key === "ArrowLeft") saturation -= step;
    else if (event.key === "ArrowRight") saturation += step;
    else if (event.key === "ArrowDown") brightness -= step;
    else if (event.key === "ArrowUp") brightness += step;
    else return;
    event.preventDefault();
    onAccentChange(hsvToThemeColor(hsv.h, saturation, brightness));
  };

  return (
    <div className="theme-picker">
      <section className="theme-group" aria-labelledby="theme-mode-label">
        <h4 className="theme-group-label" id="theme-mode-label">界面基调</h4>
        <div className="theme-mode-grid" role="group" aria-label="界面明暗模式">
          {([
            { id: "auto" as const, label: "跟随系统" },
            { id: "light" as const, label: "浅色" },
            { id: "dark" as const, label: "深色" },
          ]).map((option) => {
            const isActive = selectedThemeMode === option.id;
            return (
              <button
                key={option.id}
                type="button"
                className={`theme-mode-chip${isActive ? " is-active" : ""}`}
                onClick={() => onChange(option.id)}
                aria-pressed={isActive}
              >
                {option.label}
                {option.id === "auto" && value === "auto" && resolved && (
                  <span className="theme-mode-sub">{PALETTES[resolved].scheme === "dark" ? "深色" : "浅色"}</span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      <section className="theme-group" aria-labelledby="theme-color-label">
        <div className="theme-color-heading">
          <h4 className="theme-group-label" id="theme-color-label">主题颜色</h4>
          {accentColor && (
            <button
              type="button"
              className="theme-color-reset"
              onClick={() => onAccentChange(null)}
              aria-label="恢复当前主题默认颜色"
            >
              恢复默认
            </button>
          )}
        </div>
        <div className="theme-color-grid" role="group" aria-label="主题颜色预设">
          {!defaultIsPreset && (
            <button
              type="button"
              className={`theme-color-option${accentColor === null ? " is-active" : ""}`}
              onClick={() => {
                onAccentChange(null);
                setCustomPickerOpen(false);
              }}
              aria-label="当前主题默认颜色"
              aria-pressed={accentColor === null}
            >
              <span className="theme-color-dot" style={{ backgroundColor: defaultAccent }}>
                <span className="theme-color-check" aria-hidden="true" />
              </span>
              <span className="theme-color-name">默认</span>
            </button>
          )}
          {THEME_ACCENT_SWATCHES.map((swatch) => {
            const isActive = selectedColor.toLowerCase() === swatch.color &&
              (accentColor !== null || defaultAccent.toLowerCase() === swatch.color);
            return (
              <button
                key={swatch.color}
                type="button"
                className={`theme-color-option${isActive ? " is-active" : ""}`}
                onClick={() => {
                  onAccentChange(swatch.color);
                  setCustomPickerOpen(false);
                }}
                aria-label={swatch.label}
                aria-pressed={isActive}
              >
                <span className="theme-color-dot" style={{ backgroundColor: swatch.color }}>
                  <span className="theme-color-check" aria-hidden="true" />
                </span>
                <span className="theme-color-name">{swatch.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            className={`theme-color-option theme-color-custom${accentColor && !THEME_ACCENT_SWATCHES.some((item) => item.color === selectedColor.toLowerCase()) ? " is-active" : ""}`}
            onClick={() => setCustomPickerOpen((open) => !open)}
            aria-label={customPickerOpen ? "关闭自定义主题颜色选择器" : "打开自定义主题颜色选择器"}
            aria-expanded={customPickerOpen}
            aria-controls="theme-color-picker-panel"
          >
            <span className="theme-color-dot" style={{ backgroundColor: selectedColor }}>
              <span className="theme-color-check" aria-hidden="true" />
            </span>
            <span className="theme-color-name">自定义</span>
          </button>
        </div>
        {customPickerOpen && (
          <div className="theme-color-panel" id="theme-color-picker-panel" role="group" aria-label="自定义主题颜色">
            <div
              className="theme-color-sv"
              style={{ backgroundColor: `hsl(${hsv.h} 100% 50%)` }}
              role="slider"
              tabIndex={0}
              aria-label="饱和度和亮度"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(hsv.s)}
              aria-valuetext={`饱和度 ${Math.round(hsv.s)}%，亮度 ${Math.round(hsv.v)}%`}
              onKeyDown={adjustSaturationValue}
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId);
                setDragging(true);
                updateSaturationValue(event);
              }}
              onPointerMove={(event) => {
                if (dragging) updateSaturationValue(event);
              }}
              onPointerUp={() => setDragging(false)}
              onPointerCancel={() => setDragging(false)}
            >
              <span
                className="theme-color-indicator"
                style={{ left: `${hsv.s}%`, top: `${100 - hsv.v}%` }}
                aria-hidden="true"
              />
            </div>
            <label className="theme-color-hue-label" htmlFor="theme-color-hue">色相</label>
            <input
              id="theme-color-hue"
              className="theme-color-hue"
              type="range"
              min={0}
              max={359}
              value={Math.round(hsv.h)}
              aria-label="主题色相"
              onChange={(event) => onAccentChange(hsvToThemeColor(Number(event.currentTarget.value), hsv.s, hsv.v))}
            />
          </div>
        )}
        <div className="theme-color-controls">
          <label htmlFor="theme-color-hex">HEX</label>
          <input
            id="theme-color-hex"
            type="text"
            inputMode="text"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={7}
            value={hexDraft}
            aria-invalid={hexInvalid}
            aria-describedby="theme-color-hint"
            onChange={(event) => chooseHex(event.currentTarget.value)}
            onBlur={() => {
              if (!normalizeThemeColor(hexDraft)) {
                setHexDraft(selectedColor);
                setHexInvalid(true);
              }
            }}
          />
        </div>
        <p className="settings-hint" id="theme-color-hint">
          颜色应用到按钮、链接与选中状态；浅色和深色模式会自动调整对比度。
          {hexInvalid && <span className="theme-color-error" role="alert">请输入有效的 HEX 颜色。</span>}
        </p>
      </section>
    </div>
  );
}
