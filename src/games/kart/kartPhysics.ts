// How a kart drives: it speeds up, steers, grips the road or slides in a drift, and slows on grass.
// A drift builds up a charge, and letting go of it gives a speed boost.

export interface KartInput {
  /** From -1 (brake or reverse) to 1 (full gas). */
  throttle: number;
  /** From -1 (left) to 1 (right). */
  steer: number;
  /** Whether the drift button is held. */
  drift: boolean;
}

export const NO_INPUT: KartInput = { throttle: 0, steer: 0, drift: false };

export interface Kart {
  x: number;
  y: number;
  /** The way the kart points, in radians. */
  heading: number;
  vx: number;
  vy: number;
  /** Which way the drift is going (-1 left, 1 right), or 0 when not drifting. */
  driftSide: number;
  /** Seconds of drifting built up, which decides the boost on release. */
  driftCharge: number;
  /** Seconds of boost left. */
  boost: number;
  /** How strong the current boost is (1 = a short one). */
  boostPower: number;
  /** Seconds left of being spun out. */
  spin: number;
  /** Seconds left of a shield that absorbs one hit. */
  shield: number;
  /** Seconds left of star power: faster, and nothing can spin the kart out. */
  star: number;
}

export const KART_RADIUS = 14;
export const MAX_SPEED = 330;
export const GRASS_MAX_SPEED = 130;
const ACCELERATION = 240;
const BRAKING = 420;
const COASTING = 110;
const REVERSE_MAX = 90;
const TURN_RATE = 2.5;
const GRIP = 10;
const DRIFT_GRIP = 2.4;
const MIN_DRIFT_SPEED = 150;
/** Drifting for this long gives a short boost, and for twice as long a strong one. */
export const SHORT_DRIFT = 0.7;
export const LONG_DRIFT = 1.5;
const BOOST_SPEED = 1.4;
/** A star makes the top speed this much higher, about the same as a short boost. */
const STAR_SPEED = 1.3;
export const SPIN_SECONDS = 1;
/** How much of its speed toward a barrier a kart gives back as it bounces off (0 would be a dead stop). */
const WALL_BOUNCE = 0.45;
/** A hit on the barrier faster than this also scrubs off some of the kart's other speed. */
const WALL_SCRAPE_SPEED = 60;

export function newKart(x: number, y: number, heading: number): Kart {
  return { x, y, heading, vx: 0, vy: 0, driftSide: 0, driftCharge: 0, boost: 0, boostPower: 1, spin: 0, shield: 0, star: 0 };
}

export const speedOf = (kart: Kart): number => Math.hypot(kart.vx, kart.vy);

/** Speed along the way the kart points (negative when going backward). */
export const forwardSpeed = (kart: Kart): number => kart.vx * Math.cos(kart.heading) + kart.vy * Math.sin(kart.heading);

/** Gives the kart a speed boost for a while. A stronger one replaces a weaker one that's still going. */
export function giveBoost(kart: Kart, seconds: number, power = 1): void {
  if (power >= kart.boostPower || kart.boost <= 0) kart.boostPower = power;
  kart.boost = Math.max(kart.boost, seconds);
}

/** Whether nothing can hurt the kart right now. */
export const isInvincible = (kart: Kart): boolean => kart.star > 0;

/** Sends the kart spinning, losing speed and control for a moment. A kart with star power doesn't spin; returns whether it did. */
export function spinOut(kart: Kart, seconds = SPIN_SECONDS): boolean {
  if (isInvincible(kart)) return false;
  kart.spin = Math.max(kart.spin, seconds);
  kart.driftSide = 0;
  kart.driftCharge = 0;
  return true;
}

/**
 * Bounces a kart off a barrier. (`nx`, `ny`) points out through the barrier. The speed toward the barrier
 * is mostly given back the other way, and a hard hit also slows the kart down.
 */
export function bounceOffBarrier(kart: Kart, nx: number, ny: number): void {
  const outward = kart.vx * nx + kart.vy * ny;
  if (outward <= 0) return;
  kart.vx -= nx * outward * (1 + WALL_BOUNCE);
  kart.vy -= ny * outward * (1 + WALL_BOUNCE);
  if (outward > WALL_SCRAPE_SPEED) {
    const keep = 1 - Math.min(0.3, outward / 600);
    kart.vx *= keep;
    kart.vy *= keep;
  }
  kart.driftSide = 0;
  kart.driftCharge = 0;
}

