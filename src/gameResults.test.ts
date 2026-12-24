// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { loadGameResults, noteGameFinished, noteKartWin } from "./gameResults";

beforeEach(() => localStorage.clear());

describe("game results kept for the leaderboard", () => {
  it("starts with nothing", () => {
    expect(loadGameResults()).toEqual({ kartWins: 0, gulpFinished: false, roomFinished: false });
  });

  it("counts each kart race won, and remembers finished games", () => {
    noteKartWin();
    noteKartWin();
    noteGameFinished("gulp");
    expect(loadGameResults()).toEqual({ kartWins: 2, gulpFinished: true, roomFinished: false });
    noteGameFinished("room");
    expect(loadGameResults().roomFinished).toBe(true);
  });

  it("counts a Gulp or Squish Room finish that was already saved, even after that game is started over", () => {
    localStorage.setItem("ocean.save", "gulp");
    localStorage.setItem("squishRoom.v1", "room");
    const finished = { gulpSave: () => true, roomSave: () => true };
    expect(loadGameResults(finished)).toMatchObject({ gulpFinished: true, roomFinished: true });
    localStorage.removeItem("ocean.save");
    localStorage.removeItem("squishRoom.v1");
    expect(loadGameResults()).toMatchObject({ gulpFinished: true, roomFinished: true });
  });

  it("ignores a damaged record", () => {
    for (const bad of ["{", "null", '{"kartWins":-4,"gulpFinished":"yes"}', '{"kartWins":"9"}']) {
      localStorage.setItem("busy.gameResults", bad);
      expect(loadGameResults()).toEqual({ kartWins: 0, gulpFinished: false, roomFinished: false });
    }
  });
});
