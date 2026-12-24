import { describe, expect, it } from "vitest";
import { FrameBudget } from "./kartPostBudget";

const feed = (budget: FrameBudget, seconds: number, frames: number): boolean => {
  let slow = false;
  for (let i = 0; i < frames; i++) slow = budget.record(seconds);
  return slow;
};

describe("the frame budget", () => {
  it("stays happy when frames are fast", () => {
    expect(feed(new FrameBudget(1 / 30, 20, 5), 1 / 60, 200)).toBe(false);
  });

  it("gives up on extras once frames are slow for a whole window, and stays that way", () => {
    const budget = new FrameBudget(1 / 30, 20, 5);
    expect(feed(budget, 0.05, 10)).toBe(false);
    expect(feed(budget, 0.05, 20)).toBe(true);
    expect(feed(budget, 1 / 100, 50)).toBe(true);
  });

  it("ignores the slow frames during warm-up and long pauses", () => {
    const budget = new FrameBudget(1 / 30, 20, 5);
    expect(feed(budget, 0.2, 5)).toBe(false);
    expect(feed(budget, 3, 100)).toBe(false);
    expect(feed(budget, 1 / 60, 100)).toBe(false);
  });
});
