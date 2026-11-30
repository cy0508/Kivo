import { memo, useCallback, useMemo, useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import { splitMarkdownBlocks } from "./markdownBlocks";

/**
 * Markdown rendering, following PI-Web’s MarkdownBody.
 *
 * Three things here are not decoration:
 *
 *   1. Blocks are parsed independently while streaming. One parse of the whole
 *      reply per chunk is quadratic, so a long answer gets slower as it grows.
 *   2. A code fence renders with a header: the language, and a copy button.
 *      Copying a code block by hand-selecting it is the single most common
 *      friction in reading a model’s answer.
 *   3. A table is wrapped in its own scrolling frame. A wide table otherwise
 *      widens the transcript and pushes the composer off-screen.
 *
 * No syntax highlighting. PI-Web uses Prism; adding a highlighter is a real
 * dependency and a second thing to keep in step with the theme, and a plain
 * monospace block in the right colour is honest about what it is. The copy
 * button and the language label are the parts that were actually missing.
 */

function useCopy() {
  const [copied, setCopied] = useState(false);
  const copy = useCallback((text: string) => {
    void navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      })
      // Clipboard access can be denied; the button then simply does nothing
      // rather than claiming a copy that did not happen.
      .catch(() => {});
  }, []);
  return { copied, copy };
}

/**
 * A fenced code block: language label, copy button, monospace body.
 *
 * Memoized so a streaming update elsewhere in the message does not re-render
 * every finished block.
 */
const CodeBlock = memo(function CodeBlock({
  code,
  lang,
}: {
  code: string;
  lang: string;
}) {
  const { copied, copy } = useCopy();
  return (
    <div className="md-code">
      <div className="md-code-head">
        {/* `text` rather than blank: an empty label reads as a rendering bug. */}
        <span className="md-code-lang">{lang || "text"}</span>
        <button
          type="button"
          className="md-code-action"
          onClick={() => copy(code)}
          aria-label="复制代码"
        >
          {copied ? "已复制" : "复制"}
        </button>
      </div>
      <pre className="md-code-pre">
        <code>{code}</code>
      </pre>
    </div>
  );
});

export default memo(function MarkdownBody({
  text,
  streaming,
}: {
  text: string;
  streaming?: boolean;
}) {
  // Stable renderer identities: a new object each render remounts every code
  // block, which loses its copied state and re-runs the memo boundary.
  const components = useMemo<Components>(
    () => ({
      code({ className, children, ...props }) {
        const lang = className?.replace("language-", "").toLowerCase() ?? "";
        const raw = String(children);
        // A fence either declares a language or spans lines; anything else is
        // inline code and must keep the inline treatment.
        const isBlock = Boolean(className?.includes("language-")) || raw.includes("\n");
        if (isBlock) {
          return <CodeBlock code={raw.replace(/\n$/, "")} lang={lang} />;
        }
        return (
          <code className="markdown-inline-code" {...props}>
            {children}
          </code>
        );
      },
      // The wrapper draws the frame; a <pre> around it would double the box.
      pre({ children }) {
        return <>{children}</>;
      },
      table({ children }) {
        return (
          <div className="md-table-frame">
            <div className="md-table-wrap">
              <table>{children}</table>
            </div>
          </div>
        );
      },
      ol({ node, start, style, ...props }) {
        // An outside marker wider than the list’s left padding is clipped by the
        // container’s overflow, so the padding follows the largest number.
        const items =
          node?.children.filter(
            (child) => child.type === "element" && child.tagName === "li",
          ).length ?? 0;
        const digits = String(Math.abs((start ?? 1) + Math.max(items, 1) - 1)).length;
        return (
          <ol
            start={start}
            style={{ ...style, ["--ol-marker-digits" as string]: Math.max(digits, 2) }}
            {...props}
          />
        );
      },
      a({ href, children, ...props }) {
        // Every link leaves the app: a relative path inside a reply is a path on
        // the model’s imagined filesystem, not one this window can navigate to.
        return (
          <a href={href} {...props} target="_blank" rel="noopener noreferrer">
            {children}
          </a>
        );
      },
    }),
    [],
  );

  // A finished message is one block: splitting it would only add boundaries.
  const blocks = useMemo(
    () => (streaming ? splitMarkdownBlocks(text) : [text]),
    [streaming, text],
  );

  return (
    <div className="markdown">
      {blocks.map((block, index) => (
        <ReactMarkdown key={index} components={components}>
          {block}
        </ReactMarkdown>
      ))}
    </div>
  );
});
