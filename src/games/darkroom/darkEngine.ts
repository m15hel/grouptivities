// The rules of Squish Room. Every function here is pure: it returns a new state and never changes the
// one it was given. Time comes from timestamps, so a background tab or a long absence catches up cleanly.

import {
  AWAY_CAP_MS,
  BUTTON_COOLDOWN_MS,
  BUILDING_OPEN_FLAG,
  BUILD_COSTS,
  BUTTON_COST,
  BUTTON_ORDER,
  CHAPTER_RULES,
  FEED_WARMTH,
  FIRE_FADE_MS,
  FIRE_FADE_WITH_OTTER_MS,
  FIRE_MAX,
  FOLLOW_UP_DELAY_MS,
  FRIEND_ORDER,
  GATHER_FIRST,
  GATHER_LATER,
  GROUP_HUGS_TO_WIN,
  INCOME_SOURCES,
  LANTERNS_OPEN_FLAG,
  LIGHT_APPEARS_AT_STICKS,
  LIT_FIRE_LEVEL,
  LOG_LIMIT,
  RESOURCE_CAP,
  SAW_PLANKS,
  SECOND_MS,
  SNACK_HUGS,
  SNACK_WARMTH,
  SPARKLE_HUGS,
  UNLOCK_RULES,
} from "./darkRules";
import type { IncomeSource } from "./darkRules";
import { ROOM_TEXT } from "./darkText";
import { BUILD_STEPS, LANTERNS_NEEDED } from "./darkTypes";
import type { ButtonId, ResourceId, RoomEngine, RoomState } from "./darkTypes";

const LIT_FLAG = "fireLit";
const queuedFlag = (name: string) => `queued:${name}`;

const RESOURCE_ORDER: ResourceId[] = ["sticks", "warmth", "snacks", "shinies", "hugs", "planks"];

/** A brand new game, with only the first line written and the gather button showing. */
export function createInitialState(now: number): RoomState {
  const incomeNext: Record<string, number> = {};
  for (const source of INCOME_SOURCES) {
    if (source.friend === null) incomeNext[source.id] = now + source.delayMs;
  }
  const state: RoomState = {
    version: 1,
    startedAt: now,
    lastSeen: now,
    resources: { sticks: 0, warmth: 0, snacks: 0, shinies: 0, hugs: 0, planks: 0 },
    sticksEarned: 0,
    fire: 0,
    friends: {},
    flags: [],
    pending: [],
    cooldownEnds: {},
    incomeNext,
    fireFadeAt: 0,
    gatherPresses: 0,
    groupHugs: 0,
    built: 0,
    lanterns: 0,
    ended: false,
    seenButtons: ["gather"],
    seenResources: [],
    log: [],
    nextLogId: 1,
  };
  addLog(state, ROOM_TEXT.start, now);
  return state;
}

/** Catches the game up to `now`. Only the last 5 minutes away count; earlier time is skipped. */
export function tick(state: RoomState, now: number): RoomState {
  const next = structuredClone(state);
  if (now <= next.lastSeen) return next;
  const away = now - next.lastSeen - AWAY_CAP_MS;
  if (away > 0) {
    shiftTimes(next, away);
    addLog(next, ROOM_TEXT.away, now);
  }
  runDueEvents(next, now);
  settle(next, now);
  next.lastSeen = now;
  return next;
}

/** Tries a button. `random` only picks which line gets written. */
export function pressButton(
  state: RoomState,
  id: ButtonId,
  now: number,
  random: () => number = Math.random,
): { state: RoomState; ok: boolean } {
  if (!state.seenButtons.includes(id) || isFinished(state, id) || cooldownLeftMs(state, id, now) > 0) {
    return { state, ok: false };
  }
  const next = structuredClone(state);
  const cost = Object.entries(costOf(state, id)) as [ResourceId, number][];
  if (cost.some(([resource, amount]) => next.resources[resource] < amount)) {
    addLog(next, ROOM_TEXT.notEnough[id], now);
    return { state: next, ok: false };
  }
  for (const [resource, amount] of cost) next.resources[resource] -= amount;
  const refueled = applyButton(next, id, now);
  next.cooldownEnds[id] = now + BUTTON_COOLDOWN_MS[id];
  addLog(next, pressedLine(next, id, random), now);
  if (refueled) addLog(next, ROOM_TEXT.fireLit, now);
  settle(next, now);
  return { state: next, ok: true };
}

