// How an engine sounds at a given speed: a pitch that climbs through gears and drops at each shift. Pure, so it can be tested.

import { MAX_SPEED } from "./kartPhysics";

/** Where each gear ends, as a share of top speed. Past the last one the engine just keeps revving. */
export const GEAR_LIMITS = [0.22, 0.45, 0.72, 1.0] as const;

const IDLE_HZ = 38;
const TOP_OF_GEAR_HZ = 118;
/** How far past top speed (a boost) the revs may go, as a share of the gear's range. */
const OVERREV = 0.25;

export interface EngineTone {
  gear: number;
  /** The base pitch of the engine in Hz. */
  frequency: number;
  /** How open the engine's low-pass filter is, in Hz. Higher speeds sound brighter. */
  cutoff: number;
}

/** The engine's pitch and brightness at a speed (in world units per second). */
export function engineTone(speed: number): EngineTone {
  const share = Math.max(0, speed) / MAX_SPEED;
  let gear = GEAR_LIMITS.findIndex((limit) => share < limit);
  if (gear < 0) gear = GEAR_LIMITS.length - 1;
  const start = gear === 0 ? 0 : GEAR_LIMITS[gear - 1];
  const span = GEAR_LIMITS[gear] - start;
  // Each gear starts a little above where the last one left the engine, so a shift is heard as a drop.
  const revs = Math.min(1 + OVERREV, (share - start) / span);
  const low = IDLE_HZ + gear * 6;
  const frequency = low + revs * (TOP_OF_GEAR_HZ - low);
  return { gear, frequency, cutoff: 350 + Math.min(1.4, share) * 1500 + revs * 400 };
}
