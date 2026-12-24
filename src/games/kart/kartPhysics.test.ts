import { describe, expect, it } from "vitest";
import { GRASS_MAX_SPEED, bounceOffBarrier, KART_RADIUS, LONG_DRIFT, MAX_SPEED, NO_INPUT, SHORT_DRIFT, bumpKarts, forwardSpeed, giveBoost, newKart, speedOf, spinOut, stepKart } from "./kartPhysics";

/** Plays `seconds` of driving at 60 steps a second. */
function drive(kart: ReturnType<typeof newKart>, input: Parameters<typeof stepKart>[1], seconds: number, onRoad = true): void {
  for (let i = 0; i < seconds * 60; i++) stepKart(kart, input, 1 / 60, onRoad);
}

describe("driving a kart", () => {
  it("speeds up with the gas, up to a top speed, and not beyond", () => {
    const kart = newKart(0, 0, 0);
    drive(kart, { throttle: 1, steer: 0, drift: false }, 1);
    expect(speedOf(kart)).toBeGreaterThan(100);
    drive(kart, { throttle: 1, steer: 0, drift: false }, 8);
    expect(speedOf(kart)).toBeLessThanOrEqual(MAX_SPEED + 0.5);
    expect(speedOf(kart)).toBeGreaterThan(MAX_SPEED * 0.95);
    expect(kart.x).toBeGreaterThan(500);
    expect(Math.abs(kart.y)).toBeLessThan(1);
  });

  it("slows down on its own when you let go of the gas, and stops", () => {
    const kart = newKart(0, 0, 0);
    drive(kart, { throttle: 1, steer: 0, drift: false }, 3);
    const fast = speedOf(kart);
    drive(kart, NO_INPUT, 1);
    expect(speedOf(kart)).toBeLessThan(fast);
    drive(kart, NO_INPUT, 6);
    expect(speedOf(kart)).toBeLessThan(2);
  });

  it("brakes harder than it coasts, and can back up slowly", () => {
    const coast = newKart(0, 0, 0);
    const brake = newKart(0, 0, 0);
    for (const kart of [coast, brake]) drive(kart, { throttle: 1, steer: 0, drift: false }, 3);
    drive(coast, NO_INPUT, 0.8);
    drive(brake, { throttle: -1, steer: 0, drift: false }, 0.8);
    expect(speedOf(brake)).toBeLessThan(speedOf(coast));
    drive(brake, { throttle: -1, steer: 0, drift: false }, 3);
    expect(forwardSpeed(brake)).toBeLessThan(0);
    expect(speedOf(brake)).toBeLessThanOrEqual(91);
  });

  it("steers: right turns clockwise on screen, left the other way, and a stopped kart can't turn", () => {
    const right = newKart(0, 0, 0);
    drive(right, { throttle: 1, steer: 1, drift: false }, 2);
    expect(right.heading).toBeGreaterThan(0.5);
    const left = newKart(0, 0, 0);
    drive(left, { throttle: 1, steer: -1, drift: false }, 2);
    expect(left.heading).toBeLessThan(-0.5);
    const parked = newKart(0, 0, 0);
    drive(parked, { throttle: 0, steer: 1, drift: false }, 2);
    expect(parked.heading).toBe(0);
  });

  it("is much slower on the grass", () => {
    const kart = newKart(0, 0, 0);
    drive(kart, { throttle: 1, steer: 0, drift: false }, 6, false);
    expect(speedOf(kart)).toBeLessThanOrEqual(GRASS_MAX_SPEED + 1);
  });
});

