// A race: a countdown, three laps against the computer, item boxes, and the results.

import { TOY_IDS, TOYS, type ToyId } from "../../toyInfo";
import { DIFFICULTY_SETTINGS, bendAhead, driveAI, newDriver, type DriveWorld, type Driver } from "./ai";
import {
  BOX_RESPAWN,
  dropMine,
  fireRocket,
  hitByStar,
  hitMine,
  hitOil,
  hitRocket,
  pickItem,
  stepRocket,
  touchesBox,
  useItem,
  type ItemBox,
  type ItemKind,
  type Mine,
  type Oil,
  type Rocket,
} from "./items";
import type { Difficulty, RaceEvent } from "./kartTypes";
import { bounceOffBarrier, bumpKarts, newKart, stepKart, type Kart, type KartInput } from "./kartPhysics";
import { advanceProgress, itemBoxSpots, locate, onRoad, sampleAhead, startingGrid, type Point, type Track, type TrackPosition } from "./track";

export const LAPS = 3;
/** Seconds of "3, 2, 1" before the race starts. */
export const COUNTDOWN_SECONDS = 3;
/** After you finish, the race ends once everyone else does too, or after this long. */
const FINISH_WAIT_SECONDS = 12;
/** If you haven't finished by this long after the first racer does, the race ends anyway. */
const LAST_CHANCE_SECONDS = 40;
/** The longest a single step of the race moves forward, so a slow frame can't make karts skip through each other. */
const MAX_STEP = 1 / 60;
/** The most events kept in `Race.events`; the oldest go first if nothing clears them. */
const MAX_EVENTS = 200;
/** Two karts have to be closing at least this fast (units per second) for a touch to count as a bump. */
const BUMP_SPEED = 50;
/** Seconds before the same two karts can make another bump event. */
const BUMP_COOLDOWN = 0.5;
/** A rocket this close to its target stops following the road and flies straight at it. */
const ROCKET_LOCK_ON = 220;

export interface Racer {
  id: string;
  name: string;
  toy: ToyId;
  isPlayer: boolean;
  kart: Kart;
  driver: Driver;
  here: TrackPosition;
  /** Total distance driven along the track, counting from the starting grid. Negative before the start line. */
  progress: number;
  lapsDone: number;
  /** When (in race seconds) the current lap began. */
  lapStartedAt: number;
  lapTimes: number[];
  item: ItemKind | null;
  /** Seconds before the computer uses the item it's holding. */
  itemDelay: number;
  /** When it crossed the line after the last lap, in race seconds. */
  finishedAt: number | null;
}

export type RacePhase = "countdown" | "racing" | "finished";

export interface Race {
  track: Track;
  laps: number;
  racers: Racer[];
  boxes: ItemBox[];
  oils: Oil[];
  rockets: Rocket[];
  mines: Mine[];
  difficulty: Difficulty;
  phase: RacePhase;
  /** Seconds left of the countdown while it's counting down. */
  countdown: number;
  /** Seconds since the start, 0 at "Go!". */
  clock: number;
  /** Short messages for the player ("Got a boost!"), for the screen to show and then clear. */
  notes: string[];
  /** What's happened since the screen last cleared this list, for sound and effects to react to. */
  events: RaceEvent[];
  random: () => number;
  /** The last countdown number announced with an event (3, 2, 1); starts above the first so 3 is announced. */
  announced: number;
  /** When (in race seconds) each pair of karts last bumped, to keep a long push from making a stream of events. */
  lastBump: Map<string, number>;
}

/** How many computer racers there are. */
const OPPONENTS = 3;
const LANES = [-0.2, 0.18, -0.02];
const SKILLS = [0.93, 0.96, 0.9];
/** How willing each computer racer is to push through traffic, which makes them drive differently. */
const AGGRESSION = [0.8, 0.3, 0.55];

export interface RaceOptions {
  /** How good the computer racers are. Normal if left out. */
  difficulty?: Difficulty;
}

