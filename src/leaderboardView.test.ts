// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { rankLeaderboard } from "./leaderboard";
import { renderLeaderboard } from "./leaderboardView";

const avatar = (_uid: string, name: string) => {
  const node = document.createElement("span");
  node.textContent = name[0];
  return node;
};

const rows = (basketball: [string, number][], match: [string, number][] = []) =>
  rankLeaderboard(
    [
      { id: "a", name: "Ann" },
      { id: "b", name: "Ben" },
      { id: "c", name: "Cy" },
      { id: "d", name: "Di" },
    ],
    new Map(basketball.map(([id, best]) => [id, { basketball: best, kartWins: 0, gulp: false, room: false }])),
    new Map(match),
  );

describe("the leaderboard", () => {
  it("lists everyone in order with their stats and points, and shows a dash for what they haven't done", () => {
    const view = renderLeaderboard(rows([["a", 24]], [["b", 3]]), avatar);
    const lines = [...view.querySelectorAll("tbody tr")];
    expect(lines).toHaveLength(4);
    expect(lines[0].querySelector(".leaderboard-name")!.textContent).toBe("Ben");
    expect(lines[0].querySelector(".leaderboard-points")!.textContent).toBe("30");
    expect(lines[1].querySelector(".leaderboard-name")!.textContent).toBe("Ann");
    expect(lines[1].querySelector(".leaderboard-points")!.textContent).toBe("24");
    const dashes = [...lines[1].querySelectorAll(".leaderboard-stat")].map((cell) => cell.textContent);
    expect(dashes).toEqual(["24", "–", "–", "–", "–"]);
  });

  it("gives the top three medals, with the same place for a tie", () => {
    const view = renderLeaderboard(rows([["a", 30], ["b", 30], ["c", 20], ["d", 10]]), avatar);
    const medals = [...view.querySelectorAll(".leaderboard-place")].map((badge) => badge.className.replace("leaderboard-place", "").trim());
    expect(medals).toEqual(["leaderboard-medal-1", "leaderboard-medal-1", "leaderboard-medal-3", ""]);
  });

  it("explains how points work, and says so when nobody has played yet", () => {
    const empty = renderLeaderboard(rows([]), avatar);
    expect(empty.textContent).toContain("10 points for every win");
    expect(empty.textContent).toContain("No scores yet");
    expect(renderLeaderboard(rows([["a", 5]]), avatar).textContent).not.toContain("No scores yet");
  });

  it("shows kart wins and finished games, and explains their points", () => {
    const view = renderLeaderboard(rankLeaderboard([{ id: "a", name: "Ann" }], new Map([["a", { basketball: 0, kartWins: 3, gulp: true, room: false }]]), new Map()), avatar);
    expect([...view.querySelectorAll("tbody .leaderboard-stat")].map((cell) => cell.textContent)).toEqual(["–", "–", "3", "Finished", "–"]);
    expect(view.querySelector(".leaderboard-points")!.textContent).toBe("130");
    expect(view.textContent).toContain("Kart race");
    expect(view.textContent).toContain("100 for finishing Gulp");
  });

  it("has a header for each column", () => {
    const heads = [...renderLeaderboard(rows([]), avatar).querySelectorAll("th")].map((cell) => cell.textContent);
    expect(heads).toEqual(["", "Player", "Basketball best", "Live Basketball wins", "Kart races won", "Gulp", "Squish Room", "Points"]);
  });
});
