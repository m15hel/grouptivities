// The sounds of "Gulp", synthesized on the spot with the Web Audio API (no sound files).
// Everything is quiet enough to stay pleasant through long slurping, and every call silently does nothing
// when sound is off or the browser has no audio.

import { slurpSound, type Blip, type SlurpSound } from "./oceanSlurpVoices";
import type { OceanAudio } from "./oceanTypes";

const MASTER_VOLUME = 0.25;
const NOISE_SECONDS = 2;
/** Time constants (seconds) for easing the slurp in and out. */
const FADE_IN = 0.07;
const FADE_OUT = 0.08;
const FADE_OUT_SECONDS = 0.5;
/** Smaller changes in straw size than this aren't worth retuning the slurp for. */
const SWIRL_STEP = 0.02;

const TREASURE_NOTES = [1319, 1568, 2093, 2637];
const SELL_NOTES = [988, 1319, 988, 1319, 1760];
const UPGRADE_NOTES = [392, 494, 587, 784, 988];
/** The victory tune as [pitch in Hz, start in seconds, length in seconds]. */
const VICTORY_TUNE: readonly (readonly [number, number, number])[] = [
  [523, 0, 0.18],
  [659, 0.16, 0.18],
  [784, 0.32, 0.18],
  [1047, 0.48, 0.38],
  [880, 0.88, 0.18],
  [1047, 1.04, 0.18],
  [1175, 1.2, 0.38],
  [988, 1.6, 0.18],
  [1175, 1.76, 0.18],
  [1319, 1.92, 0.9],
  [1047, 1.92, 0.9],
  [784, 1.92, 0.9],
];

type AudioContextConstructor = new () => AudioContext;

type ToneOptions = Blip;

/** The looping slurp while it is sounding. */
interface SlurpVoice {
  sources: (AudioBufferSourceNode | OscillatorNode)[];
  noise: AudioBufferSourceNode;
  filter: BiquadFilterNode;
  rumbleGain: GainNode;
  output: GainNode;
  swirl: number;
  pace: number;
  strawId: string;
  /** What this straw sounds like, and how many of its silly noises have played. */
  sound: SlurpSound;
  turn: number;
  /** The slow oscillators that make it gurgle, with the rate each has at an ordinary pace. */
  gurgles: readonly (readonly [OscillatorNode, number])[];
  nextNoiseAt: number;
}

/** The slurp's two gurgles, in wobbles a second at an ordinary pace. */
const PITCH_GURGLE_HZ = 8.5;
const LOUDNESS_GURGLE_HZ = 5.3;

/** Aims the slurp's sound at a straw: bigger is deeper and fuller, and a faster pace gurgles quicker. */
function tune(c: AudioContext, voice: SlurpVoice, swirl: number, pace: number, strawId: string): void {
  const now = c.currentTime;
  const sound = slurpSound(strawId);
  voice.strawId = strawId;
  voice.sound = sound;
  voice.filter.Q.value = sound.sharpness;
  voice.swirl = swirl;
  voice.pace = pace;
  for (const [gurgle, rate] of voice.gurgles) gurgle.frequency.setTargetAtTime(rate * pace, now, FADE_IN);
  voice.noise.playbackRate.setTargetAtTime(1.1 - 0.45 * swirl, now, FADE_IN);
  voice.filter.frequency.setTargetAtTime((1100 - 650 * swirl) * sound.pitch, now, FADE_IN);
  voice.rumbleGain.gain.setTargetAtTime(0.1 + 0.4 * swirl, now, FADE_IN);
  voice.output.gain.setTargetAtTime((0.3 + 0.2 * swirl) * sound.noise, now, FADE_IN);
}

