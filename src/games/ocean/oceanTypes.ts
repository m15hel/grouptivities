// Shared contract for "Gulp", our game inspired by Drink the Ocean. Every module imports its types from here;
// do not change a name without telling the lead. Terrain (heightAt, FLOOR_LEVEL, SPAWN, MERCHANT_STALL, SHIPWRECK, PLUG,
// WALK_RADIUS) lives in oceanTerrain.ts. Units are meters and seconds; y is up. The sea starts at y = 0.

export interface Spot {
  x: number;
  z: number;
}

export interface Point extends Spot {
  y: number;
}

/** Where the player's eyes are and where they look. yaw 0 looks toward -z, positive yaw turns right; pitch up is positive. */
export interface OceanView {
  position: Point;
  yaw: number;
  pitch: number;
}

export interface Straw {
  id: string;
  name: string;
  /** Coins to buy it; the first straw costs 0. */
  price: number;
  /** Units of water per second. */
  power: number;
  /** How far away (meters) it can slurp water from. */
  reach: number;
  /** 0 to 1: how big the whirlpool it makes looks. */
  swirl: number;
}

export type TreasureKind = "shell" | "coin" | "bottle" | "pearl" | "goblet" | "chest" | "idol";

export interface Treasure {
  id: number;
  kind: TreasureKind;
  value: number;
  /** Resting on the ground: y is heightAt(x, z). */
  position: Point;
}

/** Everything that is saved between visits. Plain data only. */
export interface OceanSave {
  /** Units of water drunk so far. */
  drunk: number;
  coins: number;
  /** Index into STRAWS of the straw in hand. */
  straw: number;
  /** Ids of treasure picked up. */
  collected: number[];
  /** Kinds and values carried but not yet sold are the sum of these treasure ids. */
  bag: number[];
  playSeconds: number;
  finished: boolean;
}

/** Pure game rules (oceanRules.ts). Every function returns a new save and never changes the one passed in. */
export interface OceanRules {
  STRAWS: readonly Straw[];
  TREASURES: readonly Treasure[];
  TOTAL_WATER: number;
  newSave(): OceanSave;
  /** Height of the sea now: 0 at the start, FLOOR_LEVEL when it's all gone. Never rises as `drunk` grows. */
  waterLevel(save: OceanSave): number;
  /** 0 to 1. */
  fractionDrunk(save: OceanSave): number;
  /** Drinks for `seconds` with the current straw. */
  drink(save: OceanSave, seconds: number): OceanSave;
  /** Where the straw drinks: the water looked at, or else the nearest water straight ahead within reach with no ground in the way; null otherwise, and when looking up. */
  aimAtWater(view: OceanView, level: number, reach: number): Point | null;
  /** Treasure that has been uncovered (the water is below it) and not yet picked up. */
  uncoveredTreasure(save: OceanSave): Treasure[];
  /** Picks up any uncovered treasure within arm's reach of these feet. `found` lists what was picked up. */
  pickUp(save: OceanSave, feet: Point): { save: OceanSave; found: Treasure[] };
  bagValue(save: OceanSave): number;
  nearStall(feet: Spot): boolean;
  sellBag(save: OceanSave): OceanSave;
  nextStraw(save: OceanSave): Straw | null;
  /** Buys the next straw if there are enough coins; otherwise returns the same save. */
  buyStraw(save: OceanSave): OceanSave;
  /** True when all the water is gone and these feet are at the plug. */
  canOpenPlug(save: OceanSave, feet: Point): boolean;
  loadSave(): OceanSave;
  storeSave(save: OceanSave): void;
  clearSave(): void;
}

/** What the 3D picture is told each frame. */
export interface OceanFrame {
  view: OceanView;
  waterLevel: number;
  treasures: readonly Treasure[];
  /** Where the straw is slurping right now, or null when not drinking. */
  slurpAt: Point | null;
  straw: Straw;
  strawIndex: number;
  /** All the water is gone: the plug should glow. */
  drained: boolean;
}

/** The 3D picture (oceanScene.ts): world, water, sky and everything in it. */
/** A solid object's outline seen from above, which the player can't walk into. Polygons have no dents. */
export type Obstacle = { kind: "circle"; x: number; z: number; radius: number } | { kind: "polygon"; corners: Spot[] };

export interface OceanScene {
  readonly canvas: HTMLCanvasElement;
  readonly obstacles: readonly Obstacle[];
  /** False when 3D drawing isn't available; every method must then do nothing safely. */
  readonly available: boolean;
  resize(width: number, height: number): void;
  render(frame: OceanFrame, deltaSeconds: number): void;
  /** A little burst of sparkles where treasure was picked up. */
  sparkle(at: Point): void;
  dispose(): void;
}

/**
 * The moving and animated things (oceanProps.ts), added to the scene by oceanScene.ts: treasure, whirlpool,
 * the straw in the player's hands, merchant character, sparkles, the glowing plug.
 */
export interface OceanProps {
  /** A three.js Group to add to the scene (world space). */
  readonly world: import("three").Group;
  /** A three.js Group to add to the camera (the straw and hands in front of the player's eyes). The camera must be in the scene. */
  readonly hands: import("three").Group;
  update(frame: OceanFrame, deltaSeconds: number): void;
  sparkle(at: Point): void;
  dispose(): void;
}

/** First-person walking and looking (oceanControls.ts). */
export interface OceanControls {
  /** Starts listening. Called from a click so pointer lock is allowed. */
  enable(): void;
  disable(): void;
  /** The current view; a fresh copy each time. */
  readonly view: OceanView;
  /** True while the drink button (left mouse button, or F) is held. */
  readonly drinking: boolean;
  /** Walks with WASD or arrow keys over the ground (Shift runs). Water deeper than wading height blocks the way. */
  update(deltaSeconds: number, waterLevel: number): void;
  /** Puts the player back at the starting spot, looking out to sea. */
  reset(): void;
}

export interface OceanControlsOptions {
  element: HTMLElement;
  /** Pointer lock was lost (Esc): the game should pause. */
  onRelease(): void;
  obstacles: readonly Obstacle[];
}

/** Synthesized sounds (oceanAudio.ts). Must be silent and safe where Web Audio is missing. */
export interface OceanAudio {
  setEnabled(on: boolean): void;
  /** Call every frame with whether the player is slurping, how big the straw is (0 to 1), its drinking pace and which straw it is. */
  slurp(isDrinking: boolean, swirl: number, pace?: number, strawId?: string): void;
  treasure(): void;
  sell(): void;
  upgrade(): void;
  victory(): void;
  dispose(): void;
}

// Each module exports these factories:
//   oceanRules.ts    export const oceanRules: OceanRules
//   oceanScene.ts    export function createOceanScene(): OceanScene
//   oceanProps.ts    export function createOceanProps(): OceanProps
//   oceanControls.ts export function createOceanControls(options: OceanControlsOptions): OceanControls
//   oceanAudio.ts    export function createOceanAudio(): OceanAudio
//   oceanGame.ts     export function createOceanGame(): HTMLElement   (imports "./ocean.css")