export function createRace(track: Track, playerToy: ToyId, random: () => number = Math.random, laps = LAPS, options: RaceOptions = {}): Race {
  const difficulty = options.difficulty ?? "normal";
  const settings = DIFFICULTY_SETTINGS[difficulty];
  const grid = startingGrid(track, OPPONENTS + 1);
  const rivals = TOY_IDS.filter((toy) => toy !== playerToy).slice(0, OPPONENTS);
  const make = (id: string, toy: ToyId, place: number, isPlayer: boolean, driver: Driver): Racer => {
    const spot = grid[place];
    const here = locate(track, spot.x, spot.y);
    return {
      id,
      name: isPlayer ? "You" : TOYS[toy].label,
      toy,
      isPlayer,
      kart: newKart(spot.x, spot.y, spot.heading),
      driver,
      here,
      progress: here.s - track.length,
      lapsDone: 0,
      lapStartedAt: 0,
      lapTimes: [],
      item: null,
      itemDelay: 0,
      finishedAt: null,
    };
  };
  // The player starts at the back of the front rows, so there's someone to chase.
  const racers = [
    make("player", playerToy, 2, true, newDriver(0, 1)),
    ...rivals.map((toy, i) =>
      make(
        `cpu-${i}`,
        toy,
        [0, 1, 3][i],
        false,
        newDriver(LANES[i], SKILLS[i] * settings.speedScale, {
          aggression: AGGRESSION[i],
          awareness: settings.awareness,
          cornering: settings.cornering,
          driftBend: settings.driftBend,
          mistakeRate: settings.mistakeRate,
        }),
      ),
    ),
  ];
  return {
    track,
    laps,
    racers,
    boxes: itemBoxSpots(track).map((spot) => ({ ...spot, respawnIn: 0 })),
    oils: [],
    rockets: [],
    mines: [],
    difficulty,
    phase: "countdown",
    countdown: COUNTDOWN_SECONDS,
    clock: 0,
    notes: [],
    events: [],
    random,
    announced: COUNTDOWN_SECONDS + 1,
    lastBump: new Map(),
  };
}

/** Records something that happened, keeping only the most recent few. */
function emit(race: Race, event: RaceEvent): void {
  race.events.push(event);
  if (race.events.length > MAX_EVENTS) race.events.splice(0, race.events.length - MAX_EVENTS);
}

/** Everyone in race order: those who've finished first (by when), then the rest by how far along they are. */
export function standings(race: Race): Racer[] {
  return [...race.racers].sort((a, b) => {
    if (a.finishedAt !== null && b.finishedAt !== null) return a.finishedAt - b.finishedAt;
    if (a.finishedAt !== null) return -1;
    if (b.finishedAt !== null) return 1;
    return b.progress - a.progress;
  });
}

/** 1 for first, and so on. */
export const placeOf = (race: Race, racer: Racer): number => standings(race).indexOf(racer) + 1;

/** The lap a racer is on (1 to the number of laps). */
export const currentLap = (race: Race, racer: Racer): number => Math.min(race.laps, racer.lapsDone + 1);

export function bestLapOf(racer: Racer): number | null {
  return racer.lapTimes.length > 0 ? Math.min(...racer.lapTimes) : null;
}

const player = (race: Race): Racer => race.racers.find((racer) => racer.isPlayer)!;

/** Keeps a kart inside the barrier past the grass, bouncing it back off the barrier. */
function keepInside(race: Race, racer: Racer): void {
  const sample = race.track.samples[racer.here.index];
  const limit = race.track.width / 2 + race.track.grass;
  const excess = Math.abs(racer.here.offset) - limit;
  if (excess <= 0) return;
  const side = Math.sign(racer.here.offset);
  racer.kart.x -= sample.nx * side * excess;
  racer.kart.y -= sample.ny * side * excess;
  bounceOffBarrier(racer.kart, sample.nx * side, sample.ny * side);
}

function finishLap(race: Race, racer: Racer): void {
  racer.lapTimes.push(race.clock - racer.lapStartedAt);
  racer.lapStartedAt = race.clock;
  racer.lapsDone += 1;
  emit(race, { kind: "lap", racerId: racer.id, lap: racer.lapsDone });
  if (racer.lapsDone >= race.laps) {
    racer.finishedAt = race.clock;
    const place = placeOf(race, racer);
    emit(race, { kind: "finish", racerId: racer.id, place });
    if (racer.isPlayer) race.notes.push(`Finished ${ordinal(place)}!`);
  } else if (racer.isPlayer) {
    race.notes.push(racer.lapsDone === race.laps - 1 ? "Final lap!" : `Lap ${racer.lapsDone + 1}`);
  }
}

