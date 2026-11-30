import { describe, it, expect } from "vitest";
import { isNearBottom, canScroll, STICK_THRESHOLD_PX } from "../src/core/scroll";

const metrics = (scrollTop: number, scrollHeight = 2000, clientHeight = 600) => ({
  scrollTop,
  scrollHeight,
  clientHeight,
});

describe("isNearBottom", () => {
  it("is true when scrolled fully to the bottom", () => {
    expect(isNearBottom(metrics(1400))).toBe(true);
  });

  it("is true within the threshold", () => {
    expect(isNearBottom(metrics(1400 - STICK_THRESHOLD_PX))).toBe(true);
  });

  it("is false once the user scrolls up past the threshold", () => {
    expect(isNearBottom(metrics(1400 - STICK_THRESHOLD_PX - 1))).toBe(false);
  });

  it("is false when reading far up the transcript", () => {
    expect(isNearBottom(metrics(0))).toBe(false);
  });

  it("treats overscroll as bottom", () => {
    expect(isNearBottom(metrics(1500))).toBe(true);
  });

  it("is true when the content fits without scrolling", () => {
    expect(isNearBottom(metrics(0, 400, 600))).toBe(true);
  });
});

describe("canScroll", () => {
  it("is false when content fits", () => {
    expect(canScroll(metrics(0, 400, 600))).toBe(false);
  });

  it("is false for a small overflow", () => {
    expect(canScroll(metrics(0, 650, 600))).toBe(false);
  });

  it("is true for a real transcript", () => {
    expect(canScroll(metrics(0, 2000, 600))).toBe(true);
  });
});
