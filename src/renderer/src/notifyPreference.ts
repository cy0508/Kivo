/**
 * Notification preference.
 *
 * A student starts a long task and switches to another window; the answer
 * arriving should not require babysitting the app. The toggle exists because the
 * opposite is just as reasonable: some people find any banner intrusive, and an
 * OS notification is much harder to ignore than a toast.
 *
 * Stored in localStorage rather than settings.json: it is a UI preference, it is
 * per-machine, and the web build has no settings file to write to.
 */

const STORAGE_KEY = "unix.notifyOnComplete";

/** Turns shorter than this are not worth a banner; the user is still looking. */
export const NOTIFY_MIN_TURN_MS = 15_000;

export function readNotifyPreference(): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    // Default on: a long task finishing in the background is exactly the case
    // the feature exists for, and the OS suppresses it while the window is focused.
    return raw === null ? true : raw === "true";
  } catch {
    return true;
  }
}

export function writeNotifyPreference(enabled: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, String(enabled));
  } catch {
    // Storage may be blocked; the choice still applies for this session.
  }
}

/** First line of a reply, clipped, for the notification body. */
export function notificationPreview(text: string, limit = 90): string {
  const collapsed = text.replace(/\s+/g, " ").trim();
  if (!collapsed) return "回复已完成。";
  return collapsed.length > limit ? `${collapsed.slice(0, limit)}…` : collapsed;
}