/** A time in seconds as minutes, seconds, and tenths, like "1:05.3". */
export function formatTime(seconds: number): string {
  const tenths = Math.floor(Math.max(0, seconds) * 10);
  const minutes = Math.floor(tenths / 600);
  const rest = (tenths % 600) / 10;
  return `${minutes}:${rest < 10 ? "0" : ""}${rest.toFixed(1)}`;
}

export function ordinal(place: number): string {
  const suffix = place % 100 >= 11 && place % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[place % 10] ?? "th";
  return `${place}${suffix}`;
}

/** What each kind of item is called in "Got ...!" messages to the player. */
const ITEM_NOTES: Record<ItemKind, string> = { boost: "a boost", oil: "an oil slick", shield: "a shield", rocket: "a rocket", star: "a star", mine: "a mine" };

/** Everything the computer drivers can see this moment, shared by all of them. */
function worldFor(race: Race): DriveWorld {
  const hazards: Point[] = [...race.oils, ...race.mines].filter((hazard) => hazard.life > 0);
  return { random: race.random, hazards, others: race.racers.map((racer) => racer.kart) };
}

/** Seconds a computer racer waits before using an item it has just picked up. */
function itemDelayFor(race: Race, kind: ItemKind): number {
  if (race.difficulty === "easy") return 1.5 + race.random() * 3.5;
  if (race.difficulty === "hard") return kind === "shield" ? 3 : 0.1 + race.random() * 0.4;
  return 0.6 + race.random() * 1.8;
}

/**
 * Whether a computer racer uses its item now. Easy ones use whatever they have once their timer runs out,
 * aimed or not. Normal ones hold oil and mines until someone is close behind and rockets until someone is
 * ahead. Hard ones are pickier: a rocket only when a target is close, oil and mines only on a straight with a
 * chaser right behind, a shield when a rocket is coming, and boosts and stars at once.
 */
function computerWantsItem(race: Race, racer: Racer, dt: number): boolean {
  const hard = race.difficulty === "hard";
  const incoming = race.rockets.some((rocket) => rocket.targetId === racer.id && Math.hypot(rocket.x - racer.kart.x, rocket.y - racer.kart.y) < 350);
  if (hard && racer.item === "shield" && incoming) return true;
  racer.itemDelay -= dt;
  if (racer.itemDelay > 0) return false;
  if (race.difficulty === "easy") return true;

  const others = race.racers.filter((other) => other !== racer);
  const chaserGap = Math.min(...others.filter((other) => other.progress < racer.progress).map((other) => racer.progress - other.progress));
  const targetGap = Math.min(...others.filter((other) => other.progress > racer.progress).map((other) => other.progress - racer.progress));
  if (racer.item === "oil" || racer.item === "mine") {
    const straight = !hard || bendAhead(race.track, racer.here.index) < 0.3;
    return chaserGap < (hard ? 200 : 260) && straight;
  }
  if (racer.item === "rocket") return targetGap < (hard ? 420 : 700);
  return true;
}

/** Uses the item a racer is holding. */
function activateItem(race: Race, racer: Racer): void {
  const kind = racer.item!;
  racer.item = null;
  emit(race, { kind: "item-use", racerId: racer.id, item: kind });
  if (kind === "mine") {
    race.mines.push(dropMine(racer.kart, racer.id));
  } else if (kind === "rocket") {
    race.rockets.push(fireRocket(racer.kart, racer.id, racer.progress, race.racers));
  } else {
    const oil = useItem(kind, racer.kart, racer.id);
    if (oil) race.oils.push(oil);
    if (kind === "boost") emit(race, { kind: "boost", racerId: racer.id, strong: false });
    if (kind === "star" && racer.isPlayer) race.notes.push("Star power!");
  }
}

/** Reports a hit from oil, a mine, or a rocket: the shield event, and what the player is told. */
function reportHit(race: Race, racer: Racer, result: "spun" | "blocked" | "ignored" | "missed", messages: { spun: string; blocked: string }): void {
  if (result === "blocked") emit(race, { kind: "shield-block", racerId: racer.id });
  if (racer.isPlayer && (result === "spun" || result === "blocked")) race.notes.push(messages[result]);
}

