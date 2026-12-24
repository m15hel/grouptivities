// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createOceanAudio } from "./oceanAudio";
import { oceanRules } from "./oceanRules";

function fakeParam() {
  return {
    value: 0,
    setValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  };
}

function fakeNode() {
  return { connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() };
}

let contexts: FakeAudioContext[] = [];

class FakeAudioContext {
  destination = {};
  state = "running";
  currentTime = 0;
  sampleRate = 8000;
  oscillators: (ReturnType<typeof fakeNode> & { type: string; frequency: ReturnType<typeof fakeParam> })[] = [];
  loops: (ReturnType<typeof fakeNode> & { buffer: unknown; loop: boolean; playbackRate: ReturnType<typeof fakeParam> })[] = [];
  gains: (ReturnType<typeof fakeNode> & { gain: ReturnType<typeof fakeParam> })[] = [];
  filters: (ReturnType<typeof fakeNode> & { type: string; frequency: ReturnType<typeof fakeParam>; Q: ReturnType<typeof fakeParam> })[] = [];
  resume = vi.fn(() => Promise.resolve());
  close = vi.fn(() => Promise.resolve());
  constructor() {
    contexts.push(this);
  }
  createOscillator() {
    const node = { ...fakeNode(), type: "sine", frequency: fakeParam() };
    this.oscillators.push(node);
    return node;
  }
  createBufferSource() {
    const node = { ...fakeNode(), buffer: null, loop: false, playbackRate: fakeParam() };
    this.loops.push(node);
    return node;
  }
  createGain() {
    const node = { ...fakeNode(), gain: fakeParam() };
    this.gains.push(node);
    return node;
  }
  createBiquadFilter() {
    const node = { ...fakeNode(), type: "lowpass", frequency: fakeParam(), Q: fakeParam() };
    this.filters.push(node);
    return node;
  }
  createBuffer(_channels: number, length: number) {
    return { getChannelData: () => new Float32Array(length) };
  }
}

const globals = window as unknown as Record<string, unknown>;

beforeEach(() => {
  contexts = [];
  globals.AudioContext = FakeAudioContext;
});

afterEach(() => {
  delete globals.AudioContext;
});

function playEverything(audio: ReturnType<typeof createOceanAudio>): void {
  audio.slurp(true, 0.5);
  audio.slurp(false, 0.5);
  audio.treasure();
  audio.sell();
  audio.upgrade();
  audio.victory();
}

