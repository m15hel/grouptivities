// A fixed pool of particles (smoke, sparks, confetti) kept in flat arrays that the GPU reads directly.
// Spawning reuses the oldest slot, so nothing is allocated while the race runs.

const hexChannel = (hex: number, shift: number): number => ((hex >> shift) & 255) / 255;

export class ParticlePool {
  /** Three numbers (x, y, z) per particle. */
  readonly positions: Float32Array;
  /** Four numbers (red, green, blue, alpha) per particle. */
  readonly colors: Float32Array;
  /** The size of each particle in world units; 0 for the ones not in use. */
  readonly sizes: Float32Array;
  private readonly velocity: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly startSize: Float32Array;
  private readonly startAlpha: Float32Array;
  private readonly grow: Float32Array;
  private readonly gravity: Float32Array;
  private cursor = 0;
  readonly capacity: number;

  constructor(capacity: number) {
    this.capacity = capacity;
    this.positions = new Float32Array(capacity * 3);
    this.colors = new Float32Array(capacity * 4);
    this.sizes = new Float32Array(capacity);
    this.velocity = new Float32Array(capacity * 3);
    this.age = new Float32Array(capacity).fill(1);
    this.life = new Float32Array(capacity).fill(1);
    this.startSize = new Float32Array(capacity);
    this.startAlpha = new Float32Array(capacity);
    this.grow = new Float32Array(capacity);
    this.gravity = new Float32Array(capacity);
  }

  /**
   * Starts a particle at (x, y, z) moving at (vx, vy, vz) per second. It lasts `life` seconds, starts at `size`
   * and grows by `grow` per second, fades out from `alpha`, and falls with `gravity`. It takes the place of the oldest one when the pool is full.
   */
  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, color: number, alpha: number, grow = 0, gravity = 0): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;
    this.positions[i * 3] = x;
    this.positions[i * 3 + 1] = y;
    this.positions[i * 3 + 2] = z;
    this.velocity[i * 3] = vx;
    this.velocity[i * 3 + 1] = vy;
    this.velocity[i * 3 + 2] = vz;
    this.age[i] = 0;
    this.life[i] = Math.max(0.01, life);
    this.startSize[i] = size;
    this.startAlpha[i] = alpha;
    this.grow[i] = grow;
    this.gravity[i] = gravity;
    this.colors[i * 4] = hexChannel(color, 16);
    this.colors[i * 4 + 1] = hexChannel(color, 8);
    this.colors[i * 4 + 2] = hexChannel(color, 0);
    this.colors[i * 4 + 3] = alpha;
    this.sizes[i] = size;
  }

  /** Moves every live particle forward and fades it; a particle that has run out of life shrinks to nothing. */
  update(seconds: number): void {
    for (let i = 0; i < this.capacity; i++) {
      if (this.age[i] >= this.life[i]) {
        if (this.sizes[i] !== 0) {
          this.sizes[i] = 0;
          this.colors[i * 4 + 3] = 0;
        }
        continue;
      }
      this.age[i] += seconds;
      const t = Math.min(1, this.age[i] / this.life[i]);
      this.velocity[i * 3 + 1] -= this.gravity[i] * seconds;
      this.positions[i * 3] += this.velocity[i * 3] * seconds;
      this.positions[i * 3 + 1] += this.velocity[i * 3 + 1] * seconds;
      this.positions[i * 3 + 2] += this.velocity[i * 3 + 2] * seconds;
      this.sizes[i] = Math.max(0, this.startSize[i] + this.grow[i] * this.age[i]);
      // A quick fade-in avoids pops; the rest of the life is a fade-out.
      this.colors[i * 4 + 3] = this.startAlpha[i] * Math.min(1, this.age[i] * 16) * (1 - t) * (1 - t * 0.3);
    }
  }

  /** How many particles are still alive. */
  get aliveCount(): number {
    let count = 0;
    for (let i = 0; i < this.capacity; i++) if (this.age[i] < this.life[i]) count++;
    return count;
  }

  /** Removes every particle. */
  clear(): void {
    this.age.fill(1);
    this.life.fill(1);
    this.sizes.fill(0);
    this.colors.fill(0);
  }
}
