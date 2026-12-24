// The notes of each style of music, generated from a seed. A loop is a list of notes placed on a grid of sixteenth notes.

import {
  chordNotes,
  hashString,
  scaleNote,
  seededRandom,
  type MusicStyle,
  type ScaleName,
} from "./kartSynthTheory";

export type VoiceName = "lead" | "bass" | "pad" | "bell" | "kick" | "snare" | "hat";

export interface MusicNote {
  /** Which sixteenth-note step of the loop the note starts on. */
  step: number;
  voice: VoiceName;
  /** MIDI note number (ignored by the drums). */
  midi: number;
  /** How many steps it lasts. */
  length: number;
  /** 0 to 1. */
  velocity: number;
}

export interface MusicLoop {
  style: MusicStyle;
  bpm: number;
  /** How many sixteenth-note steps the loop lasts before it starts over. */
  steps: number;
  /** Sorted by step. */
  notes: MusicNote[];
}

export const STEPS_PER_BAR = 16;
export const LOOP_BARS = 8;

interface StyleRecipe {
  bpm: number;
  root: number;
  scale: ScaleName;
  /** Chord roots as scale degrees, one per bar for four bars; the loop plays them twice with variation. */
  progressions: number[][];
  /** Which sixteenth-note steps of a bar the kick plays on. */
  kick: number[];
  snare: number[];
  /** Steps the hat plays on. */
  hat: number[];
  /** How the bass plays through a bar: steps and how many semitones above the chord root. */
  bass: { step: number; octave: number; length: number }[];
  /** Steps of the bar where the lead may play; chosen from the chord notes. */
  leadSteps: number[];
  /** Whether the lead uses the bell voice instead (for sparkly styles). */
  leadVoice: "lead" | "bell";
  /** The chance a lead step is played. */
  leadDensity: number;
  /** Whether a pad plays a held chord each bar. */
  pad: boolean;
}

const RECIPES: Record<MusicStyle, StyleRecipe> = {
  meadow: {
    bpm: 134,
    root: 60,
    scale: "major",
    progressions: [
      [0, 4, 5, 3],
      [0, 5, 3, 4],
    ],
    kick: [0, 8, 10],
    snare: [4, 12],
    hat: [2, 6, 10, 14],
    bass: [
      { step: 0, octave: -24, length: 2 },
      { step: 3, octave: -12, length: 1 },
      { step: 6, octave: -24, length: 2 },
      { step: 8, octave: -24, length: 2 },
      { step: 11, octave: -12, length: 1 },
      { step: 14, octave: -24, length: 2 },
    ],
    leadSteps: [0, 2, 3, 4, 6, 8, 10, 11, 12, 14],
    leadVoice: "lead",
    leadDensity: 0.8,
    pad: false,
  },
  desert: {
    bpm: 118,
    root: 57,
    scale: "phrygianDominant",
    progressions: [
      [0, 0, 1, 0],
      [0, 3, 1, 0],
    ],
    kick: [0, 7, 10],
    snare: [4, 12],
    hat: [0, 2, 4, 6, 8, 10, 12, 14],
    bass: [
      { step: 0, octave: -24, length: 3 },
      { step: 4, octave: -24, length: 1 },
      { step: 7, octave: -12, length: 2 },
      { step: 10, octave: -24, length: 2 },
      { step: 13, octave: -24, length: 1 },
    ],
    leadSteps: [0, 3, 4, 7, 8, 10, 12, 15],
    leadVoice: "lead",
    leadDensity: 0.7,
    pad: false,
  },
  snow: {
    bpm: 112,
    root: 62,
    scale: "lydian",
    progressions: [
      [0, 4, 1, 5],
      [0, 2, 3, 4],
    ],
    kick: [0, 10],
    snare: [8],
    hat: [4, 12],
    bass: [
      { step: 0, octave: -24, length: 6 },
      { step: 8, octave: -24, length: 6 },
    ],
    leadSteps: [0, 2, 4, 6, 8, 10, 12, 14],
    leadVoice: "bell",
    leadDensity: 0.6,
    pad: true,
  },
  night: {
    bpm: 126,
    root: 57,
    scale: "minor",
    progressions: [
      [0, 5, 2, 6],
      [0, 3, 5, 4],
    ],
    kick: [0, 4, 8, 12],
    snare: [4, 12],
    hat: [2, 6, 10, 14],
    bass: Array.from({ length: 16 }, (_, i) => ({ step: i, octave: -24, length: 1 })),
    leadSteps: [0, 3, 6, 8, 11, 14],
    leadVoice: "lead",
    leadDensity: 0.55,
    pad: true,
  },
};

