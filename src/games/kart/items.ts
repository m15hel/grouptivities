// Item boxes and the six items they give: a boost, an oil slick, a shield, a homing rocket, a star, and a mine.

import { KART_RADIUS, giveBoost, spinOut, type Kart } from "./kartPhysics";
import type { Point } from "./track";

export type ItemKind = "boost" | "oil" | "shield" | "rocket" | "star" | "mine";

export const ITEM_LABELS: Record<ItemKind, string> = { boost: "Boost", oil: "Oil slick", shield: "Shield", rocket: "Rocket", star: "Star", mine: "Mine" };

export const BOX_RADIUS = 22;
/** Seconds before a box that was picked up comes back. */
export const BOX_RESPAWN = 4;
export const OIL_RADIUS = 26;
export const OIL_LIFETIME = 14;
/** The one who dropped an oil slick can't slip on it for this long. */
const OIL_ARMING = 0.8;
export const SHIELD_SECONDS = 7;
export const ITEM_BOOST_SECONDS = 1.2;
export const STAR_SECONDS = 6;
export const MINE_RADIUS = 24;
export const MINE_LIFETIME = 25;
/** The one who dropped a mine can't set it off for this long. */
const MINE_ARMING = 1;
/** A mine's blast spins a kart for longer than a slick does. */
const MINE_SPIN_SECONDS = 1.7;
export const ROCKET_SPEED = 520;
export const ROCKET_LIFETIME = 6;
/** The fastest a rocket turns toward its target, in radians per second. */
export const ROCKET_TURN_RATE = 2.8;
const ROCKET_RADIUS = 12;

export interface ItemBox {
  x: number;
  y: number;
  /** Seconds until it's back after being picked up; 0 when it's there to grab. */
  respawnIn: number;
}

/** A homing rocket flying at another racer. */
export interface Rocket {
  x: number;
  y: number;
  heading: number;
  /** Who fired it, so it doesn't hit them. */
  owner: string;
  /** The racer it's chasing, or null if it's flying straight. */
  targetId: string | null;
  /** Seconds before it fizzles out. */
  life: number;
}

/** A mine sitting on the track, which blows up whoever drives over it. */
export interface Mine {
  x: number;
  y: number;
  life: number;
  owner: string;
  /** Seconds before the one who dropped it can hit it. */
  armIn: number;
}

export interface Oil {
  x: number;
  y: number;
  life: number;
  owner: string;
  /** Seconds before the one who dropped it can slip on it. */
  armIn: number;
  /** Who has already slipped on it, so a kart left sitting in the slick isn't spun again and again. */
  slippedBy?: string[];
}

/**
 * Which item a box gives. Whoever leads tends to get defensive items (a mine, a shield, oil) and whoever is
 * behind tends to get a way to catch up (a rocket, a boost, and, in the back half only, a rare star).
 * `place` is 0 for first. `roll` is a number from 0 up to (not including) 1.
 */
export function pickItem(place: number, total: number, roll: number): ItemKind {
  const behind = total > 1 ? place / (total - 1) : 0;
  const weights: [ItemKind, number][] = [
    ["boost", 0.2 + 0.3 * behind],
    ["shield", 0.3 - 0.15 * behind],
    ["oil", 0.25 - 0.12 * behind],
    ["mine", 0.25 - 0.15 * behind],
    ["rocket", 0.05 + 0.3 * behind],
    ["star", behind > 0.5 ? 0.25 * (behind - 0.5) : 0],
  ];
  const sum = weights.reduce((total, [, weight]) => total + weight, 0);
  let left = roll * sum;
  for (const [kind, weight] of weights) {
    if (left < weight) return kind;
    left -= weight;
  }
  return "boost";
}

export const touchesBox = (kart: Kart, box: ItemBox): boolean => box.respawnIn <= 0 && Math.hypot(kart.x - box.x, kart.y - box.y) < BOX_RADIUS + KART_RADIUS;

/**
 * Uses an item. Oil comes back as a new slick dropped behind the kart; boosts, shields and stars act on the
 * kart straight away. Mines and rockets need more than the kart, so they come from `dropMine` and `fireRocket`.
 */
export function useItem(kind: ItemKind, kart: Kart, owner: string): Oil | null {
  if (kind === "boost") {
    giveBoost(kart, ITEM_BOOST_SECONDS, 1);
  } else if (kind === "shield") {
    kart.shield = SHIELD_SECONDS;
  } else if (kind === "star") {
    kart.star = STAR_SECONDS;
  } else if (kind === "oil") {
    const spot = spotBehind(kart, OIL_RADIUS);
    return { ...spot, life: OIL_LIFETIME, owner, armIn: OIL_ARMING };
  }
  return null;
}