/** Where a rocket steers: straight at its target once it's close, otherwise along the road toward it. */
function rocketAim(race: Race, rocket: Rocket, road: TrackPosition): Point {
  const target = race.racers.find((racer) => racer.id === rocket.targetId);
  if (target && Math.hypot(target.kart.x - rocket.x, target.kart.y - rocket.y) < ROCKET_LOCK_ON) return target.kart;
  const ahead = sampleAhead(race.track, road.index, 14);
  const lateral = target ? target.here.offset : 0;
  return { x: ahead.x + ahead.nx * lateral, y: ahead.y + ahead.ny * lateral };
}

/** Flies the rockets, spinning out whoever one reaches. A rocket that leaves the track or runs out of time fizzles. */
function stepRockets(race: Race, dt: number): void {
  for (const rocket of race.rockets) {
    const road = locate(race.track, rocket.x, rocket.y);
    stepRocket(rocket, rocketAim(race, rocket, road), dt);
    if (Math.abs(road.offset) > race.track.width / 2 + race.track.grass) rocket.life = 0;
    for (const racer of race.racers) {
      const result = hitRocket(racer.kart, rocket, racer.id);
      if (result === "missed") continue;
      rocket.life = 0;
      reportHit(race, racer, result, { spun: "Hit by a rocket!", blocked: "Your shield stopped a rocket!" });
      break;
    }
  }
  race.rockets = race.rockets.filter((rocket) => rocket.life > 0);
}

function stepMines(race: Race, dt: number): void {
  for (const mine of race.mines) {
    mine.life -= dt;
    mine.armIn = Math.max(0, mine.armIn - dt);
  }
  for (const racer of race.racers) {
    for (const mine of race.mines) {
      if (mine.life <= 0) continue;
      const result = hitMine(racer.kart, mine, racer.id);
      if (result === "missed") continue;
      mine.life = 0;
      reportHit(race, racer, result, { spun: "Blown up by a mine!", blocked: "Your shield took the blast!" });
    }
  }
  race.mines = race.mines.filter((mine) => mine.life > 0);
}

function stepOils(race: Race, dt: number): void {
  for (const oil of race.oils) {
    oil.life -= dt;
    oil.armIn = Math.max(0, oil.armIn - dt);
  }
  for (const racer of race.racers) {
    for (const oil of race.oils) {
      if (oil.life <= 0) continue;
      const result = hitOil(racer.kart, oil, racer.id);
      if (result === "blocked") oil.life = 0;
      reportHit(race, racer, result, { spun: "Slipped on oil!", blocked: "Your shield took the hit!" });
    }
  }
  race.oils = race.oils.filter((oil) => oil.life > 0);
}

/** Karts that touch are pushed apart; a hard enough touch makes a bump, and a star-powered kart spins the other one out. */
function stepBumps(race: Race): void {
  for (let i = 0; i < race.racers.length; i++) {
    for (let j = i + 1; j < race.racers.length; j++) {
      const a = race.racers[i];
      const b = race.racers[j];
      const closing = Math.hypot(b.kart.vx - a.kart.vx, b.kart.vy - a.kart.vy);
      if (!bumpKarts(a.kart, b.kart)) continue;
      const pair = `${a.id}|${b.id}`;
      if (closing > BUMP_SPEED && race.clock - (race.lastBump.get(pair) ?? -Infinity) >= BUMP_COOLDOWN) {
        race.lastBump.set(pair, race.clock);
        emit(race, { kind: "bump", racerId: a.id, otherId: b.id });
      }
      for (const [striker, victim] of [[a, b], [b, a]]) {
        const result = hitByStar(striker.kart, victim.kart);
        if (result === "blocked") emit(race, { kind: "shield-block", racerId: victim.id });
        if (victim.isPlayer && result !== "none") race.notes.push(result === "spun" ? "Knocked out by a star!" : "Your shield took the hit!");
      }
    }
  }
}