/** The tempo of a style in beats per minute. */
export const styleTempo = (style: MusicStyle): number => RECIPES[style].bpm;

/** Builds the 8-bar loop for a style. The same style and seed always give the same notes. */
export function generateLoop(style: MusicStyle, seed: number): MusicLoop {
  const recipe = RECIPES[style];
  const random = seededRandom(seed ^ hashString(style));
  const progression = recipe.progressions[Math.floor(random() * recipe.progressions.length)];
  const notes: MusicNote[] = [];
  let previousLead = 0;

  for (let bar = 0; bar < LOOP_BARS; bar++) {
    const base = bar * STEPS_PER_BAR;
    const degree = progression[bar % progression.length];
    const chord = chordNotes(recipe.root, recipe.scale, degree, 4);
    const second = bar >= LOOP_BARS / 2;
    const lastBar = bar === LOOP_BARS - 1;

    for (const step of recipe.kick) notes.push({ step: base + step, voice: "kick", midi: 0, length: 1, velocity: step === 0 ? 1 : 0.8 });
    for (const step of recipe.snare) notes.push({ step: base + step, voice: "snare", midi: 0, length: 1, velocity: 0.85 });
    for (const step of recipe.hat) notes.push({ step: base + step, voice: "hat", midi: 0, length: 1, velocity: step % 4 === 2 ? 0.6 : 0.4 });
    // A drum fill at the end of the loop leads back to the start.
    if (lastBar) for (const step of [13, 14, 15]) notes.push({ step: base + step, voice: "snare", midi: 0, length: 1, velocity: 0.5 + (step - 13) * 0.15 });

    const bassRoot = scaleNote(recipe.root, recipe.scale, degree);
    for (const hit of recipe.bass) {
      const jump = style === "night" && hit.step % 4 === 3 ? 12 : 0;
      notes.push({ step: base + hit.step, voice: "bass", midi: bassRoot + hit.octave + jump, length: hit.length, velocity: 0.9 });
    }

    if (recipe.pad) for (const midi of chord.slice(0, 3)) notes.push({ step: base, voice: "pad", midi: midi - 12, length: STEPS_PER_BAR, velocity: 0.5 });

    // The lead wanders through the chord's notes and the scale around them; the second half climbs an octave for lift.
    for (const step of recipe.leadSteps) {
      if (random() > recipe.leadDensity) continue;
      const pick = Math.floor(random() * (chord.length + 1));
      const midi = pick < chord.length ? chord[pick] + 12 : scaleNote(recipe.root, recipe.scale, degree + 1 + Math.floor(random() * 5)) + 12;
      // Avoid the same note over and over: nudge a repeat to the next chord tone.
      const finalMidi = midi === previousLead ? chord[(pick + 1) % chord.length] + 12 : midi;
      previousLead = finalMidi;
      notes.push({ step: base + step, voice: recipe.leadVoice, midi: finalMidi + (second ? 12 : 0), length: 2, velocity: 0.55 + random() * 0.3 });
    }
  }

  notes.sort((a, b) => a.step - b.step);
  return { style, bpm: recipe.bpm, steps: LOOP_BARS * STEPS_PER_BAR, notes };
}

/** The star's theme: a fast rising and falling arpeggio, as the MIDI note for each sixteenth step (repeats). */
export function starArpeggioNote(step: number): number {
  const pattern = [0, 4, 7, 12, 16, 12, 7, 4];
  return 72 + pattern[((step % pattern.length) + pattern.length) % pattern.length] + (Math.floor(step / 32) % 2 === 1 ? 2 : 0);
}
