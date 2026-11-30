import { useEffect, useState } from "react";
import { CheckIcon, CloseIcon, CrossIcon } from "./Icons";

/**
 * Transient notices.
 *
 * The app has one durable channel already — the transcript — so a toast is only
 * for things the transcript cannot say: a saved setting, a failed export, a
 * blocked action. Anything that belongs in the conversation goes there instead.
 *
 * Errors do not auto-dismiss. A message that vanishes before it is read is the
 * same as no message, and the user's next action depends on knowing it failed.
 */

export type ToastKind = "info" | "success" | "error";

export type ToastItem = {
  id: number;
  kind: ToastKind;
  text: string;
};

const DISMISS_MS: Record<ToastKind, number> = {
  info: 2600,
  success: 2200,
  // Errors stay until dismissed or replaced.
  error: 0,
};

/**
 * Icons as SVG, not characters.
 *
 * A glyph falls back to whatever the system font provides, so `✓` and `✕` rendered
 * at a different weight and size than the message beside them - and the point of a
 * toast icon is to be recognised before the text is read.
 */
function KindIcon({ kind }: { kind: ToastKind }) {
  if (kind === "success") return <CheckIcon size={13} />;
  if (kind === "error") return <CrossIcon size={13} />;
  // Info has no verdict to report: a dot, since a circle-with-i reads as a help
  // affordance that does nothing when clicked.
  return <span className="toast-dot" aria-hidden="true" />;
}

function Toast({ item, onDismiss }: { item: ToastItem; onDismiss: () => void }) {
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const lifetime = DISMISS_MS[item.kind];
    if (lifetime === 0) return;

    // Start the exit animation slightly before removal so it does not pop out.
    const fadeAt = Math.max(0, lifetime - 160);
    const fade = setTimeout(() => setLeaving(true), fadeAt);
    const remove = setTimeout(onDismiss, lifetime);
    return () => {
      clearTimeout(fade);
      clearTimeout(remove);
    };
  }, [item.id, item.kind, onDismiss]);

  return (
    <div
      className={`toast toast-${item.kind}${leaving ? " leaving" : ""}`}
      role={item.kind === "error" ? "alert" : "status"}
      aria-live={item.kind === "error" ? "assertive" : "polite"}
    >
      <span className="toast-icon" aria-hidden="true">
        <KindIcon kind={item.kind} />
      </span>
      <span className="toast-text">{item.text}</span>
      <button className="toast-close" onClick={onDismiss} aria-label="关闭提示">
        <CloseIcon />
      </button>
    </div>
  );
}

export default function Toasts({
  items,
  onDismiss,
}: {
  items: ToastItem[];
  onDismiss: (id: number) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div className="toasts" aria-label="通知">
      {items.map((item) => (
        <Toast key={item.id} item={item} onDismiss={() => onDismiss(item.id)} />
      ))}
    </div>
  );
}

/** Sequential ids so two toasts in the same tick do not collide. */
let nextId = 1;
export function makeToast(kind: ToastKind, text: string): ToastItem {
  return { id: nextId++, kind, text };
}