/** Moves the kart forward by `dt` seconds. `onRoad` is false on the grass. */
export function stepKart(kart: Kart, input: KartInput, dt: number, onRoad: boolean): void {
  kart.boost = Math.max(0, kart.boost - dt);
  kart.shield = Math.max(0, kart.shield - dt);
  kart.star = Math.max(0, kart.star - dt);

  if (kart.spin > 0) {
    kart.spin = Math.max(0, kart.spin - dt);
    kart.heading += 12 * dt;
    kart.vx *= Math.exp(-3 * dt);
    kart.vy *= Math.exp(-3 * dt);
    kart.x += kart.vx * dt;
    kart.y += kart.vy * dt;
    return;
  }

  // A boost and a star don't add up: the kart gets whichever is faster.
  const boosting = kart.boost > 0 || kart.star > 0;
  const boostFactor = kart.boost > 0 ? BOOST_SPEED + (kart.boostPower - 1) * 0.15 : 1;
  const speedFactor = Math.max(boostFactor, kart.star > 0 ? STAR_SPEED : 1);
  const topSpeed = (onRoad ? MAX_SPEED : GRASS_MAX_SPEED) * speedFactor;
  const speed = speedOf(kart);
  const forward = forwardSpeed(kart);

  // Starting, holding, and ending a drift.
  const turning = Math.abs(input.steer) > 0.3;
  if (kart.driftSide === 0 && input.drift && turning && speed > MIN_DRIFT_SPEED && onRoad) {
    kart.driftSide = Math.sign(input.steer);
    kart.driftCharge = 0;
  }
  if (kart.driftSide !== 0) {
    const holding = input.drift && speed > MIN_DRIFT_SPEED * 0.6;
    if (holding) {
      kart.driftCharge += dt;
    } else {
      if (kart.driftCharge >= LONG_DRIFT) giveBoost(kart, 1.3, 2);
      else if (kart.driftCharge >= SHORT_DRIFT) giveBoost(kart, 0.7, 1);
      kart.driftSide = 0;
      kart.driftCharge = 0;
    }
  }

  // Steering: sharper at speed up to a point, and a drift leans into its own side.
  const grip = Math.min(1, Math.abs(forward) / 120);
  let turn = input.steer * TURN_RATE * grip * (forward < 0 ? -1 : 1);
  if (kart.driftSide !== 0) turn = (kart.driftSide * 1.15 + input.steer * 0.9) * 1.25 * Math.min(1, grip);
  kart.heading += turn * dt;

  // Gas, brake, and coasting along the way the kart points.
  const fx = Math.cos(kart.heading);
  const fy = Math.sin(kart.heading);
  let push = 0;
  // No more gas once it's at the speed limit, so it can't creep past it.
  if (input.throttle > 0 && forward < topSpeed) push = ACCELERATION * input.throttle * (boosting ? 2 : 1);
  else if (input.throttle < 0) push = forward > 5 ? -BRAKING * -input.throttle : forward > -REVERSE_MAX ? -ACCELERATION * 0.6 * -input.throttle : 0;
  if (input.throttle === 0 && Math.abs(forward) > 1) push = -Math.sign(forward) * COASTING;
  kart.vx += fx * push * dt;
  kart.vy += fy * push * dt;

  // Grip pulls the velocity toward the way the kart points; a drift lets it slide.
  const side = -kart.vx * fy + kart.vy * fx;
  const along = kart.vx * fx + kart.vy * fy;
  const keep = Math.exp(-(kart.driftSide !== 0 ? DRIFT_GRIP : GRIP) * dt);
  kart.vx = fx * along + -fy * side * keep;
  kart.vy = fy * along + fx * side * keep;

  // Speed limits: the grass is slow, and going backward is slower still.
  // Any speed above the limit (the end of a boost, or driving onto grass) eases off rather than stopping dead.
  const now = speedOf(kart);
  const limit = along < 0 ? REVERSE_MAX : topSpeed;
  if (now > limit) {
    const target = limit + (now - limit) * Math.exp(-(onRoad ? 4 : 8) * dt);
    kart.vx *= target / now;
    kart.vy *= target / now;
  }

  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
}

/** Pushes two karts apart if they overlap, and swaps some of their speed. Returns whether they touched. */
export function bumpKarts(a: Kart, b: Kart): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const gap = KART_RADIUS * 2;
  const distance = Math.hypot(dx, dy);
  if (distance >= gap || distance === 0) return false;
  const nx = dx / distance;
  const ny = dy / distance;
  const push = (gap - distance) / 2;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const closing = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (closing < 0) {
    const impulse = -closing * 0.8;
    a.vx -= impulse * nx;
    a.vy -= impulse * ny;
    b.vx += impulse * nx;
    b.vy += impulse * ny;
  }
  return true;
}
