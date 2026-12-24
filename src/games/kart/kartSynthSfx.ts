// The sound effects: one small recipe per sound id. Like the voices they are built on, they are heard rather than unit tested.

import type { SoundId } from "./kartSynthEvents";
import { midiToFrequency } from "./kartSynthTheory";
import { noiseBurst, tone, type Synth } from "./kartSynthVoices";

/** Plays a sound effect into `dest` starting at `t`. */
export function playSound(synth: Synth, dest: AudioNode, sound: SoundId, t: number): void {
  const note = (midi: number) => midiToFrequency(midi);
  /** A rapid run of notes, each a little after the last. */
  const arpeggio = (midis: number[], gap: number, type: OscillatorType, gain: number, dur: number) =>
    midis.forEach((midi, i) => tone(synth, dest, { type, freq: note(midi), start: t + i * gap, dur, gain }));

  switch (sound) {
    case "countdown-beep":
      tone(synth, dest, { type: "square", freq: note(69), start: t, dur: 0.22, gain: 0.25, lowpass: 2400 });
      break;
    case "go-beep":
      tone(synth, dest, { type: "square", freq: note(81), start: t, dur: 0.6, gain: 0.28, lowpass: 3200 });
      tone(synth, dest, { type: "triangle", freq: note(93), start: t, dur: 0.6, gain: 0.12 });
      break;
    case "item-box":
      arpeggio([84, 88, 91, 96], 0.055, "sine", 0.22, 0.35);
      arpeggio([96, 100], 0.11, "triangle", 0.06, 0.4);
      break;
    case "item-boost":
      noiseBurst(synth, dest, { filter: "bandpass", freq: 500, freqEnd: 3500, q: 1.5, start: t, dur: 0.5, gain: 0.35, attack: 0.08 });
      break;
    case "item-oil":
      noiseBurst(synth, dest, { filter: "lowpass", freq: 900, freqEnd: 200, q: 2, start: t, dur: 0.35, gain: 0.4 });
      tone(synth, dest, { type: "sine", freq: 220, freqEnd: 70, start: t, dur: 0.3, gain: 0.3 });
      break;
    case "item-shield":
      arpeggio([72, 76, 79, 84, 88], 0.06, "sine", 0.16, 0.5);
      noiseBurst(synth, dest, { filter: "highpass", freq: 6000, start: t, dur: 0.4, gain: 0.05, attack: 0.15 });
      break;
    case "item-rocket":
      noiseBurst(synth, dest, { filter: "bandpass", freq: 300, freqEnd: 2200, q: 0.9, start: t, dur: 0.7, gain: 0.5, attack: 0.03 });
      tone(synth, dest, { type: "sawtooth", freq: 90, freqEnd: 180, start: t, dur: 0.5, gain: 0.2, lowpass: 600 });
      tone(synth, dest, { type: "sine", freq: 600, freqEnd: 1800, start: t + 0.1, dur: 0.7, gain: 0.09 });
      break;
    case "item-mine":
      tone(synth, dest, { type: "sine", freq: 130, freqEnd: 55, start: t, dur: 0.18, gain: 0.5 });
      tone(synth, dest, { type: "square", freq: note(84), start: t + 0.18, dur: 0.08, gain: 0.12 });
      tone(synth, dest, { type: "square", freq: note(84), start: t + 0.36, dur: 0.08, gain: 0.12 });
      break;
    case "item-star":
      arpeggio([72, 76, 79, 84, 88, 91, 96], 0.05, "square", 0.1, 0.3);
      arpeggio([84, 88, 91, 96, 100, 103, 108], 0.05, "sine", 0.1, 0.5);
      break;
    case "boost":
      noiseBurst(synth, dest, { filter: "bandpass", freq: 400, freqEnd: 2400, q: 1.2, start: t, dur: 0.45, gain: 0.3, attack: 0.1 });
      break;
    case "boost-strong":
      noiseBurst(synth, dest, { filter: "bandpass", freq: 500, freqEnd: 5000, q: 1.2, start: t, dur: 0.7, gain: 0.4, attack: 0.1 });
      tone(synth, dest, { type: "sawtooth", freq: 160, freqEnd: 640, start: t, dur: 0.6, gain: 0.14, lowpass: 1800 });
      tone(synth, dest, { type: "sine", freq: 800, freqEnd: 2400, start: t + 0.05, dur: 0.5, gain: 0.08 });
      break;
    case "spin-out":
      // A descending slide with a wobble, a burst of noise and a low thump for the impact.
      tone(synth, dest, { type: "sawtooth", freq: 700, freqEnd: 120, start: t, dur: 0.8, gain: 0.2, lowpass: 1500 });
      tone(synth, dest, { type: "sine", freq: 480, freqEnd: 90, start: t + 0.04, dur: 0.8, gain: 0.12, detune: 40 });
      noiseBurst(synth, dest, { filter: "lowpass", freq: 3000, freqEnd: 250, start: t, dur: 0.5, gain: 0.5 });
      tone(synth, dest, { type: "sine", freq: 110, freqEnd: 35, start: t, dur: 0.4, gain: 0.7 });
      break;
    case "shield-block":
      tone(synth, dest, { type: "sine", freq: note(96), start: t, dur: 0.5, gain: 0.25 });
      tone(synth, dest, { type: "sine", freq: note(96) * 2.76, start: t, dur: 0.25, gain: 0.1 });
      noiseBurst(synth, dest, { filter: "highpass", freq: 5000, start: t, dur: 0.08, gain: 0.2 });
      break;
    case "bump":
      tone(synth, dest, { type: "sine", freq: 160, freqEnd: 60, start: t, dur: 0.14, gain: 0.5 });
      noiseBurst(synth, dest, { filter: "lowpass", freq: 1200, start: t, dur: 0.07, gain: 0.25 });
      break;
    case "lap":
      tone(synth, dest, { type: "triangle", freq: note(79), start: t, dur: 0.3, gain: 0.3 });
      tone(synth, dest, { type: "triangle", freq: note(86), start: t + 0.12, dur: 0.5, gain: 0.3 });
      break;
    case "final-lap":
      arpeggio([72, 76, 79, 84, 79, 84, 88, 91], 0.08, "square", 0.12, 0.28);
      arpeggio([60, 64, 67], 0.16, "triangle", 0.18, 0.5);
      break;
    case "finish-good":
      arpeggio([72, 76, 79, 84], 0.1, "square", 0.13, 0.3);
      arpeggio([79, 84, 88, 91, 96], 0.1, "triangle", 0.1, 0.9);
      tone(synth, dest, { type: "sawtooth", freq: note(60), start: t + 0.4, dur: 1.2, gain: 0.08, lowpass: 900 });
      break;
    case "finish-ok":
      arpeggio([67, 64, 62, 60], 0.17, "triangle", 0.2, 0.55);
      break;
    case "drift-start":
      noiseBurst(synth, dest, { filter: "bandpass", freq: 2500, q: 3, start: t, dur: 0.1, gain: 0.12 });
      break;
  }
}

/** A soft interface tick. */
export function playClick(synth: Synth, dest: AudioNode, t: number): void {
  tone(synth, dest, { type: "triangle", freq: 880, freqEnd: 620, start: t, dur: 0.05, gain: 0.18 });
}

/** The short finish jingle for the results screen. */
export function playFanfare(synth: Synth, dest: AudioNode, good: boolean, t: number): void {
  playSound(synth, dest, good ? "finish-good" : "finish-ok", t);
}