/** Buttons that have appeared, in the usual order. Once the fire is lit, `feed` stands in for `light`. */
export function visibleButtons(state: RoomState): ButtonId[] {
  const lit = state.flags.includes(LIT_FLAG);
  return BUTTON_ORDER.filter((id) => state.seenButtons.includes(id) && !(lit && id === "light") && !isFinished(state, id));
}

/** What a button costs right now. The build button costs more at each step and nothing once the cabin is done. */
export function costOf(state: RoomState, id: ButtonId): Partial<Record<ResourceId, number>> {
  if (id === "build") return BUILD_COSTS[state.built] ?? {};
  return BUTTON_COST[id];
}

export function visibleResources(state: RoomState): ResourceId[] {
  return RESOURCE_ORDER.filter((id) => state.seenResources.includes(id));
}

export function cooldownLeftMs(state: RoomState, id: ButtonId, now: number): number {
  return Math.max(0, (state.cooldownEnds[id] ?? 0) - now);
}

export function cooldownTotalMs(id: ButtonId): number {
  return BUTTON_COOLDOWN_MS[id];
}

/** What friends add to a resource each second right now (negative if they use it up). */
export function ratePerSecond(state: RoomState, id: ResourceId): number {
  let rate = 0;
  for (const source of INCOME_SOURCES) {
    const amount = source.deltas[id];
    if (amount === undefined || source.friend === null) continue;
    if (state.friends[source.friend] === undefined || !sourcePays(state, source)) continue;
    rate += amount / (source.delayMs / SECOND_MS);
  }
  return rate;
}

/** A quiet-moment line from a random friend who has joined, or null if nobody has. */
export function idleLine(state: RoomState, random: () => number): string | null {
  const present = FRIEND_ORDER.filter((id) => state.friends[id] !== undefined);
  if (present.length === 0) return null;
  return pick(ROOM_TEXT.idle[pick(present, random)], random);
}

export const engine: RoomEngine = {
  createInitialState,
  tick,
  pressButton,
  visibleButtons,
  visibleResources,
  costOf,
  cooldownLeftMs,
  cooldownTotalMs,
  ratePerSecond,
  idleLine,
};

function pick<T>(items: T[], random: () => number): T {
  return items[Math.min(items.length - 1, Math.floor(random() * items.length))];
}

function addLog(state: RoomState, text: string, at: number): void {
  state.log.push({ id: state.nextLogId, at, text });
  state.nextLogId += 1;
  if (state.log.length > LOG_LIMIT) state.log.splice(0, state.log.length - LOG_LIMIT);
}

/** True when the fire is in range and any flag the source needs is set. */
function sourcePays(state: RoomState, source: IncomeSource): boolean {
  const fireOk = state.fire >= source.minFire && state.fire <= source.maxFire;
  return fireOk && (source.needsFlag === undefined || state.flags.includes(source.needsFlag));
}

/** True for the build and lantern buttons once all their pieces are done. */
function isFinished(state: RoomState, id: ButtonId): boolean {
  return (id === "build" && state.built >= BUILD_STEPS) || (id === "lantern" && state.lanterns >= LANTERNS_NEEDED);
}

/** The line written when a button works. Building and hanging lanterns have a line for each step. */
function pressedLine(state: RoomState, id: ButtonId, random: () => number): string {
  if (id === "build") return ROOM_TEXT.buildDone[state.built - 1];
  if (id === "lantern") return ROOM_TEXT.lanternDone[state.lanterns - 1];
  return pick(ROOM_TEXT.pressed[id], random);
}

function fadeMs(state: RoomState): number {
  return state.friends.otter === undefined ? FIRE_FADE_MS : FIRE_FADE_WITH_OTTER_MS;
}

