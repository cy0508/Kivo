import { useState } from "react";
import { CheckIcon, ChevronIcon, CrossIcon, SpinnerIcon } from "./Icons";
import ToolCall, { type ToolCallState } from "./ToolCall";

/**
 * One assistant turn's tool activity, folded behind a single row.
 *
 * A turn that reads four files and runs two scripts produces six rows; expanded,
 * they bury the answer the user actually asked for. PI-Desktop's pattern is to
 * keep the whole turn behind one disclosure that reports what happened in one
 * line — "6 个步骤 · 2 次写入" — and opens on demand.
 *
 * A running turn stays open: hiding work in progress would make the app look
 * frozen at exactly the moment the user wants to see it is alive.
 */

export function summariseCalls(calls: readonly ToolCallState[]): string {
  if (calls.length === 0) return "";
  const running = calls.filter((c) => c.status === "running").length;
  const failed = calls.filter((c) => c.status === "error").length;
  const writes = calls.filter((c) => c.name === "write" || c.name === "edit").length;

  const parts: string[] = [`${calls.length} 个步骤`];
  if (writes > 0) parts.push(`${writes} 次写入`);
  if (failed > 0) parts.push(`${failed} 个失败`);
  if (running > 0) parts.push(`${running} 个进行中`);
  return parts.join(" · ");
}

export default function TurnProcess({
  calls,
  streaming,
  workspace,
}: {
  calls: ToolCallState[];
  streaming?: boolean;
  workspace?: string;
}) {
  const anyRunning = calls.some((c) => c.status === "running");
  const anyFailed = calls.some((c) => c.status === "error");
  const [open, setOpen] = useState(false);

  // Forced open while running (hiding live progress makes the app look frozen)
  // and forced open when something failed (the user has to see the error). In the
  // settled, successful case the user's own toggle decides.
  const expanded = open || anyRunning || anyFailed;

  if (calls.length === 0) return null;

  return (
    <div className={`turn-process${anyFailed ? " has-error" : ""}`}>
      <button
        className="turn-process-head"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={expanded}
        disabled={anyRunning}
      >
        <span className="turn-process-icon" aria-hidden="true">
          {anyRunning ? <SpinnerIcon size={13} /> : anyFailed ? <CrossIcon size={13} /> : <CheckIcon size={13} />}
        </span>
        <span className="turn-process-summary">{summariseCalls(calls)}</span>
        {!anyRunning && (
          <span className="turn-process-chevron" aria-hidden="true">
            <ChevronIcon open={expanded} />
          </span>
        )}
      </button>

      {expanded && (
        <div className="turn-process-body">
          {calls.map((call) => (
            <ToolCall key={call.id} call={call} workspace={workspace} />
          ))}
        </div>
      )}
    </div>
  );
}