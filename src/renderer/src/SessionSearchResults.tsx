import { useEffect, useMemo, useState } from "react";
import type { SessionMeta } from "./env";
import type { SessionSearchHit } from "./env";
import { SearchIcon } from "./Icons";

/**
 * Full-text results under the sidebar search box.
 *
 * The sidebar filter only knew titles, which is the one thing a student forgets.
 * This panel answers the question they actually ask ("where did it explain
 * citation formats?") by searching message bodies and showing a snippet with the
 * match marked.
 *
 * Debounced because each keystroke would otherwise re-read every transcript from
 * disk. 180 ms is under the point where typing feels laggy and long enough that a
 * normal word produces one scan instead of six.
 */

const DEBOUNCE_MS = 180;
/** Below this a substring scan matches almost everything. */
const MIN_QUERY = 2;

function Highlight({ text, start, length }: { text: string; start: number; length: number }) {
  const before = text.slice(0, start);
  const match = text.slice(start, start + length);
  const after = text.slice(start + length);
  return (
    <>
      {before}
      <mark className="session-hit-mark">{match}</mark>
      {after}
    </>
  );
}

export default function SessionSearchResults({
  query,
  sessions,
  onOpen,
}: {
  query: string;
  sessions: readonly SessionMeta[];
  /** Opens the conversation and scrolls to that message index. */
  onOpen: (session: SessionMeta, messageIndex: number) => void;
}) {
  const [hits, setHits] = useState<SessionSearchHit[]>([]);
  const [scanning, setScanning] = useState(false);
  const needle = query.trim();

  useEffect(() => {
    if (needle.length < MIN_QUERY) {
      setHits([]);
      setScanning(false);
      return;
    }

    let alive = true;
    setScanning(true);
    const timer = setTimeout(() => {
      void window.unix
        .sessionSearch(needle)
        .then((next) => {
          if (alive) setHits(next);
        })
        .catch(() => {
          // A failed scan is not worth a banner; the title filter still works.
          if (alive) setHits([]);
        })
        .finally(() => {
          if (alive) setScanning(false);
        });
    }, DEBOUNCE_MS);

    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [needle]);

  const bySession = useMemo(() => {
    const map = new Map<string, SessionSearchHit[]>();
    for (const hit of hits) {
      const list = map.get(hit.sessionId);
      if (list) list.push(hit);
      else map.set(hit.sessionId, [hit]);
    }
    return map;
  }, [hits]);

  if (needle.length < MIN_QUERY) return null;

  return (
    <section className="session-hits" aria-label="对话内容搜索结果">
      <div className="session-hits-head">
        <span>对话内容</span>
        <span className="session-hits-count">
          {scanning ? "搜索中…" : hits.length > 0 ? `${hits.length} 处` : "无匹配"}
        </span>
      </div>

      {!scanning && hits.length === 0 && (
        <p className="session-hits-empty">
          标题里没有，正文里也没有找到「{needle}」。
        </p>
      )}

      {[...bySession.entries()].map(([sessionId, list]) => {
        const meta = sessions.find((session) => session.id === sessionId);
        if (!meta) return null;
        return (
          <div className="session-hit-group" key={sessionId}>
            <button
              type="button"
              className="session-hit-title"
              onClick={() => onOpen(meta, list[0]!.messageIndex)}
              title={meta.title}
            >
              <SearchIcon size={11} />
              <span>{meta.title}</span>
            </button>
            {list.map((hit) => (
              <button
                type="button"
                className="session-hit"
                key={`${hit.sessionId}:${hit.messageIndex}`}
                onClick={() => onOpen(meta, hit.messageIndex)}
              >
                <span className="session-hit-role">{hit.role === "user" ? "你" : "Kivo"}</span>
                <span className="session-hit-text">
                  <Highlight text={hit.snippet} start={hit.matchStart} length={hit.matchLength} />
                </span>
              </button>
            ))}
          </div>
        );
      })}
    </section>
  );
}
