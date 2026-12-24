// What each straw in "Gulp" sounds like while slurping: how the sucking noise itself is shaped, and the silly
// noises that play over it. Everything is made from simple tones, so there are no sound files.

/** One short note: a pitch that may slide to another, starting `at` seconds from now. */
export interface Blip {
  wave: OscillatorType;
  hz: number;
  endHz?: number;
  seconds: number;
  volume: number;
  at?: number;
}

export interface SlurpSound {
  /** How loud the sucking noise is, compared with an ordinary slurp. */
  noise: number;
  /** How narrow and whistly the noise is: low is a broad gush, high is a thin squeal. */
  sharpness: number;
  /** Shifts the noise higher (above 1) or lower (below 1). */
  pitch: number;
  /** Seconds between silly noises at the first straw's pace. */
  every: number;
  /** The notes of silly noise number `turn`. `random` is from 0 to 1, so no two are quite alike. */
  notes(turn: number, random: number, swirl: number): Blip[];
}

/** Little rising bubbles: what an unknown straw sounds like. */
const PLAIN: SlurpSound = {
  noise: 1,
  sharpness: 3,
  pitch: 1,
  every: 0.13,
  notes: (_turn, random, swirl) => {
    const hz = (520 - 300 * swirl) * (0.7 + random * 0.8);
    return [{ wave: "sine", hz, endHz: hz * 1.8, seconds: 0.07, volume: 0.12 }];
  },
};

const SOUNDS: Readonly<Record<string, SlurpSound>> = {
  // A thin, squeaky little straw.
  plastic: {
    noise: 1.25,
    sharpness: 9,
    pitch: 2.1,
    every: 0.24,
    notes: (turn, random) => [
      { wave: "triangle", hz: 1250 + random * 300, endHz: turn % 2 === 0 ? 2300 : 900, seconds: 0.09, volume: 0.19 },
    ],
  },
  // Springy boings from its accordion bends.
  bendy: {
    noise: 0.7,
    sharpness: 5,
    pitch: 1.35,
    every: 0.34,
    notes: (_turn, random) => {
      const low = 160 + random * 60;
      return [
        { wave: "sine", hz: low, endHz: low * 3.2, seconds: 0.09, volume: 0.2 },
        { wave: "sine", hz: low * 3, endHz: low * 1.4, seconds: 0.13, volume: 0.14, at: 0.09 },
      ];
    },
  },
  // Tapioca pearls popping up the straw.
  boba: {
    noise: 0.75,
    sharpness: 3.5,
    pitch: 1,
    every: 0.15,
    notes: (_turn, random) => {
      const hz = 380 + random * 320;
      return [
        { wave: "sine", hz, endHz: hz * 2.4, seconds: 0.045, volume: 0.22 },
        { wave: "sine", hz: hz * 0.75, endHz: hz * 1.7, seconds: 0.04, volume: 0.14, at: 0.06 },
      ];
    },
  },
  // A slide whistle whooping round the loops, up and then down.
  loopy: {
    noise: 0.65,
    sharpness: 6,
    pitch: 1.5,
    every: 0.3,
    notes: (turn, random) => {
      const [from, to] = turn % 2 === 0 ? [520, 1500] : [1400, 560];
      return [
        { wave: "sine", hz: from + random * 80, endHz: to, seconds: 0.22, volume: 0.18 },
        { wave: "triangle", hz: (from + random * 80) / 2, endHz: to / 2, seconds: 0.22, volume: 0.05 },
      ];
    },
  },
  // Hollow knocks on bamboo, high and low by turns.
  bamboo: {
    noise: 0.6,
    sharpness: 4,
    pitch: 0.85,
    every: 0.21,
    notes: (turn, random) => {
      const hz = (turn % 2 === 0 ? 330 : 440) * (0.97 + random * 0.06);
      return [
        { wave: "triangle", hz, endHz: hz * 0.9, seconds: 0.075, volume: 0.23 },
        { wave: "sine", hz: hz * 2.7, seconds: 0.03, volume: 0.07 },
      ];
    },
  },
  // A broad gush of water, with the rubber duck squeaking every few gulps.
  hose: {
    noise: 0.8,
    sharpness: 0.8,
    pitch: 1.25,
    every: 0.18,
    notes: (turn, random) => {
      if (turn % 4 !== 1) {
        const hz = 240 + random * 200;
        return [{ wave: "sine", hz, endHz: hz * 1.6, seconds: 0.06, volume: 0.1 }];
      }
      return [
        { wave: "sawtooth", hz: 760, endHz: 1150, seconds: 0.07, volume: 0.07 },
        { wave: "sawtooth", hz: 1100, endHz: 700, seconds: 0.1, volume: 0.06, at: 0.085 },
      ];
    },
  },
  // Oom-pah: a low parp, then two higher ones.
  tuba: {
    noise: 0.5,
    sharpness: 2,
    pitch: 0.7,
    every: 0.27,
    notes: (turn) => {
      const oom = turn % 2 === 0;
      const hz = oom ? (turn % 4 === 0 ? 87 : 65) : 131;
      const parp: Blip = { wave: "sawtooth", hz, endHz: hz * 0.97, seconds: oom ? 0.2 : 0.13, volume: 0.17 };
      const body: Blip = { wave: "triangle", hz: hz * 2, seconds: parp.seconds, volume: 0.15 };
      return oom ? [parp, body] : [parp, body, { ...body, hz: hz * 2.5, volume: 0.08 }];
    },
  },
  // A deep, wet monster gurgling in its throat.
  kraken: {
    noise: 0.85,
    sharpness: 5.5,
    pitch: 0.5,
    every: 0.3,
    notes: (turn, random) => {
      const growl = 95 + random * 35;
      return [
        { wave: "sawtooth", hz: growl, endHz: growl * 0.55, seconds: 0.3, volume: 0.13 },
        { wave: "sine", hz: turn % 3 === 0 ? 300 : 170, endHz: 55, seconds: 0.18, volume: 0.22, at: 0.07 },
        { wave: "sine", hz: 90 + random * 90, endHz: 260, seconds: 0.09, volume: 0.12, at: 0.2 },
      ];
    },
  },
};

export const slurpSound = (strawId: string): SlurpSound => SOUNDS[strawId] ?? PLAIN;
