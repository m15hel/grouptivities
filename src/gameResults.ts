// What this person has done in the games that are played on their own device, kept in the browser so it can be sent
// to a group's leaderboard. (Basketball sends its own scores.)

import { loadState } from "./games/darkroom/darkSave";
import { oceanRules } from "./games/ocean/oceanRules";

export interface GameResults {
  kartWins: number;
  gulpFinished: boolean;
  roomFinished: boolean;
}

/** Whether each game's own save says it's finished, which also counts finishes from before this record existed. */
export interface FinishedSaves {
  gulpSave: () => boolean;
  roomSave: () => boolean;
}

const KEY = "busy.gameResults";

const gameSaves: FinishedSaves = {
  gulpSave: () => oceanRules.loadSave().finished,
  roomSave: () => loadState(localStorage)?.ended === true,
};

function readRecord(): GameResults {
  let record: Partial<Record<keyof GameResults, unknown>> = {};
  try {
    record = (JSON.parse(localStorage.getItem(KEY) ?? "null") as typeof record | null) ?? {};
  } catch {
    // A damaged or blocked record counts as empty.
  }
  const wins = record.kartWins;
  return {
    kartWins: typeof wins === "number" && Number.isInteger(wins) && wins > 0 ? wins : 0,
    gulpFinished: record.gulpFinished === true,
    roomFinished: record.roomFinished === true,
  };
}

function storeRecord(results: GameResults): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(results));
  } catch {
    // Without storage the result can't be kept, but the games still work.
  }
}

/** Reads the results, and notes down any finished game so that starting it over doesn't lose the finish. */
export function loadGameResults(saves: FinishedSaves = gameSaves): GameResults {
  const record = readRecord();
  const results = {
    ...record,
    gulpFinished: record.gulpFinished || saves.gulpSave(),
    roomFinished: record.roomFinished || saves.roomSave(),
  };
  if (results.gulpFinished !== record.gulpFinished || results.roomFinished !== record.roomFinished) storeRecord(results);
  return results;
}

export function noteKartWin(): void {
  const record = readRecord();
  storeRecord({ ...record, kartWins: record.kartWins + 1 });
}

export function noteGameFinished(game: "gulp" | "room"): void {
  storeRecord({ ...readRecord(), [game === "gulp" ? "gulpFinished" : "roomFinished"]: true });
}