function step(race: Race, playerInput: KartInput, usePlayerItem: boolean, dt: number): void {
  const leader = Math.max(...race.racers.map((racer) => racer.progress));
  const rubberBand = DIFFICULTY_SETTINGS[race.difficulty].rubberBand;
  const world = worldFor(race);
  const wasSpinning = race.racers.map((racer) => racer.kart.spin > 0);
  for (const racer of race.racers) {
    const finished = racer.finishedAt !== null;
    const behind = (leader - racer.progress) / race.track.length;
    const catchUp = Math.max(-0.1, Math.min(0.12, behind * 1.6 - 0.04)) * rubberBand;
    const input = racer.isPlayer && !finished ? playerInput : driveAI(racer.kart, race.track, racer.here, racer.driver, dt, finished ? -0.1 : catchUp, world);
    const driftBefore = racer.kart.driftSide;
    const boostBefore = racer.kart.boost;
    stepKart(racer.kart, input, dt, onRoad(race.track, racer.here.offset));
    if (driftBefore === 0 && racer.kart.driftSide !== 0) emit(race, { kind: "drift-start", racerId: racer.id });
    // A boost that wasn't just the old one running down means a drift was let go of well.
    if (racer.kart.boost > Math.max(0, boostBefore - dt) + 1e-9) emit(race, { kind: "boost", racerId: racer.id, strong: racer.kart.boostPower > 1 });

    // Where it is now, and how far along that is.
    const here = locate(race.track, racer.kart.x, racer.kart.y, racer.here.index);
    racer.progress = advanceProgress(racer.progress, racer.here.s, here.s, race.track.length);
    racer.here = here;
    keepInside(race, racer);
    if (!finished && racer.progress >= (racer.lapsDone + 1) * race.track.length) finishLap(race, racer);
  }

  stepBumps(race);

  // Item boxes: grab one if you don't have an item.
  for (const box of race.boxes) {
    box.respawnIn = Math.max(0, box.respawnIn - dt);
    for (const racer of race.racers) {
      if (racer.item === null && racer.finishedAt === null && touchesBox(racer.kart, box)) {
        racer.item = pickItem(placeOf(race, racer) - 1, race.racers.length, race.random());
        racer.itemDelay = itemDelayFor(race, racer.item);
        box.respawnIn = BOX_RESPAWN;
        emit(race, { kind: "item-box", racerId: racer.id });
        if (racer.isPlayer) race.notes.push(`Got ${ITEM_NOTES[racer.item]}!`);
        break;
      }
    }
  }

  // Using items: the player when asked, the computer racers when they judge the moment is right.
  for (const racer of race.racers) {
    if (racer.item === null) continue;
    if (racer.isPlayer ? usePlayerItem : computerWantsItem(race, racer, dt)) activateItem(race, racer);
  }

  stepOils(race, dt);
  stepMines(race, dt);
  stepRockets(race, dt);

  race.racers.forEach((racer, i) => {
    if (!wasSpinning[i] && racer.kart.spin > 0) emit(race, { kind: "spin-out", racerId: racer.id });
  });
}

/** Moves the race forward by `seconds`. `playerInput` and `usePlayerItem` are what the player is doing. */
export function updateRace(race: Race, playerInput: KartInput, usePlayerItem: boolean, seconds: number): void {
  if (race.phase === "finished") return;
  let left = seconds;
  let useItemNow = usePlayerItem;
  while (left > 1e-9 && race.phase !== "finished") {
    const dt = Math.min(MAX_STEP, left);
    left -= dt;
    if (race.phase === "countdown") {
      // The karts sit still, but the computer racers are ready; the clock hasn't started.
      race.countdown -= dt;
      // Announce 3, 2, 1 as each second begins (the small allowance keeps rounding from announcing one twice).
      const count = Math.ceil(race.countdown - 1e-6);
      if (count >= 1 && count < race.announced) {
        race.announced = count;
        emit(race, { kind: "countdown", count });
      }
      if (race.countdown <= 0) {
        race.phase = "racing";
        race.clock = 0;
        emit(race, { kind: "go" });
      }
      continue;
    }
    race.clock += dt;
    step(race, playerInput, useItemNow, dt);
    useItemNow = false;
    const me = player(race);
    const everyoneDone = race.racers.every((racer) => racer.finishedAt !== null);
    const firstFinish = Math.min(...race.racers.map((racer) => racer.finishedAt ?? Infinity));
    const tooLate = race.clock - firstFinish > LAST_CHANCE_SECONDS;
    if (everyoneDone || tooLate || (me.finishedAt !== null && race.clock - me.finishedAt > FINISH_WAIT_SECONDS)) race.phase = "finished";
  }
}

