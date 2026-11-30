import type { SVGProps } from "react";

/**
 * Icon set.
 *
 * PI-Web draws every icon as inline SVG, and this module exists because the
 * remaining character glyphs were a real defect rather than a shortcut: a glyph
 * falls back to whatever the system font provides, so `◧` and `⌕` rendered at a
 * different weight and optical size than the text beside them, and `▾` sat off the
 * baseline. Two of them are also missing from some CJK fonts entirely, which turns
 * the control into a blank box.
 *
 * Every icon is 1.8 stroke on a 24-unit grid so they share one weight, and takes
 * its colour from `currentColor` so the theme reaches it.
 */

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function base({ size = 14, ...props }: IconProps) {
  return {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    ...props,
  };
}

export function ChevronIcon({ open, size = 12, ...props }: IconProps & { open: boolean }) {
  return (
    <svg {...base({ size, ...props })}>
      {/* One path rotated, not two paths: the swap has to animate from a single
          shape or it jumps between two drawings. */}
      <polyline points="9 6 15 12 9 18" style={{ transform: open ? "rotate(90deg)" : "none", transformOrigin: "12px 12px" }} />
    </svg>
  );
}

export function PlusIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...base({ size, ...props })}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function SearchIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...base({ size, ...props })}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

export function FolderIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...base({ size, ...props })}>
      <path d="M3 7.5a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <path d="M3.5 10h17" />
    </svg>
  );
}

export function CloseIcon({ size = 12, ...props }: IconProps) {
  return (
    <svg {...base({ size, ...props })}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

export function MoreIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...base({ size, ...props })}>
      <circle cx="5" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** The sidebar collapse control: a panel with its left edge marked. */
export function PanelIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...base({ size, ...props })}>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16" />
    </svg>
  );
}

export function PencilIcon({ size = 12, ...props }: IconProps) {
  return (
    <svg {...base({ size, ...props })}>
      <path d="M4 20h4l10-10a2.8 2.8 0 0 0-4-4L4 16z" />
    </svg>
  );
}

export function CheckIcon({ size = 13, ...props }: IconProps) {
  return (
    <svg {...base({ size, ...props })}>
      <polyline points="4 12.5 9 17.5 20 6.5" />
    </svg>
  );
}

export function CrossIcon({ size = 13, ...props }: IconProps) {
  return (
    <svg {...base({ size, ...props })}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

/** A gap-toothed ring: a full circle reads as done. */
export function SpinnerIcon({ size = 13, spinning = true, ...props }: IconProps & { spinning?: boolean }) {
  return (
    <svg {...base({ size, ...props })} className={"icon-spin" + (spinning ? " is-spinning" : "")}>
      <circle cx="12" cy="12" r="8" strokeDasharray="13 9" />
    </svg>
  );
}

export function ArrowUpRightIcon({ size = 12, ...props }: IconProps) {
  return (
    <svg {...base({ size, ...props })}>
      <path d="M7 17 17 7M9 7h8v8" />
    </svg>
  );
}

export function ArrowDownIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...base({ size, ...props })}>
      <path d="M12 5v14M6 13l6 6 6-6" />
    </svg>
  );
}
