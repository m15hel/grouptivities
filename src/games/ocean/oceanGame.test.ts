// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OceanControlsOptions, OceanSave, Point, Straw, Treasure } from "./oceanTypes";

const fakes = vi.hoisted(() => ({
  stored: null as OceanSave | null,
  available: true,
  inReach: true,
  atStall: false,
  atPlug: false,
  lying: [] as Treasure[],
  storeFails: false,
  scene: null as null | { resize: ReturnType<typeof vi.fn>; render: ReturnType<typeof vi.fn>; sparkle: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn> },
  controlsOptions: null as null | OceanControlsOptions,
  controls: null as null | { drinking: boolean; enable: ReturnType<typeof vi.fn>; disable: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn>; reset: ReturnType<typeof vi.fn> },
  audio: null as null | Record<"setEnabled" | "slurp" | "treasure" | "sell" | "upgrade" | "victory" | "dispose", ReturnType<typeof vi.fn>>,
  stores: 0,
}));

const SHELL: Treasure = { id: 1, kind: "shell", value: 5, position: { x: 1, y: 0, z: 1 } };

vi.mock("./oceanRules", () => {
  const STRAWS: Straw[] = [
    { id: "paper", name: "Paper straw", price: 0, power: 1, reach: 4, swirl: 0.1 },
    { id: "bendy", name: "Bendy straw", price: 20, power: 3, reach: 6, swirl: 0.4 },
  ];
  const newSave = (): OceanSave => ({ drunk: 0, coins: 0, straw: 0, collected: [], bag: [], playSeconds: 0, finished: false });
  const bagValue = (save: OceanSave) => save.bag.length * 5;
  return {
    oceanRules: {
      STRAWS,
      TREASURES: [{ id: 1, kind: "shell", value: 5, position: { x: 1, y: 0, z: 1 } }],
      TOTAL_WATER: 100,
      newSave,
      waterLevel: (save: OceanSave) => (-30 * save.drunk) / 100,
      fractionDrunk: (save: OceanSave) => Math.min(1, save.drunk / 100),
      drink: (save: OceanSave, seconds: number) => ({ ...save, drunk: save.drunk + seconds * STRAWS[save.straw].power, playSeconds: save.playSeconds + seconds }),
      aimAtWater: () => (fakes.inReach ? { x: 0, y: 0, z: -3 } : null),
      uncoveredTreasure: () => fakes.lying,
      pickUp: (save: OceanSave, _feet: Point) => {
        const found = fakes.lying;
        fakes.lying = [];
        if (found.length === 0) return { save, found };
        const ids = found.map((treasure) => treasure.id);
        return { save: { ...save, collected: [...save.collected, ...ids], bag: [...save.bag, ...ids] }, found };
      },
      bagValue,
      nearStall: () => fakes.atStall,
      sellBag: (save: OceanSave) => ({ ...save, coins: save.coins + bagValue(save), bag: [] }),
      nextStraw: (save: OceanSave) => STRAWS[save.straw + 1] ?? null,
      buyStraw: (save: OceanSave) => {
        const next = STRAWS[save.straw + 1];
        return next && save.coins >= next.price ? { ...save, coins: save.coins - next.price, straw: save.straw + 1 } : save;
      },
      canOpenPlug: (save: OceanSave) => save.drunk >= 100 && fakes.atPlug,
      loadSave: () => (fakes.stored ? { ...fakes.stored } : newSave()),
      storeSave: (save: OceanSave) => {
        if (fakes.storeFails) return;
        fakes.stores++;
        fakes.stored = { ...save };
      },
      clearSave: () => {
        fakes.stored = null;
      },
    },
  };
});

vi.mock("./oceanScene", () => ({
  createOceanScene: () => {
    const scene = { canvas: document.createElement("canvas"), obstacles: [], available: fakes.available, resize: vi.fn(), render: vi.fn(), sparkle: vi.fn(), dispose: vi.fn() };
    fakes.scene = scene;
    return scene;
  },
}));

vi.mock("./oceanControls", () => ({
  createOceanControls: (options: OceanControlsOptions) => {
    fakes.controlsOptions = options;
    const controls = {
      drinking: false,
      enable: vi.fn(),
      disable: vi.fn(),
      update: vi.fn(),
      reset: vi.fn(),
      get view() {
        return { position: { x: 0, y: 4.6, z: 6 }, yaw: 0, pitch: 0 };
      },
    };
    fakes.controls = controls;
    return controls;
  },
}));

