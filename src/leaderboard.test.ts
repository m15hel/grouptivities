import { describe, expect, it } from "vitest";
import { POINTS_PER_WIN, matchWinsFrom, mergeScore, rankLeaderboard, type PersonScore } from "./leaderboard";

const people = [
  { id: "a", name: "Ann" },
  { id: "b", name: "Ben" },
  { id: "c", name: "Cy" },
];
const nothing: PersonScore = { basketball: 0, kartWins: 0, gulp: false, room: false };
const scores = (entries: [string, number][]) => new Map(entries.map(([id, basketball]) => [id, { ...nothing, basketball }]));

describe("ranking the group", () => {
  it("gives 10 points per win and adds the best solo Basketball score", () => {
    const rows = rankLeaderboard(people, scores([["a", 24]]), new Map([["a", 2]]));
    expect(rows[0]).toMatchObject({ id: "a", matchWins: 2, basketball: 24, points: 2 * POINTS_PER_WIN + 24 });
  });

  it("puts the highest points first, and people who haven't played at the bottom with zeros", () => {
    const rows = rankLeaderboard(people, scores([["c", 40]]), new Map([["b", 2]]));
    expect(rows.map((row) => row.name)).toEqual(["Cy", "Ben", "Ann"]);
    expect(rows[2]).toMatchObject({ points: 0, basketball: 0, matchWins: 0 });
  });

  it("gives people with the same points the same place, then skips ahead", () => {
    const rows = rankLeaderboard(people, scores([["a", 30], ["b", 30]]), new Map());
    expect(rows.map((row) => row.place)).toEqual([1, 1, 3]);
  });

  it("orders ties alphabetically so the list doesn't shuffle", () => {
    const rows = rankLeaderboard(people, new Map(), new Map());
    expect(rows.map((row) => row.name)).toEqual(["Ann", "Ben", "Cy"]);
  });

  it("lists everyone in the group, even people missing from the results", () => {
    expect(rankLeaderboard(people, new Map(), new Map())).toHaveLength(3);
  });
});

describe("counting wins from finished matches", () => {
  it("counts Basketball match wins, and skips ties and matches from before winners were recorded", () => {
    const wins = matchWinsFrom([{ winnerUid: "a" }, { winnerUid: "a" }, { winnerUid: "b" }, { winnerUid: "" }, {}]);
    expect(wins.get("a")).toBe(2);
    expect(wins.get("b")).toBe(1);
    expect(wins.size).toBe(2);
  });
});

describe("points from the other games", () => {
  const pointsFor = (score: Partial<PersonScore>) => rankLeaderboard(people, new Map([["a", { ...nothing, ...score }]]), new Map()).find((row) => row.id === "a")!.points;

  it("gives 10 for each kart race won, up to 100", () => {
    expect(pointsFor({ kartWins: 3 })).toBe(30);
    expect(pointsFor({ kartWins: 25 })).toBe(100);
  });

  it("gives 100 for finishing Gulp and 100 for finishing Squish Room, on top of everything else", () => {
    expect(pointsFor({ gulp: true })).toBe(100);
    expect(pointsFor({ room: true })).toBe(100);
    expect(pointsFor({ basketball: 20, kartWins: 2, gulp: true, room: true })).toBe(240);
  });
});

describe("adding new results to what the group already has saved", () => {
  const results = { kartWins: 0, gulpFinished: false, roomFinished: false };

  it("never lowers or forgets anything already saved", () => {
    const saved: PersonScore = { basketball: 40, kartWins: 5, gulp: true, room: false };
    expect(mergeScore(saved, { basketball: 10, ...results, kartWins: 2, roomFinished: true })).toEqual({ basketball: 40, kartWins: 5, gulp: true, room: true });
  });

  it("keeps within the limits the database allows", () => {
    expect(mergeScore(nothing, { basketball: 9999, ...results, kartWins: 99 })).toEqual({ basketball: 500, kartWins: 10, gulp: false, room: false });
  });
});
