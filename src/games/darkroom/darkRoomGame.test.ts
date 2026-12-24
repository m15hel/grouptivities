// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDarkRoomGame } from "./darkRoomGame";
import { engine } from "./darkEngine";
import { SAVE_KEY } from "./darkSave";
import { ROOM_TEXT } from "./darkText";
import type { ButtonId } from "./darkTypes";

function buttons(root: HTMLElement): HTMLButtonElement[] {
  return [...root.querySelectorAll<HTMLButtonElement>(".room-button")];
}

function buttonLabeled(root: HTMLElement, label: string): HTMLButtonElement | undefined {
  return buttons(root).find((button) => button.querySelector(".room-button-label")?.textContent === label);
}

describe("Squish Room screen", () => {
  beforeEach(() => {
    // jsdom has no canvas; the picture just stays blank in these tests.
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-02T12:00:00Z"));
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
    vi.useRealTimers();
  });

  it("starts with only the gather button", () => {
    const root = createDarkRoomGame();
    document.body.append(root);
    expect(buttons(root).map((button) => button.querySelector(".room-button-label")?.textContent)).toEqual([ROOM_TEXT.buttonLabels.gather]);
    expect(root.querySelector(".room-resource")).toBeNull();
  });

  it("gathering adds sticks and starts a cooldown", () => {
    const root = createDarkRoomGame();
    document.body.append(root);
    const gather = buttonLabeled(root, ROOM_TEXT.buttonLabels.gather);
    gather?.click();
    expect(root.querySelector(".room-resource-value")?.textContent).not.toBe("0");
    expect(buttonLabeled(root, ROOM_TEXT.buttonLabels.gather)?.disabled).toBe(true);
    vi.advanceTimersByTime(10_000);
    expect(buttonLabeled(root, ROOM_TEXT.buttonLabels.gather)?.disabled).toBe(false);
  });

  it("shows the next button once there are enough sticks", () => {
    const root = createDarkRoomGame();
    document.body.append(root);
    for (let press = 0; press < 3; press++) {
      buttonLabeled(root, ROOM_TEXT.buttonLabels.gather)?.click();
      vi.advanceTimersByTime(10_000);
    }
    expect(buttonLabeled(root, ROOM_TEXT.buttonLabels.light)).toBeDefined();
  });

  it("saves progress and restores it on a fresh screen", () => {
    const first = createDarkRoomGame();
    document.body.append(first);
    buttonLabeled(first, ROOM_TEXT.buttonLabels.gather)?.click();
    vi.advanceTimersByTime(10_000);
    expect(localStorage.getItem(SAVE_KEY)).not.toBeNull();
    const sticks = first.querySelector(".room-resource-value")?.textContent;
    first.remove();

    const second = createDarkRoomGame();
    document.body.append(second);
    expect(second.querySelector(".room-resource-value")?.textContent).toBe(sticks);
  });

  it("stops its timer when removed from the page", () => {
    const root = createDarkRoomGame();
    document.body.append(root);
    root.remove();
    vi.advanceTimersByTime(2000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("has a sound button that mutes the room and remembers it", () => {
    const root = createDarkRoomGame();
    document.body.append(root);
    const toggle = root.querySelector<HTMLButtonElement>(".room-tools .room-tool")!;
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    toggle.click();
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    expect(createDarkRoomGame().querySelector(".room-tool")!.getAttribute("aria-pressed")).toBe("false");
  });

  it("keeps start over in a menu that opens on purpose, and nothing at the bottom", () => {
    const root = createDarkRoomGame();
    document.body.append(root);
    const menu = root.querySelector<HTMLElement>(".room-menu")!;
    const menuButton = root.querySelector<HTMLButtonElement>('.room-tool[aria-haspopup="true"]')!;
    expect(menu.hidden).toBe(true);
    menuButton.click();
    expect(menu.hidden).toBe(false);
    expect(menu.textContent).toBe("start over");
    document.body.click();
    expect(menu.hidden).toBe(true);
    expect(root.querySelector(".room-left")!.lastElementChild!.className).toBe("room-log");
    expect(root.querySelector(".room-stage")!.contains(root.querySelector(".room-tools"))).toBe(false);
  });

  it("names the build button after the current cabin step and shows what it costs", () => {
    const start = engine.createInitialState(Date.now());
    for (let built = 0; built < ROOM_TEXT.buildLabels.length; built += 1) {
      const state = { ...start, built, seenButtons: ["gather", "build"] as ButtonId[], resources: { ...start.resources, sticks: 99, planks: 99 } };
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
      const root = createDarkRoomGame();
      document.body.append(root);
      const build = buttonLabeled(root, ROOM_TEXT.buildLabels[built]);
      expect(build, `step ${built}`).toBeDefined();
      expect(build?.querySelector(".room-cost-chip")?.getAttribute("aria-label")).toMatch(/^\d+ /);
      root.remove();
    }
  });

  it("hides the cost line on buttons that cost nothing", () => {
    const root = createDarkRoomGame();
    document.body.append(root);
    expect(root.querySelector<HTMLElement>(".room-button-cost")?.hidden).toBe(true);
  });

  it("sorts the buttons into labeled groups that only show once they have a button", () => {
    const root = createDarkRoomGame();
    document.body.append(root);
    const groups = [...root.querySelectorAll<HTMLElement>(".room-group")];
    expect(groups.map((group) => group.querySelector(".room-group-title")!.textContent)).toEqual(["Camp", "Friends", "Build"]);
    expect(groups.map((group) => group.hidden)).toEqual([false, true, true]);
    expect(groups[0].querySelectorAll(".room-button")).toHaveLength(1);
  });
});
