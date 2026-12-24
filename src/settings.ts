// Each person's look-and-feel choices: color theme, light/dark mode, and the fun extras.
// Saved in the browser (so pages open in the right theme straight away) and in
// Firestore at users/{uid}/settings/preferences (so they follow the person to other devices).

import { doc, getDoc, setDoc, type Firestore } from "firebase/firestore";

export type PresetThemeId = "cottonCandy" | "ocean" | "peach" | "matcha" | "pink";
/** A preset, or "custom" for a theme built from the person's own color. */
export type ThemeId = PresetThemeId | "custom";
export type Mode = "system" | "light" | "dark";
export type RGB = [number, number, number];

export interface Settings {
  theme: ThemeId;
  /** The color a custom theme is built from, like "#ff8fab". */
  customColor: string;
  /** The color of highlights (selected things, main buttons), like "#8b5cf6"; empty to follow the theme. */
  highlightColor: string;
  mode: Mode;
  calendarToys: boolean;
  /** Whether the Fun section shows in the menu (named from when it was just Squish). */
  squishTab: boolean;
  /** Whether the Games section shows in the menu. */
  gamesTab: boolean;
  /** The order of the sections in the group sidebar menu. */
  menuOrder: string[];
}

/** Every section of the sidebar menu, in the starting order. */
export const MENU_SECTIONS = ["combined", "create", "chat", "connect", "games", "fun"] as const;

/** Sections that used to be in the menu on their own and now live inside another one (as tabs). */
export const MERGED_SECTIONS: Record<string, (typeof MENU_SECTIONS)[number]> = {
  heatmap: "combined",
  best: "combined",
  calendar: "combined",
  events: "create",
  wishlist: "create",
  assistant: "chat",
  squish: "fun",
};

export const DEFAULT_SETTINGS: Settings = {
  theme: "cottonCandy",
  customColor: "#ff8fab",
  highlightColor: "",
  mode: "system",
  calendarToys: true,
  squishTab: true,
  gamesTab: true,
  menuOrder: [...MENU_SECTIONS],
};

interface ThemeColors {
  accent: string;
  accentBright: string;
  accentSoft: string;
  themeSoft: string;
  chatMine: string;
}

export interface Theme {
  label: string;
  appName: string;
  strong: string;
  gradient: [string, string, string];
  glows: [RGB, RGB, RGB, RGB];
  /** Heatmap colors: everyone free, half busy, everyone busy. */
  heat: [RGB, RGB, RGB];
  light: ThemeColors;
  dark: ThemeColors;
}

