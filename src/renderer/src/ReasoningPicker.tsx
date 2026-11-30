import { useEffect, useId, useRef, useState } from "react";
import type { ReasoningLevel } from "../../core/sessionTypes";
import {
  createReasoningDropPath,
  createReasoningPinRows,
  REASONING_PICKER_LEVELS as LEVELS,
  REASONING_STOP_POSITIONS as STOP_POSITIONS,
} from "./reasoningDrop";

export function reasoningLevelLabel(value: ReasoningLevel): string {
  return LEVELS.find((level) => level.value === value)?.label ?? "低";
}

const PIN_ROWS = createReasoningPinRows();

export default function ReasoningPicker({
  value,
  onChange,
  disabled = false,
}: {
  value: ReasoningLevel;
  onChange: (level: ReasoningLevel) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [dropping, setDropping] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const ballRef = useRef<HTMLSpanElement | null>(null);
  const animationRef = useRef<Animation | null>(null);
  const animationToken = useRef(0);
  const droppingRef = useRef(false);
  const panelId = `reasoning-panel-${useId().replace(/:/g, "")}`;
  const currentIndex = Math.max(0, LEVELS.findIndex((level) => level.value === value));
  const current = LEVELS[currentIndex]!;
  droppingRef.current = dropping;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (droppingRef.current) return;
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !droppingRef.current) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    const ball = ballRef.current;
    if (animationRef.current) {
      animationToken.current += 1;
      animationRef.current.cancel();
      animationRef.current = null;
      setDropping(false);
    }
    if (ball && !droppingRef.current) {
      ball.style.left = `${STOP_POSITIONS[currentIndex]}%`;
      ball.style.top = "89%";
    }
  }, [currentIndex, disabled, open]);

  useEffect(() => () => {
    animationToken.current += 1;
    animationRef.current?.cancel();
  }, []);

  const chooseLevel = async (index: number) => {
    if (disabled || dropping) return;
    if (index === currentIndex) {
      setOpen(false);
      return;
    }

    const ball = ballRef.current;
    const board = boardRef.current;
    if (!ball || !board || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onChange(LEVELS[index]!.value);
      setOpen(false);
      return;
    }

    animationToken.current += 1;
    const token = animationToken.current;
    const path = createReasoningDropPath(index);
    const frames = path.map((point, frameIndex) => ({
      ...point,
      scale: frameIndex % 2 === 0 ? 1 : 0.92,
      offset: frameIndex / (path.length - 1),
      easing: frameIndex % 2 === 0 ? "ease-in" : "ease-out",
    }));

    setDropping(true);
    const animation = ball.animate(frames, {
      duration: 1180,
      easing: "cubic-bezier(.2,.72,.24,1)",
      fill: "forwards",
    });
    animationRef.current = animation;

    try {
      await animation.finished;
    } catch {
      return;
    }
    if (token !== animationToken.current) return;

    ball.style.left = `${STOP_POSITIONS[index]}%`;
    ball.style.top = "89%";
    animation.cancel();
    animationRef.current = null;
    setDropping(false);
    setOpen(false);
    onChange(LEVELS[index]!.value);
  };

  return (
    <div className="reasoning-picker" ref={rootRef}>
      <button
        type="button"
        className={"reasoning-trigger" + (open ? " is-open" : "")}
        onClick={() => setOpen((wasOpen) => !wasOpen)}
        disabled={disabled || dropping}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`推理等级：${current.label}`}
        title="设置推理等级"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3v3m0 12v3M4.64 4.64l2.12 2.12m10.48 10.48 2.12 2.12M3 12h3m12 0h3M4.64 19.36l2.12-2.12M17.24 6.76l2.12-2.12" />
          <circle cx="12" cy="12" r="4" />
        </svg>
        <span className="reasoning-trigger-name">推理</span>
        <span className="reasoning-trigger-value">{current.label}</span>
        <svg className="reasoning-trigger-caret" width="9" height="9" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 4.5 6 7.5l3-3" />
        </svg>
      </button>

      {open && (
        <div className="reasoning-panel reasoning-panel-plinko" id={panelId} role="dialog" aria-label="推理等级">
          <div className="reasoning-panel-heading">
            <span className="reasoning-panel-title">推理等级</span>
            <span className="reasoning-panel-current" aria-live="polite">
              {dropping ? "弹珠下落中" : current.label}
            </span>
            <button
              type="button"
              className="reasoning-panel-close"
              aria-label="关闭推理等级选择器"
              disabled={disabled || dropping}
              onClick={() => setOpen(false)}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                <path d="m7 7 10 10M17 7 7 17" />
              </svg>
            </button>
          </div>

          <div className="reasoning-board" ref={boardRef} aria-hidden="true">
            <div className="reasoning-pin-field">
              {PIN_ROWS.flatMap((row, rowIndex) => row.map((pin, pinIndex) => (
                <span
                  className="reasoning-pin"
                  key={`${rowIndex}-${pinIndex}`}
                  style={{ left: pin.left, top: pin.top }}
                />
              )))}
              <span
                ref={ballRef}
                className={"reasoning-ball" + (dropping ? " is-dropping" : "")}
                style={{ left: `${STOP_POSITIONS[currentIndex]}%`, top: "89%" }}
              />
            </div>
            <div className="reasoning-pocket-row">
              {LEVELS.map((level, index) => (
                <span
                  className="reasoning-pocket"
                  key={level.value}
                  data-active={index === currentIndex}
                />
              ))}
            </div>
          </div>

          <div className="reasoning-level-choices" role="group" aria-label="选择推理等级">
            {LEVELS.map((level, index) => (
              <button
                type="button"
                className="reasoning-level-choice"
                key={level.value}
                aria-pressed={index === currentIndex}
                disabled={disabled || dropping}
                onClick={() => void chooseLevel(index)}
              >
                {level.shortLabel}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
