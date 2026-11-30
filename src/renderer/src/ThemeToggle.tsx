import { useCallback } from "react";
import { PALETTES, type ResolvedTheme, type ThemeId } from "../../core/themes";

/**
 * The light/dark switch in the top bar.
 *
 * ## Which state is which
 *
 *   checked   — night pill, crescent moon, knob left   →  dark theme
 *   unchecked — day pill,   plain disc,    knob right  →  light theme
 *
 * The `checked` flag means "dark is on", and the artwork on the knob shows
 * *what is on*: the moon when dark mode is active, a plain disc when light is.
 * That is the convention in the reference screenshot and the one people reach
 * for without thinking; the 21st.dev source draws the opposite (moon while
 * unchecked), which reads as "the switch is highlighting what you would get".
 * Matching the artwork to the active mode removes the ambiguity entirely.
 *
 * Because the meaning is inverted, so are the positions: dark (checked) sits on
 * the left, light (unchecked) sits on the right. That is what the screenshot
 * shows, and it means the knob is always resting under the icon it depicts.
 *
 * ## One disc, one bite
 *
 * Both states are the *same* disc at the *same* size. Dark mode overlays a
 * second disc in the pill colour, offset toward the upper right, which leaves
 * the lower-left band of the first disc showing as a crescent. Light mode shrinks
 * that overlay to nothing, so the disc reads as a plain circle.
 *
 * This is deliberately the source's construction, but done with two real
 * elements instead of one inset box-shadow. The shadow version is fragile: the
 * "moon" is only ever the leftover where two circles fail to overlap, so the
 * knob has no body of its own and a change to any of three numbers silently
 * turns the crescent into a ring, a hole, or nothing.
 *
 * Drawing the bite as its own element also buys the transition. The state change
 * is a `transform` on that one element — scale and translate — which the
 * compositor interpolates on the GPU. Nothing re-parses a path, nothing
 * re-rasterises a shape, and both states share a silhouette that the eye can
 * follow: the disc appears to be pushed out of the way by the moon.
 *
 * ## Why the numbers are what they are
 *
 * The knob's drawing box is 14px (a 16px knob, minus 1px of padding on each
 * side). The bite is 76.9% of the disc's diameter and sits 4.54px up and to the
 * right, which leaves 4.32px of band at its thinnest. Below about 1.2px a
 * crescent stops reading as a crescent and starts reading as a broken ring — the
 * previous moon had a 0.03px band and shipped as a pair of disconnected slivers.
 * 4.32px has more than three times that margin, so the shape survives even if the
 * knob shrinks again.
 *
 * ## Two things the source gets wrong
 *
 * 1. The top bar is a window drag strip and `layout.css` only opts `button`,
 *    `a`, `input` and `select` back out. This control's visible surface is a
 *    `<label>`, so it needs an explicit `-webkit-app-region: no-drag`.
 * 2. The source hides its checkbox with `display: none`, removing it from the
 *    tab order and the accessibility tree. It is visually hidden here instead.
 */
export default function ThemeToggle({
  resolved,
  onChange,
}: {
  /** The palette actually painted, including a system-resolved choice. */
  resolved: ResolvedTheme;
  onChange: (next: ThemeId) => void;
}) {
  const dark = PALETTES[resolved].scheme === "dark";
  const toggle = useCallback(() => {
    onChange(dark ? "light" : "dark");
  }, [dark, onChange]);

  return (
    <div className="theme-toggle">
      <label className="switch-label">
        <input
          type="checkbox"
          className="checkbox"
          checked={dark}
          onChange={toggle}
          role="switch"
          aria-label="深色模式"
          aria-checked={dark}
          title={dark ? "切换到浅色主题" : "切换到深色主题"}
        />
        {/*
         * Track and knob are siblings of the input, both styled from the
         * `:checked` state. No pseudo-elements: everything the eye sees is a
         * real element with one background and one border radius, so the shape
         * is inspectable and cannot fall out of sync with the colours.
         */}
        <span className="slider" aria-hidden="true">
          <span className="knob" aria-hidden="true">
            {/*
             * The bite. Invisible (`scale: 0`) in light mode, so the knob is a
             * plain disc; full size and shifted up-and-right in dark mode, where
             * it eats the disc's upper right and leaves a crescent behind.
             *
             * Its colour is always the pill colour, which is what makes it read
             * as a hole rather than as a second shape. The CSS picks that colour
             * per state; a single static fill would show a stray dot in light
             * mode the moment the scale transition started.
             */}
            <span className="knob-bite" />
          </span>
        </span>
      </label>
    </div>
  );
}
