import { describe, expect, it } from "vitest";
import { ParticlePool } from "./kartEffectsPool";

describe("the particle pool", () => {
  it("starts empty and counts particles as they are spawned", () => {
    const pool = new ParticlePool(8);
    expect(pool.aliveCount).toBe(0);
    pool.spawn(0, 0, 0, 0, 0, 0, 1, 5, 0xffffff, 1);
    pool.spawn(0, 0, 0, 0, 0, 0, 1, 5, 0xffffff, 1);
    expect(pool.aliveCount).toBe(2);
  });

  it("moves particles by their speed, pulled down by gravity", () => {
    const pool = new ParticlePool(4);
    pool.spawn(1, 10, 2, 10, 0, -4, 5, 3, 0xff0000, 1, 0, 20);
    pool.update(0.5);
    expect(pool.positions[0]).toBeCloseTo(6);
    expect(pool.positions[2]).toBeCloseTo(0);
    expect(pool.positions[1]).toBeCloseTo(10 - 0.5 * 20 * 0.5);
  });

  it("grows and fades particles, then shrinks them to nothing when their life is up", () => {
    const pool = new ParticlePool(2);
    pool.spawn(0, 0, 0, 0, 0, 0, 1, 10, 0x336699, 0.8, 20);
    pool.update(0.5);
    expect(pool.sizes[0]).toBeCloseTo(20);
    expect(pool.colors[3]).toBeGreaterThan(0);
    expect(pool.colors[3]).toBeLessThan(0.8);
    pool.update(0.6);
    pool.update(0.1);
    expect(pool.sizes[0]).toBe(0);
    expect(pool.colors[3]).toBe(0);
    expect(pool.aliveCount).toBe(0);
  });

  it("stores the color as red, green, blue from 0 to 1", () => {
    const pool = new ParticlePool(1);
    pool.spawn(0, 0, 0, 0, 0, 0, 1, 1, 0xff8000, 1);
    const [red, green, blue] = pool.colors;
    expect(red).toBe(1);
    expect(green).toBeCloseTo(128 / 255);
    expect(blue).toBe(0);
  });

  it("reuses the oldest slot when full instead of growing", () => {
    const pool = new ParticlePool(3);
    for (let i = 0; i < 5; i++) pool.spawn(i, 0, 0, 0, 0, 0, 10, 1, 0xffffff, 1);
    expect(pool.aliveCount).toBe(3);
    expect(pool.positions.length).toBe(9);
    // Slots 0 and 1 were overwritten by the 4th and 5th particles.
    expect(Array.from([pool.positions[0], pool.positions[3], pool.positions[6]])).toEqual([3, 4, 2]);
  });

  it("can be cleared", () => {
    const pool = new ParticlePool(3);
    pool.spawn(0, 0, 0, 0, 0, 0, 10, 1, 0xffffff, 1);
    pool.clear();
    expect(pool.aliveCount).toBe(0);
  });
});
