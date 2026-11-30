/** Enter sends, Shift+Enter inserts a newline. */

/**
 * Whether a keydown should send. Ignore IME confirmation keystrokes so Enter
 * accepts the current candidate instead of submitting an unfinished message.
 *
 * Composition is checked first and that is the important part: while an IME is
 * composing Chinese, Enter confirms the candidate. Sending on that keypress would
 * submit half a word and drop the rest - the one bug that makes a Chinese-first
 * app feel broken.
 */
export function shouldSendOnEnter(
  event: { key: string; shiftKey: boolean; isComposing?: boolean; keyCode?: number; defaultPrevented?: boolean },
): boolean {
  if (event.key !== "Enter") return false;
  if (event.isComposing || event.keyCode === 229) return false;
  if (event.defaultPrevented) return false;
  if (event.shiftKey) return false;
  return true;
}

export function isComposerEditorTarget(
  target: { closest: (selector: string) => unknown } | null,
): boolean {
  return Boolean(target?.closest("[data-mentions-editor]"));
}
