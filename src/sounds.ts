// Squish sounds for the toys: a soft squish and a little giggle, made on the spot with
// the Web Audio API. All four toys share Glowy's giggle.

const SOUND_KEY = "busy.squishSound";
const VOLUME = 0.2;

let context: AudioContext | null = null;

export function soundsEnabled(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSoundsEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_KEY, enabled ? "on" : "off");
  } catch {
    // Not remembering this just means sound is back on next visit.
  }
}

/** The shared audio context, created on the first squish (browsers only allow sound after a click). */
export function audio(): AudioContext | null {
  if (!context) {
    const AudioContextClass = window.AudioContext;
    if (!AudioContextClass) return null;
    context = new AudioContextClass();
  }
  if (context.state === "suspended") void context.resume();
  return context;
}

export interface Voice {
  wave: OscillatorType;
  /** Pitch path in Hz, spread evenly over the sound's length. */
  pitches: number[];
  seconds: number;
  /** When to start, in seconds after the squish. */
  at?: number;
  volume?: number;
}

/** Turns a sound up quickly and lets it fade, starting `at` seconds from now. */
function envelope(ctx: AudioContext, start: number, seconds: number, volume: number): GainNode {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(0.02, seconds / 4));
  gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  return gain;
}

export function voice(ctx: AudioContext, { wave, pitches, seconds, at = 0, volume = VOLUME }: Voice): void {
  const start = ctx.currentTime + at;
  const oscillator = ctx.createOscillator();
  oscillator.type = wave;
  pitches.forEach((pitch, index) => {
    const time = start + (seconds * index) / Math.max(pitches.length - 1, 1);
    if (index === 0) oscillator.frequency.setValueAtTime(pitch, time);
    else oscillator.frequency.exponentialRampToValueAtTime(pitch, time);
  });
  const gain = envelope(ctx, start, seconds, volume);
  oscillator.connect(gain).connect(ctx.destination);
  oscillator.start(start);
  oscillator.stop(start + seconds + 0.05);
}

/** A puff of filtered noise: the squish of the toy itself. */
export function breath(ctx: AudioContext, seconds: number, centerHz: number, volume: number, at = 0): void {
  const start = ctx.currentTime + at;
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = centerHz;
  filter.Q.value = 0.9;
  source.connect(filter).connect(envelope(ctx, start, seconds, volume)).connect(ctx.destination);
  source.start(start);
}

/** Glowy's giggle: three bright little blips, "he-he-he". */
function giggle(ctx: AudioContext): void {
  [0, 0.1, 0.2].forEach((at, i) =>
    voice(ctx, { wave: "triangle", pitches: [760 + i * 60, 980 + i * 60, 820 + i * 60], seconds: 0.08, at, volume: VOLUME * 0.8 }),
  );
}

/** Plays the squish and the giggle, unless sounds are turned off. Every toy sounds the same. */
export function playToySound(): void {
  if (!soundsEnabled()) return;
  const ctx = audio();
  if (!ctx) return;
  breath(ctx, 0.08, 600, VOLUME * 0.6);
  giggle(ctx);
}
