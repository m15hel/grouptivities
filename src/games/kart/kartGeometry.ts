// The shapes along the track (road, curbs, walls) as plain lists of numbers, which the 3D scene turns
// into meshes. Kept apart from three.js so the shapes can be tested.

import type { Sample, Track } from "./track";

/** A repeatable series of "random" numbers between 0 and 1, so scenery and pictures look the same every time. */
export function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

export interface MeshData {
  /** Three numbers (x, y, z) per corner, three corners per triangle. */
  positions: number[];
  /** Two numbers per corner: across the strip (0 to 1) and along the track (in tiles). */
  uvs: number[];
  /** Three numbers (red, green, blue) per corner, from 0 to 1. */
  colors: number[];
}

export type Rgb = [number, number, number];

export const WHITE: Rgb = [1, 1, 1];

/** Converts a hex color like 0xff0000 to red, green, blue from 0 to 1. */
export function rgb(hex: number): Rgb {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}

const TRIANGLE_CORNERS = [0, 1, 2, 1, 3, 2];

export interface StripOptions {
  color?: (segment: number) => Rgb;
  /** Which segments to include (all by default). */
  include?: (segment: number) => boolean;
  /** How many units of track make one tile of texture, along the strip. */
  tile?: number;
}

/** Adds one four-cornered quad (two triangles) to the data. */
function addQuad(data: MeshData, corners: [number, number, number][], uvs: [number, number][], color: Rgb): void {
  for (const index of TRIANGLE_CORNERS) {
    data.positions.push(...corners[index]);
    data.uvs.push(...uvs[index]);
    data.colors.push(...color);
  }
}

const sideways = (sample: Sample, lateral: number, y: number): [number, number, number] => [sample.x + sample.nx * lateral, y, sample.y + sample.ny * lateral];

/** A flat strip along the track between two sideways distances from the middle, at height `y`. */
export function ribbonData(track: Track, from: number, to: number, y: number, { color = () => WHITE, include = () => true, tile = 100 }: StripOptions = {}): MeshData {
  const data: MeshData = { positions: [], uvs: [], colors: [] };
  const n = track.samples.length;
  for (let i = 0; i < n; i++) {
    if (!include(i)) continue;
    const a = track.samples[i];
    const b = track.samples[(i + 1) % n];
    // The last segment runs on to the full length, so the texture lines up all the way round.
    const v0 = a.s / tile;
    const v1 = (i === n - 1 ? track.length : b.s) / tile;
    addQuad(data, [sideways(a, from, y), sideways(a, to, y), sideways(b, from, y), sideways(b, to, y)], [[0, v0], [1, v0], [0, v1], [1, v1]], color(i));
  }
  return data;
}

/** A wall standing along the track at a sideways distance, from height `bottom` up to `top`. */
export function wallData(track: Track, lateral: number, bottom: number, top: number, color: (segment: number) => Rgb = () => WHITE): MeshData {
  const data: MeshData = { positions: [], uvs: [], colors: [] };
  const n = track.samples.length;
  for (let i = 0; i < n; i++) {
    const a = track.samples[i];
    const b = track.samples[(i + 1) % n];
    const v0 = a.s / 100;
    const v1 = (i === n - 1 ? track.length : b.s) / 100;
    addQuad(data, [sideways(a, lateral, bottom), sideways(a, lateral, top), sideways(b, lateral, bottom), sideways(b, lateral, top)], [[0, v0], [1, v0], [0, v1], [1, v1]], color(i));
  }
  return data;
}

/** How many triangles the data holds. */
export const triangleCount = (data: MeshData): number => data.positions.length / 9;

export interface CrowdFigure {
  /** Along the stand, from its middle. */
  x: number;
  /** Height of the feet. */
  y: number;
  /** Back from the front row. */
  z: number;
  /** Offset in the bobbing, so the crowd doesn't move as one. */
  phase: number;
  /** A number from 0 to 1 that picks the figure's shirt color. */
  hue: number;
  /** How tall this figure is. */
  height: number;
}

/** Spectators standing on rows of risers: each row sits higher and further back than the one in front. */
export function crowdLayout(columns: number, rows: number, spacing: number, riserHeight: number, rowDepth: number, random: () => number): CrowdFigure[] {
  const figures: CrowdFigure[] = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      // Every other row is shifted half a place, so heads show between the heads in front.
      const x = (column - (columns - 1) / 2 + (row % 2) * 0.5) * spacing + (random() - 0.5) * spacing * 0.3;
      figures.push({ x, y: (row + 1) * riserHeight, z: row * rowDepth + (random() - 0.5) * 2, phase: random() * Math.PI * 2, hue: random(), height: 9 + random() * 3 });
    }
  }
  return figures;
}

export interface Corner {
  /** The track sample at the middle of the corner. */
  index: number;
  /** Which side of the road is on the inside of the bend: -1 or 1, as in the sideways distances above. */
  inside: number;
  /** How far the road turns across the corner, in radians. */
  turn: number;
}

/** The places where the road bends sharply: every `every` samples that turn at least `minTurn` over `span` samples either side. */
export function sharpCorners(track: Track, { span = 5, minTurn = 0.45, every = 2 } = {}): Corner[] {
  const corners: Corner[] = [];
  const n = track.samples.length;
  for (let i = 0; i < n; i += every) {
    const before = track.samples[(i - span + n) % n];
    const after = track.samples[(i + span) % n];
    const here = track.samples[i];
    const turn = Math.abs(Math.atan2(before.tx * after.ty - before.ty * after.tx, before.tx * after.tx + before.ty * after.ty));
    if (turn < minTurn) continue;
    // The road bends toward its inside: the change in direction points that way.
    const toward = (after.tx - before.tx) * here.nx + (after.ty - before.ty) * here.ny;
    corners.push({ index: i, inside: toward >= 0 ? 1 : -1, turn });
  }
  return corners;
}