vi.mock("./oceanAudio", () => ({
  createOceanAudio: () => {
    fakes.audio = { setEnabled: vi.fn(), slurp: vi.fn(), treasure: vi.fn(), sell: vi.fn(), upgrade: vi.fn(), victory: vi.fn(), dispose: vi.fn() };
    return fakes.audio;
  },
}));

import { createOceanGame } from "./oceanGame";

let now = 0;
let pending: FrameRequestCallback | null = null;

/** Runs animation frames until `seconds` of fake time have passed (about 60 frames per second). */
function advance(seconds: number): void {
  const frames = Math.round(seconds * 60);
  for (let i = 0; i < frames; i++) {
    now += 1000 / 60;
    const callback = pending;
    pending = null;
    callback?.(now);
  }
}

const findButton = (root: HTMLElement, label: string) => [...root.querySelectorAll("button")].find((b) => b.textContent === label && !b.hidden);
const click = (root: HTMLElement, label: string) => findButton(root, label)!.click();
const text = (root: HTMLElement) => root.textContent ?? "";
const press = (key: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
const saved = (over: Partial<OceanSave> = {}): OceanSave => ({ drunk: 0, coins: 0, straw: 0, collected: [], bag: [], playSeconds: 0, finished: false, ...over });

function openGame(): HTMLElement {
  const root = createOceanGame();
  document.body.append(root);
  return root;
}

function playing(label = "Play"): HTMLElement {
  const root = openGame();
  click(root, label);
  advance(0.1);
  return root;
}

beforeEach(() => {
  localStorage.clear();
  Object.assign(fakes, { stored: null, available: true, inReach: true, atStall: false, atPlug: false, lying: [], storeFails: false, scene: null, controls: null, controlsOptions: null, audio: null, stores: 0 });
  now = 0;
  pending = null;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => ((pending = callback), 1));
  vi.stubGlobal("cancelAnimationFrame", () => {
    pending = null;
  });
  vi.spyOn(performance, "now").mockImplementation(() => now);
});

afterEach(async () => {
  document.body.innerHTML = "";
  // Lets each game notice it left the page and drop its listeners.
  await Promise.resolve();
  Reflect.deleteProperty(document, "hidden");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the look of the on-screen display", () => {
  it("draws its arrows and icons, with no text triangles", () => {
    const root = playing();
    expect(root.querySelector(".ocean-hud")!.textContent).not.toContain("▲");
    for (const arrow of root.querySelectorAll(".ocean-pointer-arrow")) expect(arrow.querySelector("svg")).toBeTruthy();
    expect(root.querySelectorAll(".ocean-pointer-arrow")).toHaveLength(2);
  });

  it("keeps progress and one panel of icon rows together in the corner", () => {
    const root = playing();
    const corner = root.querySelector(".ocean-status")!;
    expect(corner.querySelector('[role="progressbar"]')).toBeTruthy();
    const rows = corner.querySelectorAll(".ocean-stats .ocean-stat");
    expect(rows).toHaveLength(4);
    for (const row of rows) expect(row.querySelector("svg")).toBeTruthy();
  });

  it("draws the keys in a hint like keyboard keys", () => {
    const root = playing();
    const hint = root.querySelector(".ocean-hint")!;
    expect(hint.textContent).toBe("Hold click or F to slurp");
    expect([...hint.querySelectorAll("kbd")].map((key) => key.textContent)).toEqual(["F"]);
  });

  it("shows found treasure with a coin icon beside its worth", () => {
    fakes.lying = [SHELL];
    const root = playing();
    const message = root.querySelector(".ocean-message")!;
    expect(message.querySelector("svg")).toBeTruthy();
    expect(message.textContent).toBe("Shell +5");
  });
});

