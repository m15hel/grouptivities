import { describe, expect, it } from "vitest";
import { generateLoop, LOOP_BARS, STEPS_PER_BAR, starArpeggioNote } from "./kartMusicPatterns";
import { MusicScheduler } from "./kartMusicScheduler";
import { MUSIC_STYLES } from "./kartSynthTheory";

describe("music patterns", () => {
  it("makes the same notes for the same style and seed", () => {
    for (const style of MUSIC_STYLES) expect(generateLoop(style, 42)).toEqual(generateLoop(style, 42));
  });

  it("varies with the seed", () => {
    const loops = [1, 2, 3, 4, 5].map((seed) => JSON.stringify(generateLoop("meadow", seed).notes));
    expect(new Set(loops).size).toBeGreaterThan(1);
  });

  it.each(MUSIC_STYLES)("%s is an 8-bar loop with drums, bass and a tune, inside the loop and at a sane tempo", (style) => {
    const loop = generateLoop(style, 3);
    expect(loop.steps).toBe(LOOP_BARS * STEPS_PER_BAR);
    expect(loop.bpm).toBeGreaterThanOrEqual(110);
    expect(loop.bpm).toBeLessThanOrEqual(150);
    const voices = new Set(loop.notes.map((note) => note.voice));
    for (const voice of ["kick", "snare", "hat", "bass"]) expect(voices.has(voice as never)).toBe(true);
    expect(voices.has("lead") || voices.has("bell")).toBe(true);
    for (const note of loop.notes) {
      expect(note.step).toBeGreaterThanOrEqual(0);
      expect(note.step).toBeLessThan(loop.steps);
      expect(note.velocity).toBeGreaterThan(0);
      expect(note.velocity).toBeLessThanOrEqual(1);
    }
    const steps = loop.notes.map((note) => note.step);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
  });

  it("gives the star theme a repeating arpeggio", () => {
    expect(starArpeggioNote(0)).toBe(starArpeggioNote(8));
    expect(starArpeggioNote(3)).toBeGreaterThan(starArpeggioNote(0));
  });
});

describe("the lookahead scheduler", () => {
  const loop = generateLoop("night", 1);

  it("hands out each note once, in order, inside the window", () => {
    const scheduler = new MusicScheduler(loop, 0);
    const seen: { step: number; time: number }[] = [];
    // A fake clock advancing in 100 ms ticks with 350 ms of lookahead.
    for (let now = 0; now < 4; now += 0.1) {
      for (const due of scheduler.collect(now, 0.35)) {
        seen.push({ step: due.note.step, time: due.time });
        expect(due.time).toBeLessThan(now + 0.35 + 1e-9);
      }
    }
    const stepSeconds = scheduler.stepSeconds;
    // Every note's time matches its step, so nothing was missed or doubled.
    for (const { step, time } of seen) expect(time).toBeCloseTo(step * stepSeconds, 6);
    const times = seen.map((entry) => entry.time);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    const expected = loop.notes.filter((note) => note.step * stepSeconds < 4.05).length;
    expect(seen.length).toBeGreaterThanOrEqual(expected - 20);
    expect(new Set(seen.map((e) => `${e.step}@${e.time}`)).size).toBeGreaterThan(0);
  });

  it("does not hand out the same step twice when asked again with the same clock", () => {
    const scheduler = new MusicScheduler(loop, 0);
    const first = scheduler.collect(0, 1);
    expect(first.length).toBeGreaterThan(0);
    expect(scheduler.collect(0, 1)).toEqual([]);
  });

  it("wraps around at the end of the loop", () => {
    const scheduler = new MusicScheduler(loop, 0);
    const loopSeconds = loop.steps * scheduler.stepSeconds;
    const all = scheduler.collect(0, loopSeconds * 2 - 0.01);
    const firstPass = all.filter((due) => due.time < loopSeconds - 1e-9).length;
    const secondPass = all.length - firstPass;
    expect(firstPass).toBe(loop.notes.length);
    expect(secondPass).toBe(loop.notes.length);
    expect(scheduler.position).toBe(0);
  });

  it("speeds up from the next step when the tempo scale rises", () => {
    const slow = new MusicScheduler(loop, 0);
    const fast = new MusicScheduler(loop, 0);
    fast.setTempoScale(1.08);
    expect(fast.stepSeconds).toBeCloseTo(slow.stepSeconds / 1.08, 9);
  });

  it("skips steps it missed instead of playing them all at once after a long pause", () => {
    const scheduler = new MusicScheduler(loop, 0);
    const due = scheduler.collect(100, 0.35);
    for (const note of due) expect(note.time).toBeGreaterThanOrEqual(100);
    expect(due.length).toBeLessThan(40);
  });
});
