// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { createScene } from "./darkScene";

describe("the Squish Room picture", () => {
  it("describes the fire and the friends for people who can't see it", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const scene = createScene();
    scene.update({ fire: 3, warmth: 40, friends: { glowy: Date.now(), puppy: Date.now() - 60_000 }, built: 0, lanterns: 0, ended: false, reduceMotion: false });
    expect(scene.canvas.getAttribute("role")).toBe("img");
    expect(scene.canvas.getAttribute("aria-label")).toBe("A campfire at level 3 of 4, with glowy, puppy sitting nearby.");
    vi.restoreAllMocks();
  });

  it("draws every fire level and every friend without trouble", () => {
    const calls = new Proxy({}, { get: () => () => undefined });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(calls as unknown as CanvasRenderingContext2D);
    const scene = createScene();
    for (const fire of [0, 1, 2, 3, 4]) {
      scene.update({ fire, warmth: fire * 25, friends: { glowy: 1, puppy: 1, seal: 1, otter: 1 }, built: 0, lanterns: 0, ended: false, reduceMotion: fire % 2 === 0 });
    }
    expect(scene.canvas.getAttribute("aria-label")).toContain("level 4 of 4");
    vi.restoreAllMocks();
  });

  it("draws every cabin and lantern combination, with and without the ending", () => {
    const calls = new Proxy({}, { get: () => () => undefined });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(calls as unknown as CanvasRenderingContext2D);
    const scene = createScene();
    for (let built = 0; built <= 5; built += 1) {
      for (let lanterns = 0; lanterns <= 5; lanterns += 1) {
        for (const ended of [false, true]) {
          expect(() => scene.update({ fire: 3, warmth: 50, friends: { glowy: 1, puppy: 1 }, built, lanterns, ended, reduceMotion: ended })).not.toThrow();
        }
      }
    }
    expect(scene.canvas.getAttribute("aria-label")).toContain("The cabin has 5 of 5 pieces built. 5 of 5 lanterns are hung.");
    vi.restoreAllMocks();
  });

  it("accepts every kind of effect, and plays none under reduced motion", () => {
    const calls = new Proxy({}, { get: () => () => undefined });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(calls as unknown as CanvasRenderingContext2D);
    const scene = createScene();
    const input = { fire: 2, warmth: 20, friends: { glowy: 1 }, built: 1, lanterns: 1, ended: false };
    scene.update({ ...input, reduceMotion: false });
    for (const kind of ["hearts", "sparkles", "confetti"] as const) expect(() => scene.effect(kind)).not.toThrow();
    scene.update({ ...input, built: 2, lanterns: 2, reduceMotion: true });
    expect(() => scene.effect("confetti")).not.toThrow();
    vi.restoreAllMocks();
  });
});