describe("the start card", () => {
  it("offers Play to a new player, with the goal and the controls tucked away", () => {
    const root = openGame();
    expect(root.classList.contains("game")).toBe(true);
    expect(text(root)).toContain("Gulp");
    expect(findButton(root, "Play")).toBeTruthy();
    expect(findButton(root, "Start over")).toBeUndefined();
    expect(text(root)).not.toContain("You need a keyboard");
    expect(text(root)).toContain("Progress saves automatically on this device.");
    const help = root.querySelector("details")!;
    expect(help.open).toBe(false);
    expect(help.textContent).toContain("Hold to slurp");
  });

  it("shows How to play like the other games: keyboard keys, and a ? that opens and closes it", async () => {
    const root = openGame();
    const help = root.querySelector("details")!;
    const keys = [...help.querySelectorAll(".game-howto kbd")].map((key) => key.textContent);
    expect(keys).toEqual(["W", "A", "S", "D", "Shift", "Space", "F", "E", "Esc"]);
    const question = root.querySelector<HTMLButtonElement>(".game-help")!;
    expect(question.getAttribute("aria-label")).toBe("How to play");
    expect(question.getAttribute("aria-expanded")).toBe("false");
    question.click();
    expect(help.open).toBe(true);
    // jsdom reports the opening a moment later.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(question.getAttribute("aria-expanded")).toBe("true");
    question.click();
    expect(help.open).toBe(false);
  });

  it("offers Continue with the saved progress", () => {
    fakes.stored = saved({ drunk: 25, coins: 12 });
    const root = openGame();
    expect(findButton(root, "Continue")).toBeTruthy();
    expect(text(root)).toContain("25.0000% drunk");
    expect(text(root)).toContain("12 coins");
  });

  it("asks inside the card before starting over", () => {
    fakes.stored = saved({ coins: 12 });
    const root = openGame();
    click(root, "Start over");
    expect(text(root)).toContain("Erase your progress");
    expect(fakes.stored).not.toBeNull();
    click(root, "Keep my progress");
    expect(findButton(root, "Continue")).toBeTruthy();
    click(root, "Start over");
    click(root, "Yes, start over");
    expect(fakes.stored).toBeNull();
    expect(findButton(root, "Play")).toBeTruthy();
  });

  it("remembers that sound was turned off", () => {
    click(openGame(), "Sound: on");
    click(playing(), "Pause");
    expect(fakes.audio!.setEnabled).toHaveBeenCalledWith(false);
  });

  it("shows enough decimal places that a first few seconds of slurping can be seen", () => {
    // One second with the starting straw, out of a real-sized lagoon, is about 0.0013%.
    fakes.stored = saved({ drunk: 0.0013 });
    const root = playing("Continue");
    expect(root.querySelector(".ocean-percent")!.textContent).toBe("0.0013%");
  });

  it("shows how far the sea has dropped, which moves long before the percent does", () => {
    fakes.stored = saved({ drunk: 0.1 });
    const root = playing("Continue");
    expect(root.querySelector(".ocean-stats")!.textContent).toContain("Sea down 0.03 m");
  });

  it("explains when 3D isn't available", () => {
    fakes.available = false;
    const root = openGame();
    click(root, "Play");
    expect(text(root)).toContain("3D isn't available");
    expect(fakes.scene!.dispose).toHaveBeenCalled();
    click(root, "Back to menu");
    expect(findButton(root, "Play")).toBeTruthy();
  });
});

describe("playing", () => {
  it("shows the HUD, resets and enables the controls, and draws the scene", () => {
    const root = playing();
    expect(root.querySelector('[role="progressbar"]')!.getAttribute("aria-valuenow")).toBe("0");
    expect(text(root)).toContain("Paper straw");
    expect(text(root)).toContain("Stall 10 m");
    expect(text(root)).toContain("Hold click or F to slurp");
    expect(root.querySelector<HTMLElement>(".ocean-crosshair")!.dataset.reach).toBe("true");
    expect(fakes.controls!.reset).toHaveBeenCalled();
    expect(fakes.controls!.enable).toHaveBeenCalledTimes(1);
    expect(fakes.scene!.render).toHaveBeenCalled();
    expect(root.querySelector<HTMLElement>(".ocean-loading")!.hidden).toBe(true);
  });

  it("asks for the mouse again when the view is clicked", () => {
    const root = playing();
    root.querySelector<HTMLElement>(".ocean-view")!.click();
    expect(fakes.controls!.enable).toHaveBeenCalledTimes(2);
  });

  it("saves what was drunk, counting play time once", () => {
    const root = playing();
    fakes.controls!.drinking = true;
    advance(6);
    expect(fakes.stored!.drunk).toBeGreaterThan(4);
    fakes.controls!.drinking = false;
    advance(4);
    click(root, "Pause");
    expect(fakes.stored!.drunk).toBeCloseTo(6, 0);
    expect(fakes.stored!.playSeconds).toBeCloseTo(10.1, 0);
    expect(fakes.audio!.slurp).toHaveBeenLastCalledWith(false, 0.1);
  });

  it("says when the water is too far, and doesn't drink it", () => {
    const root = playing();
    fakes.inReach = false;
    fakes.controls!.drinking = true;
    advance(1);
    expect(text(root)).toContain("Too far: walk closer to the water");
    expect(root.querySelector<HTMLElement>(".ocean-crosshair")!.dataset.reach).toBe("false");
    expect(fakes.audio!.slurp).toHaveBeenLastCalledWith(false, 0.1, 1, expect.any(String));
    click(root, "Pause");
    expect(fakes.stored!.drunk).toBe(0);
  });

  it("announces treasure, saves it right away and lets the message fade", () => {
    const root = playing();
    fakes.lying = [SHELL];
    advance(0.05);
    expect(text(root)).toContain("Shell +5");
    expect(fakes.audio!.treasure).toHaveBeenCalledTimes(1);
    expect(fakes.scene!.sparkle).toHaveBeenCalledWith(SHELL.position);
    expect(fakes.stored!.bag).toEqual([1]);
    advance(3);
    expect(text(root)).not.toContain("Shell +5");
  });

  it("warns when progress can't be saved", () => {
    fakes.storeFails = true;
    const root = playing();
    advance(6);
    expect(root.querySelector<HTMLElement>(".ocean-warning")!.hidden).toBe(false);
    click(root, "Pause");
    expect(text(root)).toContain("couldn't be saved");
  });
});

