// Which parts of the lagoon are solid, seen from above. Height is ignored, so a jump never crosses or lands on one.

import type { Obstacle, Spot } from "./oceanTypes";

/** Enough passes to settle a spot that touches several objects at once. */
const PUSH_PASSES = 4;
/** Rounding slack, so resting against an object doesn't count as being inside it. */
const TOUCHING = 1e-4;

type Polygon = Extract<Obstacle, { kind: "polygon" }>;

/** The closest spot on a polygon's outline, and whether `spot` is inside it. */
function nearestOnOutline({ corners }: Polygon, spot: Spot): { edge: Spot; inside: boolean } {
  let edge = corners[0];
  let best = Infinity;
  let inside = false;
  corners.forEach((from, index) => {
    const to = corners[(index + 1) % corners.length];
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const along = Math.min(1, Math.max(0, ((spot.x - from.x) * dx + (spot.z - from.z) * dz) / (dx * dx + dz * dz || 1)));
    const point = { x: from.x + dx * along, z: from.z + dz * along };
    const distance = Math.hypot(spot.x - point.x, spot.z - point.z);
    if (distance < best) {
      best = distance;
      edge = point;
    }
    // Counts the edges crossed by a line running from the spot toward +x.
    if (from.z > spot.z !== to.z > spot.z && spot.x < from.x + (dx * (spot.z - from.z)) / dz) inside = !inside;
  });
  return { edge, inside };
}

/** `spot` moved straight out of one object, far enough that a body of this radius no longer overlaps it. */
function pushOutOf(obstacle: Obstacle, spot: Spot, radius: number): Spot {
  if (obstacle.kind === "circle") {
    const dx = spot.x - obstacle.x;
    const dz = spot.z - obstacle.z;
    const distance = Math.hypot(dx, dz);
    const clear = obstacle.radius + radius;
    if (distance >= clear - TOUCHING) return spot;
    if (distance === 0) return { x: obstacle.x + clear, z: obstacle.z };
    return { x: obstacle.x + (dx / distance) * clear, z: obstacle.z + (dz / distance) * clear };
  }
  const { edge, inside } = nearestOnOutline(obstacle, spot);
  const distance = Math.hypot(spot.x - edge.x, spot.z - edge.z);
  if (!inside && distance >= radius - TOUCHING) return spot;
  if (distance === 0) return spot;
  // Away from the outline when outside it, and through it when inside.
  const scale = ((inside ? -1 : 1) * radius) / distance;
  return { x: edge.x + (spot.x - edge.x) * scale, z: edge.z + (spot.z - edge.z) * scale };
}

export function pushOut(spot: Spot, obstacles: readonly Obstacle[], radius: number): Spot {
  let next = spot;
  for (let pass = 0; pass < PUSH_PASSES; pass++) {
    const before = next;
    for (const obstacle of obstacles) next = pushOutOf(obstacle, next, radius);
    if (next === before) break;
  }
  return next;
}

export function isBlocked(spot: Spot, obstacles: readonly Obstacle[], radius: number): boolean {
  return obstacles.some((obstacle) => {
    if (obstacle.kind === "circle") return Math.hypot(spot.x - obstacle.x, spot.z - obstacle.z) < obstacle.radius + radius - 2 * TOUCHING;
    const { edge, inside } = nearestOnOutline(obstacle, spot);
    return inside || Math.hypot(spot.x - edge.x, spot.z - edge.z) < radius - 2 * TOUCHING;
  });
}

/** The smallest outline with no dents that goes around all the spots. */
export function outlineAround(spots: readonly Spot[]): Obstacle {
  const sorted = [...spots].sort((a, b) => a.x - b.x || a.z - b.z);
  const turnsRight = (a: Spot, b: Spot, c: Spot) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x) <= 0;
  const half = (list: Spot[]): Spot[] => {
    const chain: Spot[] = [];
    for (const spot of list) {
      while (chain.length > 1 && turnsRight(chain[chain.length - 2], chain[chain.length - 1], spot)) chain.pop();
      chain.push(spot);
    }
    // The last corner starts the other half.
    return chain.slice(0, -1);
  };
  return { kind: "polygon", corners: [...half(sorted), ...half([...sorted].reverse())] };
}