describe("createOceanAudio", () => {
  it("creates no context until there is something to hear", () => {
    const audio = createOceanAudio();
    audio.slurp(false, 0.5);
    audio.setEnabled(true);
    expect(contexts).toHaveLength(0);
    audio.treasure();
    audio.sell();
    expect(contexts).toHaveLength(1);
  });

  it("is safe without Web Audio", () => {
    delete globals.AudioContext;
    const audio = createOceanAudio();
    expect(() => {
      playEverything(audio);
      audio.dispose();
    }).not.toThrow();
  });

  it("is safe when audio calls fail", () => {
    globals.AudioContext = class extends FakeAudioContext {
      override createOscillator(): never {
        throw new Error("no audio");
      }
    };
    const audio = createOceanAudio();
    expect(() => playEverything(audio)).not.toThrow();
  });

  it("keeps one looping slurp going across frames and fades it out when drinking stops", () => {
    const audio = createOceanAudio();
    for (let frame = 0; frame < 30; frame++) audio.slurp(true, 0.3);
    const [c] = contexts;
    expect(c.loops).toHaveLength(1);
    const [loop] = c.loops;
    expect(loop.loop).toBe(true);
    expect(loop.start).toHaveBeenCalledTimes(1);
    expect(loop.stop).not.toHaveBeenCalled();
    c.currentTime = 1;
    audio.slurp(false, 0.3);
    audio.slurp(false, 0.3);
    expect(loop.stop).toHaveBeenCalledTimes(1);
    // It stops a moment later, after the fade.
    expect(loop.stop.mock.calls[0][0]).toBeGreaterThan(1);
    audio.slurp(true, 0.3);
    expect(c.loops).toHaveLength(2);
  });

  it("adds bubbles as time passes, not on every frame", () => {
    const audio = createOceanAudio();
    audio.slurp(true, 0.3);
    const [c] = contexts;
    const first = c.oscillators.length;
    audio.slurp(true, 0.3);
    expect(c.oscillators).toHaveLength(first);
    c.currentTime = 1;
    audio.slurp(true, 0.3);
    expect(c.oscillators).toHaveLength(first + 1);
  });

  it("sounds deeper with a bigger swirl", () => {
    const audio = createOceanAudio();
    audio.slurp(true, 0);
    const [c] = contexts;
    const pitch = () => c.filters[0].frequency.setTargetAtTime.mock.lastCall?.[0] as number;
    const small = pitch();
    audio.slurp(true, 1);
    expect(pitch()).toBeLessThan(small);
  });

  it("gurgles and bubbles quicker with a faster straw, even if the sound is already going", () => {
    const audio = createOceanAudio();
    audio.slurp(true, 0.3, 1);
    const [c] = contexts;
    const gurgle = c.oscillators[0].frequency;
    const slow = gurgle.setTargetAtTime.mock.lastCall?.[0] as number;
    audio.slurp(true, 0.3, 3);
    expect(gurgle.setTargetAtTime.mock.lastCall?.[0]).toBeCloseTo(slow * 3);
    // Count the bubbles over the same two seconds at each pace.
    const bubbles = (pace: number): number => {
      const sound = createOceanAudio();
      sound.slurp(true, 0.3, pace);
      const own = contexts[contexts.length - 1];
      const before = own.oscillators.length;
      for (let step = 1; step <= 200; step++) {
        own.currentTime = step / 100;
        sound.slurp(true, 0.3, pace);
      }
      return own.oscillators.length - before;
    };
    expect(bubbles(3)).toBeGreaterThan(bubbles(1) * 1.8);
  });

  /** Everything one straw's slurp does over two seconds, as the tones it plays and how it shapes the noise. */
  const voiceOf = (strawId: string): { sound: string; loudest: number; tones: number } => {
    const audio = createOceanAudio();
    audio.slurp(true, 0.5, 1, strawId);
    const c = contexts[contexts.length - 1];
    for (let step = 1; step <= 200; step++) {
      c.currentTime = step / 100;
      audio.slurp(true, 0.5, 1, strawId);
    }
    // The first two oscillators are the gurgles every slurp has.
    const tones = c.oscillators.slice(2).map((osc) => `${osc.type}:${Math.round((osc.frequency.setValueAtTime.mock.calls[0]?.[0] as number) / 150)}`);
    const shape = [c.filters[0].Q.value, c.filters[0].frequency.setTargetAtTime.mock.lastCall?.[0]];
    const volumes = c.gains.flatMap((gain) => gain.gain.linearRampToValueAtTime.mock.calls.map(([volume]) => volume as number));
    return { sound: JSON.stringify([[...new Set(tones)].sort(), shape]), loudest: Math.max(...volumes), tones: tones.length };
  };

  it("gives each of the eight straws its own slurp, none much louder than the rest", () => {
    // Steady "random" numbers, so only the straw differs between runs.
    const steady = vi.spyOn(Math, "random").mockReturnValue(0.5);
    const voices = oceanRules.STRAWS.map((straw) => voiceOf(straw.id));
    steady.mockRestore();
    expect(new Set(voices.map((voice) => voice.sound)).size).toBe(oceanRules.STRAWS.length);
    for (const voice of voices) {
      expect(voice.tones).toBeGreaterThanOrEqual(3);
      expect(voice.loudest).toBeLessThanOrEqual(0.24);
    }
  });

  it("changes voice at once if the straw changes while the sound is going", () => {
    const audio = createOceanAudio();
    audio.slurp(true, 0.5, 1, "plastic");
    const [c] = contexts;
    const thin = c.filters[0].Q.value;
    audio.slurp(true, 0.5, 1, "hose");
    expect(c.filters[0].Q.value).not.toBe(thin);
    expect(c.loops).toHaveLength(1);
  });

  it.each(["treasure", "sell", "upgrade", "victory"] as const)("plays %s", (sound) => {
    createOceanAudio()[sound]();
    expect(contexts[0].oscillators.length).toBeGreaterThan(1);
  });

  it("cuts everything off when disabled and plays again when re-enabled", () => {
    const audio = createOceanAudio();
    audio.slurp(true, 0.5);
    audio.victory();
    const [c] = contexts;
    const master = c.gains.find((gain) => gain.connect.mock.calls.some(([to]) => to === c.destination));
    audio.setEnabled(false);
    expect(master?.disconnect).toHaveBeenCalled();
    expect(c.loops[0].stop).toHaveBeenCalled();
    const count = c.oscillators.length;
    playEverything(audio);
    expect(c.oscillators).toHaveLength(count);
    audio.setEnabled(true);
    audio.treasure();
    expect(c.oscillators.length).toBeGreaterThan(count);
  });

  it("closes the context once on dispose and stays quiet afterward", () => {
    const audio = createOceanAudio();
    audio.slurp(true, 0.5);
    audio.dispose();
    audio.dispose();
    playEverything(audio);
    expect(contexts).toHaveLength(1);
    expect(contexts[0].close).toHaveBeenCalledTimes(1);
  });
});
