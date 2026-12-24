import { describe, expect, it } from "vitest";
import { stepSpring, type Spring } from "./squishy3d";

function settle(start: Spring, target: number, steps: number): Spring[] {
  const history = [start];
  for (let i = 0; i < steps; i++) history.push(stepSpring(history[history.length - 1], target, 1 / 60));
  return history;
}

describe("stepSpring", () => {
  it("wobbles past the target before settling on it", () => {
    const history = settle({ value: 0.72, velocity: 0 }, 1, 240);
    expect(Math.max(...history.map((spring) => spring.value))).toBeGreaterThan(1);
    expect(history[history.length - 1].value).toBeCloseTo(1, 2);
  });

  it("stays put when it's already at rest on the target", () => {
    expect(stepSpring({ value: 1, velocity: 0 }, 1, 1 / 60)).toEqual({ value: 1, velocity: 0 });
  });
});
