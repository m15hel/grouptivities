// A sharp, resizable game canvas with an animation loop, and saved best scores.

export interface GameCanvas {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  /** Runs `frame(seconds)` every animation frame while the canvas is on screen. */
  loop(frame: (seconds: number) => void): void;
}

/**
 * Makes a canvas that draws in fixed game units (`width` × `height`) but fills its
 * container, staying crisp on high-resolution screens.
 */
export function createGameCanvas(width: number, height: number): GameCanvas {
  const canvas = document.createElement("canvas");
  canvas.className = "game-canvas";
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = width * scale;
  canvas.height = height * scale;
  canvas.style.aspectRatio = `${width} / ${height}`;
  const context = canvas.getContext("2d")!;
  context.scale(scale, scale);

  return {
    canvas,
    context,
    loop(frame) {
      let last = performance.now();
      const tick = (now: number) => {
        requestAnimationFrame(tick);
        // Pause while the game isn't on screen (another tab or section is open).
        if (!canvas.isConnected) {
          last = now;
          return;
        }
        // Cap the step so a long pause doesn't make the ball jump.
        frame(Math.min((now - last) / 1000, 1 / 30));
        last = now;
      };
      requestAnimationFrame(tick);
    },
  };
}

/** Reads a saved best score, or `fallback` if there isn't one. */
export function loadBest(key: string, fallback: number): number {
  try {
    const saved = localStorage.getItem(key);
    return saved === null ? fallback : Number(saved);
  } catch {
    return fallback;
  }
}

export function saveBest(key: string, value: number): void {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // Best scores are just for fun; if storage is blocked they reset next time.
  }
}
