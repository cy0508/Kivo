import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";

/**
 * Config panel primitives, ported from PI-Web SettingsUi.
 *
 * Every settings section in PI-Web - models, agents, skills, MCP, plugins - is
 * built from the same handful of pieces: a split view, a sidebar list, a detail
 * stack. Porting the pieces rather than each panel is what makes the sections
 * look like one product instead of four.
 *
 * The class names keep the `config-` prefix so the CSS ported alongside them
 * still reads as the same system.
 */

export function ConfigSplitView({ children }: { children: ReactNode }) {
  return <div className="config-split-view">{children}</div>;
}

export function ConfigSidebar({
  children,
  label,
}: {
  children: ReactNode;
  /** Names the list for screen readers; without it the list is anonymous. */
  label: string;
}) {
  return (
    <aside className="config-sidebar" aria-label={label}>
      {children}
    </aside>
  );
}

export function ConfigSidebarList({ children }: { children: ReactNode }) {
  return (
    <div className="config-sidebar-list" role="list">
      {children}
    </div>
  );
}

/**
 * A sidebar row.
 *
 * `active` sets `aria-current="page"` rather than only a class: the fill is the
 * visual cue, and a screen reader needs the same information.
 */
export function ConfigSidebarItem({
  active = false,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      role="listitem"
      aria-current={active ? "page" : undefined}
      className={["config-sidebar-item", active ? "is-active" : "", className]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </button>
  );
}

export function ConfigSidebarText({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span {...props} className={["config-sidebar-text", className].filter(Boolean).join(" ")} />
  );
}

export function ConfigDetail({ children }: { children: ReactNode }) {
  return <div className="config-detail">{children}</div>;
}

export function ConfigDetailStack({ children }: { children: ReactNode }) {
  return <div className="config-detail-stack">{children}</div>;
}

export function ConfigDetailHeader({
  title,
  subtitle,
  aside,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="config-detail-header">
      <div className="config-detail-header-info">
        <h3 className="config-detail-title">{title}</h3>
        {subtitle && <p className="config-detail-subtitle">{subtitle}</p>}
      </div>
      {aside}
    </div>
  );
}

export function ConfigSectionTitle({ children }: { children: ReactNode }) {
  return <h4 className="config-section-title">{children}</h4>;
}

/** A labelled field: label above, control below, so alignment does not depend on label width. */
/**
 * A labelled field.
 *
 * `hint` is a second line under the label rather than a tooltip: the thing a user
 * needs to know here ("no trailing slash", "leave empty to share the key") is not
 * guessable, and a tooltip is invisible until the cursor lands on it.
 */
export function ConfigField({
  label,
  hint,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="config-field">
      <span className="config-field-label">{label}</span>
      {hint ? <span className="config-field-hint">{hint}</span> : null}
      {children}
    </div>
  );
}

/**
 * An empty state.
 *
 * A block rather than a line of text: an empty list with a single grey sentence
 * floating at the top reads as a failure to load.
 */
export function ConfigEmptyState({ children }: { children: ReactNode }) {
  return <div className="config-empty-state">{children}</div>;
}

/** A live/inactive dot; `title` carries the reason, which is the part that matters. */
export function ConfigStatusDot({ active, title }: { active?: boolean; title?: string }) {
  return (
    <span
      className={"config-dot" + (active ? " is-on" : "")}
      title={title}
      role="img"
      aria-label={title ?? (active ? "可用" : "不可用")}
    />
  );
}

/** A small chip: a tool name, a skill id, a slot name. */
export function ConfigTag({ children }: { children: ReactNode }) {
  return <span className="config-tag">{children}</span>;
}

export function ConfigTagRow({ children }: { children: ReactNode }) {
  return <div className="config-tag-row">{children}</div>;
}

/**
 * A switch.
 *
 * role="switch" rather than a checkbox: the state is a mode that takes effect
 * immediately, and a screen reader announcing "switch, on" matches what the
 * user is doing better than "checkbox, checked".
 *
 * `label` is required and never falls back to a title attribute: a tooltip is
 * not an accessible name.
 */
export function ConfigSwitch({
  checked,
  disabled = false,
  label,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      disabled={disabled}
      className={"config-switch" + (checked ? " is-on" : "")}
      onClick={() => onChange(!checked)}
    >
      <span className="config-switch-knob" aria-hidden="true" />
    </button>
  );
}

/** A segmented radio group: two or three mutually exclusive pills. */
export function ConfigSegment<T extends string>({
  value,
  options,
  label,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  label: string;
  onChange: (next: T) => void;
}) {
  return (
    <div className="config-segment" role="radiogroup" aria-label={label}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            className={"config-segment-option" + (active ? " is-active" : "")}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
/**
 * The bar under a config panel: a one-line status on the left, actions on the right.
 *
 * Actions live here rather than in the detail pane because they apply to the whole
 * panel, not to the selected row - and a destructive action at the bottom of a
 * scrolling pane gets scrolled out of sight exactly when it matters.
 */
export function ConfigFooter({ status, children }: { status?: ReactNode; children?: ReactNode }) {
  return (
    <footer className="config-footer">
      <div className="config-footer-status">{status}</div>
      <div className="config-footer-actions">{children}</div>
    </footer>
  );
}

/** A button. */
export function ConfigButton({
  variant = "secondary",
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "secondary" | "primary" | "danger" | "ghost";
}) {
  return (
    <button
      type="button"
      {...props}
      className={["config-button", `config-button-${variant}`, className]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </button>
  );
}