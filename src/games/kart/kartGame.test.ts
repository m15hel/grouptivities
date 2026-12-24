// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadGameResults } from "../../gameResults";
import { createSilentAudio, type KartAudio } from "./kartAudio";
import { guardAudio } from "./kartGame";

// When set, the next step of the race ends it with the player in this place.
const finish = vi.hoisted(() => ({ playerPlace: null as number | null }));
vi.mock("./race", async (importOriginal) => {
  const real = await importOriginal<typeof import("./race")>();
  return {
    ...real,
    updateRace: (...args: Parameters<typeof real.updateRace>) => {
      const [race] = args;
      if (finish.playerPlace === null) return real.updateRace(...args);
      const order = race.racers.filter((racer) => !racer.isPlayer);
      order.splice(finish.playerPlace - 1, 0, race.racers.find((racer) => racer.isPlayer)!);
      order.forEach((racer, index) => (racer.finishedAt = 60 + index));
      race.phase = "finished";
    },
  };
});

vi.mock("./kartScene", () => ({
  createKartScene: () => ({ canvas: document.createElement("canvas"), setRace() {}, render() {}, dispose() {} }),
}));

/** jsdom has no canvas drawing, so give the game a context whose every method does nothing. */
function installFakeCanvas(): void {
  const context = new Proxy({}, { get: (_target, name) => (name === "measureText" ? () => ({ width: 10 }) : name === "createLinearGradient" ? () => ({ addColorStop() {} }) : () => undefined), set: () => true });
  HTMLCanvasElement.prototype.getContext = (() => context) as unknown as HTMLCanvasElement["getContext"];
  vi.stubGlobal("Path2D", class { moveTo() {} lineTo() {} closePath() {} });
}

async function openGame(): Promise<HTMLElement> {
  const { createKartGame } = await import("./kartGame");
  const game = createKartGame();
  document.body.replaceChildren(game);
  return game;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe("guarding the audio", () => {
  const exploding = (): KartAudio => {
    const boom = () => {
      throw new Error("no audio here");
    };
    return { ...createSilentAudio(), resume: boom, startMusic: boom, stopMusic: boom, update: boom, click: boom, fanfare: boom, setMuted: boom };
  };

  it("swallows errors from every call", () => {
    const audio = guardAudio(exploding());
    expect(() => {
      audio.resume();
      audio.startMusic("meadow");
      audio.stopMusic();
      audio.click();
      audio.fanfare(true);
      audio.setMuted(true);
    }).not.toThrow();
  });

  it("passes calls and the muted state through", () => {
    const inner = { ...createSilentAudio(), click: vi.fn() };
    const audio = guardAudio(inner);
    audio.click();
    expect(inner.click).toHaveBeenCalledTimes(1);
    expect(audio.muted).toBe(true);
  });
});

describe("the Karts game screens", () => {
  beforeEach(() => {
    localStorage.clear();
    installFakeCanvas();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it("opens on the menu with a Play button", async () => {
    const game = await openGame();
    expect(game.querySelector(".kart-menu")).not.toBeNull();
    expect(game.querySelector(".game-start")!.textContent).toBe("Play");
  });

  it("starts a race on Play, pauses on Escape, and resumes on Escape again", async () => {
    const game = await openGame();
    game.querySelector<HTMLButtonElement>(".game-start")!.click();
    await settle();
    expect(game.querySelector<HTMLElement>(".game-setup")!.hidden).toBe(true);

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    const card = game.querySelector<HTMLElement>(".game-setup")!;
    expect(card.hidden).toBe(false);
    expect([...card.querySelectorAll("button")].map((button) => button.textContent)).toEqual(["Resume", "Restart", "Quit to menu"]);

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(card.hidden).toBe(true);
  });

  it("pauses when the window loses focus, and quits back to the menu", async () => {
    const game = await openGame();
    game.querySelector<HTMLButtonElement>(".game-start")!.click();
    await settle();
    window.dispatchEvent(new Event("blur"));
    const card = game.querySelector<HTMLElement>(".game-setup")!;
    expect(card.textContent).toContain("Paused");
    [...card.querySelectorAll("button")].find((button) => button.textContent === "Quit to menu")!.click();
    expect(game.querySelector(".kart-menu")).not.toBeNull();
  });

  it.each([
    [1, 1],
    [2, 0],
  ])("counts a race for the leaderboard only when you come first (place %i)", async (place, wins) => {
    finish.playerPlace = place;
    const game = await openGame();
    game.querySelector<HTMLButtonElement>(".game-start")!.click();
    await settle();
    await settle();
    finish.playerPlace = null;
    expect(game.querySelector<HTMLElement>(".game-setup")!.hidden).toBe(false);
    expect(loadGameResults().kartWins).toBe(wins);
  });

  it("ignores a second press of Play while the first is starting", async () => {
    const game = await openGame();
    const play = game.querySelector<HTMLButtonElement>(".game-start")!;
    play.click();
    play.click();
    await settle();
    expect(game.querySelector<HTMLElement>(".game-setup")!.hidden).toBe(true);
  });
});
