import { describe, expect, it } from "vitest";
import { advanceProgress, createTrack, itemBoxSpots, locate, onRoad, pointAt, sampleAhead, startingGrid } from "./track";

const track = createTrack();

describe("the track", () => {
  it("is a closed loop of evenly spaced spots, a few thousand units long", () => {
    expect(track.samples.length).toBeGreaterThan(300);
    expect(track.length).toBeGreaterThan(4000);
    expect(track.length).toBeLessThan(12000);
    const first = track.samples[0];
    const last = track.samples[track.samples.length - 1];
    expect(Math.hypot(first.x - last.x, first.y - last.y)).toBeLessThan(20);
    for (let i = 0; i < track.samples.length; i += 25) {
      const a = track.samples[i];
      const b = track.samples[(i + 1) % track.samples.length];
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(14);
    }
  });

  it("never runs back close to itself, so two parts of the road can't be mistaken for each other", () => {
    const apart = track.samples.length / 6;
    for (let i = 0; i < track.samples.length; i += 5) {
      for (let j = i + Math.floor(apart); j < track.samples.length; j += 5) {
        if (track.samples.length - (j - i) < apart) continue;
        const a = track.samples[i];
        const b = track.samples[j];
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(track.width + 40);
      }
    }
  });

  it("gives every spot a direction and a sideways direction that are at right angles and length 1", () => {
    for (const sample of track.samples.filter((_, i) => i % 20 === 0)) {
      expect(Math.hypot(sample.tx, sample.ty)).toBeCloseTo(1, 5);
      expect(sample.tx * sample.nx + sample.ty * sample.ny).toBeCloseTo(0, 5);
    }
  });
});

describe("finding where you are on the track", () => {
  it("puts a spot on the middle at offset 0, and to the left of travel as positive", () => {
    const here = track.samples[100];
    expect(locate(track, here.x, here.y).offset).toBeCloseTo(0, 5);
    const left = pointAt(track, 100, 40);
    const found = locate(track, left.x, left.y);
    expect(found.index).toBe(100);
    expect(found.offset).toBeCloseTo(40, 1);
    expect(locate(track, pointAt(track, 100, -30).x, pointAt(track, 100, -30).y).offset).toBeCloseTo(-30, 1);
  });

  it("finds the same place with a hint as without, and doesn't jump to a far part of the track", () => {
    const here = pointAt(track, 200, 10);
    expect(locate(track, here.x, here.y, 190).index).toBe(locate(track, here.x, here.y).index);
    const far = locate(track, here.x, here.y, 0);
    expect(far.index).not.toBe(200);
  });

  it("says a spot is on the road within half the width, and on the grass past it", () => {
    expect(onRoad(track, track.width / 2 - 1)).toBe(true);
    expect(onRoad(track, -track.width / 2 + 1)).toBe(true);
    expect(onRoad(track, track.width / 2 + 5)).toBe(false);
  });

  it("wraps around the loop when looking ahead", () => {
    const n = track.samples.length;
    expect(sampleAhead(track, n - 1, 1)).toBe(track.samples[0]);
    expect(sampleAhead(track, 0, -1)).toBe(track.samples[n - 1]);
  });
});

describe("starting and item boxes", () => {
  it("lines the karts up in rows of two behind the start line, on the road, facing the way to go", () => {
    const grid = startingGrid(track, 4);
    expect(grid).toHaveLength(4);
    for (const place of grid) {
      const found = locate(track, place.x, place.y);
      expect(Math.abs(found.offset)).toBeLessThan(track.width / 2);
      // Behind the start line: the nearest spot is just before index 0, so it wraps to the end.
      expect(found.index).toBeGreaterThan(track.samples.length - 40);
    }
    expect(grid[0].x === grid[1].x && grid[0].y === grid[1].y).toBe(false);
    expect(Math.hypot(grid[0].x - grid[2].x, grid[0].y - grid[2].y)).toBeGreaterThan(20);
  });

  it("puts rows of three item boxes on the road at a few places around the lap", () => {
    const spots = itemBoxSpots(track);
    expect(spots).toHaveLength(12);
    for (const spot of spots) expect(onRoad(track, locate(track, spot.x, spot.y).offset)).toBe(true);
  });
});

describe("counting progress around the lap", () => {
  const length = 1000;

  it("adds up forward movement, and takes away backward movement", () => {
    expect(advanceProgress(100, 100, 130, length)).toBe(130);
    expect(advanceProgress(100, 100, 80, length)).toBe(80);
  });

  it("keeps counting across the start line, where the distance wraps back to 0", () => {
    expect(advanceProgress(995, 990, 10, length)).toBe(1015);
    expect(advanceProgress(1005, 10, 990, length)).toBe(985);
  });

  it("ignores a sudden jump, like cutting across the infield", () => {
    expect(advanceProgress(100, 100, 450, length)).toBe(100);
  });
});
