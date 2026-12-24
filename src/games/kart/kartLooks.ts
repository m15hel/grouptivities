// What each character's kart looks like, plus the color and lighting helpers that turn a track's
// theme into numbers the 3D scene can use. Kept free of three.js so it can be shared and tested.

import type { ToyId } from "../../toyInfo";
import type { TrackTheme } from "./kartTypes";

export const KART_LOOKS: Record<ToyId, { kart: string; fur: number }> = {
  glowy: { kart: "#7fd36b", fur: 0xc8f2a6 },
  puppy: { kart: "#f0a35e", fur: 0xf3dcc0 },
  seal: { kart: "#7da7e0", fur: 0xdfe6ef },
  otter: { kart: "#c08a5e", fur: 0xb98a6a },
};

/** The look used when a scene is built without a theme: sunny green meadows. */
export const MEADOW_THEME: TrackTheme = {
  sky: { top: "#2f6fd0", middle: "#bcdcf7", horizon: "#e6f1fb" },
  fog: "#dcecfa",
  grass: { light: "#79b85b", dark: "#6aa84e" },
  road: "#6f7382",
  curbs: ["#e8545e", "#f7f7fb"],
  barrier: ["#f3eefb", "#d7c4f2"],
  sun: { color: "#fff0d8", intensity: 3.1, offset: [380, 560, 240] },
  scenery: "meadow",
  night: 0,
};

/** Converts "#rrggbb" or "#rgb" to a number like 0xrrggbb. Anything unreadable becomes magenta, so it stands out. */
export function cssToHex(css: string): number {
  let digits = css.trim().replace(/^#/, "");
  if (digits.length === 3) digits = digits.replace(/./g, (digit) => digit + digit);
  if (!/^[0-9a-fA-F]{6}$/.test(digits)) return 0xff00ff;
  return parseInt(digits, 16);
}

const channels = (hex: number): [number, number, number] => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
const pack = (red: number, green: number, blue: number): number => (Math.round(red) << 16) | (Math.round(green) << 8) | Math.round(blue);

/** A color part of the way from `a` to `b` (`amount` 0 gives `a`, 1 gives `b`). */
export function mixHex(a: number, b: number, amount: number): number {
  const t = Math.max(0, Math.min(1, amount));
  const [ar, ag, ab] = channels(a);
  const [br, bg, bb] = channels(b);
  return pack(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
}

/** A color made brighter (factor above 1) or darker (below 1), each channel kept within range. */
export function shadeHex(hex: number, factor: number): number {
  const [red, green, blue] = channels(hex);
  const limit = (value: number) => Math.max(0, Math.min(255, value * factor));
  return pack(limit(red), limit(green), limit(blue));
}

/** Red, green, and blue multipliers that turn the light grass color into the dark one, for the mown bands. */
export function bandTint(light: number, dark: number): [number, number, number] {
  const [lr, lg, lb] = channels(light);
  const [dr, dg, db] = channels(dark);
  const ratio = (from: number, to: number) => (from === 0 ? 1 : Math.max(0, Math.min(1, to / from)));
  return [ratio(lr, dr), ratio(lg, dg), ratio(lb, db)];
}

export interface LightLevels {
  /** How strong the sun (or moon) is compared with its theme setting. */
  sun: number;
  /** How strong the sky light is. */
  sky: number;
  /** How bright the picture is overall. */
  exposure: number;
  /** How much the sky color is pulled toward deep night blue. */
  skyDarkening: number;
  /** How strongly glowing things (lamps, lights, mushrooms) shine; 0 by day. */
  glow: number;
}

/** How the light changes from bright day (`night` 0) to dark night (1). */
export function lightLevels(night: number): LightLevels {
  const dark = Math.max(0, Math.min(1, night));
  return { sun: 1 - 0.82 * dark, sky: 1 - 0.68 * dark, exposure: 1.05 + 0.1 * dark, skyDarkening: 0.4 * dark, glow: dark };
}

export interface PaintScheme {
  /** The stripe and trim color on the body. */
  trim: number;
  /** The rear wing: tall, low, two small ones, or none. */
  wing: "high" | "low" | "twin" | "none";
  /** Whether the kart has a roll hoop behind the seat. */
  hoop: boolean;
}

const TRIMS = [0xf8f9fc, 0x23262f, 0xffd166, 0xff6b9a, 0x4cc9f0, 0xb388ff];
const WINGS: PaintScheme["wing"][] = ["low", "high", "twin", "none"];

/** The trim, wing, and hoop for the racer with this number (1, 2, 3...), so no two karts match exactly. */
export function paintScheme(number: number): PaintScheme {
  const index = Math.max(0, Math.round(number) - 1);
  return { trim: TRIMS[(index * 5) % TRIMS.length], wing: WINGS[index % WINGS.length], hoop: index % 3 !== 1 };
}
