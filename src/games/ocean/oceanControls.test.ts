// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { createOceanControls } from "./oceanControls";
import { FLOOR_LEVEL, heightAt, PLUG, SPAWN, WALK_RADIUS } from "./oceanTerrain";
import type { Obstacle, OceanControls } from "./oceanTypes";

const PER_PIXEL = 0.0022;
const FRAME = 1 / 60;

let lockedElement: Element | null = null;
let element: HTMLElement;
let requestPointerLock: Mock<() => Promise<void> | undefined>;
let exitPointerLock: Mock<() => void>;
let onRelease: Mock<() => void>;
let made: OceanControls[] = [];
let obstacles: Obstacle[] = [];

function make(): OceanControls {
  const controls = createOceanControls({ element, onRelease, obstacles });
  made.push(controls);
  return controls;
}

function enabled(): OceanControls {
  const controls = make();
  controls.enable();
  return controls;
}

function moveMouse(dx: number, dy: number): void {
  const event = new MouseEvent("mousemove", { bubbles: true });
  Object.defineProperty(event, "movementX", { value: dx });
  Object.defineProperty(event, "movementY", { value: dy });
  document.dispatchEvent(event);
}

function mouse(type: "mousedown" | "mouseup", button = 0, target: Element = element): void {
  target.dispatchEvent(new MouseEvent(type, { button, bubbles: true, cancelable: true }));
}

