// The computer drivers: they follow a racing line through the track, slow for tight corners, drift through
// them, steer around hazards and slower karts, make the occasional mistake, and don't get stuck.

import type { Difficulty } from "./kartTypes";
import { KART_RADIUS, MAX_SPEED, NO_INPUT, forwardSpeed, speedOf, type Kart, type KartInput } from "./kartPhysics";
import { sampleAhead, type Point, type Track, type TrackPosition } from "./track";

/** How a driver differs from the others: the part of a driver that is a personality, not a skill level. */
export interface DriverStyle {
  /** Where on the road it likes to drive: -0.5 (right edge) to 0.5 (left edge), as a share of the road's width. */
  lane: number;
  /** How close to the top speed it drives, from 0 to 1 (a little over 1 for the very best). */
  skill: number;
  /** 0 to 1. Aggressive drivers pass closer to other karts and swerve for them later. */
  aggression: number;
  /** 0 to 1. How much of the track ahead it notices: the share of the full look-out distance it uses. */
  awareness: number;
  /** How hard it takes corners compared with a normal driver (1 is normal). */
  cornering: number;
  /** The sharpness of bend (in radians) at which it starts to drift. */
  driftBend: number;
  /** How many mistakes it makes per second of driving. */
  mistakeRate: number;
}

export type MistakeKind = "brake" | "wide" | "oversteer";

export interface Driver extends DriverStyle {
  /** Seconds it's been nearly stopped. */
  stuckFor: number;
  /** Seconds left of backing up to get unstuck. */
  reversingFor: number;
  /** Where on the road it's driving right now (same scale as `lane`), easing toward where it wants to be. */
  line: number;
  /** Seconds left of the mistake it's making, or 0. */
  mistakeFor: number;
  mistakeKind: MistakeKind;
  /** Which way a mistake goes: -1 or 1. */
  mistakeSide: number;
}

export const newDriver = (lane: number, skill: number, style: Partial<DriverStyle> = {}): Driver => ({
  lane,
  skill,
  aggression: 0.5,
  awareness: 1,
  cornering: 1,
  driftBend: 0.5,
  mistakeRate: 0,
  ...style,
  stuckFor: 0,
  reversingFor: 0,
  line: lane,
  mistakeFor: 0,
  mistakeKind: "brake",
  mistakeSide: 1,
});

/** What the computer drivers change with the difficulty setting. */
export interface DifficultySettings {
  /** Multiplies each driver's skill, which is how fast it drives on the straights. */
  speedScale: number;
  /** How strongly drivers behind speed up and drivers far ahead slow down. */
  rubberBand: number;
  mistakeRate: number;
  awareness: number;
  cornering: number;
  driftBend: number;
}

export const DIFFICULTY_SETTINGS: Record<Difficulty, DifficultySettings> = {
  easy: { speedScale: 0.92, rubberBand: 1.3, mistakeRate: 0.08, awareness: 0.55, cornering: 0.92, driftBend: 0.85 },
  normal: { speedScale: 1, rubberBand: 1, mistakeRate: 0.012, awareness: 0.85, cornering: 1, driftBend: 0.5 },
  hard: { speedScale: 1.08, rubberBand: 0.6, mistakeRate: 0.002, awareness: 1, cornering: 1.04, driftBend: 0.4 },
};

/** What a driver can see of the race around it, besides the track. Without it a driver just follows the road. */
export interface DriveWorld {
  /** A repeatable stream of numbers from 0 up to 1, for mistakes. */
  random: () => number;
  /** Spots to steer around: oil slicks and mines. */
  hazards: Point[];
  /** The other karts on the track. */
  others: Kart[];
}

/** An angle turned into the range -π to π. */
export function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));

/** How far the track turns between two spots `from` and `to` samples ahead: positive to the left, negative to the right. */
function signedBend(track: Track, index: number, from: number, to: number): number {
  const start = sampleAhead(track, index, from);
  const end = sampleAhead(track, index, to);
  return wrapAngle(Math.atan2(end.ty, end.tx) - Math.atan2(start.ty, start.tx));
}

