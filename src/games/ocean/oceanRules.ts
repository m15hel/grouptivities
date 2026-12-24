// The rules of "Gulp": straws, the falling sea, treasure, the merchant and saving. Pure and deterministic.

import { FLOOR_LEVEL, MERCHANT_STALL, PLUG, SHIPWRECK, heightAt } from "./oceanTerrain";
import type { OceanRules, OceanSave, OceanView, Point, Spot, Straw, Treasure, TreasureKind } from "./oceanTypes";

const STRAWS: readonly Straw[] = [
  { id: "plastic", name: "Teeny Plastic Straw", price: 0, power: 107, reach: 11, swirl: 0.08 },
  { id: "bendy", name: "Bendy Straw", price: 30, power: 192, reach: 12, swirl: 0.18 },
  { id: "boba", name: "Boba Blaster", price: 90, power: 320, reach: 13, swirl: 0.3 },
  { id: "loopy", name: "Loop-de-Loop Straw", price: 220, power: 535, reach: 14, swirl: 0.43 },
  { id: "bamboo", name: "Bamboo Gulper", price: 450, power: 855, reach: 15, swirl: 0.56 },
  { id: "hose", name: "Garden Hose Guzzler", price: 800, power: 1_330, reach: 16, swirl: 0.7 },
  { id: "tuba", name: "The Slurping Tuba", price: 1300, power: 2_030, reach: 18, swirl: 0.85 },
  { id: "kraken", name: "Kraken's Proboscis", price: 2000, power: 3_000, reach: 20, swirl: 1 },
];

/**
 * How the sea falls: [units drunk, sea level]. Wide shallows would otherwise take forever and the deeps flash by, so
 * each straw gets its own stretch of depth. The last entry is the whole lagoon.
 */
const SEA_LEVELS: readonly (readonly [number, number])[] = [
  [0, 0],
  [1_800, -2.5],
  [9_400, -6],
  [27_400, -10.5],
  [66_400, -15],
  [138_400, -19.5],
  [258_400, -23],
  [452_000, -26.5],
  [770_000, FLOOR_LEVEL],
];
const TOTAL_WATER = SEA_LEVELS[SEA_LEVELS.length - 1][0];

interface TreasureBand {
  /** Pieces are spread evenly from the shallowest to the deepest height. */
  shallowest: number;
  deepest: number;
  pieces: readonly (readonly [TreasureKind, number])[];
}

// Each band's value pays for the straw bought around its depth, with some to spare.
const SEABED_BANDS: readonly TreasureBand[] = [
  { shallowest: -0.3, deepest: -2.4, pieces: [["shell", 12], ["coin", 16], ["bottle", 18]] },
  { shallowest: -2.8, deepest: -5.8, pieces: [["shell", 24], ["coin", 32], ["bottle", 40]] },
  { shallowest: -6.3, deepest: -10.3, pieces: [["coin", 66], ["bottle", 70], ["pearl", 130]] },
  { shallowest: -10.8, deepest: -14.8, pieces: [["bottle", 125], ["goblet", 175], ["pearl", 230]] },
  { shallowest: -15.3, deepest: -19.3, pieces: [["coin", 220], ["goblet", 350], ["pearl", 380]] },
  { shallowest: -19.8, deepest: -22.8, pieces: [["goblet", 620], ["pearl", 600], ["coin", 480]] },
  { shallowest: -23.3, deepest: -26.3, pieces: [["goblet", 680], ["coin", 660], ["pearl", 820]] },
  // Nothing left to buy by now: these are the trophies of the last long gulp.
  { shallowest: -26.8, deepest: -29.5, pieces: [["coin", 800], ["goblet", 850], ["idol", 1500]] },
];
const CHEST_VALUES = [220, 260, 300];

const TREASURE_SEED = 1869;
const SEARCH_RADIUS = 80;
const CHEST_RING = { near: 4, far: 11 };
const TREASURE_SPACING = 4;
const STALL_CLEARANCE = 5;
const PLUG_CLEARANCE = 7;
const WRECK_CLEARANCE = 4;
const DEPTH_TOLERANCE = 0.25;
const PLACEMENT_TRIES = 200_000;

/** A small seeded generator (mulberry32), so every visit finds treasure in the same places. */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

const distance = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.z - b.z);

