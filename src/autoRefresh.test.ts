import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAutoRefresher } from "./autoRefresh";

describe("createAutoRefresher", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const make = (run: () => Promise<boolean>, visible = () => true) =>
    createAutoRefresher({ run, intervalMs: 5 * 60_000, minGapMs: 60_000, isVisible: visible, now: () => Date.now() });

  it("refreshes every interval while the page is open", async () => {
    const run = vi.fn().mockResolvedValue(true);
    const refresher = make(run);
    refresher.start();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(run).toHaveBeenCalledTimes(2);
    refresher.stop();
  });

  it("does not refresh while the page is hidden", async () => {
    const run = vi.fn().mockResolvedValue(true);
    const refresher = make(run, () => false);
    refresher.start();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(run).not.toHaveBeenCalled();
    refresher.stop();
  });

  it("refreshes when the person comes back, but not twice in a row within the minimum gap", async () => {
    const run = vi.fn().mockResolvedValue(true);
    const refresher = make(run);
    refresher.onVisible();
    await vi.advanceTimersByTimeAsync(0);
    refresher.onVisible();
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(61_000);
    refresher.onVisible();
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("tries again right away when there was nothing it could do yet", async () => {
    const run = vi.fn().mockResolvedValue(false);
    const refresher = make(run);
    refresher.onVisible();
    await vi.advanceTimersByTimeAsync(0);
    refresher.onVisible();
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("keeps going after a refresh fails", async () => {
    const run = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(true);
    const refresher = make(run);
    refresher.start();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(run).toHaveBeenCalledTimes(2);
    refresher.stop();
  });
});

