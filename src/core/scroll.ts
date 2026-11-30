/**
 * Chat scroll behaviour.
 *
 * Auto-follow while the user is reading the latest message, stop following the
 * moment they scroll up. Getting this wrong is the single most irritating thing
 * a chat UI can do: text jumping away mid-read.
 *
 * The threshold is in pixels and deliberately generous — a trackpad flick
 * overshoots by a few pixels constantly, and re-engaging follow on that noise
 * would yank the view back down.
 */

/** Distance from the bottom, in px, still treated as "at the bottom". */
export const STICK_THRESHOLD_PX = 48;

export type ScrollMetrics = {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
};

/** True when the viewport is close enough to the bottom to keep following. */
export function isNearBottom(metrics: ScrollMetrics, threshold = STICK_THRESHOLD_PX): boolean {
  const distance = metrics.scrollHeight - metrics.scrollTop - metrics.clientHeight;
  // A negative distance happens during momentum scrolling; treat it as bottom.
  return distance <= threshold;
}

/** True when there is enough overflow to be worth showing a jump button. */
export function canScroll(metrics: ScrollMetrics, minOverflow = 120): boolean {
  return metrics.scrollHeight - metrics.clientHeight > minOverflow;
}