/** How sharply the track bends over the next stretch, in radians. */
export function bendAhead(track: Track, index: number): number {
  return Math.abs(signedBend(track, index, 0, 28));
}

/** How far ahead (in units) a driver watches for hazards and karts in its way. */
const LOOK_OUT = 230;
/** Hazards and karts further than this to the side of the kart's path aren't in the way. */
const PATH_HALF_WIDTH = 38;
/** The far edge of the road a driver aims for, as a share of the road's width, so it keeps its wheels on it. */
const LINE_LIMIT = 0.4;
const HAZARD_CLEARANCE = 42;
const KART_CLEARANCE = 44;

/**
 * The spot across the road (as a share of the road's width) that gets a driver past the nearest thing in its
 * way, or null if the way ahead is clear.
 */
function dodge(kart: Kart, track: Track, here: TrackPosition, driver: Driver, wantedLine: number, world: DriveWorld): number | null {
  const range = LOOK_OUT * driver.awareness;
  const forward = forwardSpeed(kart);
  const cos = Math.cos(kart.heading);
  const sin = Math.sin(kart.heading);
  let nearest = Infinity;
  let blockedAt = 0;
  let clearance = 0;
  const consider = (spot: Point, clear: number, ownSpeed: number | null) => {
    const dx = spot.x - kart.x;
    const dy = spot.y - kart.y;
    const ahead = dx * cos + dy * sin;
    const aside = -dx * sin + dy * cos;
    if (ahead < 0 || ahead > range || Math.abs(aside) > PATH_HALF_WIDTH || ahead >= nearest) return;
    // A kart that's pulling away faster than we are is no problem.
    if (ownSpeed !== null && ownSpeed > forward + 20) return;
    const sample = sampleAhead(track, here.index, Math.round(ahead / 12));
    nearest = ahead;
    blockedAt = ((spot.x - sample.x) * sample.nx + (spot.y - sample.y) * sample.ny) / track.width;
    clearance = clear;
  };
  for (const hazard of world.hazards) consider(hazard, HAZARD_CLEARANCE, null);
  for (const other of world.others) {
    if (other !== kart) consider(other, KART_CLEARANCE * (1 - 0.2 * driver.aggression), forwardSpeed(other));
  }
  if (nearest === Infinity) return null;

  const gap = clearance / track.width;
  const options = [blockedAt - gap, blockedAt + gap];
  const fits = options.filter((option) => Math.abs(option) <= LINE_LIMIT);
  const choices = fits.length > 0 ? fits : options;
  // Take the side that is the least change from where it wanted to drive.
  return clamp(choices.reduce((best, option) => (Math.abs(option - wantedLine) < Math.abs(best - wantedLine) ? option : best)), -LINE_LIMIT, LINE_LIMIT);
}

/** Rolls for a new mistake, which only happens at speed and only to drivers who make them. */
function maybeStartMistake(driver: Driver, world: DriveWorld, forward: number, dt: number): void {
  if (driver.mistakeRate <= 0 || forward < 120 || world.random() >= driver.mistakeRate * dt) return;
  const kinds: MistakeKind[] = ["brake", "wide", "oversteer"];
  driver.mistakeKind = kinds[Math.floor(world.random() * kinds.length)];
  driver.mistakeSide = world.random() < 0.5 ? -1 : 1;
  driver.mistakeFor = 0.5 + world.random() * 0.6;
}

/** How a stuck driver backs up: pointing its nose back along the track, with the steering reversed for going backward. */
function reverseInput(kart: Kart, track: Track, here: TrackPosition): KartInput {
  const sample = track.samples[here.index];
  const toTrack = wrapAngle(Math.atan2(sample.ty, sample.tx) - kart.heading);
  return { throttle: -1, steer: toTrack > 0 ? -1 : 1, drift: false };
}

