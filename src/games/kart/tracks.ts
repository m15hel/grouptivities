// The tracks you can race on. Each has its own shape and look.

import { TRACK_POINTS, TRACK_WIDTH, buildTrack, type Track } from "./track";
import type { TrackDef } from "./kartTypes";

/** The first track: green meadows, a sunny sky. */
export const MEADOW_CIRCUIT: TrackDef = {
  id: "meadow",
  name: "Meadow Circuit",
  description: "Rolling green hills and wide, friendly curves",
  points: TRACK_POINTS,
  width: TRACK_WIDTH,
  grass: 90,
  laps: 3,
  theme: {
    sky: { top: "#2f6fd0", middle: "#bcdcf7", horizon: "#e6f1fb" },
    fog: "#dcecfa",
    grass: { light: "#79b85b", dark: "#6aa84e" },
    road: "#6f7382",
    curbs: ["#e8545e", "#f7f7fb"],
    barrier: ["#f3eefb", "#d7c4f2"],
    sun: { color: "#fff0d8", intensity: 3.1, offset: [380, 560, 240] },
    scenery: "meadow",
    night: 0,
  },
};

/** A desert at sunset: long sweeping curves, then a hairpin out on the far side. */
export const SUNSET_DUNES: TrackDef = {
  id: "dunes",
  name: "Sunset Dunes",
  description: "Long sweeping curves through orange sand, with one hairpin to catch you out",
  points: [
    { x: 0, y: -700 },
    { x: 700, y: -750 },
    { x: 1500, y: -600 },
    { x: 2000, y: -150 },
    { x: 1900, y: 450 },
    { x: 1300, y: 700 },
    { x: 500, y: 650 },
    { x: -300, y: 700 },
    { x: -900, y: 650 },
    { x: -1250, y: 480 },
    { x: -1250, y: 160 },
    { x: -800, y: 0 },
    { x: -500, y: -250 },
    { x: -550, y: -550 },
    { x: -300, y: -680 },
  ],
  width: 160,
  grass: 100,
  laps: 3,
  theme: {
    sky: { top: "#5b3a8c", middle: "#f08a5d", horizon: "#ffd29a" },
    fog: "#f6c08f",
    grass: { light: "#e0b46c", dark: "#d4a65c" },
    road: "#6b5a58",
    curbs: ["#d9482b", "#fbe9c8"],
    barrier: ["#b5623a", "#8f4a2c"],
    sun: { color: "#ffb36b", intensity: 2.8, offset: [-520, 260, 300] },
    scenery: "desert",
    night: 0.1,
  },
};

/** A snowy mountain pass: narrow, with tight S-bends and a switchback down the slope. */
export const FROST_PEAK: TrackDef = {
  id: "frost",
  name: "Frost Peak",
  description: "A narrow icy pass of tight S-bends and a switchback down the mountain",
  points: [
    { x: -500, y: -500 },
    { x: 300, y: -540 },
    { x: 900, y: -520 },
    { x: 1250, y: -400 },
    { x: 1250, y: -200 },
    { x: 900, y: -80 },
    { x: 300, y: -60 },
    { x: -300, y: -150 },
    { x: -750, y: -50 },
    { x: -800, y: 170 },
    { x: -300, y: 320 },
    { x: 400, y: 280 },
    { x: 1000, y: 350 },
    { x: 1350, y: 450 },
    { x: 1300, y: 700 },
    { x: 900, y: 790 },
    { x: 200, y: 700 },
    { x: -500, y: 760 },
    { x: -1100, y: 650 },
    { x: -1350, y: 200 },
    { x: -1300, y: -300 },
    { x: -1000, y: -550 },
  ],
  width: 125,
  grass: 70,
  laps: 3,
  theme: {
    sky: { top: "#7fa6d6", middle: "#d6e8f7", horizon: "#f2f8fd" },
    fog: "#e3eef8",
    grass: { light: "#f4f8fc", dark: "#e1ebf5" },
    road: "#5f6b80",
    curbs: ["#2f7fd1", "#f7fbff"],
    barrier: ["#cfe3f5", "#a9c9e6"],
    sun: { color: "#eaf3ff", intensity: 2.6, offset: [300, 500, -200] },
    scenery: "snow",
    night: 0,
  },
};

