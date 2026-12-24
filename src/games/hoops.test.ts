import { describe, expect, it } from "vitest";
import {
  BALL_RADIUS,
  BOARD,
  CORNER_THREE_Z,
  COURT,
  HOOP,
  SWEET_SPOT,
  clockText,
  guardSpot,
  isBlocked,
  isInSweetZone,
  easeToward,
  keepApart,
  meterAt,
  nextGreenMoment,
  pointsFor,
  shotFromMeter,
} from "./hoops";
import { bounceOffBoard, bounceOffFloor, bounceOffRim, floorDistance, moveBall, passesThroughHoop, type Ball, type Vec3 } from "./physics";

/** Throws a ball with the game's physics and reports whether it went through the hoop. */
function goesIn(from: Vec3, velocity: Vec3): boolean {
  const ball: Ball = { ...from, vx: velocity.x, vy: velocity.y, vz: velocity.z, r: BALL_RADIUS };
  for (let step = 0; step < 600; step++) {
    const previousY = ball.y;
    moveBall(ball, 1 / 120);
    bounceOffRim(ball, HOOP, 0.55, 1.4);
    bounceOffBoard(ball, BOARD, 0.6);
    bounceOffFloor(ball, 0.55, 0.8);
    if (passesThroughHoop(previousY, ball, HOOP)) return true;
  }
  return false;
}

/** Where a shot leaves the shooter's raised hands. */
const releaseFrom = (x: number, z: number): Vec3 => ({ x, y: 2.1, z });

describe("shooting", () => {
  it("a perfect release goes in from anywhere: close, the wing, the corner, and three-point range", () => {
    for (const [x, z] of [
      [3, 0],
      [2, 2.5],
      [4, -3.5],
      [-1, 0],
      [0, -3],
    ]) {
      const from = releaseFrom(x, z);
      expect(goesIn(from, shotFromMeter(from, HOOP.center, SWEET_SPOT))).toBe(true);
    }
  });

  it("releasing way too early falls short, and way too late flies long", () => {
    const from = releaseFrom(1, 1.5);
    expect(goesIn(from, shotFromMeter(from, HOOP.center, 0.2))).toBe(false);
    expect(goesIn(from, shotFromMeter(from, HOOP.center, 1))).toBe(false);
  });
});

describe("the rim and board", () => {
  it("never lets a ball balance on the rim forever", () => {
    // Dropped straight onto the front of the rim.
    const ball: Ball = { x: HOOP.center.x - HOOP.radius, y: HOOP.center.y + 1, z: 0, vx: 0, vy: 0, vz: 0, r: BALL_RADIUS };
    for (let step = 0; step < 240; step++) {
      moveBall(ball, 1 / 120);
      bounceOffRim(ball, HOOP, 0.55, 1.4);
    }
    expect(ball.y).toBeLessThan(HOOP.center.y);
  });

  it("bounces a ball off the backboard back toward the court", () => {
    const ball: Ball = { x: BOARD.center.x - 0.2, y: BOARD.center.y, z: 0, vx: 5, vy: 0, vz: 0, r: BALL_RADIUS };
    expect(bounceOffBoard(ball, BOARD, 0.6)).toBe(true);
    expect(ball.vx).toBeLessThan(0);
  });
});

describe("the power meter", () => {
  it("fills up and comes back down", () => {
    expect(meterAt(0)).toBe(0);
    expect(meterAt(1 / 1.5)).toBeCloseTo(1);
    expect(meterAt(2 / 1.5)).toBeCloseTo(0);
  });

  it("knows when the meter will next be in the green, going up or coming back down", () => {
    const first = nextGreenMoment(0);
    expect(meterAt(first)).toBeCloseTo(SWEET_SPOT);
    const second = nextGreenMoment(first + 0.01);
    expect(second).toBeGreaterThan(first);
    expect(meterAt(second)).toBeCloseTo(SWEET_SPOT);
    // After both, it waits for the next time around.
    const third = nextGreenMoment(second + 0.01);
    expect(third).toBeCloseTo(first + 1 / 0.75);
  });

  it("has a green zone around the sweet spot", () => {
    expect(isInSweetZone(SWEET_SPOT)).toBe(true);
    expect(isInSweetZone(0.3)).toBe(false);
  });
});

describe("scoring and defense", () => {
  it("gives 3 points from beyond the arc and 2 inside it", () => {
    expect(pointsFor({ x: -1.5, y: 0, z: 0 }, HOOP.center)).toBe(3);
    expect(pointsFor({ x: 2, y: 0, z: 1 }, HOOP.center)).toBe(2);
  });

  it("counts corner threes from outside the straight corner lines, which stay inside the court", () => {
    expect(pointsFor({ x: 4.5, y: 0, z: 4.1 }, HOOP.center)).toBe(3);
    expect(pointsFor({ x: 4.5, y: 0, z: -4.1 }, HOOP.center)).toBe(3);
    expect(pointsFor({ x: 4.5, y: 0, z: 3.5 }, HOOP.center)).toBe(2);
    expect(CORNER_THREE_Z).toBeLessThan(COURT.sideline);
  });

  it("blocks a rising shot that hits the defender's hands early", () => {
    const ball: Ball = { x: 1, y: 2.5, z: 0, vx: 4, vy: 6, vz: 0, r: BALL_RADIUS };
    const hands = { x: 1.2, y: 2.6, z: 0 };
    expect(isBlocked(ball, hands, 0.4, 0.2)).toBe(true);
    expect(isBlocked(ball, hands, 0.4, 0.8)).toBe(false);
    expect(isBlocked({ ...ball, vy: -3 }, hands, 0.4, 0.2)).toBe(false);
  });

  it("guards from between the shooter and the hoop", () => {
    const shooter = { x: 0, y: 0, z: 3 };
    const spot = guardSpot(shooter, HOOP.center, 1.1);
    expect(floorDistance(spot, shooter)).toBeCloseTo(1.1);
    expect(floorDistance(spot, HOOP.center)).toBeLessThan(floorDistance(shooter, HOOP.center));
  });

  it("keeps players from running through each other", () => {
    const runner = { x: 0.2, y: 0, z: 0 };
    keepApart(runner, { x: 0, y: 0, z: 0 }, 0.9);
    expect(floorDistance(runner, { x: 0, y: 0, z: 0 })).toBeCloseTo(0.9);
  });

  it("shows the clock as minutes and seconds", () => {
    expect(clockText(60)).toBe("1:00");
    expect(clockText(42.3)).toBe("0:43");
    expect(clockText(-1)).toBe("0:00");
  });
});

describe("easing", () => {
  it("moves a number part of the way toward its target, and never past it", () => {
    const next = easeToward(0, 10, 0.1, 5);
    expect(next).toBeGreaterThan(0);
    expect(next).toBeLessThan(10);
    expect(easeToward(10, 10, 0.1, 5)).toBe(10);
  });

  it("gets to the same place whether the time passes in one step or many small ones", () => {
    let small = 0;
    for (let i = 0; i < 10; i++) small = easeToward(small, 10, 0.05, 5);
    expect(small).toBeCloseTo(easeToward(0, 10, 0.5, 5), 8);
  });
});
