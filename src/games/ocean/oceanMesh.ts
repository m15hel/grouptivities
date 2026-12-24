// The uneven mesh under the ground and the water, and the soft patches of color on the sand. Anything laid out
// evenly, like rings and spokes, shows through as a pattern, so the corners here are scattered on purpose.

import { BufferGeometry, Float32BufferAttribute } from "three";

/** How far corners stray from an even spread, as a share of the spacing. Under half, so triangles never fold over. */
const AROUND_JITTER = 0.32;
const OUTWARD_JITTER = 0.26;

interface Loop {
  angles: number[];
  /** Where this loop's first corner sits in the list of all corners. */
  start: number;
}

/**
 * A disc of radius `outer` made of irregular triangles, whose corners take their height from `height`.
 * `spacingAt` says roughly how far apart corners are at some distance from the middle.
 */
export function scatteredDisc(
  outer: number,
  height: (x: number, z: number) => number,
  spacingAt: (radius: number) => number,
  random: () => number,
): BufferGeometry {
  const positions: number[] = [0, height(0, 0), 0];
  const index: number[] = [];
  const addCorner = (angle: number, radius: number): void => {
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    positions.push(x, height(x, z), z);
  };

  let inner: Loop | null = null;
  let radius = 0;
  while (radius < outer) {
    let spacing = spacingAt(radius);
    radius += spacing;
    // The last loop is a smooth circle, exactly at the edge.
    const last = radius > outer - spacing * 0.6;
    if (last) radius = outer;
    spacing = spacingAt(radius);
    const count = Math.max(6, Math.round((Math.PI * 2 * radius) / spacing));
    const turn = random() * Math.PI * 2;
    const loop: Loop = { angles: [], start: positions.length / 3 };
    for (let i = 0; i < count; i += 1) {
      const angle = turn + ((i + (random() - 0.5) * 2 * AROUND_JITTER) / count) * Math.PI * 2;
      loop.angles.push(angle);
      addCorner(angle, last ? radius : radius + (random() - 0.5) * 2 * OUTWARD_JITTER * spacing);
    }
    if (inner) stitch(inner, loop, positions, index);
    else for (let i = 0; i < count; i += 1) index.push(0, loop.start + ((i + 1) % count), loop.start + i);
    inner = loop;
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  return geometry;
}

/** Fills the band between two loops with triangles, always stepping along whichever loop is behind. */
function stitch(inner: Loop, outer: Loop, positions: readonly number[], index: number[]): void {
  /** Seen from above, above zero when the triangle faces up. */
  const facing = (a: number, b: number, c: number): number =>
    (positions[b * 3 + 2] - positions[a * 3 + 2]) * (positions[c * 3] - positions[a * 3]) -
    (positions[b * 3] - positions[a * 3]) * (positions[c * 3 + 2] - positions[a * 3 + 2]);
  const insideCount = inner.angles.length;
  const outsideCount = outer.angles.length;
  const ahead = (angle: number, from: number): number => {
    const turn = (angle - from) % (Math.PI * 2);
    return turn < 0 ? turn + Math.PI * 2 : turn;
  };
  // Start with the two corners that are closest in angle.
  const from = inner.angles[0];
  const gap = (angle: number): number => Math.min(ahead(angle, from), ahead(from, angle));
  const first = outer.angles.reduce((best, angle, i) => (gap(angle) < gap(outer.angles[best]) ? i : best), 0);
  /** How far round each loop's corner is, counted on past a full turn. */
  const along = (loop: Loop, offset: number, step: number): number => {
    const count = loop.angles.length;
    const angle = loop.angles[(offset + step) % count];
    const begin = loop.angles[offset];
    const opening = loop === inner ? 0 : ahead(begin, from) > Math.PI ? ahead(begin, from) - Math.PI * 2 : ahead(begin, from);
    return opening + (step === count ? Math.PI * 2 : ahead(angle, begin));
  };
  const insideAt = (step: number): number => inner.start + (step % insideCount);
  const outsideAt = (step: number): number => outer.start + ((first + step) % outsideCount);

  let i = 0;
  let j = 0;
  while (i < insideCount || j < outsideCount) {
    const outsideStep: [number, number, number] = [insideAt(i), outsideAt(j + 1), outsideAt(j)];
    const insideStep: [number, number, number] = [insideAt(i), insideAt(i + 1), outsideAt(j)];
    let stepOutside = i === insideCount || (j < outsideCount && along(outer, first, j + 1) <= along(inner, 0, i + 1));
    // The scatter can tip a thin triangle over; stepping along the other loop instead keeps it facing up.
    const canSwap = stepOutside ? i < insideCount : j < outsideCount;
    if (canSwap && facing(...(stepOutside ? outsideStep : insideStep)) <= 0 && facing(...(stepOutside ? insideStep : outsideStep)) > 0) {
      stepOutside = !stepOutside;
    }
    index.push(...(stepOutside ? outsideStep : insideStep));
    if (stepOutside) j += 1;
    else i += 1;
  }
}

/** A repeatable number from -1 to 1 for each corner of an invisible lattice. */
function latticeValue(x: number, z: number): number {
  let mixed = Math.imul(x, 374761393) ^ Math.imul(z, 668265263);
  mixed = Math.imul(mixed ^ (mixed >>> 13), 1274126177);
  return (((mixed ^ (mixed >>> 16)) >>> 0) / 4294967295) * 2 - 1;
}

function smoothNoise(x: number, z: number): number {
  const column = Math.floor(x);
  const row = Math.floor(z);
  const ease = (t: number): number => t * t * (3 - 2 * t);
  const across = ease(x - column);
  const down = ease(z - row);
  const top = latticeValue(column, row) + (latticeValue(column + 1, row) - latticeValue(column, row)) * across;
  const bottom = latticeValue(column, row + 1) + (latticeValue(column + 1, row + 1) - latticeValue(column, row + 1)) * across;
  return top + (bottom - top) * down;
}

/** Soft, irregular patches from -1 to 1: two sizes laid over each other, each turned so neither lines up. */
export function patchNoise(x: number, z: number): number {
  const broad = smoothNoise((x * 0.8 - z * 0.6) * 0.16, (x * 0.6 + z * 0.8) * 0.16);
  const fine = smoothNoise((x * 0.28 + z * 0.96) * 0.47 + 31.7, (z * 0.28 - x * 0.96) * 0.47 + 11.3);
  return broad * 0.65 + fine * 0.35;
}
