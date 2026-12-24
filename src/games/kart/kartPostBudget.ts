// Watches how long frames take, so the extras (glow, vignette) can switch themselves off on a slow device.

export class FrameBudget {
  private frames = 0;
  private total = 0;
  private slow = false;
  /** An average frame slower than this many seconds counts as too slow. */
  private readonly slowSeconds: number;
  /** How many frames make one judgment. */
  private readonly window: number;
  /** Frames to ignore at the start, while shaders compile and textures upload. */
  private readonly warmup: number;

  constructor(slowSeconds = 1 / 30, window = 90, warmup = 45) {
    this.slowSeconds = slowSeconds;
    this.window = window;
    this.warmup = warmup;
  }

  /** Records one frame's length. Returns true once frames have proven too slow, and stays true afterward. */
  record(seconds: number): boolean {
    if (this.slow) return true;
    // Pauses (a hidden tab, a stalled frame) say nothing about how fast the drawing is.
    if (!(seconds > 0) || seconds > 0.25) return false;
    if (this.warmup > 0 && this.frames < this.warmup) {
      this.frames++;
      return false;
    }
    this.total += seconds;
    this.frames++;
    if (this.frames >= this.warmup + this.window) {
      this.slow = this.total / this.window > this.slowSeconds;
      this.total = 0;
      this.frames = this.warmup;
    }
    return this.slow;
  }
}
