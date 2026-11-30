import type { ReasoningLevel } from "../../core/sessionTypes";

export const REASONING_PICKER_LEVELS: { value: ReasoningLevel; label: string; shortLabel: string }[] = [
  { value: "minimal", label: "极低", shortLabel: "极低" },
  { value: "low", label: "低", shortLabel: "低" },
  { value: "medium", label: "中", shortLabel: "中" },
  { value: "high", label: "高", shortLabel: "高" },
  { value: "xhigh", label: "更高", shortLabel: "更高" },
];

const DROP_ROWS = REASONING_PICKER_LEVELS.length - 1;
const DROP_STEP = 50 / REASONING_PICKER_LEVELS.length;
export const REASONING_STOP_POSITIONS = REASONING_PICKER_LEVELS.map((_, index) =>
  ((index + 0.5) / REASONING_PICKER_LEVELS.length) * 100,
);

export type ReasoningDropPoint = { left: string; top: string };

export function createReasoningDropPath(
  index: number,
  random: () => number = Math.random,
): ReasoningDropPoint[] {
  const target = Math.min(REASONING_PICKER_LEVELS.length - 1, Math.max(0, Math.round(index)));
  const directions = Array.from({ length: DROP_ROWS }, (_, step) => step < target);
  for (let step = directions.length - 1; step > 0; step -= 1) {
    const swapIndex = Math.floor(random() * (step + 1));
    [directions[step], directions[swapIndex]] = [directions[swapIndex]!, directions[step]!];
  }

  const points: ReasoningDropPoint[] = [{ left: "50%", top: "2%" }];
  let horizontal = 50;
  directions.forEach((right, row) => {
    const top = 12 + row * 12;
    points.push({ left: `${horizontal.toFixed(3)}%`, top: `${top}%` });
    horizontal += right ? DROP_STEP : -DROP_STEP;
    points.push({ left: `${horizontal.toFixed(3)}%`, top: `${top + 5}%` });
  });
  points.push({ left: `${REASONING_STOP_POSITIONS[target]!.toFixed(3)}%`, top: "89%" });
  return points;
}

export function createReasoningPinRows() {
  return Array.from({ length: DROP_ROWS }, (_, row) =>
    Array.from({ length: row + 1 }, (_, column) => ({
      left: `${(50 + (2 * column - row) * DROP_STEP).toFixed(3)}%`,
      top: `${12 + row * 12}%`,
    })),
  );
}
