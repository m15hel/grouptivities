import { describe, expect, it } from "vitest";
import { DIFFICULTY_SETTINGS, bendAhead, driveAI, newDriver, wrapAngle, type DriveWorld, type Driver } from "./ai";
import { OIL_RADIUS } from "./items";
import { KART_RADIUS, NO_INPUT, bumpKarts, newKart, stepKart, type Kart } from "./kartPhysics";
import { createTrack, locate, onRoad, sampleAhead, type Point } from "./track";

const track = createTrack();
const DT = 1 / 60;

/** The start of the straightest stretch of track, where hazards and karts are easy to place. */
const straightIndex = (): number => {
  const windowBend = (index: number) => Math.max(...Array.from({ length: 26 }, (_, ahead) => bendAhead(track, index + ahead)));
  let best = 0;
  for (let index = 1; index < track.samples.length; index++) if (windowBend(index) < windowBend(best)) best = index;
  return best;
};

/** A kart sitting on the track at a sample, `across` units left of the middle, already moving along it. */
function kartAt(index: number, across = 0, speed = 0): Kart {
  const sample = track.samples[index];
  const kart = newKart(sample.x + sample.nx * across, sample.y + sample.ny * across, Math.atan2(sample.ty, sample.tx));
  kart.vx = Math.cos(kart.heading) * speed;
  kart.vy = Math.sin(kart.heading) * speed;
  return kart;
}

/** Drives a kart with the computer driver for a while, returning how close it came to the given spots. */
function drive(kart: Kart, driver: Driver, seconds: number, world?: DriveWorld, spots: Point[] = []): number {
  let closest = Infinity;
  let here = locate(track, kart.x, kart.y);
  for (let i = 0; i < seconds * 60; i++) {
    const input = driveAI(kart, track, here, driver, DT, 0, world);
    here = locate(track, kart.x, kart.y, here.index);
    stepKart(kart, input, DT, onRoad(track, here.offset));
    for (const spot of spots) closest = Math.min(closest, Math.hypot(spot.x - kart.x, spot.y - kart.y));
  }
  return closest;
}

const quietWorld = (hazards: Point[], others: Kart[] = []): DriveWorld => ({ random: () => 0.99, hazards, others });

describe("following the track", () => {
  it("drives a whole lap without leaving the road much, at a good speed", () => {
    const kart = kartAt(0);
    const driver = newDriver(0, 1);
    let here = locate(track, kart.x, kart.y);
    let worst = 0;
    let progress = 0;
    let steps = 0;
    while (progress < track.length && steps < 60 * 60) {
      const input = driveAI(kart, track, here, driver, DT, 0);
      stepKart(kart, input, DT, onRoad(track, here.offset));
      const next = locate(track, kart.x, kart.y, here.index);
      progress += (((next.s - here.s) % track.length) + track.length * 1.5) % track.length - track.length / 2;
      here = next;
      worst = Math.max(worst, Math.abs(here.offset));
      steps += 1;
    }
    expect(steps / 60).toBeLessThan(26);
    expect(worst).toBeLessThan(track.width / 2 + 10);
  });

  it("swings toward the inside of corners and the outside before them", () => {
    const kart = kartAt(0);
    const driver = newDriver(0, 1);
    let here = locate(track, kart.x, kart.y);
    const insideLeft: number[] = [];
    const insideRight: number[] = [];
    for (let i = 0; i < 60 * 24; i++) {
      stepKart(kart, driveAI(kart, track, here, driver, DT, 0), DT, onRoad(track, here.offset));
      here = locate(track, kart.x, kart.y, here.index);
      const turn = wrapAngle(Math.atan2(sampleAhead(track, here.index, 14).ty, sampleAhead(track, here.index, 14).tx) - Math.atan2(sampleAhead(track, here.index, 0).ty, sampleAhead(track, here.index, 0).tx));
      if (turn > 0.4) insideLeft.push(driver.line);
      if (turn < -0.4) insideRight.push(driver.line);
    }
    const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
    expect(insideLeft.length).toBeGreaterThan(20);
    expect(insideRight.length).toBeGreaterThan(20);
    expect(mean(insideLeft)).toBeGreaterThan(mean(insideRight) + 0.1);
  });

  it("does nothing while spinning out", () => {
    const kart = kartAt(0, 0, 200);
    kart.spin = 0.5;
    expect(driveAI(kart, track, locate(track, kart.x, kart.y), newDriver(0, 1), DT, 0)).toEqual(NO_INPUT);
  });

  it("backs up when it has been stuck for a moment", () => {
    const kart = kartAt(10);
    const driver = newDriver(0, 1);
    let here = locate(track, kart.x, kart.y);
    let reversed = false;
    for (let i = 0; i < 120; i++) {
      reversed ||= driveAI(kart, track, here, driver, DT, 0).throttle < 0;
      here = locate(track, kart.x, kart.y, here.index);
    }
    expect(reversed).toBe(true);
  });

  it("gets back onto the road from the grass", () => {
    const kart = kartAt(100, track.width / 2 + 40, 120);
    const driver = newDriver(0, 1);
    drive(kart, driver, 4);
    expect(Math.abs(locate(track, kart.x, kart.y).offset)).toBeLessThan(track.width / 2);
  });
});

