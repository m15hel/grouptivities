// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { playRoomSound, roomSoundOn, setRoomSoundOn } from "./darkRoomSounds";

/** A pretend audio system that just counts how many sounds were started. */
let started = 0;
class FakeAudioContext {
  currentTime = 0;
  sampleRate = 8000;
  state = "running";
  destination = {};
  private node() {
    const param = { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} };
    return { type: "", frequency: param, gain: param, Q: param, buffer: null, connect: (next: unknown) => next, start: () => (started += 1), stop() {} };
  }
  createOscillator = () => this.node();
  createGain = () => this.node();
  createBiquadFilter = () => this.node();
  createBufferSource = () => this.node();
  createBuffer = (_channels: number, length: number) => ({ getChannelData: () => new Float32Array(length) });
}
Object.assign(window, { AudioContext: FakeAudioContext });

describe("Squish Room sounds", () => {
  beforeEach(() => {
    localStorage.clear();
    started = 0;
  });

  it("starts with sound on", () => {
    expect(roomSoundOn()).toBe(true);
  });

  it("plays something for every kind of event", () => {
    for (const sound of ["gather", "light", "feed", "snack", "sparkle", "hug", "saw", "build", "lantern", "arrive", "ending"] as const) {
      started = 0;
      playRoomSound(sound, "puppy");
      expect(started, sound).toBeGreaterThan(0);
    }
  });

  it("stays quiet when muted, and remembers that", () => {
    setRoomSoundOn(false);
    playRoomSound("light");
    expect(started).toBe(0);
    expect(roomSoundOn()).toBe(false);
  });
});
