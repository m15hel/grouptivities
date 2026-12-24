import { describe, expect, it } from "vitest";
import { driveAI } from "./ai";
import { createRace, updateRace } from "./race";
import { itemBoxSpots, locate, onRoad, startingGrid } from "./track";
import { buildTrackFor, CUPS, trackById, TRACKS } from "./tracks";

/** A repeatable stream of "random" numbers. */
const seeded = (seed: number) => {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
};

const HEX = /^#[0-9a-f]{6}$/i;

/** Drives the player's kart with the computer driver for one lap; returns how long it took and how far off the middle it got. */
function driveOneLap(trackId: string): { lapSeconds: number | null; worstOffset: number } {
  const track = buildTrackFor(trackById(trackId));
  const race = createRace(track, "otter", seeded(7), 3);
  const me = race.racers[0];
  let worstOffset = 0;
  for (let i = 0; i < 60 * 30 && me.lapsDone < 1; i++) {
    updateRace(race, driveAI(me.kart, race.track, me.here, me.driver, 1 / 30, 0), false, 1 / 30);
    worstOffset = Math.max(worstOffset, Math.abs(me.here.offset));
  }
  return { lapSeconds: me.lapTimes[0] ?? null, worstOffset };
}

describe("the list of tracks", () => {
  it("has five tracks with unique ids and names", () => {
    expect(TRACKS).toHaveLength(5);
    expect(new Set(TRACKS.map((t) => t.id)).size).toBe(TRACKS.length);
    expect(new Set(TRACKS.map((t) => t.name)).size).toBe(TRACKS.length);
  });

  it("keeps the meadow as the first track and the fallback for unknown ids", () => {
    expect(TRACKS[0].id).toBe("meadow");
    expect(trackById("nonsense").id).toBe("meadow");
  });

  it("gives every track valid theme colors", () => {
    for (const { id, theme } of TRACKS) {
      const colors = [...Object.values(theme.sky), theme.fog, theme.grass.light, theme.grass.dark, theme.road, ...theme.curbs, ...theme.barrier, theme.sun.color];
      for (const color of colors) expect(color, id).toMatch(HEX);
      expect(theme.night).toBeGreaterThanOrEqual(0);
      expect(theme.night).toBeLessThanOrEqual(1);
    }
  });

  it("has cups of three real tracks each, with unique ids and names", () => {
    expect(CUPS).toHaveLength(3);
    expect(new Set(CUPS.map((c) => c.id)).size).toBe(CUPS.length);
    expect(new Set(CUPS.map((c) => c.name)).size).toBe(CUPS.length);
    for (const cup of CUPS) {
      expect(cup.trackIds).toHaveLength(3);
      for (const id of cup.trackIds) expect(TRACKS.some((t) => t.id === id), `${cup.id} -> ${id}`).toBe(true);
    }
  });
});

describe.each(TRACKS.map((def) => [def.id, def] as const))("the %s track", (_id, def) => {
  const track = buildTrackFor(def);

  it("is a sensible size, with three laps", () => {
    expect(track.length).toBeGreaterThan(4000);
    expect(track.length).toBeLessThan(12000);
    expect(def.laps).toBe(3);
    expect(def.width).toBeGreaterThanOrEqual(120);
    expect(def.width).toBeLessThanOrEqual(170);
  });

  it("never runs back close to itself", () => {
    const apart = Math.floor(track.samples.length / 6);
    for (let i = 0; i < track.samples.length; i += 4) {
      for (let j = i + apart; j < track.samples.length; j += 4) {
        if (track.samples.length - (j - i) < apart) continue;
        const a = track.samples[i];
        const b = track.samples[j];
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(track.width + 40);
      }
    }
  });

  it("has no kinks: the direction never turns sharply over a short stretch", () => {
    const n = track.samples.length;
    for (let i = 0; i < n; i++) {
      const a = track.samples[i];
      const b = track.samples[(i + 6) % n];
      const turn = Math.acos(Math.max(-1, Math.min(1, a.tx * b.tx + a.ty * b.ty)));
      expect(turn).toBeLessThan(0.9);
    }
  });

  it("has a starting grid and item boxes on the road", () => {
    for (const spot of [...startingGrid(track, 4), ...itemBoxSpots(track)]) {
      expect(onRoad(track, locate(track, spot.x, spot.y).offset)).toBe(true);
    }
  });

  it("can be driven around by a computer driver in a sensible time, staying near the road", () => {
    const { lapSeconds, worstOffset } = driveOneLap(def.id);
    expect(lapSeconds).not.toBeNull();
    expect(lapSeconds!).toBeGreaterThan(15);
    expect(lapSeconds!).toBeLessThan(45);
    expect(worstOffset).toBeLessThanOrEqual(def.width / 2 + def.grass);
  });
});
