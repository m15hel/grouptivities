// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { CupEntrant, CupStandingRow } from "./cup";
import { createActions, createCupTable, createPauseScreen, createPodium, createResultsList, createScreen } from "./kartPodium";

const entrant = (id: string, name: string, isPlayer = false): CupEntrant => ({ id, name, toy: "otter", isPlayer });
const standing = (place: number, who: CupEntrant, points: number, lastRacePoints: number): CupStandingRow => ({ entrant: who, place, points, wins: 0, bestFinish: place, lastRacePoints });

describe("the results list", () => {
  it("lists places, names, and times, and marks you", () => {
    const list = createResultsList([
      { place: 1, name: "Puppy", toy: "puppy", isPlayer: false, time: "3:14.2" },
      { place: 2, name: "You", toy: "otter", isPlayer: true, time: "3:20.0", points: 12 },
      { place: 3, name: "Seal", toy: "seal", isPlayer: false, time: "didn't finish" },
    ]);
    const items = [...list.querySelectorAll("li")];
    expect(items).toHaveLength(3);
    expect(items[0].textContent).toContain("1st");
    expect(items[0].textContent).toContain("Puppy");
    expect(items[1].classList.contains("is-you")).toBe(true);
    expect(items[1].textContent).toContain("+12");
    expect(items[2].textContent).toContain("didn't finish");
  });
});

describe("the cup table", () => {
  it("shows total points and the latest race's points", () => {
    const table = createCupTable([standing(1, entrant("player", "You", true), 27, 12), standing(2, entrant("cpu-0", "Glowy"), 25, 10)]);
    const items = [...table.querySelectorAll("li")];
    expect(items[0].textContent).toContain("27 points");
    expect(items[0].textContent).toContain("+12");
    expect(items[0].classList.contains("is-you")).toBe(true);
    expect(items[1].textContent).toContain("2nd");
  });

  it("can leave out the latest race's points", () => {
    const table = createCupTable([standing(1, entrant("player", "You", true), 27, 12)], false);
    expect(table.textContent).not.toContain("+12");
  });
});

describe("the podium", () => {
  const places = [
    { name: "You", toy: "otter" as const, isPlayer: true },
    { name: "Glowy", toy: "glowy" as const, isPlayer: false },
    { name: "Seal", toy: "seal" as const, isPlayer: false },
  ];

  it("puts the winner in the middle with second on the left and third on the right", () => {
    const blocks = [...createPodium(places).querySelectorAll("li")];
    expect(blocks.map((block) => block.querySelector(".kart-podium-step")!.textContent)).toEqual(["2nd", "1st", "3rd"]);
    expect(blocks[1].textContent).toContain("You");
    expect(blocks[1].classList.contains("is-you")).toBe(true);
  });

  it("works with fewer than three", () => {
    expect(createPodium(places.slice(0, 1)).querySelectorAll("li")).toHaveLength(1);
    expect(createPodium([]).querySelectorAll("li")).toHaveLength(0);
  });
});

describe("buttons and screens", () => {
  it("makes real buttons that call their action, with the main one filled", () => {
    const play = vi.fn();
    const row = createActions([
      { label: "Next race", onClick: play, primary: true },
      { label: "Quit", onClick: () => {} },
    ]);
    const buttons = [...row.querySelectorAll("button")];
    expect(buttons.map((button) => button.textContent)).toEqual(["Next race", "Quit"]);
    expect(buttons[0].classList.contains("game-start")).toBe(true);
    expect(buttons[1].classList.contains("game-start")).toBe(false);
    buttons[0].click();
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("puts the heading first and the buttons last", () => {
    const nodes = createScreen("Race 1 of 3", "You finished 2nd", [document.createElement("ol")], [{ label: "Go", onClick: () => {} }]);
    expect(nodes[0].tagName).toBe("H3");
    expect(nodes[1].textContent).toBe("You finished 2nd");
    expect(nodes[nodes.length - 1].querySelector("button")!.textContent).toBe("Go");
  });

  it("skips the note when there is none", () => {
    expect(createScreen("Title", null, [], [])).toHaveLength(2);
  });

  it("builds the pause card with its buttons", () => {
    const nodes = createPauseScreen([{ label: "Resume", onClick: () => {}, primary: true }]);
    expect(nodes[0].textContent).toBe("Paused");
    expect(nodes[1].querySelector("button")!.textContent).toBe("Resume");
  });
});
