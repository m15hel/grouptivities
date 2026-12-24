// Squish Room's sounds, made on the spot with the Web Audio API (no sound files), in the same soft style
// as the Squish toys. The person can mute them with the button on the game, and the choice is remembered.

import { audio, breath, voice } from "../../sounds";
import type { ButtonId, FriendId } from "./darkTypes";

const MUTE_KEY = "busy.roomSound";
const VOLUME = 0.12;

/** Each friend's own note when they arrive (Hz). */
const FRIEND_NOTES: Record<FriendId, number> = { glowy: 784, puppy: 659, seal: 523, otter: 880 };

export type RoomSound = ButtonId | "arrive" | "ending";

export function roomSoundOn(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setRoomSoundOn(on: boolean): void {
  try {
    localStorage.setItem(MUTE_KEY, on ? "on" : "off");
  } catch {
    // Not remembering this just means sound is back on next visit.
  }
}

/** A few tiny pops of filtered noise, like wood crackling in a fire. */
function crackle(ctx: AudioContext): void {
  [0, 0.09, 0.2, 0.31, 0.42].forEach((at, i) => breath(ctx, 0.05, 2600 + i * 500, VOLUME * 0.9, at));
}

/** A soft bell note with a quieter note an octave above it. */
function chime(ctx: AudioContext, hz: number, at = 0, volume = VOLUME): void {
  voice(ctx, { wave: "sine", pitches: [hz, hz], seconds: 0.7, at, volume });
  voice(ctx, { wave: "sine", pitches: [hz * 2, hz * 2], seconds: 0.4, at, volume: volume * 0.35 });
}

/** Plays a sound for something that just happened, unless the person muted the room. */
export function playRoomSound(sound: RoomSound, friend?: FriendId): void {
  if (!roomSoundOn()) return;
  const ctx = audio();
  if (!ctx) return;
  switch (sound) {
    case "gather":
      breath(ctx, 0.14, 1800, VOLUME);
      break;
    case "light":
      crackle(ctx);
      chime(ctx, 392, 0.3, VOLUME * 0.7);
      break;
    case "feed":
      crackle(ctx);
      break;
    case "snack":
      voice(ctx, { wave: "triangle", pitches: [500, 900], seconds: 0.09, volume: VOLUME });
      break;
    case "sparkle":
      [1318, 1568, 2093].forEach((hz, i) => voice(ctx, { wave: "sine", pitches: [hz, hz], seconds: 0.25, at: i * 0.07, volume: VOLUME * 0.6 }));
      break;
    case "hug":
      chime(ctx, 392);
      chime(ctx, 523, 0.14);
      break;
    case "arrive":
      chime(ctx, friend ? FRIEND_NOTES[friend] : 660, 0, VOLUME * 1.2);
      break;
    case "saw":
      breath(ctx, 0.12, 1400, VOLUME * 0.9);
      breath(ctx, 0.12, 1700, VOLUME * 0.9, 0.16);
      break;
    case "build":
      [0, 0.17].forEach((at) => voice(ctx, { wave: "triangle", pitches: [220, 150], seconds: 0.1, at, volume: VOLUME * 1.3 }));
      break;
    case "lantern":
      chime(ctx, 588, 0, VOLUME * 0.9);
      break;
    case "ending":
      [523, 659, 784, 1046, 784, 1046, 1318, 1568].forEach((hz, i) => chime(ctx, hz, i * 0.2, VOLUME * (i < 4 ? 1 : 0.8)));
      break;
  }
}