/** A spot just behind the kart where something of the given radius fits without touching it. */
function spotBehind(kart: Kart, radius: number): Point {
  const gap = KART_RADIUS + radius + 4;
  return { x: kart.x - Math.cos(kart.heading) * gap, y: kart.y - Math.sin(kart.heading) * gap };
}

/** A mine set down behind the kart. */
export function dropMine(kart: Kart, owner: string): Mine {
  return { ...spotBehind(kart, MINE_RADIUS), life: MINE_LIFETIME, owner, armIn: MINE_ARMING };
}

/** What a rocket needs to know about a racer to chase it. */
export interface RocketTarget {
  id: string;
  kart: Kart;
  /** Total distance driven along the track, as in `Racer.progress`. */
  progress: number;
}

/** A rocket launched from in front of the kart, chasing the closest racer ahead of its owner on the track (or none). */
export function fireRocket(kart: Kart, owner: string, ownerProgress: number, racers: RocketTarget[]): Rocket {
  let target: RocketTarget | null = null;
  for (const racer of racers) {
    if (racer.id === owner || racer.progress <= ownerProgress) continue;
    if (target === null || racer.progress < target.progress) target = racer;
  }
  const front = KART_RADIUS + ROCKET_RADIUS + 6;
  return {
    x: kart.x + Math.cos(kart.heading) * front,
    y: kart.y + Math.sin(kart.heading) * front,
    heading: kart.heading,
    owner,
    targetId: target?.id ?? null,
    life: ROCKET_LIFETIME,
  };
}

/** Flies a rocket forward, turning toward `aim` no faster than its turn rate allows. */
export function stepRocket(rocket: Rocket, aim: Point, dt: number): void {
  rocket.life -= dt;
  const wanted = Math.atan2(aim.y - rocket.y, aim.x - rocket.x);
  const difference = Math.atan2(Math.sin(wanted - rocket.heading), Math.cos(wanted - rocket.heading));
  const limit = ROCKET_TURN_RATE * dt;
  rocket.heading += Math.max(-limit, Math.min(limit, difference));
  rocket.x += Math.cos(rocket.heading) * ROCKET_SPEED * dt;
  rocket.y += Math.sin(rocket.heading) * ROCKET_SPEED * dt;
}

/** What happened to a kart a rocket reached: it spun out, its shield took the hit, star power shrugged it off, or no contact. */
export function hitRocket(kart: Kart, rocket: Rocket, kartId: string): "spun" | "blocked" | "ignored" | "missed" {
  if (rocket.owner === kartId || rocket.life <= 0) return "missed";
  if (Math.hypot(kart.x - rocket.x, kart.y - rocket.y) > ROCKET_RADIUS + KART_RADIUS) return "missed";
  if (kart.star > 0) return "ignored";
  if (kart.shield > 0) {
    kart.shield = 0;
    return "blocked";
  }
  spinOut(kart);
  return "spun";
}

/** What happened to a kart a mine went off under: it spun out, its shield took the blast, or the mine wasn't touched. */
export function hitMine(kart: Kart, mine: Mine, kartId: string): "spun" | "blocked" | "missed" {
  if (Math.hypot(kart.x - mine.x, kart.y - mine.y) > MINE_RADIUS + KART_RADIUS * 0.6) return "missed";
  if (mine.owner === kartId && mine.armIn > 0) return "missed";
  // A kart with star power drives right over it; one already spinning isn't hit twice.
  if (kart.spin > 0 || kart.star > 0) return "missed";
  if (kart.shield > 0) {
    kart.shield = 0;
    return "blocked";
  }
  spinOut(kart, MINE_SPIN_SECONDS);
  return "spun";
}

/** What happened to a kart that a star-powered kart ran into: it spun out, its shield took the hit, or nothing. */
export function hitByStar(star: Kart, other: Kart): "spun" | "blocked" | "none" {
  if (star.star <= 0 || other.star > 0 || other.spin > 0) return "none";
  if (other.shield > 0) {
    other.shield = 0;
    return "blocked";
  }
  spinOut(other);
  return "spun";
}

/** What happened when a kart drove over an oil slick: it spun out, its shield took the hit, or nothing. */
export function hitOil(kart: Kart, oil: Oil, kartId: string): "spun" | "blocked" | "missed" {
  if (Math.hypot(kart.x - oil.x, kart.y - oil.y) > OIL_RADIUS + KART_RADIUS * 0.6) return "missed";
  if (oil.owner === kartId && oil.armIn > 0) return "missed";
  if (kart.spin > 0 || kart.star > 0 || oil.slippedBy?.includes(kartId)) return "missed";
  if (kart.shield > 0) {
    kart.shield = 0;
    return "blocked";
  }
  spinOut(kart);
  (oil.slippedBy ??= []).push(kartId);
  return "spun";
}