/** A city harbor at night: an angular layout of straights, chicanes and right-angle turns. */
export const NEON_HARBOR: TrackDef = {
  id: "harbor",
  name: "Neon Harbor",
  description: "Race through a glowing night city, all chicanes and sharp corners",
  points: [
    { x: 0, y: -600 },
    { x: 900, y: -600 },
    { x: 1300, y: -550 },
    { x: 1400, y: -250 },
    { x: 1300, y: 50 },
    { x: 1420, y: 300 },
    { x: 1300, y: 550 },
    { x: 800, y: 700 },
    { x: 300, y: 650 },
    { x: 0, y: 520 },
    { x: -300, y: 700 },
    { x: -800, y: 650 },
    { x: -1100, y: 400 },
    { x: -1000, y: 150 },
    { x: -1070, y: -100 },
    { x: -1000, y: -400 },
    { x: -700, y: -600 },
  ],
  width: 135,
  grass: 80,
  laps: 3,
  theme: {
    sky: { top: "#05061a", middle: "#1b1546", horizon: "#4a2a78" },
    fog: "#1a1238",
    grass: { light: "#1f2a3a", dark: "#18222f" },
    road: "#2b2f42",
    curbs: ["#ff2fb4", "#26e6ff"],
    barrier: ["#3a2a6e", "#ff2fb4"],
    sun: { color: "#8fa8ff", intensity: 0.9, offset: [-300, 500, 200] },
    scenery: "night",
    night: 0.85,
  },
};

/** A red-rock canyon: a wide loop with a long diagonal and a big sweeping bend. */
export const CANYON_RUN: TrackDef = {
  id: "canyon",
  name: "Canyon Run",
  description: "Big, fast bends between red rock walls, with a long run down the canyon floor",
  points: [
    { x: 0, y: -800 },
    { x: 900, y: -900 },
    { x: 1800, y: -700 },
    { x: 2200, y: -100 },
    { x: 2000, y: 500 },
    { x: 1400, y: 800 },
    { x: 900, y: 650 },
    { x: 500, y: 300 },
    { x: 0, y: 300 },
    { x: -400, y: 600 },
    { x: -900, y: 800 },
    { x: -1500, y: 500 },
    { x: -1600, y: -100 },
    { x: -1200, y: -600 },
    { x: -600, y: -800 },
  ],
  width: 165,
  grass: 90,
  laps: 3,
  theme: {
    sky: { top: "#3a78b8", middle: "#9cc4dc", horizon: "#f3dcc0" },
    fog: "#ecd2b4",
    grass: { light: "#c98d63", dark: "#b97c54" },
    road: "#7a6a68",
    curbs: ["#c9452b", "#f3e6d3"],
    barrier: ["#9c5a3c", "#7a4429"],
    sun: { color: "#ffe2b8", intensity: 3.2, offset: [420, 600, 160] },
    scenery: "desert",
    night: 0,
  },
};

/** Every track, in the order they appear on the menu. */
export const TRACKS: TrackDef[] = [MEADOW_CIRCUIT, SUNSET_DUNES, FROST_PEAK, NEON_HARBOR, CANYON_RUN];

/** A cup: a set of races raced one after another, with points adding up. */
export interface Cup {
  id: string;
  name: string;
  trackIds: string[];
}

/** The cups, in the order they appear on the menu. */
export const CUPS: Cup[] = [
  { id: "sprout-cup", name: "Sprout Cup", trackIds: ["meadow", "dunes", "canyon"] },
  { id: "crystal-cup", name: "Crystal Cup", trackIds: ["frost", "meadow", "harbor"] },
  { id: "comet-cup", name: "Comet Cup", trackIds: ["harbor", "canyon", "frost"] },
];

export function trackById(id: string): TrackDef {
  return TRACKS.find((track) => track.id === id) ?? TRACKS[0];
}

/** Builds the playable track (the smoothed road) for a definition. */
export function buildTrackFor(def: TrackDef): Track {
  return buildTrack(def.points, def.width, def.grass);
}