describe("drifting and boost", () => {
  const gas = { throttle: 1, steer: 0, drift: false };

  function fastKart() {
    const kart = newKart(0, 0, 0);
    drive(kart, gas, 4);
    return kart;
  }

  it("starts when you hold drift while turning at speed, and charges up", () => {
    const kart = fastKart();
    drive(kart, { throttle: 1, steer: 1, drift: true }, 0.5);
    expect(kart.driftSide).toBe(1);
    expect(kart.driftCharge).toBeGreaterThan(0.3);
  });

  it("doesn't start going straight, or when slow", () => {
    const straight = fastKart();
    drive(straight, { throttle: 1, steer: 0, drift: true }, 0.5);
    expect(straight.driftSide).toBe(0);
    const slow = newKart(0, 0, 0);
    drive(slow, { throttle: 0.3, steer: 1, drift: true }, 0.3);
    expect(slow.driftSide).toBe(0);
  });

  it("slides sideways in a drift, but grips the road when you turn normally", () => {
    const drifting = fastKart();
    const turning = fastKart();
    drive(drifting, { throttle: 1, steer: 1, drift: true }, 0.8);
    drive(turning, { throttle: 1, steer: 1, drift: false }, 0.8);
    const sideways = (kart: ReturnType<typeof newKart>) => Math.abs(-kart.vx * Math.sin(kart.heading) + kart.vy * Math.cos(kart.heading));
    expect(sideways(drifting)).toBeGreaterThan(sideways(turning) + 20);
  });

  it("gives a short boost for a short drift and a longer, stronger one for a long drift", () => {
    const short = fastKart();
    drive(short, { throttle: 1, steer: 1, drift: true }, SHORT_DRIFT + 0.1);
    drive(short, { throttle: 1, steer: 1, drift: false }, 0.05);
    expect(short.boost).toBeGreaterThan(0.4);
    expect(short.boostPower).toBe(1);
    const long = fastKart();
    drive(long, { throttle: 1, steer: 1, drift: true }, LONG_DRIFT + 0.1);
    drive(long, { throttle: 1, steer: 1, drift: false }, 0.05);
    expect(long.boost).toBeGreaterThan(short.boost);
    expect(long.boostPower).toBe(2);
  });

  it("gives no boost for a drift that's too short", () => {
    const kart = fastKart();
    drive(kart, { throttle: 1, steer: 1, drift: true }, 0.2);
    drive(kart, { throttle: 1, steer: 1, drift: false }, 0.05);
    expect(kart.boost).toBe(0);
  });

  it("goes faster than top speed while boosting, then settles back", () => {
    const kart = fastKart();
    giveBoost(kart, 1.5);
    drive(kart, gas, 1);
    expect(speedOf(kart)).toBeGreaterThan(MAX_SPEED * 1.15);
    drive(kart, gas, 4);
    expect(speedOf(kart)).toBeLessThanOrEqual(MAX_SPEED + 1);
  });

  it("keeps the stronger boost if a weaker one arrives while it's still going", () => {
    const kart = newKart(0, 0, 0);
    giveBoost(kart, 1, 2);
    giveBoost(kart, 0.5, 1);
    expect(kart.boostPower).toBe(2);
    expect(kart.boost).toBe(1);
  });
});

describe("spinning out and bumping", () => {
  it("spins and loses speed, without control, then recovers", () => {
    const kart = newKart(0, 0, 0);
    drive(kart, { throttle: 1, steer: 0, drift: false }, 3);
    const before = speedOf(kart);
    spinOut(kart);
    drive(kart, { throttle: 1, steer: 0, drift: false }, 0.5);
    expect(speedOf(kart)).toBeLessThan(before * 0.5);
    expect(Math.abs(kart.heading)).toBeGreaterThan(3);
    drive(kart, { throttle: 1, steer: 0, drift: false }, 2);
    expect(kart.spin).toBe(0);
    expect(speedOf(kart)).toBeGreaterThan(50);
  });

  it("pushes overlapping karts apart, and leaves karts that aren't touching alone", () => {
    const a = newKart(0, 0, 0);
    const b = newKart(KART_RADIUS, 0, 0);
    expect(bumpKarts(a, b)).toBe(true);
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThanOrEqual(KART_RADIUS * 2 - 0.001);
    const far = newKart(200, 0, 0);
    expect(bumpKarts(a, far)).toBe(false);
  });

  it("slows a kart that runs into the back of a slower one", () => {
    const behind = newKart(0, 0, 0);
    const ahead = newKart(KART_RADIUS * 1.5, 0, 0);
    behind.vx = 250;
    ahead.vx = 100;
    bumpKarts(behind, ahead);
    expect(behind.vx).toBeLessThan(250);
    expect(ahead.vx).toBeGreaterThan(100);
  });
});

describe("star power", () => {
  const gas = { throttle: 1, steer: 0, drift: false };

  it("is faster than normal top speed, counts down, and then wears off", () => {
    const kart = newKart(0, 0, 0);
    kart.star = 2;
    drive(kart, gas, 1.5);
    expect(speedOf(kart)).toBeGreaterThan(MAX_SPEED * 1.15);
    drive(kart, gas, 5);
    expect(kart.star).toBe(0);
    expect(speedOf(kart)).toBeLessThanOrEqual(MAX_SPEED + 1);
  });

  it("doesn't spin out, and a boost on top gives the faster of the two", () => {
    const kart = newKart(0, 0, 0);
    kart.star = 2;
    expect(spinOut(kart)).toBe(false);
    expect(kart.spin).toBe(0);
    giveBoost(kart, 2, 2);
    drive(kart, gas, 1.5);
    expect(speedOf(kart)).toBeGreaterThan(MAX_SPEED * 1.35);
    expect(spinOut(newKart(0, 0, 0))).toBe(true);
  });

  it("still reaches top speed with no star", () => {
    const kart = newKart(0, 0, 0);
    drive(kart, gas, 8);
    expect(speedOf(kart)).toBeGreaterThan(MAX_SPEED * 0.99);
  });
});

describe("hitting the barrier", () => {
  it("sends the speed toward it back the other way, and slows a hard hit", () => {
    const kart = newKart(0, 0, 0);
    kart.vx = 200;
    kart.vy = 100;
    bounceOffBarrier(kart, 1, 0);
    expect(kart.vx).toBeLessThan(-40);
    expect(kart.vx).toBeGreaterThan(-100);
    expect(kart.vy).toBeLessThan(100);
  });

  it("leaves a kart that's moving away from it alone", () => {
    const kart = newKart(0, 0, 0);
    kart.vx = -50;
    bounceOffBarrier(kart, 1, 0);
    expect(kart.vx).toBe(-50);
  });
});
