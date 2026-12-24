// The Grand Prix: a cup is several races in a row, and each finishing place earns points that add up.
// All of it is plain data and functions, so the menus can show it and the tests can check it.

import type { ToyId } from "../../toyInfo";

/** Points for first place, second place, and so on. Anyone placing beyond the table earns nothing. */
export const DEFAULT_POINTS_TABLE: readonly number[] = [15, 12, 10, 8];

/** Someone in the cup: you or one of the computer racers. Kept across races so their points add up. */
export interface CupEntrant {
  id: string;
  name: string;
  toy: ToyId;
  isPlayer: boolean;
}

/** One finished race: the track, and everyone in the order they finished. */
export interface CupRaceResult {
  trackId: string;
  finishers: CupEntrant[];
}

export interface CupState {
  cupId: string;
  /** The tracks to race, in order. */
  trackIds: readonly string[];
  pointsTable: readonly number[];
  /** The races finished so far, in order. */
  results: readonly CupRaceResult[];
}

/** One line of the cup table. */
export interface CupStandingRow {
  entrant: CupEntrant;
  /** 1 for the leader; tied entrants are still given different places (see the tie-break in `cupStandings`). */
  place: number;
  points: number;
  wins: number;
  /** The best (lowest) place they finished in, or null before any race. */
  bestFinish: number | null;
  /** Points from the latest race only, for the "+12" shown between races. */
  lastRacePoints: number;
}

export type Trophy = "gold" | "silver" | "bronze";

export function createCup(cupId: string, trackIds: readonly string[], pointsTable: readonly number[] = DEFAULT_POINTS_TABLE): CupState {
  return { cupId, trackIds: [...trackIds], pointsTable, results: [] };
}

/** The points for finishing in `place` (1 for first). */
export function pointsForPlace(place: number, table: readonly number[] = DEFAULT_POINTS_TABLE): number {
  return table[place - 1] ?? 0;
}

/** Adds a finished race. Gives back a new state and leaves the old one alone; ignores races past the end of the cup. */
export function recordRace(cup: CupState, result: CupRaceResult): CupState {
  if (isCupOver(cup)) return cup;
  return { ...cup, results: [...cup.results, result] };
}

/** The id of the track to race next, or null when the cup is over. */
export function nextRace(cup: CupState): string | null {
  return cup.trackIds[cup.results.length] ?? null;
}

export const isCupOver = (cup: CupState): boolean => cup.results.length >= cup.trackIds.length;

/** Which race of the cup you're on, counting from 1 (the last race's number once the cup is over). */
export const raceNumber = (cup: CupState): number => Math.min(cup.results.length + 1, cup.trackIds.length);

/**
 * Everyone's points so far, best first. Equal points are broken by most wins, then by the best single finish
 * (fewer places is better), then by name, so the order is always the same.
 */
export function cupStandings(cup: CupState): CupStandingRow[] {
  const rows = new Map<string, CupStandingRow>();
  cup.results.forEach((result, raceIndex) => {
    const isLatest = raceIndex === cup.results.length - 1;
    result.finishers.forEach((entrant, index) => {
      const place = index + 1;
      const earned = pointsForPlace(place, cup.pointsTable);
      const row = rows.get(entrant.id) ?? { entrant, place: 0, points: 0, wins: 0, bestFinish: null, lastRacePoints: 0 };
      row.points += earned;
      if (place === 1) row.wins += 1;
      row.bestFinish = row.bestFinish === null ? place : Math.min(row.bestFinish, place);
      if (isLatest) row.lastRacePoints = earned;
      rows.set(entrant.id, row);
    });
  });
  const sorted = [...rows.values()].sort(
    (a, b) =>
      b.points - a.points ||
      b.wins - a.wins ||
      (a.bestFinish ?? Infinity) - (b.bestFinish ?? Infinity) ||
      a.entrant.name.localeCompare(b.entrant.name),
  );
  sorted.forEach((row, index) => (row.place = index + 1));
  return sorted;
}

/** The cup's winner once it's over, otherwise null. */
export function cupWinner(cup: CupState): CupEntrant | null {
  return isCupOver(cup) ? (cupStandings(cup)[0]?.entrant ?? null) : null;
}

/** The trophy for a final cup place: gold, silver, or bronze for the top three, nothing after that. */
export function trophyFor(place: number): Trophy | null {
  return place === 1 ? "gold" : place === 2 ? "silver" : place === 3 ? "bronze" : null;
}