function placeTreasures(): readonly Treasure[] {
  const random = seededRandom(TREASURE_SEED);
  const placed: Treasure[] = [];

  const randomSpot = (center: Spot, near: number, far: number): Spot => {
    const angle = random() * Math.PI * 2;
    // The square root spreads spots evenly over the ring's area.
    const radius = Math.sqrt(near ** 2 + random() * (far ** 2 - near ** 2));
    return { x: center.x + Math.cos(angle) * radius, z: center.z + Math.sin(angle) * radius };
  };
  const isClear = (spot: Spot): boolean =>
    Math.hypot(spot.x, spot.z) <= SEARCH_RADIUS &&
    distance(spot, MERCHANT_STALL) >= STALL_CLEARANCE &&
    distance(spot, PLUG) >= PLUG_CLEARANCE &&
    distance(spot, SHIPWRECK) >= WRECK_CLEARANCE &&
    placed.every((treasure) => distance(spot, treasure.position) >= TREASURE_SPACING);
  const place = (kind: TreasureKind, value: number, pickSpot: () => Spot, fits: (height: number) => boolean) => {
    for (let attempt = 0; attempt < PLACEMENT_TRIES; attempt++) {
      const { x, z } = pickSpot();
      const y = heightAt(x, z);
      if (fits(y) && isClear({ x, z })) {
        placed.push({ id: placed.length + 1, kind, value, position: { x, y, z } });
        return;
      }
    }
    throw new Error(`No room on the seabed for a ${kind}`);
  };

  for (const { shallowest, deepest, pieces } of SEABED_BANDS) {
    pieces.forEach(([kind, value], index) => {
      const target = shallowest + ((deepest - shallowest) * index) / (pieces.length - 1);
      place(
        kind,
        value,
        () => randomSpot({ x: 0, z: 0 }, 0, SEARCH_RADIUS),
        (height) => Math.abs(height - target) <= DEPTH_TOLERANCE,
      );
    });
  }
  for (const value of CHEST_VALUES) {
    place("chest", value, () => randomSpot(SHIPWRECK, CHEST_RING.near, CHEST_RING.far), () => true);
  }
  return placed;
}

const TREASURES = placeTreasures();
const treasureById = new Map(TREASURES.map((treasure) => [treasure.id, treasure]));

/** How far above the sea a treasure must be to count as uncovered. */
const UNCOVER_MARGIN = 0.05;
const PICKUP_RADIUS = 2;
const STALL_RADIUS = 3.5;
/** Reaches over the stone wall around the drain. */
const PLUG_RADIUS = 5;
/** How finely the view ray is checked for ground in the way. */
const RAY_STEP = 0.2;
const SEARCH_STEP = 0.25;
/** The search looks for water at least this deep, so it doesn't settle on the very lip of the shore. */
const SLURP_DEPTH = 0.05;
/** Looking higher than this (in radians) is looking at the sky, not at the water ahead. */
const MAX_ASSIST_PITCH = 0.2;
const SAVE_KEY = "ocean.save";

function newSave(): OceanSave {
  return { drunk: 0, coins: 0, straw: 0, collected: [], bag: [], playSeconds: 0, finished: false };
}

function waterLevel({ drunk }: OceanSave): number {
  const next = SEA_LEVELS.findIndex(([units]) => units >= drunk);
  if (next === 0) return 0;
  if (next === -1) return FLOOR_LEVEL;
  const [fromUnits, fromLevel] = SEA_LEVELS[next - 1];
  const [toUnits, toLevel] = SEA_LEVELS[next];
  const progress = (drunk - fromUnits) / (toUnits - fromUnits);
  return fromLevel + (toLevel - fromLevel) * progress;
}

function drink(save: OceanSave, seconds: number): OceanSave {
  if (!Number.isFinite(seconds) || seconds <= 0) return { ...save };
  const { power } = STRAWS[save.straw];
  const gulp = Math.min(power * seconds, TOTAL_WATER - save.drunk);
  return { ...save, drunk: save.drunk + gulp, playSeconds: save.playSeconds + gulp / power };
}

/** Whether the ground blocks the straight line from the eyes to a point on the water. */
function groundBlocks(eyes: Point, target: Point): boolean {
  const length = Math.hypot(target.x - eyes.x, target.y - eyes.y, target.z - eyes.z);
  for (let travelled = RAY_STEP; travelled < length; travelled += RAY_STEP) {
    const along = travelled / length;
    const x = eyes.x + (target.x - eyes.x) * along;
    const z = eyes.z + (target.z - eyes.z) * along;
    if (heightAt(x, z) >= eyes.y + (target.y - eyes.y) * along) return true;
  }
  return false;
}

const isOpenWater = (eyes: Point, target: Point): boolean => heightAt(target.x, target.z) < target.y && !groundBlocks(eyes, target);

