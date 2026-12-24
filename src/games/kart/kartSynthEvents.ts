// Which sounds each race event makes, and how loud and from which side. Pure, so it can be tested without any audio.

import type { RaceEvent } from "./kartTypes";

export type SoundId =
  | "countdown-beep"
  | "go-beep"
  | "item-box"
  | "item-boost"
  | "item-oil"
  | "item-shield"
  | "item-rocket"
  | "item-mine"
  | "item-star"
  | "boost"
  | "boost-strong"
  | "spin-out"
  | "shield-block"
  | "bump"
  | "lap"
  | "final-lap"
  | "finish-good"
  | "finish-ok"
  | "drift-start";

export interface SoundCue {
  sound: SoundId;
  /** 0 to 1. The player's own sounds are 1; other racers' are quiet. */
  volume: number;
  /** Whether the sound comes from a place on the track, so it should be panned and fade with distance. */
  positional: boolean;
  /** The racer it comes from, for positioning. */
  racerId?: string;
}

/** How loud other racers' sounds are compared with the player's own. */
export const RIVAL_VOLUME = 0.28;

const ITEM_SOUNDS: Record<string, SoundId> = {
  boost: "item-boost",
  oil: "item-oil",
  shield: "item-shield",
  rocket: "item-rocket",
  mine: "item-mine",
  star: "item-star",
};

export interface EventContext {
  playerId: string | null;
  /** The player is on the last lap, which gives the lap sound a fanfare. */
  playerOnFinalLap: boolean;
  /** How many racers there are, to tell a good finishing place from a poor one. */
  racerCount: number;
}

/** The sounds one event makes (none for events nobody needs to hear). */
export function cuesForEvent(event: RaceEvent, context: EventContext): SoundCue[] {
  switch (event.kind) {
    case "countdown":
      return [{ sound: "countdown-beep", volume: 1, positional: false }];
    case "go":
      return [{ sound: "go-beep", volume: 1, positional: false }];
    case "bump": {
      // Two karts bump but it is one sound; it is loud only when the player is one of them.
      const mine = event.racerId === context.playerId || event.otherId === context.playerId;
      return [{ sound: "bump", volume: mine ? 1 : RIVAL_VOLUME, positional: !mine, racerId: event.racerId }];
    }
    case "finish": {
      const mine = event.racerId === context.playerId;
      if (!mine) return [];
      const good = event.place <= Math.max(1, Math.ceil(context.racerCount / 2));
      return [{ sound: good ? "finish-good" : "finish-ok", volume: 1, positional: false }];
    }
    case "item-box":
      return [soundFor(event.racerId, "item-box", context)];
    case "item-use": {
      const sound = ITEM_SOUNDS[event.item];
      return sound ? [soundFor(event.racerId, sound, context)] : [];
    }
    case "boost":
      return [soundFor(event.racerId, event.strong ? "boost-strong" : "boost", context)];
    case "drift-start":
      return [soundFor(event.racerId, "drift-start", context)];
    case "spin-out":
      return [soundFor(event.racerId, "spin-out", context)];
    case "shield-block":
      return [soundFor(event.racerId, "shield-block", context)];
    case "lap": {
      // Rivals finishing laps are not worth hearing.
      if (event.racerId !== context.playerId) return [];
      return [{ sound: context.playerOnFinalLap ? "final-lap" : "lap", volume: 1, positional: false }];
    }
  }
}

function soundFor(racerId: string, sound: SoundId, context: EventContext): SoundCue {
  const mine = racerId === context.playerId;
  return { sound, volume: mine ? 1 : RIVAL_VOLUME, positional: !mine, racerId };
}

export interface Placement {
  /** -1 (left) to 1 (right). */
  pan: number;
  /** 0 to 1, falling off with distance. */
  gain: number;
}

/** How far away a rival can be and still be heard. */
export const HEARING_RANGE = 900;

/** Where a sound at (x, y) is heard from a listener at (listenerX, listenerY) facing `heading`. */
export function placeSound(listenerX: number, listenerY: number, heading: number, x: number, y: number): Placement {
  const dx = x - listenerX;
  const dy = y - listenerY;
  const distance = Math.hypot(dx, dy);
  // "Right" of a kart facing `heading` on the track's x/y plane.
  const right = dx * -Math.sin(heading) + dy * Math.cos(heading);
  const pan = distance < 1 ? 0 : Math.max(-1, Math.min(1, (right / Math.max(distance, 120)) * 0.9));
  const gain = Math.max(0, 1 - distance / HEARING_RANGE) ** 1.5;
  return { pan, gain };
}
