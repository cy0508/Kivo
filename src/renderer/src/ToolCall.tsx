import { useState } from "react";
import { errorHeadline } from "../../core/toolDisplay";
import type { GeneratedArtifact } from "../../core/sessionTypes";
import { ChevronIcon } from "./Icons";
import { ArtifactImage } from "./GeneratedArtifactCard";

/**
 * Tool call row.
 *
 * A running agent's most important information is not its prose, it is what it
 * did to the disk. Each call renders as a collapsed one-liner — tool name,
 * target, outcome — and expands to the raw result only on demand, so a long
 * transcript stays scannable while still being auditable.
 *
 * Failures get different treatment from successes: the error text is shown
 * inline even while collapsed. A red ✕ with no explanation forces the user to
 * click every row to find out what went wrong, and the model's own recovery
 * attempt reads as a mystery without it.
 */

export type ToolCallState = {
  id: string;
  name: string;
  /** Short human summary of the arguments, e.g. the path. */
  target?: string;
  status: "running" | "ok" | "error";
  /** Full result text, shown when expanded. */
  output?: string;
  durationMs?: number;
  /** Set when the tool produced a downloadable file. */
  artifact?: GeneratedArtifact;
  /** Set for `edit`: the change, already compacted by the main process. */
  diff?: {
    lines: { kind: "context" | "add" | "remove"; text: string }[];
    added: number;
    removed: number;
  };
};

const LABEL: Record<string, string> = {
  read: "读取",
  write: "写入",
  edit: "编辑",
  export_file: "导出文件",
  export_presentation: "导出演示文稿",
  attach_file: "附加文件",
  delete: "删除",
  ls: "列目录",
  find: "查找",
  grep: "检索",
  run_script: "运行脚本",
  generate_image: "生成图片",
};

/**
 * Status icons, inline SVG rather than characters.
 *
 * The previous build used ◌ ✓ ✕, which fall back to whatever the system font
 * provides: on Windows they came out at a different weight and optical size than
 * the text beside them, and a spinner glyph cannot rotate cleanly. A stroked SVG
 * at 1.8 shares the stroke weight of the rest of the UI.
 */
function StatusIcon({ status }: { status: ToolCallState["status"] }) {
  const common = {
    width: 12,
    height: 12,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2.2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    className: "tool-status-icon",
  };
  if (status === "ok") {
    return (
      <svg {...common}>
        <polyline points="4 12.5 9 17.5 20 6.5" />
      </svg>
    );
  }
  if (status === "error") {
    return (
      <svg {...common}>
        <line x1="6" y1="6" x2="18" y2="18" />
        <line x1="18" y1="6" x2="6" y2="18" />
      </svg>
    );
  }
  // Running: a gap-toothed ring, spun by CSS. A full circle would read as "done".
  return (
    <svg {...common} className="tool-status-icon is-spinning">
      <circle cx="12" cy="12" r="8" strokeDasharray="13 9" />
    </svg>
  );
}
/**
 *
 * Expanding a `grep` over a large tree can produce hundreds of lines; rendering
 * them all makes the transcript unscrollable and the answer impossible to find.
 * The cap is on lines, not characters, because that is what a reader counts.
 */
const PREVIEW_LINES = 14;

function splitPreview(output: string) {
  const lines = output.split("\n");
  if (lines.length <= PREVIEW_LINES) {
    return { preview: output, hidden: 0 };
  }
  return {
    preview: lines.slice(0, PREVIEW_LINES).join("\n"),
    hidden: lines.length - PREVIEW_LINES,
  };
}

export default function ToolCall({
  call,
  workspace,
}: {
  call: ToolCallState;
  workspace?: string;
}) {
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [showDiff, setShowDiff] = useState(true);
  const label = LABEL[call.name] ?? call.name;
  const isError = call.status === "error";
  const headline = isError ? errorHeadline(call.output) : null;
  const expandable = Boolean(call.output) && !isError;
  const { preview, hidden } = call.output
    ? splitPreview(call.output)
    : { preview: "", hidden: 0 };
  // A generated image is the result, not a detail: show it without a click.
  const image = call.status === "ok" && call.artifact?.mediaType.startsWith("image/")
    ? call.artifact
    : null;
  // Same reasoning for an edit: the diff answers "what did it change" at a glance.
  // It stays collapsible because a long rewrite would otherwise push the rest of
  // the transcript off screen.
  const diff = call.status === "ok" ? call.diff : undefined;

  return (
    <div className={`tool tool-${call.status}`}>
      <button
        className="tool-head"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={expandable ? open : undefined}
        disabled={!expandable}
      >
        <span className={`tool-icon tool-icon-${call.status}`} aria-hidden="true">
          <StatusIcon status={call.status} />
        </span>
        <span className="tool-label">{label}</span>
        {call.target && <span className="tool-target">{call.target}</span>}
        {diff && (
          <span className="tool-diff-stats" aria-label={`新增 ${diff.added} 行，删除 ${diff.removed} 行`}>
            <span className="is-add">+{diff.added}</span>
            <span className="is-remove">−{diff.removed}</span>
          </span>
        )}
        {/* A running tool has no output yet; a faint sweep shows it is alive
            without implying progress we cannot measure. */}
        {call.status === "running" && <span className="tool-pulse" aria-hidden="true" />}
        {call.durationMs !== undefined && (
          <span className="tool-time">{call.durationMs}ms</span>
        )}
        {expandable && (
          <span className="tool-chevron" aria-hidden="true">
            <ChevronIcon open={open} />
          </span>
        )}
      </button>

      {/* Errors stay visible: the user needs the reason without a click. */}
      {headline && <div className="tool-error-line">{headline}</div>}

      {image && (
        <div className="tool-image-result">
          <ArtifactImage artifact={image} workspace={workspace} />
        </div>
      )}

      {diff && diff.lines.length > 0 && (
        <>
          {showDiff ? (
            <div className="tool-diff" aria-label="文件改动">
              {diff.lines.map((line, index) => (
                <div className={`tool-diff-line is-${line.kind}`} key={index}>
                  <span className="tool-diff-sign" aria-hidden="true">
                    {line.kind === "add" ? "+" : line.kind === "remove" ? "−" : " "}
                  </span>
                  <span className="tool-diff-text">{line.text || " "}</span>
                </div>
              ))}
            </div>
          ) : null}
          <button
            type="button"
            className="tool-diff-toggle"
            onClick={() => setShowDiff((value) => !value)}
            aria-expanded={showDiff}
          >
            {showDiff ? "收起改动" : "查看改动"}
          </button>
        </>
      )}

      {expandable && open && call.output && (
        <>
          <pre className="tool-output">{showAll ? call.output : preview}</pre>
          {hidden > 0 && !showAll && (
            <button className="tool-more" onClick={() => setShowAll(true)}>
              还有 {hidden} 行 · 显示全部
            </button>
          )}
        </>
      )}
    </div>
  );
}
