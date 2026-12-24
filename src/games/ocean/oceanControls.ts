// First-person walking and looking for "Gulp". With pointer lock the mouse turns the view and
// holding the left button drinks; without it, holding the button drinks and dragging turns the view, so the
// player can still aim while drinking. F also drinks, which suits a trackpad. Space jumps.

import { isBlocked, pushOut } from "./oceanSolids";
import { heightAt, SPAWN, WALK_RADIUS } from "./oceanTerrain";
import type { OceanControls, OceanControlsOptions, OceanView, Spot } from "./oceanTypes";

const RADIANS_PER_PIXEL = 0.0022;
const MAX_PITCH = 1.35;
const START_PITCH = -0.25;
/** Some browsers report one huge bogus movement when the pointer lock starts or ends. */
const MAX_SINGLE_MOVEMENT = 500;
const WALK_SPEED = 4.5;
const RUN_SPEED = 10;
/** A jump leaves the ground at this speed (m/s) and gravity pulls it back, for a hop of about 0.9 m. */
const JUMP_SPEED = 4.8;
const GRAVITY = 13;
const EYE_HEIGHT = 1.6;
/** How much room the player takes up beside solid objects. */
const BODY_RADIUS = 0.35;
/** A long step is walked in pieces this size, so it can't skip past something thin. */
const MAX_PIECE = 0.15;
/** How far the ground may be below the sea for the player to wade there. */
const WADE_DEPTH = 0.6;
/** Longer frames (a hidden tab, a stutter) move no further than this much time would. */
const MAX_STEP_SECONDS = 0.1;

const FORWARD_KEYS = ["KeyW", "ArrowUp"];
const BACK_KEYS = ["KeyS", "ArrowDown"];
const LEFT_KEYS = ["KeyA", "ArrowLeft"];
const RIGHT_KEYS = ["KeyD", "ArrowRight"];
const RUN_KEYS = ["ShiftLeft", "ShiftRight"];
const DRINK_KEY = "KeyF";
const JUMP_KEY = "Space";
const USED_KEYS = new Set([...FORWARD_KEYS, ...BACK_KEYS, ...LEFT_KEYS, ...RIGHT_KEYS, ...RUN_KEYS, DRINK_KEY, JUMP_KEY]);

function isTypingField(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])") !== null;
}

/** A button or other control drawn over the game, whose clicks are not for drinking. */
function isOverlayControl(target: EventTarget | null, element: HTMLElement): boolean {
  if (!(target instanceof Element)) return false;
  const control = target.closest("button, a, input, textarea, select, label");
  return control !== null && control !== element && element.contains(control);
}

/** Pulls a spot that is past the edge of the world back onto it. */
function keepInBounds({ x, z }: Spot): Spot {
  const radius = Math.hypot(x, z);
  if (radius <= WALK_RADIUS) return { x, z };
  // The tiny shrink keeps rounding from leaving the spot just outside.
  const scale = (WALK_RADIUS / radius) * (1 - 1e-12);
  return { x: x * scale, z: z * scale };
}

