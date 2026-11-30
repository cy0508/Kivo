import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  PALETTES,
  THEME_STORAGE_KEY,
  isThemeId,
  resolveTheme,
  type ResolvedTheme,
  type ThemeId,
} from "../../core/themes";
import { normalizeThemeColor, readThemeAccent, themeAccentTokens, THEME_ACCENT_STORAGE_KEY } from "../../core/themeAccent";

/**
 * Theme state.
 *
 * The palette is applied by setting `data-theme` on <html>, and the attribute is
 * also written by an inline script in index.html before first paint. Without
 * that script the app flashes the default palette for one frame on every launch,
 * which is the single most visible kind of polish failure in a dark theme.
 */

function readStored(): ThemeId {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeId(raw) ? raw : "light";
  } catch {
    return "light";
  }
}

function systemPrefersDark(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/** How long `html[data-theme-switching]` stays on. Matches the CSS duration. */
const THEME_FADE_MS = 280;
let themeFadeTimer: number | undefined;

/**
 * Open the cross-fade window before the palette changes.
 *
 * Order matters: a transition only starts if the *before-change* style already
 * carries `transition-property`, so the attribute has to be on the document and
 * the style flushed before `data-theme` is rewritten. Reading a layout property
 * is what forces that flush — without it both changes land in one recalculation
 * and the theme snaps exactly as before.
 */
function beginThemeFade() {
  const root = document.documentElement;
  window.clearTimeout(themeFadeTimer);
  root.dataset.themeSwitching = "";
  void document.body.offsetHeight;
  themeFadeTimer = window.setTimeout(() => {
    delete root.dataset.themeSwitching;
  }, THEME_FADE_MS);
}

export function useTheme() {
  const [preference, setPreference] = useState<ThemeId>(readStored);
  const [prefersDark, setPrefersDark] = useState(systemPrefersDark);
  const [accentColor, setAccentColorState] = useState<string | null>(readThemeAccent);

  useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = (e: MediaQueryListEvent) => setPrefersDark(e.matches);
    query.addEventListener("change", handler);
    return () => query.removeEventListener("change", handler);
  }, []);

  const resolved: ResolvedTheme = resolveTheme(preference, prefersDark);
  const previousTheme = useRef<ResolvedTheme | null>(null);

  useLayoutEffect(() => {
    const previous = previousTheme.current;
    previousTheme.current = resolved;
    // First paint is not a switch: index.html already set the attribute before
    // the bundle ran, and fading in on launch is the white flash that script
    // exists to prevent. Reduced-motion users keep the hard cut.
    if (
      previous !== null
      && previous !== resolved
      && !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      beginThemeFade();
    }
    document.documentElement.dataset.theme = resolved;
    // color-scheme must follow the palette, not the OS preference. It drives
    // native widgets - scrollbars, <select> popups, form controls, the caret.
    // Leaving it at the system value meant a light palette (rose, sand) got a
    // dark scrollbar and a dark select popup: the page and its own chrome
    // disagreed about which scheme they were in.
    document.documentElement.style.colorScheme = PALETTES[resolved].scheme;
    const root = document.documentElement;
    const palette = PALETTES[resolved];
    const accentTokens = accentColor ? themeAccentTokens(accentColor, palette) : null;
    for (const [name, value] of Object.entries(accentTokens ?? {})) {
      root.style.setProperty(name, value);
    }
    if (!accentTokens) {
      for (const name of ["--ds-accent", "--ds-accent-hover", "--ds-accent-soft", "--ds-bg-active", "--ds-bg-chip", "--ds-border-strong"]) {
        root.style.removeProperty(name);
      }
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, preference);
      if (accentColor) localStorage.setItem(THEME_ACCENT_STORAGE_KEY, accentColor);
      else localStorage.removeItem(THEME_ACCENT_STORAGE_KEY);
    } catch {
      // Storage may be blocked; the theme still applies for this session.
    }
  }, [resolved, preference, accentColor]);
  const setTheme = useCallback((next: ThemeId) => setPreference(next), []);
  const setAccentColor = useCallback((next: string | null) => {
    setAccentColorState(next === null ? null : normalizeThemeColor(next));
  }, []);

  return { preference, resolved, setTheme, accentColor, setAccentColor };
}
