// The rules and shooting math for the basketball shootout, kept separate from drawing so they can be tested.

import { GRAVITY, floorDistance, type Ball, type Board, type Hoop, type Vec3 } from "./physics";

/** The court's hoop, at the right end of the half court. */
export const HOOP: Hoop = { center: { x: 4.9, y: 4, z: 0 }, radius: 0.56, tube: 0.035 };
/** The backboard's front face, just behind the rim. */
export const BOARD: Board = { center: { x: 5.62, y: 4.5, z: 0 }, height: 2.2, width: 1.8 };
export const BALL_RADIUS = 0.24;
/** The half court's edges: the baseline behind the hoop, the sidelines, and the half-court line. */
export const COURT = { baseline: 6.1, halfCourt: -7, sideline: 4.6 };

/** How far above the rim (or the shooter, if higher) a shot peaks, so it drops into the hoop steeply. */
export const ARC_HEIGHT = 2.2;
/** Where on the power meter (0 to 1) a release is perfect, and how wide the green zone is. */
export const SWEET_SPOT = 0.78;
export const SWEET_ZONE = 0.09;
/** Shots from farther than this (along the floor, from the hoop) are worth 3. */
export const THREE_POINT_DISTANCE = 5.8;
/**
 * The arc is wider than the court, so near the baseline the three-point line runs
 * straight along each sideline at this distance from the hoop, like a real court's corners.
 */
export const CORNER_THREE_Z = 3.9;
/** How far out from the hoop (toward half court) the straight corner lines meet the arc. */
export const CORNER_THREE_LENGTH = Math.sqrt(THREE_POINT_DISTANCE ** 2 - CORNER_THREE_Z ** 2);

/**
 * The launch velocity that drops a ball from `from` onto `target`, peaking
 * ARC_HEIGHT above the higher of the two so it comes down into the hoop the way
 * a real shot does, not sideways into the rim. It always aims straight at the hoop.
 */
export function perfectShot(from: Vec3, target: Vec3): Vec3 {
  const peakY = Math.max(from.y, target.y) + ARC_HEIGHT;
  const riseSeconds = Math.sqrt((2 * (peakY - from.y)) / GRAVITY);
  const fallSeconds = Math.sqrt((2 * (peakY - target.y)) / GRAVITY);
  const flightSeconds = riseSeconds + fallSeconds;
  return { x: (target.x - from.x) / flightSeconds, y: GRAVITY * riseSeconds, z: (target.z - from.z) / flightSeconds };
}

/**
 * The actual shot: perfect when released at the sweet spot, short when released
 * early on the meter, long when released late.
 */
export function shotFromMeter(from: Vec3, target: Vec3, meter: number): Vec3 {
  const perfect = perfectShot(from, target);
  const miss = meter - SWEET_SPOT;
  // Inside the green zone the shot is nearly perfect; outside it, errors grow quickly.
  const error = Math.abs(miss) <= SWEET_ZONE ? miss * 0.08 : miss * 0.3;
  return { x: perfect.x * (1 + error), y: perfect.y * (1 + error), z: perfect.z * (1 + error) };
}

/** How many times per second the power meter goes up and back down. */
const METER_CYCLES_PER_SECOND = 0.75;

/** The power meter fills up and back down while Space is held: 0 → 1 → 0 → … */
export function meterAt(heldSeconds: number): number {
  const phase = (heldSeconds * METER_CYCLES_PER_SECOND * 2) % 2;
  return phase <= 1 ? phase : 2 - phase;
}

/**
 * The next moment (in seconds of holding Space) at or after `heldSeconds` when the
 * meter passes through the middle of the green zone, on its way up or back down.
 * The defender uses this to time its jump.
 */
export function nextGreenMoment(heldSeconds: number): number {
  const cycle = 1 / METER_CYCLES_PER_SECOND;
  const rising = SWEET_SPOT / (2 * METER_CYCLES_PER_SECOND);
  const falling = (2 - SWEET_SPOT) / (2 * METER_CYCLES_PER_SECOND);
  const start = Math.floor(heldSeconds / cycle) * cycle;
  const moments = [start + rising, start + falling, start + cycle + rising];
  return moments.find((moment) => moment >= heldSeconds)!;
}

export function isInSweetZone(meter: number): boolean {
  return Math.abs(meter - SWEET_SPOT) <= SWEET_ZONE;
}

/** 3 points from beyond the three-point line (the arc, or the straight lines in the corners), 2 from inside it. */
export function pointsFor(shooter: Vec3, hoop: Vec3): number {
  const inCorner = hoop.x - shooter.x < CORNER_THREE_LENGTH;
  const beyond = inCorner ? Math.abs(shooter.z - hoop.z) >= CORNER_THREE_Z : floorDistance(shooter, hoop) >= THREE_POINT_DISTANCE;
  return beyond ? 3 : 2;
}

/** A shot is blocked if the ball is still rising early in its flight and hits the defender's raised hands. */
export function isBlocked(ball: Ball, hands: Vec3, handsRadius: number, flightSeconds: number): boolean {
  const distance = Math.hypot(ball.x - hands.x, ball.y - hands.y, ball.z - hands.z);
  return flightSeconds < 0.45 && ball.vy > 0 && distance < ball.r + handsRadius;
}

/** Shows the seconds left as "0:43". */
export function clockText(secondsLeft: number): string {
  const seconds = Math.max(0, Math.ceil(secondsLeft));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * Where a guard stands: `distance` from the shooter, on the straight line toward the hoop.
 * Standing right on top of the shooter, it just stays put.
 */
export function guardSpot(shooter: Vec3, hoop: Vec3, distance: number): Vec3 {
  const across = floorDistance(shooter, hoop);
  if (across < 0.01) return { ...shooter };
  const step = Math.min(distance, across);
  return { x: shooter.x + ((hoop.x - shooter.x) / across) * step, y: 0, z: shooter.z + ((hoop.z - shooter.z) / across) * step };
}

/** Pushes `mover` out of a circle of `radius` around `obstacle`, along the floor, so players can't overlap. */
export function keepApart(mover: Vec3, obstacle: Vec3, radius: number): void {
  const across = floorDistance(mover, obstacle);
  if (across >= radius) return;
  const push = across > 0 ? { x: (mover.x - obstacle.x) / across, z: (mover.z - obstacle.z) / across } : { x: -1, z: 0 };
  mover.x = obstacle.x + push.x * radius;
  mover.z = obstacle.z + push.z * radius;
}

/** Eases a number toward its target the same way at any frame rate: a higher `rate` catches up faster. */
export function easeToward(current: number, target: number, seconds: number, rate: number): number {
  return current + (target - current) * (1 - Math.exp(-rate * seconds));
}
