// The numbers behind Squish Room, all in one place: costs, cooldowns, income, unlock triggers and timings.
// DESIGN.md explains where each one comes from.

import { BUILD_STEPS } from "./darkTypes";
import type { ButtonId, FriendId, ResourceId, RoomState } from "./darkTypes";

export const SECOND_MS = 1000;
/** Time away counts for at most this much catch-up. */
export const AWAY_CAP_MS = 5 * 60 * SECOND_MS;
export const LOG_LIMIT = 40;
export const FIRE_MAX = 4;
export const LIT_FIRE_LEVEL = 2;
export const GROUP_HUGS_TO_WIN = 5;
/** How long after a friend arrives their flavor line follows. */
export const FOLLOW_UP_DELAY_MS = 3 * SECOND_MS;

export const FIRE_FADE_MS = 90 * SECOND_MS;
export const FIRE_FADE_WITH_OTTER_MS = 150 * SECOND_MS;

/** The most of each resource a person can hold. Hugs have no limit. */
export const RESOURCE_CAP: Record<ResourceId, number> = {
  sticks: 100,
  warmth: 100,
  snacks: 100,
  shinies: 100,
  hugs: Infinity,
  planks: 100,
};

export const FRIEND_ORDER: FriendId[] = ["glowy", "puppy", "seal", "otter"];
export const BUTTON_ORDER: ButtonId[] = ["gather", "light", "feed", "snack", "sparkle", "hug", "saw", "build", "lantern"];

type Cost = Partial<Record<ResourceId, number>>;

/** What each button costs. The build button is missing because its cost changes with each step (BUILD_COSTS). */
export const BUTTON_COST: Record<Exclude<ButtonId, "build">, Cost> = {
  gather: {},
  light: { sticks: 5 },
  feed: { sticks: 2 },
  snack: { snacks: 3 },
  sparkle: { shinies: 2 },
  hug: { hugs: 5 },
  saw: { sticks: 4 },
  lantern: { sticks: 5, planks: 2 },
};

/** The cost of each piece of the cabin, from the first to the fifth. */
export const BUILD_COSTS: Cost[] = [
  { sticks: 15, planks: 2 },
  { sticks: 20, planks: 4, shinies: 1 },
  { sticks: 25, planks: 6 },
  { sticks: 35, planks: 10, shinies: 1 },
  { sticks: 45, planks: 14, shinies: 2 },
];

export const BUTTON_COOLDOWN_MS: Record<ButtonId, number> = {
  gather: 3 * SECOND_MS,
  light: 5 * SECOND_MS,
  feed: 4 * SECOND_MS,
  snack: 6 * SECOND_MS,
  sparkle: 8 * SECOND_MS,
  hug: 15 * SECOND_MS,
  saw: 45 * SECOND_MS,
  build: 40 * SECOND_MS,
  lantern: 45 * SECOND_MS,
};

export const GATHER_FIRST = 3;
export const GATHER_LATER = 2;
export const FEED_WARMTH = 5;
export const SNACK_WARMTH = 8;
export const SNACK_HUGS = 1;
export const SPARKLE_HUGS = 3;
export const SAW_PLANKS = 2;
/** Sticks needed before `light` first appears. */
export const LIGHT_APPEARS_AT_STICKS = 5;

export const BUILDING_OPEN_FLAG = "buildingOpen";
export const LANTERNS_OPEN_FLAG = "lanternsOpen";

export interface IncomeSource {
  id: string;
  /** The friend who must have joined, or null for the room itself. */
  friend: FriendId | null;
  delayMs: number;
  /** Negative amounts are spent; if one can't be paid, that round is skipped. */
  deltas: Partial<Record<ResourceId, number>>;
  /** The source pays only while the fire is between these levels. */
  minFire: number;
  maxFire: number;
  /** A flag that must be set before the source pays. */
  needsFlag?: string;
}

export const INCOME_SOURCES: IncomeSource[] = [
  { id: "glowyGlow", friend: "glowy", delayMs: 5 * SECOND_MS, deltas: { hugs: 1 }, minFire: 2, maxFire: FIRE_MAX },
  { id: "puppyFetch", friend: "puppy", delayMs: 4 * SECOND_MS, deltas: { sticks: 1 }, minFire: 1, maxFire: FIRE_MAX },
  { id: "puppySniff", friend: "puppy", delayMs: 12 * SECOND_MS, deltas: { snacks: 1 }, minFire: 2, maxFire: FIRE_MAX },
  { id: "sealClap", friend: "seal", delayMs: 10 * SECOND_MS, deltas: { shinies: 1, hugs: 1 }, minFire: 2, maxFire: FIRE_MAX },
  { id: "otterFloat", friend: "otter", delayMs: 6 * SECOND_MS, deltas: { sticks: 2 }, minFire: 0, maxFire: FIRE_MAX },
  { id: "otterTrade", friend: "otter", delayMs: 15 * SECOND_MS, deltas: { snacks: 2, shinies: -1 }, minFire: 0, maxFire: FIRE_MAX },
  { id: "sealShore", friend: "seal", delayMs: 12 * SECOND_MS, deltas: { shinies: 1 }, minFire: 1, maxFire: FIRE_MAX },
  {
    id: "otterPlanks",
    friend: "otter",
    delayMs: 40 * SECOND_MS,
    deltas: { planks: 1 },
    minFire: 0,
    maxFire: FIRE_MAX,
    needsFlag: BUILDING_OPEN_FLAG,
  },
  // The room warms while the fire is at least small, and cools once it is out.
  { id: "warmthRise", friend: null, delayMs: 3 * SECOND_MS, deltas: { warmth: 1 }, minFire: 2, maxFire: FIRE_MAX },
  { id: "warmthFall", friend: null, delayMs: 6 * SECOND_MS, deltas: { warmth: -1 }, minFire: 0, maxFire: 0 },
];

export interface UnlockRule {
  friend: FriendId;
  /** How long after the trigger becomes true the friend arrives. */
  delayMs: number;
  triggered(state: RoomState): boolean;
}

export const UNLOCK_RULES: UnlockRule[] = [
  { friend: "glowy", delayMs: 8 * SECOND_MS, triggered: (s) => s.fire >= LIT_FIRE_LEVEL },
  {
    friend: "puppy",
    delayMs: 10 * SECOND_MS,
    triggered: (s) => s.friends.glowy !== undefined && s.resources.warmth >= 25,
  },
  {
    friend: "seal",
    delayMs: 12 * SECOND_MS,
    triggered: (s) => s.friends.puppy !== undefined && s.sticksEarned >= 60,
  },
  {
    friend: "otter",
    delayMs: 15 * SECOND_MS,
    triggered: (s) => s.friends.seal !== undefined && s.resources.hugs >= 15 && s.resources.warmth >= 50,
  },
];

/** A later chapter that opens a delay after its trigger, setting a flag and writing a line. */
export interface ChapterRule {
  flag: string;
  delayMs: number;
  /** The RoomText field printed when the chapter opens. */
  line: "buildingOpens" | "lanternsOpen";
  triggered(state: RoomState): boolean;
}

export const CHAPTER_RULES: ChapterRule[] = [
  {
    flag: BUILDING_OPEN_FLAG,
    delayMs: 6 * SECOND_MS,
    line: "buildingOpens",
    triggered: (s) => FRIEND_ORDER.every((id) => s.friends[id] !== undefined) && s.fire >= LIT_FIRE_LEVEL,
  },
  { flag: LANTERNS_OPEN_FLAG, delayMs: 6 * SECOND_MS, line: "lanternsOpen", triggered: (s) => s.built >= BUILD_STEPS },
];
