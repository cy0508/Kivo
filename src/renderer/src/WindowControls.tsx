import { useEffect, useState } from "react";

/**
 * Minimise / maximise / close, drawn by the app instead of by Windows.
 *
 * The window used `titleBarOverlay`, which hands the caption buttons to the OS:
 * they float *above* the web content, so they could not follow the palette (they
 * stayed black-on-white in every theme), no in-app overlay could cover them, and
 * a click aimed at "close this preview" hit "quit the app" instead.
 *
 * Three buttons in the top bar give all of that back. The cost is the Windows 11
 * snap-layout flyout, which only the system-drawn maximise button can raise.
 *
 * Glyphs are 10×10 strokes at 1px, the Windows 11 proportions, so the row reads
 * as a caption bar rather than as three app buttons.
 */

const STROKE = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

function MinimizeGlyph() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <path d="M0 5h10" {...STROKE} />
    </svg>
  );
}

function MaximizeGlyph() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <rect x="0.5" y="0.5" width="9" height="9" rx="1" {...STROKE} />
    </svg>
  );
}

function RestoreGlyph() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <rect x="0.5" y="2.5" width="7" height="7" rx="1" {...STROKE} />
      <path d="M2.5 2.5V1.5a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-1" {...STROKE} />
    </svg>
  );
}

function CloseGlyph() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <path d="M0 0l10 10M10 0L0 10" {...STROKE} />
    </svg>
  );
}

export default function WindowControls() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!window.unix?.windowState || !window.unix.onWindowState) return;
    void window.unix.windowState().then((state) => setMaximized(state.maximized)).catch(() => {});
    // Windows can maximise the window without the renderer asking: double-click
    // on the drag strip, Win+Up, snapping to an edge.
    return window.unix.onWindowState((state) => setMaximized(state.maximized));
  }, []);

  const act = (action: "minimize" | "maximize" | "close") => {
    void window.unix?.windowControl?.(action).then((state) => {
      if (state) setMaximized(state.maximized);
    }).catch(() => {});
  };

  return (
    <div className="window-controls">
      <button type="button" className="window-control" onClick={() => act("minimize")} aria-label="最小化" title="最小化">
        <MinimizeGlyph />
      </button>
      <button
        type="button"
        className="window-control"
        onClick={() => act("maximize")}
        aria-label={maximized ? "向下还原" : "最大化"}
        title={maximized ? "向下还原" : "最大化"}
      >
        {maximized ? <RestoreGlyph /> : <MaximizeGlyph />}
      </button>
      <button
        type="button"
        className="window-control is-close"
        onClick={() => act("close")}
        aria-label="关闭"
        title="关闭"
      >
        <CloseGlyph />
      </button>
    </div>
  );
}