export const THEMES: Record<PresetThemeId, Theme> = {
  cottonCandy: {
    label: "Cotton candy",
    appName: "#a78bfa",
    strong: "#8b5cf6",
    gradient: ["#0ea5e9", "#8b5cf6", "#ec4899"],
    glows: [[14, 165, 233], [236, 72, 153], [139, 92, 246], [96, 165, 250]],
    heat: [[219, 234, 254], [196, 181, 253], [244, 114, 182]],
    light: { accent: "#0369a1", accentBright: "#0ea5e9", accentSoft: "#e0f2fe", themeSoft: "#ede9fe", chatMine: "#ede9fe" },
    dark: { accent: "#7dd3fc", accentBright: "#7dd3fc", accentSoft: "#0c3a52", themeSoft: "#2e2550", chatMine: "#3b2a6b" },
  },
  ocean: {
    label: "Ocean",
    appName: "#5fb8d0",
    strong: "#0891b2",
    gradient: ["#22d3ee", "#3b82f6", "#6366f1"],
    glows: [[34, 211, 238], [59, 130, 246], [20, 184, 166], [99, 102, 241]],
    heat: [[224, 247, 250], [125, 211, 252], [37, 99, 235]],
    light: { accent: "#0e7490", accentBright: "#06b6d4", accentSoft: "#cffafe", themeSoft: "#cffafe", chatMine: "#cffafe" },
    dark: { accent: "#67e8f9", accentBright: "#67e8f9", accentSoft: "#083344", themeSoft: "#0f3a47", chatMine: "#164e63" },
  },
  peach: {
    label: "Peach",
    appName: "#f59e8b",
    strong: "#f97316",
    gradient: ["#fbbf24", "#fb923c", "#f472b6"],
    glows: [[251, 146, 60], [244, 114, 182], [251, 191, 36], [253, 186, 116]],
    heat: [[255, 241, 230], [253, 186, 116], [244, 114, 182]],
    light: { accent: "#c2410c", accentBright: "#fb923c", accentSoft: "#ffedd5", themeSoft: "#ffedd5", chatMine: "#ffedd5" },
    dark: { accent: "#fdba74", accentBright: "#fdba74", accentSoft: "#431407", themeSoft: "#3d2216", chatMine: "#5a2a17" },
  },
  matcha: {
    label: "Matcha",
    appName: "#8fbf6a",
    strong: "#65a30d",
    gradient: ["#a3e635", "#4ade80", "#2dd4bf"],
    glows: [[132, 204, 22], [74, 222, 128], [45, 212, 191], [190, 242, 100]],
    heat: [[240, 253, 244], [190, 242, 100], [22, 163, 74]],
    light: { accent: "#3f6212", accentBright: "#65a30d", accentSoft: "#ecfccb", themeSoft: "#ecfccb", chatMine: "#ecfccb" },
    dark: { accent: "#bef264", accentBright: "#bef264", accentSoft: "#1a2e05", themeSoft: "#233312", chatMine: "#2b3d14" },
  },
  pink: {
    label: "Pink",
    appName: "#f9a8d4",
    strong: "#ec4899",
    gradient: ["#f9a8d4", "#f472b6", "#fb7185"],
    glows: [[244, 114, 182], [251, 113, 133], [249, 168, 212], [236, 72, 153]],
    heat: [[253, 242, 248], [249, 168, 212], [219, 39, 119]],
    light: { accent: "#9d174d", accentBright: "#ec4899", accentSoft: "#fce7f3", themeSoft: "#fce7f3", chatMine: "#fce7f3" },
    dark: { accent: "#f9a8d4", accentBright: "#f9a8d4", accentSoft: "#500724", themeSoft: "#4a1d33", chatMine: "#6b2146" },
  },
};

export const THEME_IDS = Object.keys(THEMES) as PresetThemeId[];
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

type HSL = [number, number, number];

function hexToHsl(hex: string): HSL {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  if (max === min) return [0, 0, lightness * 100];
  const delta = max - min;
  const saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  const hue = max === r ? (g - b) / delta + (g < b ? 6 : 0) : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return [hue * 60, saturation * 100, lightness * 100];
}

