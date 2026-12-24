// Shared types for the kart racer. Several parts of the game build on these, so change them carefully:
// the tracks, the race rules, the 3D scene, the sound, and the menus all read them.

import type { Point } from "./track";

/** How a track looks: colors for the sky, ground, road, and curbs, and what's scattered around it. */
export interface TrackTheme {
  /** The sky from overhead to the horizon, as CSS hex strings like "#2f6fd0". */
  sky: { top: string; middle: string; horizon: string };
  /** Fog and distant haze color. */
  fog: string;
  /** The ground beside the track, light and dark bands. */
  grass: { light: string; dark: string };
  /** The road surface. */
  road: string;
  /** The two curb stripe colors. */
  curbs: [string, string];
  /** The color of the barrier walls. */
  barrier: [string, string];
  /** The sun's color and strength, and which way it shines from. */
  sun: { color: string; intensity: number; offset: [number, number, number] };
  /** What fills the scenery: round trees and pines, cacti and rocks, snowy pines, or glowing mushrooms and lamps. */
  scenery: "meadow" | "desert" | "snow" | "night";
  /** 0 is bright day and 1 is dark night, which dims the light and makes lights glow. */
  night: number;
}

/** One race track and everything needed to build and draw it. */
export interface TrackDef {
  id: string;
  name: string;
  /** One line shown on the menu. */
  description: string;
  /** The corners of the loop, in order; the game smooths them into a curve. */
  points: Point[];
  width: number;
  /** How far the grass reaches past the road before the barrier. */
  grass: number;
  theme: TrackTheme;
  laps: number;
}

export type Difficulty = "easy" | "normal" | "hard";

export const DIFFICULTIES: { id: Difficulty; label: string; description: string }[] = [
  { id: "easy", label: "Easy", description: "Slower rivals, who often make mistakes" },
  { id: "normal", label: "Normal", description: "Rivals that race hard but fair" },
  { id: "hard", label: "Hard", description: "Fast, sharp rivals that use items well" },
];

/** Something that happened in the race, for the sound and the effects to react to. */
export type RaceEvent =
  | { kind: "countdown"; count: number }
  | { kind: "go" }
  | { kind: "item-box"; racerId: string }
  | { kind: "item-use"; racerId: string; item: string }
  | { kind: "boost"; racerId: string; strong: boolean }
  | { kind: "drift-start"; racerId: string }
  | { kind: "spin-out"; racerId: string }
  | { kind: "shield-block"; racerId: string }
  | { kind: "bump"; racerId: string; otherId: string }
  | { kind: "lap"; racerId: string; lap: number }
  | { kind: "finish"; racerId: string; place: number };
