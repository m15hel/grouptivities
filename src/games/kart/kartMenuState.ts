// What the Karts menu remembers, and how the game moves between its screens (menu, race, pause, results, podium).
// Both are plain data and functions, so they can be tested without a page.

import { TOY_IDS, type ToyId } from "../../toyInfo";
import { createCup, isCupOver, nextRace, recordRace, type CupRaceResult, type CupState } from "./cup";
import { DIFFICULTIES, type Difficulty } from "./kartTypes";
import { CUPS, TRACKS } from "./tracks";

export type GameMode = "grandprix" | "single";

export interface MenuChoices {
  mode: GameMode;
  cupId: string;
  trackId: string;
  difficulty: Difficulty;
  driver: ToyId;
}

/** The parts of localStorage the menu uses, so tests can pass a fake. */
export type ChoiceStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const STORAGE_KEYS = {
  mode: "busy.kart.mode",
  cup: "busy.kart.cup",
  track: "busy.kart.track",
  difficulty: "busy.kart.difficulty",
  driver: "busy.kart.driver",
} as const;

/** The single best-lap value saved before there were several tracks; it belonged to the first track. */
const OLD_BEST_LAP_KEY = "busy.kart.bestLap";
const FIRST_TRACK_ID = "meadow";

/** Where a track's best lap (in milliseconds) is saved. */
export const bestLapKey = (trackId: string): string => `busy.kart.bestLap.${trackId}`;

export function defaultChoices(): MenuChoices {
  return { mode: "grandprix", cupId: CUPS[0].id, trackId: TRACKS[0].id, difficulty: "normal", driver: "otter" };
}

function read(storage: ChoiceStorage, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

/** Reads the saved choices, using the default for anything missing or no longer valid (say, a track that was removed). */
export function loadChoices(storage: ChoiceStorage): MenuChoices {
  const choices = defaultChoices();
  const mode = read(storage, STORAGE_KEYS.mode);
  if (mode === "grandprix" || mode === "single") choices.mode = mode;
  const cup = read(storage, STORAGE_KEYS.cup);
  if (CUPS.some((candidate) => candidate.id === cup)) choices.cupId = cup!;
  const track = read(storage, STORAGE_KEYS.track);
  if (TRACKS.some((candidate) => candidate.id === track)) choices.trackId = track!;
  const difficulty = read(storage, STORAGE_KEYS.difficulty);
  if (DIFFICULTIES.some((candidate) => candidate.id === difficulty)) choices.difficulty = difficulty as Difficulty;
  const driver = read(storage, STORAGE_KEYS.driver);
  if (TOY_IDS.includes(driver as ToyId)) choices.driver = driver as ToyId;
  return choices;
}

export function saveChoices(storage: ChoiceStorage, choices: MenuChoices): void {
  try {
    storage.setItem(STORAGE_KEYS.mode, choices.mode);
    storage.setItem(STORAGE_KEYS.cup, choices.cupId);
    storage.setItem(STORAGE_KEYS.track, choices.trackId);
    storage.setItem(STORAGE_KEYS.difficulty, choices.difficulty);
    storage.setItem(STORAGE_KEYS.driver, choices.driver);
  } catch {
    // Remembering the choices is just a convenience.
  }
}

/** Moves the old single best lap over to the first track, once, unless that track already has one. */
export function migrateBestLap(storage: ChoiceStorage): void {
  try {
    const old = storage.getItem(OLD_BEST_LAP_KEY);
    if (old === null) return;
    if (storage.getItem(bestLapKey(FIRST_TRACK_ID)) === null) storage.setItem(bestLapKey(FIRST_TRACK_ID), old);
    storage.removeItem(OLD_BEST_LAP_KEY);
  } catch {
    // If storage is blocked there is nothing to move.
  }
}

/** The track the menu shows behind the card: the chosen track, or the cup's first one. */
export function previewTrackId(choices: MenuChoices): string {
  if (choices.mode === "single") return choices.trackId;
  const cup = CUPS.find((candidate) => candidate.id === choices.cupId) ?? CUPS[0];
  return cup.trackIds[0] ?? TRACKS[0].id;
}

export type Screen = "menu" | "racing" | "paused" | "between" | "podium" | "results";

export interface FlowState {
  screen: Screen;
  mode: GameMode;
  /** The Grand Prix in progress, or null in a single race and at the menu. */
  cup: CupState | null;
  /** The track being raced (or last raced). */
  trackId: string;
}

export type FlowAction =
  | { type: "play"; choices: MenuChoices }
  | { type: "raceFinished"; result: CupRaceResult }
  | { type: "nextRace" }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "restart" }
  | { type: "newCup"; choices: MenuChoices }
  | { type: "quit" };

export function initialFlow(choices: MenuChoices): FlowState {
  return { screen: "menu", mode: choices.mode, cup: null, trackId: previewTrackId(choices) };
}

/**
 * Moves between screens. An action that makes no sense right now (say, finishing a race that isn't being raced)
 * changes nothing, which is what stops a double click or a repeated event from running something twice.
 */
export function flowReducer(state: FlowState, action: FlowAction): FlowState {
  switch (action.type) {
    case "play":
      return state.screen === "menu" || state.screen === "results" ? startPlaying(action.choices) : state;
    case "newCup":
      return state.screen === "podium" ? startPlaying({ ...action.choices, mode: "grandprix" }) : state;
    case "raceFinished": {
      if (state.screen !== "racing") return state;
      if (state.mode === "single" || state.cup === null) return { ...state, screen: "results" };
      const cup = recordRace(state.cup, action.result);
      return { ...state, cup, screen: isCupOver(cup) ? "podium" : "between" };
    }
    case "nextRace": {
      if (state.screen !== "between" || state.cup === null) return state;
      const trackId = nextRace(state.cup);
      return trackId === null ? state : { ...state, trackId, screen: "racing" };
    }
    case "pause":
      return state.screen === "racing" ? { ...state, screen: "paused" } : state;
    case "resume":
    case "restart":
      return state.screen === "paused" ? { ...state, screen: "racing" } : state;
    case "quit":
      return state.screen === "menu" ? state : { ...state, screen: "menu", cup: null };
  }
}

function startPlaying(choices: MenuChoices): FlowState {
  if (choices.mode === "single") return { screen: "racing", mode: "single", cup: null, trackId: choices.trackId };
  const cup = CUPS.find((candidate) => candidate.id === choices.cupId) ?? CUPS[0];
  const state = createCup(cup.id, cup.trackIds);
  return { screen: "racing", mode: "grandprix", cup: state, trackId: nextRace(state) ?? TRACKS[0].id };
}
