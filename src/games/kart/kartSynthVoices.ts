// The building blocks every sound is made from (a pitched tone and a burst of filtered noise), and the instruments of the music.
// These talk to the Web Audio API, so they are not unit tested; the notes and timing that drive them are.

import type { MusicNote } from "./kartMusicPatterns";
import { midiToFrequency, type MusicStyle } from "./kartSynthTheory";

/** The audio context plus what every voice shares: a buffer of noise and the list of sounds still playing. */
export interface Synth {
  ctx: AudioContext;
  noise: AudioBuffer;
  live: Set<AudioScheduledSourceNode>;
}

/** Two seconds of white noise, reused by every noise sound. */
export function makeNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

/** Remembers a source so `stopAll` can silence it, and tidies up when it ends on its own. */
function track(synth: Synth, source: AudioScheduledSourceNode, ...nodes: AudioNode[]): void {
  synth.live.add(source);
  source.onended = () => {
    synth.live.delete(source);
    source.disconnect();
    for (const node of nodes) node.disconnect();
  };
}

/** Stops every sound still playing. */
export function stopAll(synth: Synth): void {
  for (const source of synth.live) {
    try {
      source.stop();
    } catch {
      // Already stopped.
    }
  }
}

export interface ToneOptions {
  type: OscillatorType;
  freq: number;
  /** If set, the pitch glides to this by the end. */
  freqEnd?: number;
  start: number;
  dur: number;
  gain: number;
  attack?: number;
  /** A low-pass filter cutoff in Hz. */
  lowpass?: number;
  detune?: number;
}

/** One pitched note with a quick attack and a smooth fade. */
export function tone(synth: Synth, dest: AudioNode, o: ToneOptions): void {
  const { ctx } = synth;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = o.type;
  osc.frequency.setValueAtTime(o.freq, o.start);
  if (o.freqEnd !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.freqEnd), o.start + o.dur);
  if (o.detune) osc.detune.value = o.detune;
  const attack = o.attack ?? 0.005;
  env.gain.setValueAtTime(0.0001, o.start);
  env.gain.linearRampToValueAtTime(o.gain, o.start + attack);
  env.gain.exponentialRampToValueAtTime(0.0001, o.start + o.dur);
  const nodes: AudioNode[] = [env];
  if (o.lowpass) {
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = o.lowpass;
    osc.connect(filter);
    filter.connect(env);
    nodes.push(filter);
  } else {
    osc.connect(env);
  }
  env.connect(dest);
  track(synth, osc, ...nodes);
  osc.start(o.start);
  osc.stop(o.start + o.dur + 0.05);
}

export interface NoiseOptions {
  filter: BiquadFilterType;
  freq: number;
  freqEnd?: number;
  q?: number;
  start: number;
  dur: number;
  gain: number;
  attack?: number;
}

/** A burst of filtered noise, for hisses, whooshes and drum bodies. */
export function noiseBurst(synth: Synth, dest: AudioNode, o: NoiseOptions): void {
  const { ctx } = synth;
  const source = ctx.createBufferSource();
  source.buffer = synth.noise;
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = o.filter;
  filter.Q.value = o.q ?? 1;
  filter.frequency.setValueAtTime(o.freq, o.start);
  if (o.freqEnd !== undefined) filter.frequency.exponentialRampToValueAtTime(Math.max(20, o.freqEnd), o.start + o.dur);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, o.start);
  env.gain.linearRampToValueAtTime(o.gain, o.start + (o.attack ?? 0.004));
  env.gain.exponentialRampToValueAtTime(0.0001, o.start + o.dur);
  source.connect(filter);
  filter.connect(env);
  env.connect(dest);
  track(synth, source, filter, env);
  source.start(o.start, Math.random() * 1.5);
  source.stop(o.start + o.dur + 0.05);
}

/** How each style's instruments sound. */
const TIMBRES: Record<MusicStyle, { lead: OscillatorType; bass: OscillatorType; leadCutoff: number; bassCutoff: number }> = {
  meadow: { lead: "square", bass: "triangle", leadCutoff: 3200, bassCutoff: 900 },
  desert: { lead: "sawtooth", bass: "triangle", leadCutoff: 2200, bassCutoff: 700 },
  snow: { lead: "sine", bass: "sine", leadCutoff: 5000, bassCutoff: 500 },
  night: { lead: "sawtooth", bass: "sawtooth", leadCutoff: 2600, bassCutoff: 600 },
};

/** Plays one note of a style's music at `time`. `stepSeconds` turns the note's length in steps into seconds. */
export function playMusicNote(synth: Synth, dest: AudioNode, style: MusicStyle, note: MusicNote, time: number, stepSeconds: number): void {
  const timbre = TIMBRES[style];
  const length = note.length * stepSeconds;
  const v = note.velocity;
  const freq = midiToFrequency(note.midi);
  switch (note.voice) {
    case "kick":
      tone(synth, dest, { type: "sine", freq: 150, freqEnd: 42, start: time, dur: 0.22, gain: 0.7 * v });
      break;
    case "snare":
      noiseBurst(synth, dest, { filter: "highpass", freq: 1800, start: time, dur: 0.14, gain: 0.3 * v });
      tone(synth, dest, { type: "triangle", freq: 200, freqEnd: 120, start: time, dur: 0.1, gain: 0.25 * v });
      break;
    case "hat":
      noiseBurst(synth, dest, { filter: "highpass", freq: 7000, start: time, dur: 0.045, gain: 0.16 * v });
      break;
    case "bass":
      tone(synth, dest, { type: timbre.bass, freq, start: time, dur: Math.max(0.1, length * 0.95), gain: 0.34 * v, lowpass: timbre.bassCutoff });
      break;
    case "pad":
      // Two slightly detuned oscillators make a slow, wide chord.
      for (const detune of [-7, 7]) tone(synth, dest, { type: "triangle", freq, start: time, dur: length, gain: 0.07 * v, attack: 0.25, detune });
      break;
    case "bell":
      tone(synth, dest, { type: "sine", freq, start: time, dur: Math.max(0.5, length * 1.6), gain: 0.2 * v });
      tone(synth, dest, { type: "sine", freq: freq * 2.76, start: time, dur: 0.3, gain: 0.05 * v });
      break;
    case "lead":
      tone(synth, dest, { type: timbre.lead, freq, start: time, dur: Math.max(0.08, length * 0.9), gain: 0.13 * v, lowpass: timbre.leadCutoff, detune: style === "night" ? 6 : 0 });
      break;
  }
}
