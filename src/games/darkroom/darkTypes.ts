// The shared shapes for Squish Room, the dark-room game in Fun. The engine, the story text, the
// animal pictures and the screen are written separately, and all of them agree on these types.

import type { ToyId } from "../../toyInfo";

export type FriendId = ToyId;
export type ResourceId = "sticks" | "warmth" | "snacks" | "shinies" | "hugs" | "planks";
export type ButtonId = "gather" | "light" | "feed" | "snack" | "sparkle" | "hug" | "saw" | "build" | "lantern";

/** How many pieces the cabin has, and how many lanterns the festival needs. */
export const BUILD_STEPS = 5;
export const LANTERNS_NEEDED = 5;

export interface LogLine {
  /** Counts up from 1, so the screen can tell which lines are new. */
  id: number;
  /** When it was written (epoch milliseconds). */
  at: number;
  text: string;
}

/** A story beat or income that is waiting for its moment. Stored as a time, so it survives a reload. */
export interface PendingEvent {
  /** What happens, like "arrive:glowy" or "followup:glowy". */
  id: string;
  firesAt: number;
}

/** Everything about a game in progress. The engine never changes one in place; it returns a new one. */
export interface RoomState {
  version: 1;
  startedAt: number;
  /** The last moment the engine caught up to (epoch milliseconds). */
  lastSeen: number;
  resources: Record<ResourceId, number>;
  /** Every stick ever gathered or fetched, not what's left. Unlocks use it. */
  sticksEarned: number;
  /** 0 is out, 1 embers, 2 small, 3 cozy, 4 roaring. */
  fire: number;
  /** When each friend joined (epoch milliseconds). A friend who hasn't joined is missing. */
  friends: Partial<Record<FriendId, number>>;
  /** Unlocks that have already happened, so they only happen once. */
  flags: string[];
  pending: PendingEvent[];
  /** When each button can be pressed again (epoch milliseconds). */
  cooldownEnds: Partial<Record<ButtonId, number>>;
  /** When each income source pays next, by source id (epoch milliseconds). */
  incomeNext: Record<string, number>;
  /** When the fire next drops a level (epoch milliseconds); 0 while it is out. */
  fireFadeAt: number;
  gatherPresses: number;
  /** Group hugs so far; five finish the game. */
  groupHugs: number;
  /** How many of the cabin's five pieces are built (0 to 5). */
  built: number;
  /** How many lanterns are hung (0 to 5). */
  lanterns: number;
  /** True once the ending has been reached. The game can still be played after it. */
  ended: boolean;
  /** Buttons and resource rows that have appeared. Once shown they stay. */
  seenButtons: ButtonId[];
  seenResources: ResourceId[];
  /** The newest lines are last. At most 40 are kept. */
  log: LogLine[];
  nextLogId: number;
}

/** All the words in the game, written by the content author and read by the engine and the screen. */
export interface RoomText {
  /** Lowercase fragments, ending with a period, under 70 characters each. */
  start: string;
  buttonLabels: Record<ButtonId, string>;
  resourceLabels: Record<ResourceId, string>;
  /** Shown when a button can't be paid for. Gentle; never scolding. */
  notEnough: Record<ButtonId, string>;
  /** A pool for each button; one line is picked each time it works. */
  /** Building and hanging lanterns print their own lines (buildDone, lanternDone) instead. */
  pressed: Record<Exclude<ButtonId, "build" | "lantern">, string[]>;
  /** When each friend joins, and a flavor line that follows about 3 seconds later. */
  arrive: Record<FriendId, string>;
  followUp: Record<FriendId, string>;
  /** About 8 lines per friend, for quiet moments. */
  idle: Record<FriendId, string[]>;
  /** The build button's label for each step, from the first piece to the fifth (BUILD_STEPS lines). */
  buildLabels: string[];
  /** Printed when each piece is finished (BUILD_STEPS lines). */
  buildDone: string[];
  /** Printed when each lantern is hung (LANTERNS_NEEDED lines). */
  lanternDone: string[];
  /** Printed when the building project opens, after all four friends have joined. */
  buildingOpens: string;
  /** Printed when the cabin is finished and lantern night opens. */
  lanternsOpen: string;
  fireLit: string;
  fireFell: string;
  fireOut: string;
  /** Printed when the person comes back after being away. */
  away: string;
  ending: string;
  /** The title and short note on the ending card. */
  endingTitle: string;
  endingNote: string;
}

/** The functions the engine promises the screen. All of them are pure, except save and load. */
export interface RoomEngine {
  createInitialState(now: number): RoomState;
  /** Catches the game up to `now`: income, fade, pending events and unlocks. Time away counts for at most 5 minutes. */
  tick(state: RoomState, now: number): RoomState;
  /** Tries a button. When it can't be paid for, `ok` is false, a gentle line is logged, and no cooldown starts. */
  pressButton(state: RoomState, id: ButtonId, now: number): { state: RoomState; ok: boolean };
  /** Buttons that have appeared, in a steady order. */
  visibleButtons(state: RoomState): ButtonId[];
  visibleResources(state: RoomState): ResourceId[];
  /** What pressing a button would cost right now (the build button costs more at each step). Empty if nothing. */
  costOf(state: RoomState, id: ButtonId): Partial<Record<ResourceId, number>>;
  cooldownLeftMs(state: RoomState, id: ButtonId, now: number): number;
  cooldownTotalMs(id: ButtonId): number;
  /** Resource per second from friends, for the "+n per s" next to a resource. */
  ratePerSecond(state: RoomState, id: ResourceId): number;
  /** Quiet-moment line, picked from the friends who have joined, or null if nobody has. */
  idleLine(state: RoomState, random: () => number): string | null;
}

export interface SaveStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
