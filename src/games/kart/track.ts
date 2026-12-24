// The race track: a closed loop described by a few points, smoothed into a curve, with a width.
// Everything about where a kart is on the track (how far along, how far off the middle) comes from here.

export interface Point {
  x: number;
  y: number;
}

/** One spot along the middle of the track, with the direction of travel and which way is "left" of it. */
export interface Sample {
  x: number;
  y: number;
  /** Unit direction of travel. */
  tx: number;
  ty: number;
  /** Unit direction across the track (the travel direction turned a quarter turn). */
  nx: number;
  ny: number;
  /** Distance along the track from the start line. */
  s: number;
}

export interface Track {
  samples: Sample[];
  /** Total length of one lap. */
  length: number;
  /** The width of the road. */
  width: number;
  /** How far the grass reaches past the road's edge, before the barrier. */
  grass: number;
}

/** How far apart the samples are along the track. */
const SPACING = 12;

/** A smooth curve through the points (Catmull-Rom), closing back on the first. */
function smoothLoop(points: Point[], stepsPerSegment: number): Point[] {
  const n = points.length;
  const out: Point[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let step = 0; step < stepsPerSegment; step++) {
      const t = step / stepsPerSegment;
      const t2 = t * t;
      const t3 = t2 * t;
      const blend = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push({ x: blend(p0.x, p1.x, p2.x, p3.x), y: blend(p0.y, p1.y, p2.y, p3.y) });
    }
  }
  return out;
}

/** Turns a loop of points into a track with evenly spaced samples. */
export function buildTrack(points: Point[], width: number, grass = 90): Track {
  const dense = smoothLoop(points, 40);
  // Walk the dense curve and drop a sample every SPACING units of distance.
  const spaced: Point[] = [dense[0]];
  let carried = 0;
  for (let i = 1; i <= dense.length; i++) {
    const from = dense[i - 1];
    const to = dense[i % dense.length];
    let segment = Math.hypot(to.x - from.x, to.y - from.y);
    let start = from;
    while (carried + segment >= SPACING) {
      const need = SPACING - carried;
      const f = need / segment;
      const next = { x: start.x + (to.x - start.x) * f, y: start.y + (to.y - start.y) * f };
      spaced.push(next);
      segment -= need;
      start = next;
      carried = 0;
    }
    carried += segment;
  }
  // The last point can land almost on the first; drop it so the loop doesn't double up.
  if (spaced.length > 2 && Math.hypot(spaced[spaced.length - 1].x - spaced[0].x, spaced[spaced.length - 1].y - spaced[0].y) < SPACING * 0.5) spaced.pop();

  const n = spaced.length;
  const samples: Sample[] = spaced.map((point, i) => {
    const ahead = spaced[(i + 1) % n];
    const behind = spaced[(i - 1 + n) % n];
    const dx = ahead.x - behind.x;
    const dy = ahead.y - behind.y;
    const size = Math.hypot(dx, dy) || 1;
    const tx = dx / size;
    const ty = dy / size;
    return { x: point.x, y: point.y, tx, ty, nx: -ty, ny: tx, s: i * SPACING };
  });
  return { samples, length: n * SPACING, width, grass };
}

/** Where a spot is relative to the track. */
export interface TrackPosition {
  /** Index of the nearest sample. */
  index: number;
  /** Distance along the track of the nearest sample. */
  s: number;
  /** How far across from the middle: positive to the left of travel, negative to the right. */
  offset: number;
}

/**
 * The nearest point on the middle of the track. With a `hint` (where it was last time) it only looks nearby,
 * which is quick and can't jump to a different part of the track that happens to be close.
 */
export function locate(track: Track, x: number, y: number, hint?: number): TrackPosition {
  const n = track.samples.length;
  const window = hint === undefined ? n : Math.min(n, 60);
  let best = 0;
  let bestDistance = Infinity;
  for (let k = 0; k < window; k++) {
    const i = hint === undefined ? k : (hint - Math.floor(window / 2) + k + n * 2) % n;
    const sample = track.samples[i];
    const d = (sample.x - x) ** 2 + (sample.y - y) ** 2;
    if (d < bestDistance) {
      bestDistance = d;
      best = i;
    }
  }
  const sample = track.samples[best];
  return { index: best, s: sample.s, offset: (x - sample.x) * sample.nx + (y - sample.y) * sample.ny };
}

/** Whether a spot is on the road itself (not the grass). */
export function onRoad(track: Track, offset: number): boolean {
  return Math.abs(offset) <= track.width / 2;
}

/** The sample `ahead` places further along (wrapping around the loop). */
export function sampleAhead(track: Track, index: number, ahead: number): Sample {
  const n = track.samples.length;
  return track.samples[(((index + ahead) % n) + n) % n];
}

/** A spot `lateral` to the left of the middle at the given sample. */
export function pointAt(track: Track, index: number, lateral: number): Point & { heading: number } {
  const sample = sampleAhead(track, index, 0);
  return { x: sample.x + sample.nx * lateral, y: sample.y + sample.ny * lateral, heading: Math.atan2(sample.ty, sample.tx) };
}

/** Starting places in rows of two behind the start line, front row first. */
export function startingGrid(track: Track, count: number): (Point & { heading: number })[] {
  const lane = track.width * 0.22;
  return Array.from({ length: count }, (_, place) => {
    const row = Math.floor(place / 2);
    const side = place % 2 === 0 ? lane : -lane;
    return pointAt(track, -(8 + row * 9), side);
  });
}

/** Rows of item boxes across the road at a few points around the lap. */
export function itemBoxSpots(track: Track): Point[] {
  const spots: Point[] = [];
  for (const fraction of [0.14, 0.38, 0.62, 0.86]) {
    const index = Math.round(track.samples.length * fraction);
    for (const lateral of [-track.width * 0.28, 0, track.width * 0.28]) spots.push(pointAt(track, index, lateral));
  }
  return spots;
}

/** Moves a running total of distance along the track forward by how far the kart's nearest spot moved, ignoring jumps. */
export function advanceProgress(progress: number, previousS: number, newS: number, length: number): number {
  let delta = newS - previousS;
  if (delta < -length / 2) delta += length;
  else if (delta > length / 2) delta -= length;
  // A jump across the infield isn't real progress.
  if (Math.abs(delta) > length / 6) return progress;
  return progress + delta;
}

/** The shape of the one track in the game. */
export const TRACK_POINTS: Point[] = [
  { x: 0, y: -600 },
  { x: 500, y: -650 },
  { x: 950, y: -450 },
  { x: 1100, y: -50 },
  { x: 900, y: 300 },
  { x: 500, y: 350 },
  { x: 250, y: 550 },
  { x: -250, y: 650 },
  { x: -750, y: 450 },
  { x: -900, y: 0 },
  { x: -700, y: -400 },
  { x: -300, y: -500 },
];

export const TRACK_WIDTH = 150;

export function createTrack(): Track {
  return buildTrack(TRACK_POINTS, TRACK_WIDTH);
}