function hslToRgb([hue, saturation, lightness]: HSL): RGB {
  const s = saturation / 100;
  const l = lightness / 100;
  const k = (n: number) => (n + hue / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const channel = (n: number) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
  return [channel(0), channel(8), channel(4)];
}

function hsl(hue: number, saturation: number, lightness: number): string {
  return `rgb(${hslToRgb([(hue + 360) % 360, saturation, lightness]).join(", ")})`;
}

/**
 * Builds a whole theme from one color: the same hue at different lightnesses for
 * text, buttons, and backgrounds, and neighboring hues for the glows and gradient.
 * Saturation is kept within a range so even gray or neon picks stay readable and soft.
 */
export function buildCustomTheme(hex: string): Theme {
  const [hue, rawSaturation] = hexToHsl(HEX_COLOR.test(hex) ? hex : DEFAULT_SETTINGS.customColor);
  const saturation = Math.min(Math.max(rawSaturation, 25), 85);
  const shift = (degrees: number) => (hue + degrees + 360) % 360;
  return {
    label: "Custom",
    appName: hsl(hue, saturation, 72),
    strong: hsl(hue, saturation, 55),
    gradient: [hsl(shift(-30), saturation, 62), hsl(hue, saturation, 58), hsl(shift(30), saturation, 64)],
    glows: [shift(-30), hue, shift(30), shift(60)].map((h) => hslToRgb([h, saturation, 60])) as Theme["glows"],
    heat: [hslToRgb([hue, saturation, 95]), hslToRgb([shift(15), saturation, 78]), hslToRgb([shift(30), saturation, 55])],
    light: {
      accent: hsl(hue, saturation, 30),
      accentBright: hsl(hue, saturation, 50),
      accentSoft: hsl(hue, saturation, 93),
      themeSoft: hsl(hue, saturation, 93),
      chatMine: hsl(hue, saturation, 92),
    },
    dark: {
      accent: hsl(hue, saturation, 75),
      accentBright: hsl(hue, saturation, 75),
      accentSoft: hsl(hue, saturation, 15),
      themeSoft: hsl(hue, saturation, 18),
      chatMine: hsl(hue, saturation, 24),
    },
  };
}

/** The theme to paint with: a preset, or one built from the custom color. */
export function themeFor(settings: Settings): Theme {
  return settings.theme === "custom" ? buildCustomTheme(settings.customColor) : THEMES[settings.theme];
}
const MODES: Mode[] = ["system", "light", "dark"];
const STORAGE_KEY = "busy.settings";

/**
 * Keeps a saved menu order usable: drops unknown or repeated sections and adds
 * any missing ones (like a section added in a later version) at the end.
 */
export function sanitizeMenuOrder(raw: unknown): string[] {
  const known: readonly string[] = MENU_SECTIONS;
  // Sections that were merged into another keep their place, so the person's order is respected.
  const renamed = Array.isArray(raw) ? raw.map((id) => (typeof id === "string" ? (MERGED_SECTIONS[id] ?? id) : id)) : [];
  const saved = renamed.filter((id): id is string => typeof id === "string" && known.includes(id));
  const unique = saved.filter((id, index) => saved.indexOf(id) === index);
  return [...unique, ...MENU_SECTIONS.filter((id) => !unique.includes(id))];
}

/** Returns a copy of `order` with the item at `from` moved to position `to`. */
export function moveItem<T>(order: T[], from: number, to: number): T[] {
  const result = [...order];
  const [item] = result.splice(from, 1);
  result.splice(Math.max(0, Math.min(to, result.length)), 0, item);
  return result;
}

/** Fills in anything missing or unrecognized with the defaults, so old or damaged data can't break the app. */
export function sanitizeSettings(raw: unknown): Settings {
  const value = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof Settings, unknown>>;
  return {
    theme:
      value.theme === "custom" || THEME_IDS.includes(value.theme as PresetThemeId)
        ? (value.theme as ThemeId)
        : DEFAULT_SETTINGS.theme,
    customColor:
      typeof value.customColor === "string" && HEX_COLOR.test(value.customColor)
        ? value.customColor.toLowerCase()
        : DEFAULT_SETTINGS.customColor,
    highlightColor:
      typeof value.highlightColor === "string" && HEX_COLOR.test(value.highlightColor)
        ? value.highlightColor.toLowerCase()
        : DEFAULT_SETTINGS.highlightColor,
    mode: MODES.includes(value.mode as Mode) ? (value.mode as Mode) : DEFAULT_SETTINGS.mode,
    calendarToys: typeof value.calendarToys === "boolean" ? value.calendarToys : DEFAULT_SETTINGS.calendarToys,
    squishTab: typeof value.squishTab === "boolean" ? value.squishTab : DEFAULT_SETTINGS.squishTab,
    gamesTab: typeof value.gamesTab === "boolean" ? value.gamesTab : DEFAULT_SETTINGS.gamesTab,
    menuOrder: sanitizeMenuOrder(value.menuOrder),
  };
}

let current: Settings = DEFAULT_SETTINGS;
let isDark = false;

// In dark mode, "everyone free" blends into the dark background instead of glowing white.
const DARK_FREE: RGB = [70, 70, 70];

/** The heatmap's three colors for the current theme and mode. */
export function heatStops(): RGB[] {
  const [free, half, busy] = themeFor(current).heat;
  return [isDark ? DARK_FREE : free, half, busy];
}

export function getSettings(): Settings {
  return current;
}

export function loadLocalSettings(): Settings {
  try {
    return sanitizeSettings(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null"));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function saveLocalSettings(settings: Settings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // The account copy in Firestore still has them.
  }
}

let darkQuery: MediaQueryList | null = null;

/** Whether the computer is set to dark mode, re-applying the theme if that changes while "System" is chosen. */
function systemPrefersDark(): boolean {
  if (!darkQuery && typeof window !== "undefined" && window.matchMedia) {
    darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
    darkQuery.addEventListener("change", () => {
      if (current.mode === "system") applySettings(current);
    });
  }
  return darkQuery?.matches ?? false;
}

/**
 * The strong highlight color and its soft tint (for backgrounds behind selected things),
 * made from the one color a person picked; null when they haven't picked one.
 */
export function highlightColors(color: string, dark: boolean): { strong: string; soft: string } | null {
  if (!HEX_COLOR.test(color)) return null;
  const [hue, saturation] = hexToHsl(color);
  const tint = Math.min(Math.max(saturation, 25), 85);
  return { strong: color.toLowerCase(), soft: hsl(hue, tint, dark ? 18 : 93) };
}

/** Paints the page with these settings: light or dark, and the theme's colors. */
export function applySettings(settings: Settings): void {
  current = settings;
  const dark = settings.mode === "dark" || (settings.mode === "system" && systemPrefersDark());
  isDark = dark;
  const theme = themeFor(settings);
  const colors = dark ? theme.dark : theme.light;
  const root = document.documentElement;
  root.dataset.mode = dark ? "dark" : "light";
  const glowStrength = dark ? 0.08 : 0.13;
  const vars: Record<string, string> = {
    "--accent": colors.accent,
    "--accent-bright": colors.accentBright,
    "--accent-soft": colors.accentSoft,
    "--button-text": theme.light.accent,
    "--theme-soft": colors.themeSoft,
    "--theme-strong": theme.strong,
    // The theme's own colors, which stay put when a highlight color replaces the two above.
    "--theme-base-soft": colors.themeSoft,
    "--theme-base-strong": theme.strong,
    "--theme-gradient": `linear-gradient(135deg, ${theme.gradient.join(", ")})`,
    "--chat-mine": colors.chatMine,
    "--app-name": theme.appName,
    "--heat-legend": `linear-gradient(to right, ${heatStops().map((rgb) => `rgb(${rgb.join(", ")})`).join(", ")})`,
  };
  // A highlight color of their own replaces the theme's: the strong color itself, and a soft tint of it.
  const highlight = highlightColors(settings.highlightColor, dark);
  if (highlight) {
    vars["--theme-strong"] = highlight.strong;
    vars["--theme-soft"] = highlight.soft;
  }
  theme.glows.forEach((rgb, i) => (vars[`--glow-${i + 1}`] = `rgba(${rgb.join(", ")}, ${glowStrength})`));
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
}

/** Applies and remembers new settings, in this browser and (when signed in) on the account. */
export async function updateSettings(settings: Settings, db?: Firestore, uid?: string): Promise<void> {
  applySettings(settings);
  saveLocalSettings(settings);
  if (db && uid) await setDoc(doc(db, "users", uid, "settings", "preferences"), settings);
}

/** Loads the account's saved settings, if any, and applies them. */
export async function syncSettingsFromAccount(db: Firestore, uid: string): Promise<Settings> {
  const snapshot = await getDoc(doc(db, "users", uid, "settings", "preferences"));
  if (snapshot.exists()) {
    const settings = sanitizeSettings(snapshot.data());
    applySettings(settings);
    saveLocalSettings(settings);
  }
  return current;
}