/**
 * Where the straw drinks: the spot being looked at, or else the nearest water straight ahead that it can reach, so
 * nobody has to keep re-aiming while the sea drops away from them. Nothing when looking up at the sky.
 */
function aimAtWater({ position, yaw, pitch }: OceanView, level: number, reach: number): Point | null {
  if (pitch > MAX_ASSIST_PITCH || position.y <= level) return null;
  const ahead = (flat: number): Point => ({ x: position.x + Math.sin(yaw) * flat, y: level, z: position.z - Math.cos(yaw) * flat });
  const within = (target: Point) => Math.hypot(target.x - position.x, level - position.y, target.z - position.z) <= reach;

  if (pitch < 0) {
    const looked = ahead((position.y - level) / Math.tan(-pitch));
    if (within(looked) && isOpenWater(position, looked)) return looked;
  }
  // Only the nearest water ahead is worth checking: if a rise hides it, it hides what lies beyond too.
  for (let flat = SEARCH_STEP; flat <= reach; flat += SEARCH_STEP) {
    const target = ahead(flat);
    if (!within(target)) return null;
    if (heightAt(target.x, target.z) < level - SLURP_DEPTH) return groundBlocks(position, target) ? null : target;
  }
  return null;
}

function uncoveredTreasure(save: OceanSave): Treasure[] {
  const level = waterLevel(save);
  const collected = new Set(save.collected);
  return TREASURES.filter((treasure) => !collected.has(treasure.id) && treasure.position.y > level + UNCOVER_MARGIN);
}

function pickUp(save: OceanSave, feet: Point): { save: OceanSave; found: Treasure[] } {
  const found = uncoveredTreasure(save).filter((treasure) => distance(feet, treasure.position) <= PICKUP_RADIUS);
  if (found.length === 0) return { save, found };
  const ids = found.map((treasure) => treasure.id);
  return { save: { ...save, collected: [...save.collected, ...ids], bag: [...save.bag, ...ids] }, found };
}

function bagValue(save: OceanSave): number {
  return save.bag.reduce((total, id) => total + (treasureById.get(id)?.value ?? 0), 0);
}

function nextStraw(save: OceanSave): Straw | null {
  return STRAWS[save.straw + 1] ?? null;
}

function buyStraw(save: OceanSave): OceanSave {
  const straw = nextStraw(save);
  if (!straw || save.coins < straw.price) return save;
  return { ...save, coins: save.coins - straw.price, straw: save.straw + 1 };
}

const amount = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0);

function treasureIds(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return [...new Set<unknown>(value)].filter((id): id is number => typeof id === "number" && treasureById.has(id));
}

/** Turns whatever was stored into a save the game can trust. */
function sanitizeSave(stored: unknown): OceanSave {
  if (typeof stored !== "object" || stored === null) return newSave();
  const fields = stored as Partial<Record<keyof OceanSave, unknown>>;
  const drunk = Math.min(amount(fields.drunk), TOTAL_WATER);
  const collected = treasureIds(fields.collected);
  return {
    drunk,
    coins: Math.floor(amount(fields.coins)),
    straw: Math.min(Math.floor(amount(fields.straw)), STRAWS.length - 1),
    collected,
    bag: treasureIds(fields.bag).filter((id) => collected.includes(id)),
    playSeconds: amount(fields.playSeconds),
    finished: fields.finished === true && drunk === TOTAL_WATER,
  };
}

// Storage can be blocked (private windows, strict settings); the game then simply doesn't remember.
function loadSave(): OceanSave {
  try {
    return sanitizeSave(JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null"));
  } catch {
    return newSave();
  }
}

function storeSave(save: OceanSave): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // Nothing to do: play carries on without saving.
  }
}

function clearSave(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // Nothing was saved if storage is blocked.
  }
}

export const oceanRules: OceanRules = {
  STRAWS,
  TREASURES,
  TOTAL_WATER,
  newSave,
  waterLevel,
  fractionDrunk: (save) => Math.min(1, save.drunk / TOTAL_WATER),
  drink,
  aimAtWater,
  uncoveredTreasure,
  pickUp,
  bagValue,
  nearStall: (feet) => distance(feet, MERCHANT_STALL) <= STALL_RADIUS,
  sellBag: (save) => ({ ...save, coins: save.coins + bagValue(save), bag: [] }),
  nextStraw,
  buyStraw,
  canOpenPlug: (save, feet) => save.drunk >= TOTAL_WATER && !save.finished && distance(feet, PLUG) <= PLUG_RADIUS,
  loadSave,
  storeSave,
  clearSave,
};
