// One kart's continuous sound: the engine, a whine when boosting, a rumble on grass, and the tire screech of a drift.
// It runs forever and is steered by `set` each frame; the numbers come from the pure functions in kartSynthEngine.ts.

import type { Synth } from "./kartSynthVoices";

export interface EngineState {
  /** The engine's base pitch in Hz and the brightness of its filter. */
  frequency: number;
  cutoff: number;
  /** Overall loudness, 0 to 1. */
  volume: number;
  /** -1 (left) to 1 (right). */
  pan: number;
  /** Extra loudness of the engine while accelerating, 0 to 1. */
  load: number;
  /** Loudness of the high boost whine, 0 to 1. */
  whine: number;
  /** Loudness of the grass rumble, 0 to 1. */
  rumble: number;
  /** Loudness of the drift screech, 0 to 1, and its pitch in Hz. */
  screech: number;
  screechFreq: number;
}

/** How quickly the sound follows its target, in seconds. */
const SMOOTHING = 0.07;

export class EngineVoice {
  private readonly synth: Synth;
  private readonly sources: AudioScheduledSourceNode[] = [];
  private readonly nodes: AudioNode[] = [];
  private readonly saw: OscillatorNode;
  private readonly square: OscillatorNode;
  private readonly sub: OscillatorNode;
  private readonly whineOsc: OscillatorNode;
  private readonly filter: BiquadFilterNode;
  private readonly screechFilter: BiquadFilterNode;
  private readonly engineGain: GainNode;
  private readonly whineGain: GainNode;
  private readonly rumbleGain: GainNode;
  private readonly screechGain: GainNode;
  private readonly pan: StereoPannerNode | null;

  constructor(synth: Synth, dest: AudioNode) {
    this.synth = synth;
    const { ctx } = synth;
    this.pan = typeof ctx.createStereoPanner === "function" ? ctx.createStereoPanner() : null;
    const out = ctx.createGain();
    if (this.pan) {
      out.connect(this.pan);
      this.pan.connect(dest);
    } else {
      out.connect(dest);
    }

    this.filter = ctx.createBiquadFilter();
    this.filter.type = "lowpass";
    this.filter.Q.value = 2;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.filter.connect(this.engineGain);
    this.engineGain.connect(out);

    this.saw = this.oscillator("sawtooth", this.filter, 0.5);
    this.square = this.oscillator("square", this.filter, 0.25);
    this.square.detune.value = 9;
    this.sub = this.oscillator("sine", this.filter, 0.7);

    this.whineOsc = ctx.createOscillator();
    this.whineOsc.type = "sine";
    this.whineGain = ctx.createGain();
    this.whineGain.gain.value = 0;
    this.whineOsc.connect(this.whineGain);
    this.whineGain.connect(out);
    this.start(this.whineOsc);

    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = "lowpass";
    rumbleFilter.frequency.value = 260;
    this.rumbleGain = ctx.createGain();
    this.rumbleGain.gain.value = 0;
    this.noiseSource().connect(rumbleFilter);
    rumbleFilter.connect(this.rumbleGain);
    this.rumbleGain.connect(out);

    this.screechFilter = ctx.createBiquadFilter();
    this.screechFilter.type = "bandpass";
    this.screechFilter.Q.value = 6;
    this.screechFilter.frequency.value = 1800;
    this.screechGain = ctx.createGain();
    this.screechGain.gain.value = 0;
    this.noiseSource().connect(this.screechFilter);
    this.screechFilter.connect(this.screechGain);
    this.screechGain.connect(out);

    this.nodes.push(out, this.filter, this.engineGain, this.whineGain, rumbleFilter, this.rumbleGain, this.screechFilter, this.screechGain);
    if (this.pan) this.nodes.push(this.pan);
  }

  /** Eases the sound toward the new state. */
  set(state: EngineState): void {
    const now = this.synth.ctx.currentTime;
    const glide = (param: AudioParam, value: number) => param.setTargetAtTime(value, now, SMOOTHING);
    glide(this.saw.frequency, state.frequency);
    glide(this.square.frequency, state.frequency * 2);
    glide(this.sub.frequency, state.frequency * 0.5);
    glide(this.filter.frequency, state.cutoff);
    glide(this.engineGain.gain, state.volume * (0.16 + state.load * 0.1));
    glide(this.whineOsc.frequency, state.frequency * 9);
    glide(this.whineGain.gain, state.volume * state.whine * 0.05);
    glide(this.rumbleGain.gain, state.volume * state.rumble * 0.5);
    glide(this.screechFilter.frequency, state.screechFreq);
    glide(this.screechGain.gain, state.volume * state.screech * 0.28);
    if (this.pan) glide(this.pan.pan, state.pan);
  }

  /** Silences and frees the voice. */
  dispose(): void {
    for (const source of this.sources) {
      try {
        source.stop();
      } catch {
        // Already stopped.
      }
      source.disconnect();
      this.synth.live.delete(source);
    }
    for (const node of this.nodes) node.disconnect();
    this.sources.length = 0;
    this.nodes.length = 0;
  }

  private oscillator(type: OscillatorType, to: AudioNode, level: number): OscillatorNode {
    const osc = this.synth.ctx.createOscillator();
    osc.type = type;
    const gain = this.synth.ctx.createGain();
    gain.gain.value = level;
    osc.connect(gain);
    gain.connect(to);
    this.nodes.push(gain);
    this.start(osc);
    return osc;
  }

  private noiseSource(): AudioBufferSourceNode {
    const source = this.synth.ctx.createBufferSource();
    source.buffer = this.synth.noise;
    source.loop = true;
    this.start(source);
    return source;
  }

  private start(source: AudioScheduledSourceNode): void {
    source.start();
    this.sources.push(source);
    this.synth.live.add(source);
  }
}
