import { describe, expect, it } from "vitest";
import { SpotifyEndDetector, youtubeEnded, youtubePlayerState } from "./musicEnd";

describe("YouTube's messages", () => {
  it("reads the playing state from either kind of message YouTube sends", () => {
    expect(youtubePlayerState(JSON.stringify({ event: "onStateChange", info: 0 }))).toBe(0);
    expect(youtubePlayerState(JSON.stringify({ event: "infoDelivery", info: { playerState: 1, currentTime: 4 } }))).toBe(1);
  });

  it("ignores anything else", () => {
    expect(youtubePlayerState("not json")).toBeNull();
    expect(youtubePlayerState(JSON.stringify({ event: "onReady" }))).toBeNull();
    expect(youtubePlayerState(null)).toBeNull();
    expect(youtubePlayerState({ event: "infoDelivery", info: { volume: 50 } })).toBeNull();
  });

  it("knows state 0 means the video ended", () => {
    expect(youtubeEnded(0)).toBe(true);
    expect(youtubeEnded(1)).toBe(false);
    expect(youtubeEnded(null)).toBe(false);
  });
});

describe("noticing a Spotify track has finished", () => {
  const playing = (position: number, duration = 30000) => ({ isPaused: false, position, duration });
  const paused = (position: number, duration = 30000) => ({ isPaused: true, position, duration });

  it("says so when it stops at the end", () => {
    const detector = new SpotifyEndDetector();
    expect(detector.update(playing(0))).toBe(false);
    expect(detector.update(playing(29000))).toBe(false);
    expect(detector.update(paused(30000))).toBe(true);
  });

  it("says so when the player winds back to the start after playing to the end", () => {
    const detector = new SpotifyEndDetector();
    detector.update(playing(29500));
    expect(detector.update(paused(0))).toBe(true);
  });

  it("doesn't count a pause in the middle, or a second report of the same stop", () => {
    const detector = new SpotifyEndDetector();
    detector.update(playing(10000));
    expect(detector.update(paused(10000))).toBe(false);
    detector.update(playing(29500));
    expect(detector.update(paused(30000))).toBe(true);
    expect(detector.update(paused(30000))).toBe(false);
  });

  it("starts fresh for the next track", () => {
    const detector = new SpotifyEndDetector();
    detector.update(playing(29500));
    detector.reset();
    expect(detector.update(paused(0))).toBe(false);
  });
});
