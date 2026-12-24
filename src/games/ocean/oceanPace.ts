// How lively drinking looks and sounds with each straw in "Gulp". It changes nothing about how much is drunk.

/** Each straw plays its drinking animations and sounds this much faster than the one before. */
const PACE_PER_STRAW = 1.18;
const LAST_STRAW = 7;

/** How fast drinking looks and sounds with a straw: 1 for the first, about 3 for the eighth and last. */
export function drinkPace(strawIndex: number): number {
  return PACE_PER_STRAW ** Math.min(LAST_STRAW, Math.max(0, Math.floor(strawIndex)));
}