/**
 * What the driver does this moment. `catchUp` speeds a driver who's behind up a little and slows one who's
 * well ahead, from about -0.1 to 0.12, so the race stays close. With a `world`, the driver also steers around
 * hazards and slower karts and makes mistakes.
 */
export function driveAI(kart: Kart, track: Track, here: TrackPosition, driver: Driver, dt: number, catchUp: number, world?: DriveWorld): KartInput {
  // Nothing to do while spinning out; the kart ignores the controls anyway.
  if (kart.spin > 0) return NO_INPUT;
  const speed = speedOf(kart);
  const forward = forwardSpeed(kart);

  // Backing up to get free after being stuck.
  if (driver.reversingFor > 0) {
    driver.reversingFor -= dt;
    return reverseInput(kart, track, here);
  }
  driver.stuckFor = speed < 15 ? driver.stuckFor + dt : 0;
  if (driver.stuckFor > 0.8) {
    driver.stuckFor = 0;
    driver.reversingFor = 0.9;
  }

  if (world && driver.mistakeFor <= 0) maybeStartMistake(driver, world, forward, dt);
  driver.mistakeFor = Math.max(0, driver.mistakeFor - dt);
  const mistake = driver.mistakeFor > 0 ? driver.mistakeKind : null;

  // The racing line: swing to the outside before a corner, cut to the inside at its middle, and let go
  // toward the outside on the way out. Left turns are positive, and so is the left side of the road.
  const near = signedBend(track, here.index, 0, 14);
  const far = signedBend(track, here.index, 14, 36);
  const cornerSetup = 1 - Math.min(1, Math.abs(near) / 0.3);
  const racingLine = driver.lane * 0.6 + clamp(near / 0.45, -1, 1) * 0.27 - clamp(far / 0.45, -1, 1) * 0.2 * cornerSetup;
  let wantedLine = clamp(racingLine, -LINE_LIMIT, LINE_LIMIT);
  const around = world ? dodge(kart, track, here, driver, wantedLine, world) : null;
  if (around !== null) wantedLine = around;
  if (mistake === "wide") wantedLine = driver.mistakeSide * 0.48;
  // Ease toward the wanted line, faster when something is in the way.
  driver.line += (wantedLine - driver.line) * Math.min(1, dt * (around !== null ? 9 : 2.5));

  // Aim at a spot a little way ahead on that line. Look further ahead the faster it goes, but only a short
  // way when swerving, so the kart turns toward its new line in time.
  const lookahead = around !== null ? 7 : 6 + Math.floor(speed / 22);
  const target = sampleAhead(track, here.index, lookahead);
  const aimX = target.x + target.nx * driver.line * track.width;
  const aimY = target.y + target.ny * driver.line * track.width;
  const difference = wrapAngle(Math.atan2(aimY - kart.y, aimX - kart.x) - kart.heading);
  // Steering works the other way round while the kart is still rolling backward.
  const steer = clamp(difference * 2.4 + (mistake === "oversteer" ? driver.mistakeSide * 0.7 : 0), -1, 1) * (forward < -5 ? -1 : 1);

  const bend = bendAhead(track, here.index);
  const wanted = MAX_SPEED * Math.max(0.5, driver.skill * (1 + catchUp));
  // Ease off smoothly for sharper bends: about 0.86 of full speed at a moderate bend, 0.7 at a hard one.
  const cornerSpeed = wanted * (1 - 0.3 * clamp((bend - 0.3) / 0.8, 0, 1) / driver.cornering);
  let throttle = forward < cornerSpeed ? 1 : forward > cornerSpeed * 1.12 ? -0.3 : 0;
  // Not yet pointing the right way for a hard turn, or off the road: take it gently.
  if (Math.abs(difference) > 1.2 || Math.abs(here.offset) > track.width / 2 + KART_RADIUS) throttle = Math.min(throttle, 0.3);
  if (mistake === "brake") throttle = -0.6;
  // Drift through long, sharp bends for the boost.
  const drift = bend > driver.driftBend && speed > 200 && Math.abs(steer) > 0.45 && mistake === null;
  return { throttle, steer, drift };
}