function key(type: "keydown" | "keyup", code: string, init: KeyboardEventInit = {}, target: Element = document.body): KeyboardEvent {
  const event = new KeyboardEvent(type, { code, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

function setLocked(target: Element | null): void {
  lockedElement = target;
  document.dispatchEvent(new Event("pointerlockchange"));
}

/** Turns with the mouse until the view faces the given yaw. Needs pointer lock. */
function face(controls: OceanControls, yaw: number): void {
  const difference = Math.atan2(Math.sin(yaw - controls.view.yaw), Math.cos(yaw - controls.view.yaw));
  // In small moves, because one huge movement is ignored as bogus.
  for (let i = 0; i < 10; i++) moveMouse(difference / 10 / PER_PIXEL, 0);
  expect(Math.cos(controls.view.yaw - yaw)).toBeCloseTo(1);
}

function walk(controls: OceanControls, frames: number, level: number): void {
  for (let i = 0; i < frames; i++) controls.update(FRAME, level);
}

function groundUnder(controls: OceanControls): number {
  const { x, z } = controls.view.position;
  return heightAt(x, z);
}

beforeEach(() => {
  obstacles = [];
  lockedElement = null;
  element = document.createElement("div");
  document.body.appendChild(element);
  requestPointerLock = vi.fn<() => Promise<void> | undefined>(() => undefined);
  exitPointerLock = vi.fn<() => void>();
  Object.defineProperty(element, "requestPointerLock", { value: requestPointerLock, configurable: true });
  Object.defineProperty(document, "pointerLockElement", { get: () => lockedElement, configurable: true });
  Object.defineProperty(document, "exitPointerLock", { value: exitPointerLock, configurable: true });
  onRelease = vi.fn<() => void>();
});

afterEach(() => {
  made.forEach((controls) => controls.disable());
  made = [];
  document.body.replaceChildren();
});

describe("looking around", () => {
  it("starts at the spawn, looking out to sea and slightly down", () => {
    const { view } = make();
    expect(view).toEqual({ position: { x: SPAWN.x, y: heightAt(SPAWN.x, SPAWN.z) + 1.6, z: SPAWN.z }, yaw: 0, pitch: -0.25 });
  });

  it("turns right and looks up with the locked mouse", () => {
    const controls = enabled();
    setLocked(element);
    moveMouse(100, -50);
    expect(controls.view.yaw).toBeCloseTo(100 * PER_PIXEL);
    expect(controls.view.pitch).toBeCloseTo(-0.25 + 50 * PER_PIXEL);
  });

  it("clamps pitch and wraps yaw", () => {
    const controls = enabled();
    setLocked(element);
    for (let i = 0; i < 10; i++) moveMouse(400, -400);
    expect(controls.view.pitch).toBe(1.35);
    expect(Math.abs(controls.view.yaw)).toBeLessThanOrEqual(Math.PI);
    expect(Math.sin(controls.view.yaw)).toBeCloseTo(Math.sin(4000 * PER_PIXEL));
    for (let i = 0; i < 10; i++) moveMouse(0, 400);
    expect(controls.view.pitch).toBe(-1.35);
  });

  it("ignores the huge bogus movement at lock start", () => {
    const controls = enabled();
    setLocked(element);
    moveMouse(1800, -900);
    expect(controls.view.yaw).toBe(0);
    expect(controls.view.pitch).toBe(-0.25);
  });

  it("without pointer lock, looks only while dragging, and drinks meanwhile", () => {
    const controls = enabled();
    moveMouse(100, 0);
    expect(controls.view.yaw).toBe(0);
    mouse("mousedown");
    moveMouse(100, 0);
    expect(controls.drinking).toBe(true);
    expect(controls.view.yaw).toBeCloseTo(100 * PER_PIXEL);
    mouse("mouseup");
    moveMouse(100, 0);
    expect(controls.drinking).toBe(false);
    expect(controls.view.yaw).toBeCloseTo(100 * PER_PIXEL);
  });

  it("hands out copies of the view", () => {
    const controls = make();
    controls.view.position.x = 50;
    expect(controls.view.position.x).toBe(SPAWN.x);
  });
});

describe("drinking", () => {
  it("follows the left button but not the right one", () => {
    const controls = enabled();
    setLocked(element);
    mouse("mousedown", 2);
    expect(controls.drinking).toBe(false);
    mouse("mousedown");
    expect(controls.drinking).toBe(true);
    mouse("mouseup");
    expect(controls.drinking).toBe(false);
  });

  it("follows F, and leaves Space for jumping", () => {
    const controls = enabled();
    key("keydown", "Space");
    expect(controls.drinking).toBe(false);
    expect(key("keydown", "KeyF").defaultPrevented).toBe(true);
    expect(controls.drinking).toBe(true);
    key("keyup", "KeyF");
    expect(controls.drinking).toBe(false);
  });

  it("ignores clicks on buttons drawn over the game", () => {
    const controls = enabled();
    const button = element.appendChild(document.createElement("button"));
    mouse("mousedown", 0, button);
    expect(controls.drinking).toBe(false);
  });

  it.each(["disable", "blur", "lock loss"])("stops, and drops held keys, on %s", (how) => {
    const controls = enabled();
    setLocked(element);
    mouse("mousedown");
    key("keydown", "KeyF");
    key("keydown", "KeyW");
    if (how === "disable") controls.disable();
    else if (how === "blur") window.dispatchEvent(new Event("blur"));
    else setLocked(null);
    expect(controls.drinking).toBe(false);
    walk(controls, 10, 0);
    expect(controls.view.position.z).toBe(SPAWN.z);
  });
});

describe("pointer lock", () => {
  it("is requested on enable, and again by a later enable if not held", () => {
    const controls = enabled();
    controls.enable();
    expect(requestPointerLock).toHaveBeenCalledTimes(2);
    setLocked(element);
    controls.enable();
    expect(requestPointerLock).toHaveBeenCalledTimes(2);
  });

  it("reports losing a lock that was held, and only then", () => {
    enabled();
    setLocked(null);
    expect(onRelease).not.toHaveBeenCalled();
    setLocked(element);
    setLocked(null);
    expect(onRelease).toHaveBeenCalledTimes(1);
  });

  it("is given back on disable without reporting a release", () => {
    const controls = enabled();
    setLocked(element);
    controls.disable();
    setLocked(null);
    expect(exitPointerLock).toHaveBeenCalledTimes(1);
    expect(onRelease).not.toHaveBeenCalled();
  });

  it("survives a refused or missing pointer lock", async () => {
    requestPointerLock.mockReturnValue(Promise.reject(new Error("denied")));
    expect(() => enabled()).not.toThrow();
    await Promise.resolve();
    Object.defineProperty(element, "requestPointerLock", { value: undefined, configurable: true });
    expect(() => enabled()).not.toThrow();
  });
});

describe("walking", () => {
  it.each([
    ["KeyW", 0, -1],
    ["ArrowUp", 0, -1],
    ["KeyS", 0, 1],
    ["ArrowDown", 0, 1],
    ["KeyA", -1, 0],
    ["ArrowLeft", -1, 0],
    ["KeyD", 1, 0],
    ["ArrowRight", 1, 0],
  ])("%s walks at 4.5 m/s and stops the page scrolling", (code, dirX, dirZ) => {
    const controls = enabled();
    expect(key("keydown", code).defaultPrevented).toBe(true);
    walk(controls, 30, 0);
    expect(controls.view.position.x - SPAWN.x).toBeCloseTo(dirX * 2.25);
    expect(controls.view.position.z - SPAWN.z).toBeCloseTo(dirZ * 2.25);
    expect(controls.view.position.y).toBeCloseTo(groundUnder(controls) + 1.6);
  });

  it("sprints with Shift at more than twice walking speed, no faster diagonally", () => {
    const controls = enabled();
    key("keydown", "ShiftLeft", { shiftKey: true });
    key("keydown", "KeyW", { shiftKey: true });
    key("keydown", "KeyD", { shiftKey: true });
    walk(controls, 30, 0);
    const { x, z } = controls.view.position;
    expect(Math.hypot(x - SPAWN.x, z - SPAWN.z)).toBeCloseTo(5);
  });

  it("walks the way the view faces", () => {
    const controls = enabled();
    setLocked(element);
    face(controls, Math.PI / 2);
    key("keydown", "KeyW");
    walk(controls, 30, 0);
    expect(controls.view.position.x).toBeCloseTo(SPAWN.x + 2.25);
    expect(controls.view.position.z).toBeCloseTo(SPAWN.z);
  });

  it("ignores typing fields and browser shortcuts", () => {
    const controls = enabled();
    const input = document.body.appendChild(document.createElement("input"));
    expect(key("keydown", "KeyW", {}, input).defaultPrevented).toBe(false);
    expect(key("keydown", "KeyW", { metaKey: true }).defaultPrevented).toBe(false);
    walk(controls, 10, 0);
    expect(controls.view.position.z).toBe(SPAWN.z);
  });

  it("caps a huge frame time", () => {
    const controls = enabled();
    key("keydown", "KeyW");
    controls.update(60, 0);
    expect(SPAWN.z - controls.view.position.z).toBeCloseTo(0.45);
  });

  it("never walks from the spawn into deep water at the first sea level", () => {
    for (let i = 0; i < 24; i++) {
      const controls = enabled();
      setLocked(element);
      face(controls, (i / 24) * Math.PI * 2);
      key("keydown", "KeyW");
      key("keydown", "ShiftLeft");
      for (let frame = 0; frame < 600; frame++) {
        controls.update(FRAME, 0);
        expect(groundUnder(controls)).toBeGreaterThanOrEqual(-0.6);
      }
      controls.disable();
      setLocked(null);
    }
  });

  it("can walk down to the plug once the water is gone", () => {
    const controls = enabled();
    setLocked(element);
    key("keydown", "KeyW");
    const distance = () => Math.hypot(PLUG.x - controls.view.position.x, PLUG.z - controls.view.position.z);
    for (let frame = 0; frame < 3000 && distance() > 3; frame++) {
      const { x, z } = controls.view.position;
      face(controls, Math.atan2(PLUG.x - x, z - PLUG.z));
      controls.update(FRAME, FLOOR_LEVEL);
    }
    expect(distance()).toBeLessThanOrEqual(3);
  });

  it("lets someone in too deep climb up but not go deeper", () => {
    const controls = enabled();
    // Walk out over the drained seabed, then let the sea back in.
    key("keydown", "KeyW");
    walk(controls, 600, FLOOR_LEVEL);
    const deep = groundUnder(controls);
    expect(deep).toBeLessThan(-5);
    walk(controls, 1, 0);
    expect(groundUnder(controls)).toBeGreaterThanOrEqual(deep);
    key("keyup", "KeyW");
    key("keydown", "KeyS");
    walk(controls, 30, 0);
    expect(groundUnder(controls)).toBeGreaterThan(deep);
  });

  it("never leaves the walking radius", () => {
    const controls = enabled();
    key("keydown", "KeyS");
    key("keydown", "KeyD");
    for (let frame = 0; frame < 2000; frame++) {
      controls.update(FRAME, FLOOR_LEVEL);
      const { x, z } = controls.view.position;
      expect(Math.hypot(x, z)).toBeLessThanOrEqual(WALK_RADIUS);
    }
    const { x, z } = controls.view.position;
    expect(Math.hypot(x, z)).toBeGreaterThan(WALK_RADIUS - 1);
  });

  it("goes back to the start on reset, even in mid-jump", () => {
    const controls = enabled();
    key("keydown", "Space");
    walk(controls, 10, 0);
    controls.reset();
    walk(controls, 1, 0);
    expect(height(controls)).toBeCloseTo(0);
  });

  it("goes back to the start on reset after walking and looking", () => {
    const controls = enabled();
    setLocked(element);
    moveMouse(200, 100);
    key("keydown", "KeyW");
    walk(controls, 60, 0);
    controls.reset();
    expect(controls.view).toEqual(make().view);
  });
});

/** How far the eyes are above where they are when standing. */
function height(controls: OceanControls): number {
  return controls.view.position.y - 1.6 - groundUnder(controls);
}

describe("jumping", () => {
  /** Runs frames and returns the height after each. */
  const heights = (controls: OceanControls, frames: number): number[] =>
    Array.from({ length: frames }, () => {
      controls.update(FRAME, 0);
      return height(controls);
    });

  it("hops about a metre on Space, lands again within a second, and stops the page scrolling", () => {
    const controls = enabled();
    expect(key("keydown", "Space").defaultPrevented).toBe(true);
    const path = heights(controls, 60);
    expect(Math.max(...path)).toBeGreaterThan(0.7);
    expect(Math.max(...path)).toBeLessThan(1.1);
    expect(path.at(-1)).toBeCloseTo(0);
    expect(Math.min(...path)).toBeGreaterThanOrEqual(-1e-9);
  });

  it("hops once however long Space is held, and again on a fresh press", () => {
    const controls = enabled();
    key("keydown", "Space");
    heights(controls, 60);
    key("keydown", "Space", { repeat: true });
    expect(Math.max(...heights(controls, 30))).toBeCloseTo(0);
    key("keyup", "Space");
    key("keydown", "Space");
    expect(Math.max(...heights(controls, 30))).toBeGreaterThan(0.7);
  });

  it("can't jump again while in the air", () => {
    const controls = enabled();
    key("keydown", "Space");
    heights(controls, 15);
    key("keyup", "Space");
    key("keydown", "Space");
    expect(Math.max(...heights(controls, 60))).toBeLessThan(1.1);
    expect(height(controls)).toBeCloseTo(0);
  });

  it("doesn't get anyone into deep water or past the edge", () => {
    const controls = enabled();
    key("keydown", "ShiftLeft");
    key("keydown", "KeyW");
    for (let i = 0; i < 600; i++) {
      if (i % 50 === 0) {
        key("keyup", "Space");
        key("keydown", "Space");
      }
      controls.update(FRAME, 0);
      expect(groundUnder(controls)).toBeGreaterThanOrEqual(-0.6);
      const { x, z } = controls.view.position;
      expect(Math.hypot(x, z)).toBeLessThanOrEqual(WALK_RADIUS);
    }
  });
});

describe("solid objects", () => {
  /** A dry sea level, so only the objects get in the way. */
  const DRY = FLOOR_LEVEL - 5;
  /** The player faces north (toward -z) from the spawn. */
  const rockAhead = (offset = 0): Obstacle => ({ kind: "circle", x: SPAWN.x + offset, z: SPAWN.z - 3, radius: 1 });
  const wallAhead: Obstacle = {
    kind: "polygon",
    corners: [
      { x: SPAWN.x - 5, z: SPAWN.z - 3.2 },
      { x: SPAWN.x + 5, z: SPAWN.z - 3.2 },
      { x: SPAWN.x + 5, z: SPAWN.z - 3 },
      { x: SPAWN.x - 5, z: SPAWN.z - 3 },
    ],
  };

  it("stops you in front of a round object", () => {
    obstacles = [rockAhead()];
    const controls = enabled();
    key("keydown", "KeyW");
    walk(controls, 120, DRY);
    expect(controls.view.position.z).toBeGreaterThan(SPAWN.z - 2);
  });

  it("stops you at a thin wall, even sprinting through slow frames", () => {
    obstacles = [wallAhead];
    const controls = enabled();
    key("keydown", "KeyW");
    key("keydown", "ShiftLeft");
    for (let i = 0; i < 30; i++) controls.update(0.1, DRY);
    expect(controls.view.position.z).toBeGreaterThan(SPAWN.z - 3);
  });

  it("does not let a jump carry you through", () => {
    obstacles = [wallAhead];
    const controls = enabled();
    key("keydown", "KeyW");
    key("keydown", "ShiftLeft");
    for (let i = 0; i < 150; i++) {
      if (i % 50 === 20) {
        key("keydown", "Space");
        key("keyup", "Space");
      }
      controls.update(FRAME, DRY);
    }
    expect(controls.view.position.z).toBeGreaterThan(SPAWN.z - 3);
    expect(controls.view.position.y).toBeLessThan(heightAt(SPAWN.x, SPAWN.z - 2) + 3);
  });

  it("slides around an object you hit off-center", () => {
    obstacles = [rockAhead(0.5)];
    const controls = enabled();
    key("keydown", "KeyW");
    walk(controls, 150, DRY);
    expect(controls.view.position.z).toBeLessThan(SPAWN.z - 5);
  });

  it("slides along a wall you walk into at an angle", () => {
    obstacles = [wallAhead];
    const controls = enabled();
    setLocked(element);
    face(controls, Math.PI / 4);
    key("keydown", "KeyW");
    walk(controls, 70, DRY);
    expect(controls.view.position.x).toBeGreaterThan(SPAWN.x + 3);
    expect(controls.view.position.z).toBeGreaterThan(SPAWN.z - 3);
  });

  it("lets you back away after bumping into something", () => {
    obstacles = [rockAhead()];
    const controls = enabled();
    key("keydown", "KeyW");
    walk(controls, 120, DRY);
    key("keyup", "KeyW");
    key("keydown", "KeyS");
    walk(controls, 60, DRY);
    expect(controls.view.position.z).toBeGreaterThan(SPAWN.z);
  });
});
