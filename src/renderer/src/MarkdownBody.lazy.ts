import { lazy } from "react";

/**
 * MarkdownBody, loaded on demand.
 *
 * react-markdown plus its unified/remark/mdast dependency tree is by far the
 * largest single chunk in the renderer — measured at ~432 kB of the 1.83 MB
 * bundle before this split, roughly a quarter of everything shipped. It is
 * only needed once an assistant reply exists, so paying for it during the
 * launch screen is pure waste: an empty session, or a session that only shows
 * the user's own plain-text turns, never touches it at all.
 *
 * Kept in its own module rather than inline in Message.tsx so the dynamic
 * import boundary is obvious and cannot be accidentally made static again by
 * someone re-adding a value import to this path.
 *
 * Default export, so the lazy wrapper needs no `.then(m => m.default)`.
 */
const MarkdownBody = lazy(() => import("./MarkdownBody"));

export default MarkdownBody;