/** Pushes every waiting time later, so time away beyond the cap is skipped rather than replayed. */
function shiftTimes(state: RoomState, byMs: number): void {
  state.lastSeen += byMs;
  if (state.fireFadeAt > 0) state.fireFadeAt += byMs;
  for (const event of state.pending) event.firesAt += byMs;
  for (const id of Object.keys(state.incomeNext)) state.incomeNext[id] += byMs;
}

/** Adds to a resource, never past its cap or below zero. */
function addResource(state: RoomState, id: ResourceId, amount: number): void {
  state.resources[id] = Math.min(RESOURCE_CAP[id], Math.max(0, state.resources[id] + amount));
  if (id === "sticks" && amount > 0) state.sticksEarned += amount;
}

/** Does what the button does, after its cost is paid. Returns true when it relit a dead fire. */
function applyButton(state: RoomState, id: ButtonId, now: number): boolean {
  if (id === "gather") {
    addResource(state, "sticks", state.gatherPresses === 0 ? GATHER_FIRST : GATHER_LATER);
    state.gatherPresses += 1;
  } else if (id === "light") {
    state.fire = Math.max(state.fire, LIT_FIRE_LEVEL);
    state.fireFadeAt = now + fadeMs(state);
  } else if (id === "feed") {
    const wasOut = state.fire === 0;
    state.fire = Math.min(FIRE_MAX, state.fire + 1);
    state.fireFadeAt = now + fadeMs(state);
    addResource(state, "warmth", FEED_WARMTH);
    return wasOut && state.flags.includes(LIT_FLAG);
  } else if (id === "snack") {
    addResource(state, "warmth", SNACK_WARMTH);
    addResource(state, "hugs", SNACK_HUGS);
  } else if (id === "sparkle") {
    addResource(state, "hugs", SPARKLE_HUGS);
  } else if (id === "saw") {
    addResource(state, "planks", SAW_PLANKS);
  } else if (id === "build") {
    state.built += 1;
  } else if (id === "lantern") {
    state.lanterns += 1;
  } else {
    state.groupHugs += 1;
  }
  return false;
}

/** Processes everything that came due up to `until`, oldest first. */
function runDueEvents(state: RoomState, until: number): void {
  for (;;) {
    const due = nextDue(state, until);
    if (due === null) return;
    if (due.kind === "pending") {
      const [event] = state.pending.splice(due.index, 1);
      runPending(state, event.id, due.at);
    } else if (due.kind === "income") {
      runIncome(state, due.source, due.at);
    } else {
      runFade(state, due.at);
    }
    settle(state, due.at);
  }
}

type Due =
  | { kind: "pending"; at: number; index: number }
  | { kind: "income"; at: number; source: IncomeSource }
  | { kind: "fade"; at: number };

/** The earliest thing due by `until`. When times tie, story events go first, then income, then the fire. */
function nextDue(state: RoomState, until: number): Due | null {
  let best: Due | null = null;
  const consider = (candidate: Due) => {
    if (candidate.at <= until && (best === null || candidate.at < best.at)) best = candidate;
  };
  state.pending.forEach((event, index) => consider({ kind: "pending", at: event.firesAt, index }));
  for (const source of INCOME_SOURCES) {
    const at = state.incomeNext[source.id];
    if (at !== undefined) consider({ kind: "income", at, source });
  }
  if (state.fireFadeAt > 0) consider({ kind: "fade", at: state.fireFadeAt });
  return best;
}

function runPending(state: RoomState, id: string, at: number): void {
  const [kind, name] = id.split(":");
  if (kind === "open") {
    const chapter = CHAPTER_RULES.find((rule) => rule.flag === name);
    if (chapter === undefined) return;
    state.flags.push(chapter.flag);
    addLog(state, ROOM_TEXT[chapter.line], at);
    return;
  }
  const friend = FRIEND_ORDER.find((candidate) => candidate === name);
  if (friend === undefined) return;
  if (kind === "arrive") {
    state.friends[friend] = at;
    for (const source of INCOME_SOURCES) {
      if (source.friend === friend) state.incomeNext[source.id] = at + source.delayMs;
    }
    addLog(state, ROOM_TEXT.arrive[friend], at);
    state.pending.push({ id: `followup:${friend}`, firesAt: at + FOLLOW_UP_DELAY_MS });
  } else {
    addLog(state, ROOM_TEXT.followUp[friend], at);
  }
}

