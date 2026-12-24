import { describe, expect, it } from "vitest";
import { createCup, cupStandings, cupWinner, DEFAULT_POINTS_TABLE, isCupOver, nextRace, pointsForPlace, raceNumber, recordRace, trophyFor, type CupEntrant } from "./cup";

const you: CupEntrant = { id: "player", name: "You", toy: "otter", isPlayer: true };
const ann: CupEntrant = { id: "cpu-0", name: "Glowy", toy: "glowy", isPlayer: false };
const bo: CupEntrant = { id: "cpu-1", name: "Puppy", toy: "puppy", isPlayer: false };
const cy: CupEntrant = { id: "cpu-2", name: "Seal", toy: "seal", isPlayer: false };

const race = (trackId: string, ...finishers: CupEntrant[]) => ({ trackId, finishers });
const pointsOf = (cup: ReturnType<typeof createCup>) => Object.fromEntries(cupStandings(cup).map((row) => [row.entrant.id, row.points]));

describe("points", () => {
  it("gives 15, 12, 10, 8 for the four places and nothing after", () => {
    expect([1, 2, 3, 4, 5].map((place) => pointsForPlace(place))).toEqual([15, 12, 10, 8, 0]);
  });

  it("can use a different table", () => {
    expect(pointsForPlace(2, [5, 3, 1])).toBe(3);
    expect(pointsForPlace(0)).toBe(0);
  });
});

describe("a cup's progress", () => {
  const cup = createCup("test", ["a", "b"]);

  it("starts at the first track and is not over", () => {
    expect(nextRace(cup)).toBe("a");
    expect(isCupOver(cup)).toBe(false);
    expect(raceNumber(cup)).toBe(1);
    expect(cupWinner(cup)).toBeNull();
  });

  it("moves to the next track after each race and ends after the last", () => {
    const one = recordRace(cup, race("a", you, ann, bo, cy));
    expect(nextRace(one)).toBe("b");
    expect(raceNumber(one)).toBe(2);
    expect(isCupOver(one)).toBe(false);
    const two = recordRace(one, race("b", you, ann, bo, cy));
    expect(nextRace(two)).toBeNull();
    expect(isCupOver(two)).toBe(true);
    expect(raceNumber(two)).toBe(2);
  });

  it("does not change the old state when recording, and ignores races past the end", () => {
    const one = recordRace(createCup("x", ["a"]), race("a", you, ann, bo, cy));
    expect(recordRace(one, race("a", ann, you, bo, cy))).toBe(one);
    const fresh = createCup("x", ["a"]);
    recordRace(fresh, race("a", you, ann, bo, cy));
    expect(fresh.results).toHaveLength(0);
  });

  it("does not share its track list with the caller", () => {
    const ids = ["a", "b"];
    const made = createCup("x", ids);
    ids.push("c");
    expect(made.trackIds).toEqual(["a", "b"]);
  });
});

describe("cup standings", () => {
  it("adds points across races and sorts best first", () => {
    let cup = createCup("t", ["a", "b", "c"]);
    cup = recordRace(cup, race("a", you, ann, bo, cy));
    cup = recordRace(cup, race("b", ann, you, cy, bo));
    expect(pointsOf(cup)).toEqual({ player: 27, "cpu-0": 27, "cpu-1": 18, "cpu-2": 18 });
    expect(cupStandings(cup).map((row) => row.place)).toEqual([1, 2, 3, 4]);
  });

  it("breaks a tie on points and wins by name", () => {
    let cup = createCup("t", ["a", "b"]);
    cup = recordRace(cup, race("a", you, ann, bo, cy));
    cup = recordRace(cup, race("b", ann, you, cy, bo));
    expect(cupStandings(cup).map((row) => row.entrant.name)).toEqual(["Glowy", "You", "Puppy", "Seal"]);
  });

  it("breaks a points tie by wins before the name", () => {
    // You and Glowy both end on 10 points, but only You won a race (Glowy sorts first by name).
    let cup = createCup("t", ["a", "b"], [10, 5, 5, 0]);
    cup = recordRace(cup, race("a", you, ann, bo, cy));
    cup = recordRace(cup, race("b", bo, cy, ann, you));
    expect(pointsOf(cup)).toMatchObject({ player: 10, "cpu-0": 10 });
    expect(cupStandings(cup).map((row) => row.entrant.name)).toEqual(["Puppy", "You", "Glowy", "Seal"]);
  });

  it("breaks a tie on points and wins by the best single finish before the name", () => {
    // You (2nd, 4th) and Glowy (3rd, 3rd) both end on 6 points and neither won; You's 2nd is better.
    let cup = createCup("t", ["a", "b"], [10, 6, 3, 0]);
    cup = recordRace(cup, race("a", cy, you, ann, bo));
    cup = recordRace(cup, race("b", bo, cy, ann, you));
    expect(pointsOf(cup)).toMatchObject({ player: 6, "cpu-0": 6 });
    expect(cupStandings(cup).map((row) => row.entrant.name)).toEqual(["Seal", "Puppy", "You", "Glowy"]);
  });

  it("shows only the latest race's points as lastRacePoints", () => {
    let cup = createCup("t", ["a", "b"]);
    cup = recordRace(cup, race("a", you, ann, bo, cy));
    cup = recordRace(cup, race("b", ann, you, bo, cy));
    const byId = Object.fromEntries(cupStandings(cup).map((row) => [row.entrant.id, row]));
    expect(byId.player.lastRacePoints).toBe(12);
    expect(byId["cpu-0"].lastRacePoints).toBe(15);
    expect(byId.player.wins).toBe(1);
    expect(byId.player.bestFinish).toBe(1);
  });

  it("is empty before any race", () => {
    expect(cupStandings(createCup("t", ["a"]))).toEqual([]);
  });

  it("uses the default table", () => {
    expect(createCup("t", ["a"]).pointsTable).toEqual(DEFAULT_POINTS_TABLE);
  });
});

describe("the cup winner and trophies", () => {
  it("names the winner only once the cup is over", () => {
    let cup = createCup("t", ["a", "b"]);
    cup = recordRace(cup, race("a", you, ann, bo, cy));
    expect(cupWinner(cup)).toBeNull();
    cup = recordRace(cup, race("b", you, bo, ann, cy));
    expect(cupWinner(cup)).toBe(you);
  });

  it("gives gold, silver, and bronze to the top three places only", () => {
    expect([1, 2, 3, 4].map(trophyFor)).toEqual(["gold", "silver", "bronze", null]);
  });
});
