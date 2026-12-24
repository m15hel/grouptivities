import { describe, expect, it } from "vitest";
import { SkidTrail, newPen } from "./kartEffectsSkid";

describe("skid marks", () => {
  it("need two points before the first piece appears, and then add a piece per stretch", () => {
    const trail = new SkidTrail(10, 5, 0.6);
    const pen = newPen();
    expect(trail.stroke(pen, 0, 0, 2, 0.5)).toBe(false);
    expect(trail.stroke(pen, 10, 0, 2, 0.5)).toBe(true);
    expect(trail.stroke(pen, 20, 0, 2, 0.5)).toBe(true);
    expect(trail.activeCount).toBe(2);
  });

  it("ignore tiny movements and start a new mark after a big jump", () => {
    const trail = new SkidTrail(10, 5, 0.6);
    const pen = newPen();
    trail.stroke(pen, 0, 0, 2, 0.5);
    expect(trail.stroke(pen, 1, 0, 2, 0.5)).toBe(false);
    expect(trail.stroke(pen, 300, 0, 2, 0.5)).toBe(false);
    expect(trail.activeCount).toBe(0);
    expect(trail.stroke(pen, 310, 0, 2, 0.5)).toBe(true);
  });

  it("are as wide as asked and lie flat at the given height", () => {
    const trail = new SkidTrail(4, 5, 0.6);
    const pen = newPen();
    trail.stroke(pen, 0, 0, 3, 0.5);
    trail.stroke(pen, 10, 0, 3, 0.5);
    const z = [trail.positions[2], trail.positions[5]];
    expect(Math.abs(z[0] - z[1])).toBeCloseTo(6);
    for (const corner of [1, 4, 7, 10]) expect(trail.positions[corner]).toBeCloseTo(0.6);
  });

  it("join up, so the next piece starts where the last one ended", () => {
    const trail = new SkidTrail(4, 5, 0.6);
    const pen = newPen();
    trail.stroke(pen, 0, 0, 2, 0.5);
    trail.stroke(pen, 10, 0, 2, 0.5);
    trail.stroke(pen, 20, 5, 2, 0.5);
    // The end-left corner of piece one is the start-left corner of piece two.
    expect([trail.positions[6], trail.positions[8]]).toEqual([trail.positions[12], trail.positions[14]]);
  });

  it("fade away and free their slot after their lifetime", () => {
    const trail = new SkidTrail(4, 2, 0.6);
    const pen = newPen();
    trail.stroke(pen, 0, 0, 2, 0.6);
    trail.stroke(pen, 10, 0, 2, 0.6);
    trail.update(0.1);
    expect(trail.colors[3]).toBeCloseTo(0.6);
    trail.update(1.5);
    expect(trail.colors[3]).toBeLessThan(0.6);
    expect(trail.colors[3]).toBeGreaterThan(0);
    trail.update(1);
    expect(trail.colors[3]).toBe(0);
    expect(trail.activeCount).toBe(0);
  });

  it("overwrite the oldest mark once the ring is full", () => {
    const trail = new SkidTrail(3, 100, 0.6);
    const pen = newPen();
    for (let i = 0; i < 10; i++) trail.stroke(pen, i * 10, 0, 2, 0.5);
    expect(trail.activeCount).toBe(3);
  });

  it("stop at the end of a mark when the pen is lifted", () => {
    const trail = new SkidTrail(8, 5, 0.6);
    const pen = newPen();
    trail.stroke(pen, 0, 0, 2, 0.5);
    trail.stroke(pen, 10, 0, 2, 0.5);
    trail.lift(pen);
    expect(trail.stroke(pen, 20, 0, 2, 0.5)).toBe(false);
    expect(trail.activeCount).toBe(1);
  });
});