describe("pausing and leaving", () => {
  it("pauses when the mouse is released and resumes from the button", () => {
    const root = playing();
    fakes.controlsOptions!.onRelease();
    expect(text(root)).toContain("Paused");
    expect(fakes.controls!.disable).toHaveBeenCalled();
    expect(pending).toBeNull();
    press("Escape");
    expect(text(root)).toContain("Paused");
    click(root, "Resume");
    expect(text(root)).not.toContain("Paused");
    expect(fakes.controls!.enable).toHaveBeenCalledTimes(2);
    expect(pending).not.toBeNull();
  });

  it("pauses and saves when the page is hidden", () => {
    const root = playing();
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(text(root)).toContain("Paused");
    expect(fakes.stored!.playSeconds).toBeGreaterThan(0);
  });

  it("saves on pagehide", () => {
    playing();
    window.dispatchEvent(new Event("pagehide"));
    expect(fakes.stored!.playSeconds).toBeGreaterThan(0);
  });

  it("doesn't overwrite newer progress from a game left paused", () => {
    const root = playing();
    click(root, "Pause");
    const stores = fakes.stores;
    window.dispatchEvent(new Event("pagehide"));
    click(root, "Back to menu");
    expect(fakes.stores).toBe(stores);
  });

  it("saves and frees everything when taken off the page", async () => {
    const root = playing();
    const { scene, controls, audio } = fakes;
    root.remove();
    await Promise.resolve();
    expect(pending).toBeNull();
    expect(controls!.disable).toHaveBeenCalled();
    expect(scene!.dispose).toHaveBeenCalled();
    expect(audio!.dispose).toHaveBeenCalled();
    expect(fakes.stored!.playSeconds).toBeGreaterThan(0);
    expect(root.textContent).toContain("Gulp");
  });
});