export function createOceanControls(options: OceanControlsOptions): OceanControls {
  const { element, onRelease, obstacles } = options;
  let enabled = false;
  let locked = false;
  let mouseHeld = false;
  const heldKeys = new Set<string>();
  let x = SPAWN.x;
  let z = SPAWN.z;
  let yaw = 0;
  let pitch = START_PITCH;
  /** How high the feet are above the ground, and how fast that is changing. */
  let lift = 0;
  let liftSpeed = 0;

  function letGo(): void {
    mouseHeld = false;
    heldKeys.clear();
  }

  function turn(deltaYaw: number, deltaPitch: number): void {
    const turned = yaw + deltaYaw;
    yaw = Math.atan2(Math.sin(turned), Math.cos(turned));
    pitch = Math.min(MAX_PITCH, Math.max(-MAX_PITCH, pitch + deltaPitch));
  }

  function onPointerLockChange(): void {
    const wasLocked = locked;
    locked = document.pointerLockElement === element;
    if (wasLocked && !locked) {
      letGo();
      onRelease();
    }
  }

  function onMouseMove(event: MouseEvent): void {
    // Without pointer lock, only a held button (a drag) turns the view.
    if (!locked && !mouseHeld) return;
    const dx = event.movementX || 0;
    const dy = event.movementY || 0;
    if (Math.abs(dx) > MAX_SINGLE_MOVEMENT || Math.abs(dy) > MAX_SINGLE_MOVEMENT) return;
    turn(dx * RADIANS_PER_PIXEL, -dy * RADIANS_PER_PIXEL);
  }

  function onMouseDown(event: MouseEvent): void {
    if (event.button !== 0 || isOverlayControl(event.target, element)) return;
    // Stops a drag from selecting the text drawn over the game.
    event.preventDefault();
    mouseHeld = true;
  }

  function onMouseUp(event: MouseEvent): void {
    if (event.button === 0) mouseHeld = false;
  }

  function onKeyDown(event: KeyboardEvent): void {
    // Browsers on a Mac skip keyup for keys let go while Command is down, so forget them all.
    if (event.key === "Meta") letGo();
    if (!USED_KEYS.has(event.code) || isTypingField(event.target)) return;
    // Leave browser shortcuts such as Command+R and Ctrl+W alone.
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    // Only a fresh press jumps, and only from the ground, so holding Space never flies.
    if (event.code === JUMP_KEY && !event.repeat && !heldKeys.has(JUMP_KEY) && lift === 0 && liftSpeed === 0) liftSpeed = JUMP_SPEED;
    heldKeys.add(event.code);
  }

  function onKeyUp(event: KeyboardEvent): void {
    if (!heldKeys.delete(event.code)) return;
    // Keeps letting go of Space from pressing a focused button.
    event.preventDefault();
  }

  function onContextMenu(event: Event): void {
    event.preventDefault();
  }

  function exitLock(): void {
    if (typeof document.exitPointerLock === "function") document.exitPointerLock();
  }

  function requestLock(): void {
    if (typeof element.requestPointerLock !== "function") return;
    try {
      const request: unknown = element.requestPointerLock();
      // A refusal is fine: drag-to-look takes over.
      if (request instanceof Promise) request.catch(() => undefined);
    } catch {
      // Same as a rejected promise.
    }
  }

  function pressed(codes: readonly string[]): boolean {
    return codes.some((code) => heldKeys.has(code));
  }

  function canStand(spot: Spot, waterLevel: number): boolean {
    const wadeLimit = waterLevel - WADE_DEPTH;
    const ground = heightAt(spot.x, spot.z);
    if (ground >= wadeLimit) return true;
    // Someone already in too deep may still head for higher ground.
    const here = heightAt(x, z);
    return here < wadeLimit && ground >= here;
  }

  /** Takes one short step, sliding around solid objects and along an axis when the straight way is blocked. */
  function stepPiece(stepX: number, stepZ: number, waterLevel: number): void {
    const alongX = { x: x + stepX, z };
    const alongZ = { x, z: z + stepZ };
    const slides = Math.abs(stepX) >= Math.abs(stepZ) ? [alongX, alongZ] : [alongZ, alongX];
    for (const wanted of [{ x: x + stepX, z: z + stepZ }, ...slides]) {
      const spot = keepInBounds(pushOut(keepInBounds(wanted), obstacles, BODY_RADIUS));
      if (Math.hypot(spot.x - x, spot.z - z) <= 1e-6 || isBlocked(spot, obstacles, BODY_RADIUS) || !canStand(spot, waterLevel)) continue;
      x = spot.x;
      z = spot.z;
      return;
    }
  }

  function step(stepX: number, stepZ: number, waterLevel: number): void {
    const pieces = Math.max(1, Math.ceil(Math.hypot(stepX, stepZ) / MAX_PIECE));
    for (let piece = 0; piece < pieces; piece++) stepPiece(stepX / pieces, stepZ / pieces, waterLevel);
  }

  /** Carries a jump up and back down. */
  function fall(seconds: number): void {
    if (lift === 0 && liftSpeed === 0) return;
    lift += liftSpeed * seconds - (GRAVITY * seconds * seconds) / 2;
    liftSpeed -= GRAVITY * seconds;
    if (lift <= 0) {
      lift = 0;
      liftSpeed = 0;
    }
  }

  return {
    enable(): void {
      if (enabled) {
        // Another click is another chance to get the lock back.
        if (!locked) requestLock();
        return;
      }
      enabled = true;
      locked = document.pointerLockElement === element;
      document.addEventListener("pointerlockchange", onPointerLockChange);
      document.addEventListener("mousemove", onMouseMove);
      document.addEventListener("mouseup", onMouseUp);
      document.addEventListener("keydown", onKeyDown);
      document.addEventListener("keyup", onKeyUp);
      window.addEventListener("blur", letGo);
      element.addEventListener("mousedown", onMouseDown);
      element.addEventListener("contextmenu", onContextMenu);
      if (!locked) requestLock();
    },
    disable(): void {
      if (!enabled) return;
      enabled = false;
      document.removeEventListener("pointerlockchange", onPointerLockChange);
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", letGo);
      element.removeEventListener("mousedown", onMouseDown);
      element.removeEventListener("contextmenu", onContextMenu);
      const wasLocked = locked || document.pointerLockElement === element;
      locked = false;
      letGo();
      if (wasLocked) exitLock();
    },
    get view(): OceanView {
      return { position: { x, y: heightAt(x, z) + EYE_HEIGHT + lift, z }, yaw, pitch };
    },
    get drinking(): boolean {
      return mouseHeld || heldKeys.has(DRINK_KEY);
    },
    update(deltaSeconds: number, waterLevel: number): void {
      if (!(deltaSeconds > 0)) return;
      const seconds = Math.min(deltaSeconds, MAX_STEP_SECONDS);
      fall(seconds);
      const ahead = Number(pressed(FORWARD_KEYS)) - Number(pressed(BACK_KEYS));
      const sideways = Number(pressed(RIGHT_KEYS)) - Number(pressed(LEFT_KEYS));
      const length = Math.hypot(ahead, sideways);
      if (length === 0) return;
      const speed = pressed(RUN_KEYS) ? RUN_SPEED : WALK_SPEED;
      const distance = (speed * seconds) / length;
      const sin = Math.sin(yaw);
      const cos = Math.cos(yaw);
      step((ahead * sin + sideways * cos) * distance, (sideways * sin - ahead * cos) * distance, waterLevel);
    },
    reset(): void {
      x = SPAWN.x;
      z = SPAWN.z;
      yaw = 0;
      pitch = START_PITCH;
      lift = 0;
      liftSpeed = 0;
    },
  };
}
