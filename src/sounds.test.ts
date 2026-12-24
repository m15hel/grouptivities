// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { playToySound, setSoundsEnabled, soundsEnabled } from "./sounds";

/** A pretend audio system that just counts how many sounds were started. */
let started = 0;
class FakeAudioContext {
  currentTime = 0;
  sampleRate = 8000;
  state = "running";
  destination = {};
  private node() {
    const param = { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} };
    return {
      type: "",
      frequency: param,
      gain: param,
      Q: param,
      buffer: null,
      connect: (next: unknown) => next,
      start: () => (started += 1),
      stop() {},
    };
  }
  createOscillator = () => this.node();
  createGain = () => this.node();
  createBiquadFilter = () => this.node();
  createBufferSource = () => this.node();
  createBuffer = (_channels: number, length: number) => ({ getChannelData: () => new Float32Array(length) });
}
Object.assign(window, { AudioContext: FakeAudioContext });

describe("squish sounds", () => {
  beforeEach(() => {
    localStorage.clear();
    started = 0;
  });

  it("starts with sound on", () => {
    expect(soundsEnabled()).toBe(true);
  });

  it("plays the squish and Glowy's three-note giggle", () => {
    playToySound();
    expect(started).toBe(4);
  });

  it("gives every toy the same squish and giggle", () => {
    playToySound();
    playToySound();
    expect(started).toBe(8);
  });

  it("stays quiet when sound is turned off, and remembers that", () => {
    setSoundsEnabled(false);
    playToySound();
    expect(started).toBe(0);
    expect(soundsEnabled()).toBe(false);
  });
});
