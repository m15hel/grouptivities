// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const made = vi.hoisted(() => ({ basketball: 0, karts: 0, room: 0, lagoon: 0 }));
vi.mock("./games/basketball", () => ({ createBasketballGame: () => (made.basketball++, Object.assign(document.createElement("div"), { id: "basketball-game" })) }));
vi.mock("./games/kart/kartGame", () => ({ createKartGame: () => (made.karts++, Object.assign(document.createElement("div"), { id: "kart-game" })) }));
vi.mock("./games/darkroom/darkRoomGame", () => ({ createDarkRoomGame: () => (made.room++, Object.assign(document.createElement("div"), { id: "room-game" })) }));

vi.mock("./games/ocean/oceanGame", () => ({ createOceanGame: () => (made.lagoon++, Object.assign(document.createElement("div"), { id: "lagoon-game" })) }));


import { createFunView, createGamesView } from "./funView";
import { noteKartWin } from "./gameResults";

const tabLabels = (root: HTMLElement) => [...root.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent);
const tab = (root: HTMLElement, label: string) => [...root.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((button) => button.textContent === label)!;
const part = (id: string) => Object.assign(document.createElement("div"), { id });

function aFunView() {
  return createFunView({ squish: part("squish-toy"), music: part("music-part"), leaderboard: part("leaderboard-part"), wrapped: part("wrapped-part"), memories: part("memories-part") });
}

beforeEach(() => {
  localStorage.clear();
  made.basketball = made.karts = made.room = made.lagoon = 0;
});

afterEach(() => {
  document.body.innerHTML = "";
});

describe("the Fun section", () => {
  it("has Squish, Music, Leaderboard, Wrapped and Memories, and no games", () => {
    expect(tabLabels(aFunView().element)).toEqual(["Squish", "Music", "Leaderboard", "Wrapped", "Memories"]);
  });

  it("opens on Squish, and shows the tab that is clicked", () => {
    const view = aFunView();
    expect(view.element.querySelector("#squish-toy")).toBeTruthy();
    tab(view.element, "Memories").click();
    expect(view.element.querySelector("#memories-part")).toBeTruthy();
    expect(view.element.querySelector("#squish-toy")).toBeNull();
  });

  it("opens on Squish for someone whose last Fun tab was a game that has moved to Games", () => {
    localStorage.setItem("busy.funTab", "basketball");
    expect(aFunView().element.querySelector("#squish-toy")).toBeTruthy();
  });

  it("tells the page which tab is showing", () => {
    const shown = vi.fn();
    const view = createFunView({ squish: part("a"), music: part("b"), leaderboard: part("c"), wrapped: part("d"), memories: part("e") }, shown);
    tab(view.element, "Music").click();
    expect(shown).toHaveBeenLastCalledWith("music");
  });
});

describe("the Games section", () => {
  it("has Basketball, Karts, Squish Room and Gulp", () => {
    expect(tabLabels(createGamesView().element)).toEqual(["Basketball", "Karts", "Squish Room", "Gulp"]);
  });

  it("only builds a game when its tab is opened, and only once", () => {
    const view = createGamesView();
    expect(made).toEqual({ basketball: 1, karts: 0, room: 0, lagoon: 0 });
    tab(view.element, "Karts").click();
    tab(view.element, "Basketball").click();
    tab(view.element, "Karts").click();
    expect(made).toEqual({ basketball: 1, karts: 1, room: 0, lagoon: 0 });
    tab(view.element, "Gulp").click();
    expect(made.lagoon).toBe(1);
  });

  it.each(["aim", "guesswork", "climb"])("opens on Basketball for someone whose last game was %s, which has been removed", (removed) => {
    localStorage.setItem("busy.gamesTab", removed);
    expect(createGamesView().element.querySelector("#basketball-game")).toBeTruthy();
  });

  it("remembers the last game, separately from the Fun section's tab", () => {
    const view = createGamesView();
    tab(view.element, "Squish Room").click();
    expect(view.element.querySelector("#room-game")).toBeTruthy();
    expect(createGamesView().element.querySelector("#room-game")).toBeTruthy();
    expect(aFunView().element.querySelector("#squish-toy")).toBeTruthy();
  });

  it("sends results from the games to the leaderboard, only when there is something new", async () => {
    const recordGames = vi.fn().mockResolvedValue(true);
    const view = createGamesView(undefined, { recordBasketball: vi.fn(), recordGames });
    await view.syncResults();
    await view.syncResults();
    expect(recordGames).toHaveBeenCalledTimes(1);
    noteKartWin();
    await view.syncResults();
    expect(recordGames).toHaveBeenLastCalledWith({ kartWins: 1, gulpFinished: false, roomFinished: false });
    expect(recordGames).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["nobody could save them", () => Promise.resolve(false)],
    ["saving failed", () => Promise.reject(new Error("offline"))],
  ])("tries again later if %s", async (_why, firstTry) => {
    const recordGames = vi.fn().mockImplementationOnce(firstTry).mockResolvedValue(true);
    const view = createGamesView(undefined, { recordBasketball: vi.fn(), recordGames });
    await view.syncResults();
    await view.syncResults();
    expect(recordGames).toHaveBeenCalledTimes(2);
  });
});
