// Skid marks: dark ribbons the tires leave on the road, kept in a fixed ring of quads that the oldest
// mark gets overwritten in. The arrays are shared with the mesh, so drawing a mark costs no allocation.

const VERTICES_PER_QUAD = 4;
/** A mark is only extended once the tire has moved this far, and starts fresh if it jumped farther than the gap. */
const MIN_SEGMENT = 6;
const MAX_GAP = 45;
/** The last fraction of a mark's life, over which it fades out. */
const FADE_PART = 0.35;

/** Where one tire's mark currently ends, so the next piece joins on to it. */
export interface SkidPen {
  down: boolean;
  x: number;
  z: number;
  leftX: number;
  leftZ: number;
  rightX: number;
  rightZ: number;
  /** Whether the two edge points above have been worked out yet. */
  hasEdge: boolean;
}

export function newPen(): SkidPen {
  return { down: false, x: 0, z: 0, leftX: 0, leftZ: 0, rightX: 0, rightZ: 0, hasEdge: false };
}

export class SkidTrail {
  /** Twelve numbers (four corners of x, y, z) per mark. */
  readonly positions: Float32Array;
  /** Four numbers (red, green, blue, alpha) per corner. */
  readonly colors: Float32Array;
  private readonly age: Float32Array;
  private readonly strength: Float32Array;
  private cursor = 0;
  readonly capacity: number;
  /** How many seconds a mark lasts before it has faded away. */
  readonly lifetime: number;
  /** How high above the ground the marks sit. */
  private readonly height: number;

  constructor(capacity: number, lifetime: number, height: number) {
    this.capacity = capacity;
    this.lifetime = lifetime;
    this.height = height;
    this.positions = new Float32Array(capacity * VERTICES_PER_QUAD * 3);
    this.colors = new Float32Array(capacity * VERTICES_PER_QUAD * 4);
    for (let i = 0; i < this.colors.length; i += 4) this.colors[i] = this.colors[i + 1] = this.colors[i + 2] = 0.04;
    this.age = new Float32Array(capacity).fill(lifetime);
    this.strength = new Float32Array(capacity);
  }

  /** Extends this tire's mark to (x, z), `halfWidth` either side. Returns whether a piece was added. */
  stroke(pen: SkidPen, x: number, z: number, halfWidth: number, strength: number): boolean {
    if (!pen.down) {
      pen.down = true;
      pen.hasEdge = false;
      pen.x = x;
      pen.z = z;
      return false;
    }
    const dx = x - pen.x;
    const dz = z - pen.z;
    const distance = Math.hypot(dx, dz);
    if (distance < MIN_SEGMENT) return false;
    if (distance > MAX_GAP) {
      pen.x = x;
      pen.z = z;
      pen.hasEdge = false;
      return false;
    }
    const sideX = (-dz / distance) * halfWidth;
    const sideZ = (dx / distance) * halfWidth;
    if (!pen.hasEdge) {
      pen.leftX = pen.x + sideX;
      pen.leftZ = pen.z + sideZ;
      pen.rightX = pen.x - sideX;
      pen.rightZ = pen.z - sideZ;
      pen.hasEdge = true;
    }
    const endLeftX = x + sideX;
    const endLeftZ = z + sideZ;
    const endRightX = x - sideX;
    const endRightZ = z - sideZ;

    const slot = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;
    const p = slot * VERTICES_PER_QUAD * 3;
    const corners = [pen.leftX, pen.leftZ, pen.rightX, pen.rightZ, endLeftX, endLeftZ, endRightX, endRightZ];
    for (let corner = 0; corner < VERTICES_PER_QUAD; corner++) {
      this.positions[p + corner * 3] = corners[corner * 2];
      this.positions[p + corner * 3 + 1] = this.height;
      this.positions[p + corner * 3 + 2] = corners[corner * 2 + 1];
    }
    this.age[slot] = 0;
    this.strength[slot] = strength;

    pen.x = x;
    pen.z = z;
    pen.leftX = endLeftX;
    pen.leftZ = endLeftZ;
    pen.rightX = endRightX;
    pen.rightZ = endRightZ;
    return true;
  }

  /** The tire left the road or stopped skidding: the next stroke starts a separate mark. */
  lift(pen: SkidPen): void {
    pen.down = false;
    pen.hasEdge = false;
  }

  /** Ages every mark and fades the old ones. */
  update(seconds: number): void {
    for (let slot = 0; slot < this.capacity; slot++) {
      if (this.age[slot] >= this.lifetime) continue;
      this.age[slot] += seconds;
      const left = (this.lifetime - this.age[slot]) / (this.lifetime * FADE_PART);
      const alpha = this.age[slot] >= this.lifetime ? 0 : this.strength[slot] * Math.min(1, left);
      const base = slot * VERTICES_PER_QUAD * 4;
      for (let corner = 0; corner < VERTICES_PER_QUAD; corner++) this.colors[base + corner * 4 + 3] = alpha;
    }
  }

  /** How many marks are still visible. */
  get activeCount(): number {
    let count = 0;
    for (let slot = 0; slot < this.capacity; slot++) if (this.age[slot] < this.lifetime) count++;
    return count;
  }
}