describe("steering around things", () => {
  it("goes around an oil slick or mine in the middle of the road", () => {
    const start = straightIndex();
    const slick = { x: track.samples[start + 18].x, y: track.samples[start + 18].y };
    const kart = kartAt(start, 0, 250);
    const closest = drive(kart, newDriver(0, 1, { awareness: 1 }), 1.2, quietWorld([slick]), [slick]);
    expect(closest).toBeGreaterThan(OIL_RADIUS + KART_RADIUS * 0.6);
  });

  it("goes around a slow kart without touching it", () => {
    const start = straightIndex();
    const blocker = kartAt(start + 18);
    const kart = kartAt(start, 0, 280);
    let touched = false;
    const driver = newDriver(0, 1, { awareness: 1 });
    let here = locate(track, kart.x, kart.y);
    for (let i = 0; i < 90; i++) {
      const input = driveAI(kart, track, here, driver, DT, 0, quietWorld([], [kart, blocker]));
      here = locate(track, kart.x, kart.y, here.index);
      stepKart(kart, input, DT, onRoad(track, here.offset));
      touched ||= bumpKarts(kart, blocker);
    }
    expect(touched).toBe(false);
    // It ended up past the blocker, not stuck behind it.
    const gap = locate(track, kart.x, kart.y).s - locate(track, blocker.x, blocker.y).s;
    expect(((gap + track.length * 1.5) % track.length) - track.length / 2).toBeGreaterThan(0);
  });

  it("doesn't change its line for a hazard it has already passed or one far off to the side", () => {
    const start = straightIndex();
    const kart = kartAt(start + 5, 0, 250);
    const behind = { x: track.samples[start].x, y: track.samples[start].y };
    const aside = { x: track.samples[start + 14].x + track.samples[start + 14].nx * 70, y: track.samples[start + 14].y + track.samples[start + 14].ny * 70 };
    const driver = newDriver(0, 1);
    drive(kart, driver, 0.3, quietWorld([behind, aside]));
    expect(Math.abs(driver.line)).toBeLessThan(0.08);
  });

  it("notices less of the road ahead when it is less aware", () => {
    const start = straightIndex();
    const slick = { x: track.samples[start + 18].x, y: track.samples[start + 18].y };
    const careful = newDriver(0, 1, { awareness: 1 });
    const oblivious = newDriver(0, 1, { awareness: 0.1 });
    drive(kartAt(start, 0, 250), careful, 0.2, quietWorld([slick]));
    drive(kartAt(start, 0, 250), oblivious, 0.2, quietWorld([slick]));
    expect(Math.abs(careful.line)).toBeGreaterThan(Math.abs(oblivious.line) + 0.05);
  });
});

describe("mistakes", () => {
  const forced: DriveWorld = { random: () => 0, hazards: [], others: [] };

  it("a driver who makes mistakes sometimes brakes for no reason, then carries on", () => {
    const start = straightIndex();
    const kart = kartAt(start, 0, 250);
    const driver = newDriver(0, 1, { mistakeRate: 5 });
    const input = driveAI(kart, track, locate(track, kart.x, kart.y), driver, DT, 0, forced);
    expect(driver.mistakeFor).toBeGreaterThan(0.4);
    expect(input.throttle).toBeLessThan(0);
    drive(kart, driver, 1, quietWorld([]));
    expect(driver.mistakeFor).toBe(0);
  });

  it("a driver with no mistakes never makes one", () => {
    const kart = kartAt(straightIndex(), 0, 250);
    const driver = newDriver(0, 1, { mistakeRate: 0 });
    drive(kart, driver, 1, forced);
    expect(driver.mistakeFor).toBe(0);
  });

  it("harder difficulties are faster, steadier and braver", () => {
    const { easy, normal, hard } = DIFFICULTY_SETTINGS;
    expect(easy.speedScale).toBeLessThan(normal.speedScale);
    expect(normal.speedScale).toBeLessThan(hard.speedScale);
    expect(easy.mistakeRate).toBeGreaterThan(normal.mistakeRate);
    expect(normal.mistakeRate).toBeGreaterThan(hard.mistakeRate);
    expect(easy.cornering).toBeLessThan(hard.cornering);
  });
});
