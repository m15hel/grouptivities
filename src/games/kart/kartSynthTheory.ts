// The small pieces of music theory and randomness the kart sound is built from. All of it is pure, so it can be tested without any audio.

export type MusicStyle = "meadow" | "desert" | "snow" | "night";

export const MUSIC_STYLES: readonly MusicStyle[] = ["meadow", "desert", "snow", "night"];

/** Semitone steps from the root for each scale used by the music. */
export const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  phrygianDominant: [0, 1, 4, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
} as const;

export type ScaleName = keyof typeof SCALES;

/** The frequency in Hz of a MIDI note number (69 is A at 440 Hz). */
export const midiToFrequency = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** The MIDI note for a scale degree (0 is the root, 7 is an octave up). Negative degrees go below the root. */
export function scaleNote(root: number, scale: ScaleName, degree: number): number {
  const steps = SCALES[scale];
  const octave = Math.floor(degree / steps.length);
  const index = degree - octave * steps.length;
  return root + octave * 12 + steps[index];
}

/** The notes of a chord built from stacked thirds on a scale degree: `size` 3 is a triad, 4 adds a seventh. */
export function chordNotes(root: number, scale: ScaleName, degree: number, size = 3): number[] {
  return Array.from({ length: size }, (_, i) => scaleNote(root, scale, degree + i * 2));
}

/** A small seeded random number generator (mulberry32), so a track's music is the same every time. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A stable number for a piece of text (FNV-1a), used to pick a style and a seed from a track id. */
export function hashString(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Words in track ids that point at a style. Checked in order, so more specific words come first. */
const STYLE_HINTS: [string, MusicStyle][] = [
  ["meadow", "meadow"],
  ["grass", "meadow"],
  ["garden", "meadow"],
  ["forest", "meadow"],
  ["desert", "desert"],
  ["dune", "desert"],
  ["canyon", "desert"],
  ["sand", "desert"],
  ["snow", "snow"],
  ["frost", "snow"],
  ["ice", "snow"],
  ["glacier", "snow"],
  ["night", "night"],
  ["harbor", "night"],
  ["neon", "night"],
  ["city", "night"],
];

/** Which style of music a track gets: by a word in its id, otherwise by a hash of the id. */
export function resolveMusicStyle(themeId: string): MusicStyle {
  const id = themeId.toLowerCase();
  for (const [word, style] of STYLE_HINTS) if (id.includes(word)) return style;
  return MUSIC_STYLES[hashString(id) % MUSIC_STYLES.length];
}