describe("trading", () => {
  it("shows the Trade button only at the stall", () => {
    const root = playing();
    expect(findButton(root, "Trade (E)")).toBeUndefined();
    press("e");
    expect(root.querySelector('[role="dialog"]')).toBeNull();
    fakes.atStall = true;
    advance(0.1);
    expect(findButton(root, "Trade (E)")).toBeTruthy();
    expect(text(root)).toContain("Press E to trade");
  });

  it("sells the bag and buys the next straw", () => {
    fakes.stored = saved({ coins: 15, bag: [1], collected: [1] });
    fakes.atStall = true;
    const root = playing("Continue");
    press("e");
    expect(fakes.controls!.disable).toHaveBeenCalled();
    expect(findButton(root, "Need 5 more coins")!.disabled).toBe(true);
    expect(text(root)).toContain("4 m → 6 m");
    click(root, "Sell bag for 5 coins");
    expect(fakes.audio!.sell).toHaveBeenCalled();
    expect(text(root)).toContain("Sold your treasure for 5 coins.");
    expect(findButton(root, "Your bag is empty")!.disabled).toBe(true);
    expect(fakes.stored!.coins).toBe(20);
    click(root, "Buy for 20 coins");
    expect(fakes.audio!.upgrade).toHaveBeenCalled();
    expect(fakes.stored!.straw).toBe(1);
    expect(text(root)).toContain("You bought the Bendy straw!");
    expect(text(root)).toContain("You have the best straw.");
    click(root, "Close (E)");
    expect(root.querySelector('[role="dialog"]')).toBeNull();
    expect(fakes.controls!.enable).toHaveBeenCalledTimes(2);
  });

  it("lays the stall out as coins, the bag, and the next straw", () => {
    fakes.stored = saved({ coins: 15, bag: [1], collected: [1] });
    fakes.atStall = true;
    const root = playing("Continue");
    press("e");
    const shop = root.querySelector<HTMLElement>(".ocean-shop")!;
    expect(shop.querySelector(".ocean-awning")).toBeTruthy();
    expect(shop.querySelector(".ocean-wallet")!.textContent).toContain("15 coins");
    expect(shop.querySelector(".ocean-wallet")!.textContent).toContain("Paper straw");
    const bag = shop.querySelector(".ocean-sell-box")!.textContent;
    expect(bag).toContain("Shell \u00d71");
    expect(bag).toContain("Worth 5 coins");
    expect(shop.querySelector<HTMLElement>(".ocean-offer .ocean-straw-art")!.dataset.straw).toBe("bendy");
  });

  it("draws the new straw's stats and the price as bars", () => {
    fakes.stored = saved({ coins: 15 });
    fakes.atStall = true;
    const root = playing("Continue");
    press("e");
    const widths = [...root.querySelectorAll<HTMLElement>(".ocean-stat-bar > span")].map((fill) => fill.style.width);
    // Power now and new, then reach now and new: the better value fills its bar.
    expect(widths).toEqual(["33%", "100%", "67%", "100%"]);
    const price = root.querySelector('.ocean-offer [role="progressbar"]')!;
    expect(price.getAttribute("aria-valuenow")).toBe("15");
    expect(price.getAttribute("aria-valuemax")).toBe("20");
    expect(price.querySelector("span")!.style.width).toBe("75%");
    expect(text(root)).toContain("15 / 20 coins");
  });

  it("keeps the price bar full when you have more coins than you need", () => {
    fakes.stored = saved({ coins: 50 });
    fakes.atStall = true;
    const root = playing("Continue");
    press("e");
    const price = root.querySelector('.ocean-offer [role="progressbar"]')!;
    expect(price.getAttribute("aria-valuenow")).toBe("20");
    expect(price.querySelector("span")!.style.width).toBe("100%");
  });

  it("says how to fill an empty bag", () => {
    fakes.atStall = true;
    const root = playing();
    press("e");
    expect(root.querySelector(".ocean-sell-box")!.textContent).toContain("Walk over treasure to pick it up.");
  });

  it("closes with Esc", () => {
    fakes.atStall = true;
    const root = playing();
    click(root, "Trade (E)");
    press("Escape");
    expect(root.querySelector('[role="dialog"]')).toBeNull();
    expect(pending).not.toBeNull();
  });
});

describe("the ending", () => {
  function atTheEnd(): HTMLElement {
    fakes.stored = saved({ drunk: 100, collected: [1], playSeconds: 7260 });
    fakes.atPlug = true;
    return playing("Continue");
  }

  it("points to the plug and shows the surprise after pulling it", () => {
    const root = atTheEnd();
    expect(text(root)).toContain("Press E to pull the plug");
    expect(root.querySelector<HTMLElement>(".ocean-pointer-plug")!.hidden).toBe(false);
    const scene = fakes.scene!;
    press("e");
    expect(text(root)).toContain("You drank the whole lagoon!");
    expect(text(root)).toContain("sleepy little octopus");
    expect(text(root)).toContain("2 h 1 min");
    expect(text(root)).toContain("1 of 1, worth 5 coins");
    expect(fakes.stored!.finished).toBe(true);
    expect(fakes.audio!.victory).toHaveBeenCalled();
    expect(scene.dispose).toHaveBeenCalled();
    click(root, "Back to menu");
    expect(fakes.audio!.dispose).toHaveBeenCalled();
    click(root, "Continue");
    expect(text(root)).toContain("You drank the whole lagoon!");
  });

  it("notes down for the leaderboard that Gulp was finished", () => {
    atTheEnd();
    press("e");
    expect(JSON.parse(localStorage.getItem("busy.gameResults")!)).toMatchObject({ gulpFinished: true });
  });

  it("starts a fresh lagoon with Play again", () => {
    const root = atTheEnd();
    click(root, "Pull the plug (E)");
    click(root, "Play again");
    advance(0.1);
    expect(root.querySelector('[role="progressbar"]')!.getAttribute("aria-valuenow")).toBe("0");
    click(root, "Pause");
    expect(fakes.stored!.finished).toBe(false);
    expect(fakes.stored!.drunk).toBe(0);
  });
});
