import { useCallback, useEffect, useMemo, useRef, useState } from "react";

/**
 * Conversation minimap rail.
 *
 * A long transcript has no landmark: scrolling back to "the question where I asked
 * about the font" means guessing at scroll distance. This rail puts one capsule per
 * user prompt on the right edge, evenly spaced, so the shape of the conversation is
 * visible at a glance.
 *
 * The interaction model is adapted from `Braidy-Wu/dsh-conversation-minimap`
 * (MIT): a Gaussian fish-eye that magnifies anchors near the cursor, an edge mask so
 * overflow fades instead of clipping, and a highlight that follows the prompt
 * currently in view. Those three details are what make it feel like a map rather
 * than a scrollbar, so they are worth copying exactly.
 *
 * Everything is derived from what is already rendered — no separate index to keep
 * in sync. An anchor that does not correspond to a real message would be worse than
 * no rail at all.
 */

export type MinimapAnchor = {
  /** DOM id of the message element to scroll to. */
  id: string;
  /** The prompt text, for the hover preview. */
  label: string;
};

const PEAK_PX = 22;
const BASE_PX = 3;
const MIN_ANCHORS = 3;
/** Radius of the fish-eye falloff, in rail units. */
const FALLOFF = 0.16;

/** Gaussian magnification centred on the cursor's vertical position. */
function scaleAt(position: number, cursor: number | null): number {
  if (cursor === null) return 1;
  const distance = Math.abs(position - cursor);
  const gauss = Math.exp(-(distance * distance) / (2 * FALLOFF * FALLOFF));
  return 1 + gauss * 3.2;
}

export default function Minimap({
  anchors,
  onJump,
  activeId,
}: {
  anchors: MinimapAnchor[];
  onJump: (id: string) => void;
  /** The message currently nearest the viewport centre. */
  activeId: string | null;
}) {
  const [cursor, setCursor] = useState<number | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);

  const visible = anchors.length >= MIN_ANCHORS;

  const positions = useMemo(() => {
    if (!visible) return [];
    // Evenly spaced with a small inset so the first and last anchors are not flush
    // against the mask.
    return anchors.map((_, index) => (index + 0.5) / anchors.length);
  }, [anchors, visible]);

  const handleMove = useCallback((event: React.MouseEvent) => {
    const rect = railRef.current?.getBoundingClientRect();
    if (!rect || rect.height === 0) return;
    setCursor((event.clientY - rect.top) / rect.height);
  }, []);

  // A window resize changes the rail height, which changes what the cursor position
  // means; clearing avoids a stale magnification.
  useEffect(() => {
    const clear = () => setCursor(null);
    window.addEventListener("blur", clear);
    return () => window.removeEventListener("blur", clear);
  }, []);

  if (!visible) return null;

  return (
    <div
      className="minimap"
      ref={railRef}
      onMouseMove={handleMove}
      onMouseLeave={() => setCursor(null)}
      role="navigation"
      aria-label="对话定位"
    >
      {anchors.map((anchor, index) => {
        const position = positions[index]!;
        const scale = scaleAt(position, cursor);
        const isActive = anchor.id === activeId;
        return (
          <button
            key={anchor.id}
            className={`minimap-anchor${isActive ? " active" : ""}`}
            style={{
              top: `${position * 100}%`,
              height: `${Math.round(BASE_PX * scale)}px`,
            }}
            onClick={() => onJump(anchor.id)}
            title={anchor.label}
            aria-label={anchor.label}
          />
        );
      })}
    </div>
  );
}

/** Extract user prompts from the rendered transcript. */
export function collectAnchors(root: HTMLElement | null): MinimapAnchor[] {
  if (!root) return [];
  const rows = root.querySelectorAll<HTMLElement>('[data-anchor-id]');
  return Array.from(rows).map((row) => ({
    id: row.dataset.anchorId!,
    label: (row.dataset.anchorLabel ?? "").slice(0, 120) || "（空消息）",
  }));
}