/** Pays one round of an income source, unless it would take something below zero, then schedules the next. */
function runIncome(state: RoomState, source: IncomeSource, at: number): void {
  const deltas = Object.entries(source.deltas) as [ResourceId, number][];
  const affordable = deltas.every(([resource, amount]) => state.resources[resource] + amount >= 0);
  if (sourcePays(state, source) && affordable) {
    for (const [resource, amount] of deltas) addResource(state, resource, amount);
  }
  state.incomeNext[source.id] = at + source.delayMs;
}

function runFade(state: RoomState, at: number): void {
  state.fire -= 1;
  if (state.fire <= 0) {
    state.fire = 0;
    state.fireFadeAt = 0;
    addLog(state, ROOM_TEXT.fireOut, at);
  } else {
    state.fireFadeAt = at + fadeMs(state);
    addLog(state, ROOM_TEXT.fireFell, at);
  }
}

/** After anything changes: notes the fire, starts unlock timers, reveals buttons and rows, checks the ending. */
function settle(state: RoomState, at: number): void {
  if (state.fire > 0 && !state.flags.includes(LIT_FLAG)) state.flags.push(LIT_FLAG);
  for (const rule of UNLOCK_RULES) {
    if (state.flags.includes(queuedFlag(rule.friend)) || !rule.triggered(state)) continue;
    state.flags.push(queuedFlag(rule.friend));
    state.pending.push({ id: `arrive:${rule.friend}`, firesAt: at + rule.delayMs });
  }
  for (const rule of CHAPTER_RULES) {
    if (state.flags.includes(queuedFlag(rule.flag)) || !rule.triggered(state)) continue;
    state.flags.push(queuedFlag(rule.flag));
    state.pending.push({ id: `open:${rule.flag}`, firesAt: at + rule.delayMs });
  }
  reveal(state);
  const everyoneHere = FRIEND_ORDER.every((id) => state.friends[id] !== undefined);
  const finished =
    state.groupHugs >= GROUP_HUGS_TO_WIN && state.built >= BUILD_STEPS && state.lanterns >= LANTERNS_NEEDED;
  if (!state.ended && everyoneHere && finished) {
    state.ended = true;
    addLog(state, ROOM_TEXT.ending, at);
  }
}

/** A button or row is added the first time it makes sense, and then it stays. */
function reveal(state: RoomState): void {
  const showButton = (id: ButtonId, when: boolean) => {
    if (when && !state.seenButtons.includes(id)) state.seenButtons.push(id);
  };
  const showResource = (id: ResourceId, when: boolean) => {
    if (when && !state.seenResources.includes(id)) state.seenResources.push(id);
  };
  const lit = state.flags.includes(LIT_FLAG);
  showButton("light", state.resources.sticks >= LIGHT_APPEARS_AT_STICKS);
  showButton("feed", lit);
  showButton("snack", state.friends.puppy !== undefined);
  showButton("sparkle", state.friends.seal !== undefined);
  showButton("hug", state.friends.glowy !== undefined);
  const buildingOpen = state.flags.includes(BUILDING_OPEN_FLAG);
  showButton("saw", buildingOpen);
  showButton("build", buildingOpen);
  showButton("lantern", state.flags.includes(LANTERNS_OPEN_FLAG));
  showResource("planks", buildingOpen);
  showResource("sticks", state.gatherPresses > 0 || state.resources.sticks > 0);
  showResource("warmth", lit);
  showResource("snacks", state.friends.puppy !== undefined);
  showResource("shinies", state.friends.seal !== undefined);
  showResource("hugs", state.friends.glowy !== undefined);
}
