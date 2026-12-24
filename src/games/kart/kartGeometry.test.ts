import { describe, expect, it } from "vitest";
import { WHITE, crowdLayout, ribbonData, rgb, seeded, sharpCorners, triangleCount, wallData } from "./kartGeometry";
import { buildTrack, createTrack, locate } from "./track";

const track = createTrack();
const n = track.samples.length;

describe("a strip along the track", () => {
  it("covers every segment with two triangles each, with matching colors and texture coordinates", () => {
    const data = ribbonData(track, -50, 50, 1);
    expect(triangleCount(data)).toBe(n * 2);
    expect(data.uvs.length / 2).toBe(data.positions.length / 3);
    expect(data.colors.length).toBe(data.positions.length);
  });

  it("lies at the height it was given, between the sideways distances it was given", () => {
    const data = ribbonData(track, 20, 60, 3.5);
    for (let i = 0; i < data.positions.length; i += 3) {
      expect(data.positions[i + 1]).toBe(3.5);
      const offset = locate(track, data.positions[i], data.positions[i + 2]).offset;
      expect(offset).toBeGreaterThan(19);
      expect(offset).toBeLessThan(61);
    }
  });

  it("can leave out segments, like the gaps in a dashed line", () => {
    const dashes = ribbonData(track, -2, 2, 1, { include: (i) => Math.floor(i / 2) % 2 === 0 });
    expect(triangleCount(dashes)).toBeLessThan(n * 2);
    // Half the segments are in, two triangles each.
    expect(Math.abs(triangleCount(dashes) - n)).toBeLessThanOrEqual(4);
  });

  it("colors each segment as asked", () => {
    const data = ribbonData(track, 0, 10, 1, { color: (i) => (i % 2 === 0 ? [1, 0, 0] : [0, 0, 1]) });
    expect(data.colors.slice(0, 3)).toEqual([1, 0, 0]);
    expect(data.colors.slice(18, 21)).toEqual([0, 0, 1]);
    expect(ribbonData(track, 0, 10, 1).colors.slice(0, 3)).toEqual(WHITE);
  });

  it("measures the texture along the track in tiles, from 0 at the start to the whole lap at the end", () => {
    const tile = 100;
    const data = ribbonData(track, -10, 10, 1, { tile });
    const along = data.uvs.filter((_, i) => i % 2 === 1);
    expect(Math.min(...along)).toBe(0);
    expect(Math.max(...along)).toBeCloseTo(track.length / tile, 6);
    const across = data.uvs.filter((_, i) => i % 2 === 0);
    expect(new Set(across)).toEqual(new Set([0, 1]));
  });
});

describe("a wall along the track", () => {
  it("stands between its bottom and top heights, at its sideways distance, all the way round", () => {
    const data = wallData(track, 120, 0.5, 18);
    expect(triangleCount(data)).toBe(n * 2);
    const heights = new Set<number>();
    for (let i = 0; i < data.positions.length; i += 3) {
      heights.add(data.positions[i + 1]);
      expect(locate(track, data.positions[i], data.positions[i + 2]).offset).toBeCloseTo(120, 0);
    }
    expect(heights).toEqual(new Set([0.5, 18]));
  });
});

describe("colors", () => {
  it("turns a hex color into red, green and blue between 0 and 1", () => {
    expect(rgb(0xff8000)).toEqual([1, 128 / 255, 0]);
    expect(rgb(0x000000)).toEqual([0, 0, 0]);
  });
});

describe("the crowd", () => {
  it("fills every row and column, with each row higher and further back than the last", () => {
    const crowd = crowdLayout(10, 4, 8, 6, 7, seeded(1));
    expect(crowd).toHaveLength(40);
    const firstRow = crowd.slice(0, 10);
    const lastRow = crowd.slice(30);
    expect(lastRow[0].y).toBeGreaterThan(firstRow[0].y);
    expect(lastRow[0].z).toBeGreaterThan(firstRow[0].z);
    expect(Math.min(...crowd.map((figure) => figure.x))).toBeLessThan(0);
    expect(Math.max(...crowd.map((figure) => figure.x))).toBeGreaterThan(0);
  });

  it("looks the same every time for the same seed", () => {
    expect(crowdLayout(5, 2, 8, 6, 7, seeded(9))).toEqual(crowdLayout(5, 2, 8, 6, 7, seeded(9)));
  });
});

describe("sharp corners", () => {
  const ring = buildTrack(Array.from({ length: 12 }, (_, i) => ({ x: Math.cos((i / 12) * Math.PI * 2) * 600, y: Math.sin((i / 12) * Math.PI * 2) * 600 })), 150);

  it("are found all round a tight loop, and put the inside toward the middle", () => {
    const corners = sharpCorners(ring, { span: 8, minTurn: 0.2 });
    expect(corners.length).toBeGreaterThan(10);
    for (const corner of corners) {
      const sample = ring.samples[corner.index];
      const inner = Math.hypot(sample.x + sample.nx * corner.inside * 40, sample.y + sample.ny * corner.inside * 40);
      expect(inner).toBeLessThan(Math.hypot(sample.x, sample.y));
    }
  });

  it("are rare on a loop that is mostly long straights", () => {
    const stadium = buildTrack([{ x: -3000, y: -400 }, { x: 0, y: -400 }, { x: 3000, y: -400 }, { x: 3000, y: 400 }, { x: 0, y: 400 }, { x: -3000, y: 400 }], 150);
    expect(sharpCorners(stadium, { span: 3, minTurn: 0.5 }).length).toBeLessThan(stadium.samples.length / 6);
  });
});

describe("seeded numbers", () => {
  it("repeat for the same seed and stay between 0 and 1", () => {
    const a = seeded(5);
    const b = seeded(5);
    for (let i = 0; i < 50; i++) {
      const value = a();
      expect(value).toBe(b());
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});
