// Runs a refresh by itself every few minutes while the page is open and visible, and again when the person comes
// back to the page, without ever running two at once or more often than `minGapMs`.

export interface AutoRefreshOptions {
  /** Does one refresh. Return false to say nothing was done (for example, there was no sign-in to use). */
  run: () => Promise<boolean>;
  intervalMs: number;
  minGapMs: number;
  /** Whether the person is looking at the page right now. */
  isVisible: () => boolean;
  now?: () => number;
}

export interface AutoRefresher {
  /** Called when the person comes back to the page. */
  onVisible(): void;
  start(): void;
  stop(): void;
}

export function createAutoRefresher({ run, intervalMs, minGapMs, isVisible, now = Date.now }: AutoRefreshOptions): AutoRefresher {
  let running = false;
  let lastRun = -Infinity;
  let timer: ReturnType<typeof setInterval> | undefined;

  async function attempt(): Promise<void> {
    if (running || !isVisible() || now() - lastRun < minGapMs) return;
    running = true;
    try {
      if (await run()) lastRun = now();
    } catch {
      // A failed quiet refresh just waits for the next one; the button still shows real errors.
    } finally {
      running = false;
    }
  }

  return {
    onVisible: () => void attempt(),
    start() {
      timer ??= setInterval(() => void attempt(), intervalMs);
    },
    stop() {
      if (timer !== undefined) clearInterval(timer);
      timer = undefined;
    },
  };
}
