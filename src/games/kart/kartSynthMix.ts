// Turns a kart's state into the numbers that steer its engine voice. Pure, so it can be tested without any audio.

import { engineTone } from "./kartSynthEngine";
import type { EngineState } from "./kartSynthEngineVoice";
import { LONG_DRIFT, speedOf, type Kart } from "./kartPhysics";

/** How far from the middle of the road the grass begins (the default track's road is about 75 units each side). */
export const GRASS_OFFSET = 75;

export interface KartSoundInput {
  kart: Kart;
  /** Sideways distance from the middle of the road. */
  offset: number;
  /** How fast the speed is changing, in speed units per second; positive while accelerating. */
  acceleration: number;
  volume: number;
  pan: number;
}

/** The star's seconds, which another part of the game adds to the kart; zero when it isn't there. */
export const starSeconds = (kart: Kart): number => (kart as { star?: number }).star ?? 0;

export function engineStateFor(input: KartSoundInput): EngineState {
  const { kart } = input;
  const speed = speedOf(kart);
  const tone = engineTone(speed);
  const star = starSeconds(kart) > 0;
  const boosting = kart.boost > 0 || star;
  const drifting = kart.driftSide !== 0;
  const driftShare = Math.min(1, kart.driftCharge / LONG_DRIFT);
  return {
    frequency: tone.frequency * (boosting ? 1.12 : 1),
    cutoff: tone.cutoff * (boosting ? 1.4 : 1),
    volume: input.volume,
    pan: input.pan,
    load: boosting ? 1 : Math.max(0, Math.min(1, input.acceleration / 150)),
    whine: boosting ? Math.min(1, 0.6 + (kart.boostPower - 1) * 0.5 + (star ? 0.2 : 0)) : 0,
    rumble: Math.abs(input.offset) > GRASS_OFFSET ? Math.min(1, speed / 150) : 0,
    // A spin-out skids too, but only a little more than a drift that hasn't built up.
    screech: drifting ? 0.5 + driftShare * 0.5 : kart.spin > 0 ? 0.6 : 0,
    screechFreq: 1300 + driftShare * 1900,
  };
}
