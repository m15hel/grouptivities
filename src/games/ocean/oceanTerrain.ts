// The shape of the island and the seabed around it. Pure numbers, shared by the rules, the drawing and walking.
// y is height in meters. The sea starts at y = 0 and is drunk down to FLOOR_LEVEL.

import type { Spot } from "./oceanTypes";

export const FLOOR_LEVEL = -30;
/** How far from the middle the player can walk; the basin walls rise beyond this. */
export const WALK_RADIUS = 90;
const ISLAND_TOP = 3;
const BEACH_RADIUS = 14;

/** Places everyone agrees on. y comes from heightAt. */
export const SPAWN: Spot = { x: 0, z: 6 };
export const MERCHANT_STALL: Spot = { x: -6, z: -2 };
export const SHIPWRECK: Spot = { x: 38, z: -42 };
/** The drain at the deepest point, where the final surprise waits. */
export const PLUG: Spot = { x: 0, z: -72 };

const smooth = (from: number, to: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Height of the ground at a point. */
export function heightAt(x: number, z: number): number {
  const radius = Math.hypot(x, z);
  // A flat sandy island top that slides down a beach to just below the first sea level.
  const island = ISLAND_TOP - (ISLAND_TOP + 1.5) * smooth(BEACH_RADIUS * 0.55, BEACH_RADIUS * 1.25, radius);
  // Beyond the beach the seabed keeps falling, with gentle dunes so paths appear a bit at a time.
  const fall = -26.5 * smooth(BEACH_RADIUS, 74, radius);
  const dunes = (Math.sin(x * 0.17) * Math.cos(z * 0.13) + Math.sin((x + z) * 0.071)) * 1.1 * smooth(BEACH_RADIUS, 28, radius);
  const ground = island + fall + dunes;
  // A deep bowl around the plug, then the rim of the basin.
  const bowl = 1 - smooth(5, 20, Math.hypot(x - PLUG.x, z - PLUG.z));
  const deepened = ground + (FLOOR_LEVEL - 0.5 - ground) * bowl;
  const rim = 40 * smooth(WALK_RADIUS - 2, WALK_RADIUS + 18, radius);
  return Math.max(FLOOR_LEVEL - 0.5, deepened) + rim;
}