export function createOceanAudio(): OceanAudio {
  let enabled = true;
  let disposed = false;
  let ctx: AudioContext | null = null;
  /** Everything plays through this; dropping it cuts off even notes that are already scheduled. */
  let master: GainNode | null = null;
  let voice: SlurpVoice | null = null;

  function context(): AudioContext | null {
    if (disposed || !enabled) return null;
    if (!ctx) {
      try {
        const win = window as unknown as { AudioContext?: AudioContextConstructor; webkitAudioContext?: AudioContextConstructor };
        const Ctor = win.AudioContext ?? win.webkitAudioContext;
        if (!Ctor) return null;
        ctx = new Ctor();
      } catch {
        return null;
      }
    }
    if (ctx.state === "suspended") {
      try {
        void ctx.resume()?.catch(() => undefined);
      } catch {
        // Resuming can fail before a user gesture; the next sound tries again.
      }
    }
    return ctx;
  }

  function output(c: AudioContext): GainNode {
    if (!master) {
      master = c.createGain();
      master.gain.value = MASTER_VOLUME;
      master.connect(c.destination);
    }
    return master;
  }

  function tone(c: AudioContext, options: ToneOptions): void {
    const { wave, hz, endHz, seconds, volume, at = 0 } = options;
    const start = c.currentTime + at;
    const end = start + seconds;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(hz, start);
    if (endHz) osc.frequency.exponentialRampToValueAtTime(endHz, end);
    // A very short attack avoids a click at the start of each note.
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain);
    gain.connect(output(c));
    osc.start(start);
    osc.stop(end + 0.02);
  }

  /** Feeds a slow oscillator into a setting so it wobbles by up to `depth` either way. */
  function wobble(c: AudioContext, hz: number, depth: number, target: AudioParam): OscillatorNode {
    const osc = c.createOscillator();
    const amount = c.createGain();
    osc.frequency.value = hz;
    amount.gain.value = depth;
    osc.connect(amount);
    amount.connect(target);
    return osc;
  }

  function startSlurp(c: AudioContext, swirl: number, pace: number, strawId: string): SlurpVoice {
    const length = Math.max(1, Math.floor(c.sampleRate * NOISE_SECONDS));
    const buffer = c.createBuffer(1, length, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;

    const noise = c.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    // The slurp: a narrow band of noise whose pitch gurgles up and down.
    const filter = c.createBiquadFilter();
    filter.type = "bandpass";
    const gurgle = c.createGain();
    gurgle.gain.value = 0.8;
    // The body underneath: only the low part of the same noise.
    const rumbleFilter = c.createBiquadFilter();
    rumbleFilter.type = "lowpass";
    rumbleFilter.frequency.value = 220;
    const rumbleGain = c.createGain();
    rumbleGain.gain.value = 0;
    const level = c.createGain();
    level.gain.value = 0;

    noise.connect(filter);
    filter.connect(gurgle);
    gurgle.connect(level);
    noise.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(level);
    level.connect(output(c));

    const pitchGurgle = wobble(c, PITCH_GURGLE_HZ, 220, filter.frequency);
    const loudnessGurgle = wobble(c, LOUDNESS_GURGLE_HZ, 0.25, gurgle.gain);
    const sources = [noise, pitchGurgle, loudnessGurgle];
    for (const source of sources) source.start();
    const gurgles = [[pitchGurgle, PITCH_GURGLE_HZ], [loudnessGurgle, LOUDNESS_GURGLE_HZ]] as const;
    const started: SlurpVoice = {
      sources, noise, filter, rumbleGain, output: level, swirl, pace, gurgles,
      strawId, sound: slurpSound(strawId), turn: 0, nextNoiseAt: c.currentTime,
    };
    tune(c, started, swirl, pace, strawId);
    return started;
  }

  /** The straw's silly noises, at slightly uneven moments that come closer together with a faster pace. */
  function sillyNoise(c: AudioContext, slurping: SlurpVoice): void {
    if (c.currentTime < slurping.nextNoiseAt) return;
    const { sound, pace, swirl, turn } = slurping;
    slurping.turn += 1;
    slurping.nextNoiseAt = c.currentTime + (sound.every * (0.8 + Math.random() * 0.4)) / pace;
    // Notes get a little shorter too, so quick ones don't pile into a blur.
    const quicken = Math.sqrt(pace);
    for (const blip of sound.notes(turn, Math.random(), swirl)) {
      tone(c, { ...blip, seconds: blip.seconds / quicken, at: (blip.at ?? 0) / quicken });
    }
  }

  function stopSlurp(c: AudioContext): void {
    const ending = voice;
    voice = null;
    if (!ending) return;
    const now = c.currentTime;
    ending.output.gain.cancelScheduledValues(now);
    ending.output.gain.setTargetAtTime(0, now, FADE_OUT);
    for (const source of ending.sources) source.stop(now + FADE_OUT_SECONDS);
  }

  /** Runs a sound, swallowing any audio error so the game never breaks over sound. */
  function safely(action: () => void): void {
    try {
      action();
    } catch {
      // Audio is a nicety; ignore failures.
    }
  }

  function play(sound: (c: AudioContext) => void): void {
    const c = context();
    if (c) safely(() => sound(c));
  }

  /** Cuts off all sound at once. */
  function silence(): void {
    if (ctx && voice) {
      const c = ctx;
      safely(() => stopSlurp(c));
    }
    voice = null;
    const dropped = master;
    master = null;
    safely(() => dropped?.disconnect());
  }

  function notes(c: AudioContext, pitches: readonly number[], spacing: number, options: Omit<ToneOptions, "hz" | "at">): void {
    pitches.forEach((hz, i) => tone(c, { ...options, hz, at: i * spacing }));
  }

  return {
    setEnabled(on) {
      enabled = on;
      if (!on) silence();
    },
    slurp(isDrinking, swirl, pace = 1, strawId = "") {
      if (!isDrinking) {
        // Never create an audio context just to be quiet.
        const c = ctx;
        if (c && voice) safely(() => stopSlurp(c));
        return;
      }
      const size = Number.isFinite(swirl) ? Math.min(1, Math.max(0, swirl)) : 0;
      play((c) => {
        if (!voice) voice = startSlurp(c, size, pace, strawId);
        else if (Math.abs(size - voice.swirl) >= SWIRL_STEP || pace !== voice.pace || strawId !== voice.strawId) {
          tune(c, voice, size, pace, strawId);
        }
        sillyNoise(c, voice);
      });
    },
    treasure() {
      play((c) => {
        notes(c, TREASURE_NOTES, 0.07, { wave: "sine", seconds: 0.35, volume: 0.3 });
        tone(c, { wave: "sine", hz: TREASURE_NOTES[3] * 1.5, seconds: 0.5, volume: 0.08, at: 0.28 });
      });
    },
    sell() {
      play((c) => notes(c, SELL_NOTES, 0.065, { wave: "triangle", seconds: 0.12, volume: 0.35 }));
    },
    upgrade() {
      play((c) => {
        notes(c, UPGRADE_NOTES, 0.09, { wave: "triangle", seconds: 0.22, volume: 0.35 });
        tone(c, { wave: "sine", hz: 1568, seconds: 0.6, volume: 0.2, at: UPGRADE_NOTES.length * 0.09 });
      });
    },
    victory() {
      play((c) => {
        for (const [hz, at, seconds] of VICTORY_TUNE) tone(c, { wave: "triangle", hz, at, seconds, volume: 0.25 });
      });
    },
    dispose() {
      if (disposed) return;
      silence();
      disposed = true;
      const closing = ctx;
      ctx = null;
      safely(() => void closing?.close()?.catch(() => undefined));
    },
  };
}
