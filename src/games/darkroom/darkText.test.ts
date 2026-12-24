// Checks that every line of Squish Room's story text is present, short, gentle in format and unique.

import { describe, expect, it } from "vitest";
import { ROOM_TEXT } from "./darkText";
import { BUILD_STEPS, LANTERNS_NEEDED } from "./darkTypes";
import type { ButtonId, FriendId, ResourceId } from "./darkTypes";

const BUTTONS: ButtonId[] = ["gather", "light", "feed", "snack", "sparkle", "hug", "saw", "build", "lantern"];
const PRESSED_BUTTONS = BUTTONS.filter((b) => b !== "build" && b !== "lantern") as Exclude<ButtonId, "build" | "lantern">[];
const RESOURCES: ResourceId[] = ["sticks", "warmth", "snacks", "shinies", "hugs", "planks"];
const FRIENDS: FriendId[] = ["glowy", "puppy", "seal", "otter"];

/** Every log line in the game, in one list. */
function allLogLines(): string[] {
  const t = ROOM_TEXT;
  return [
    t.start,
    ...BUTTONS.map((b) => t.notEnough[b]),
    ...PRESSED_BUTTONS.flatMap((b) => t.pressed[b]),
    ...FRIENDS.map((f) => t.arrive[f]),
    ...FRIENDS.map((f) => t.followUp[f]),
    ...FRIENDS.flatMap((f) => t.idle[f]),
    t.fireLit,
    t.fireFell,
    t.fireOut,
    t.away,
    t.ending,
    t.buildingOpens,
    t.lanternsOpen,
    ...t.buildDone,
    ...t.lanternDone,
  ];
}

describe("ROOM_TEXT", () => {
  it("has every key for buttons, resources and friends", () => {
    for (const b of BUTTONS) {
      expect(ROOM_TEXT.buttonLabels[b]).toBeTruthy();
      expect(ROOM_TEXT.notEnough[b]).toBeTruthy();
    }
    for (const b of PRESSED_BUTTONS) expect(ROOM_TEXT.pressed[b].length).toBeGreaterThanOrEqual(5);
    expect(ROOM_TEXT.pressed.saw.length).toBe(6);
    for (const r of RESOURCES) expect(ROOM_TEXT.resourceLabels[r]).toBeTruthy();
    for (const f of FRIENDS) {
      expect(ROOM_TEXT.arrive[f]).toBeTruthy();
      expect(ROOM_TEXT.followUp[f]).toBeTruthy();
      expect(ROOM_TEXT.idle[f].length).toBeGreaterThanOrEqual(8);
    }
  });

  it("has the right number of build and lantern lines", () => {
    expect(ROOM_TEXT.buildLabels.length).toBe(BUILD_STEPS);
    expect(ROOM_TEXT.buildDone.length).toBe(BUILD_STEPS);
    expect(ROOM_TEXT.lanternDone.length).toBe(LANTERNS_NEEDED);
    expect(ROOM_TEXT.buildingOpens).toBeTruthy();
    expect(ROOM_TEXT.lanternsOpen).toBeTruthy();
  });

  it("keeps build labels short, capitalized and without a period", () => {
    for (const label of ROOM_TEXT.buildLabels) {
      expect(label.length, label).toBeGreaterThan(0);
      expect(label.length, label).toBeLessThan(24);
      expect(label.endsWith("."), label).toBe(false);
      expect(label, label).toMatch(/^[A-Z]/);
    }
    const all = [...ROOM_TEXT.buildLabels, ...BUTTONS.map((b) => ROOM_TEXT.buttonLabels[b])];
    expect(new Set(all).size).toBe(all.length);
  });

  it("keeps every log line short, starting with a capital and ending with a period", () => {
    for (const line of allLogLines()) {
      expect(line.length, line).toBeGreaterThan(0);
      expect(line.length, line).toBeLessThan(70);
      expect(line.endsWith("."), line).toBe(true);
      expect(line, line).toMatch(/^[A-Z]/);
    }
  });

  it("has no repeated log line", () => {
    const lines = allLogLines();
    expect(new Set(lines).size).toBe(lines.length);
  });

  it("keeps labels and the ending card within limits", () => {
    const labels = [...BUTTONS.map((b) => ROOM_TEXT.buttonLabels[b]), ...RESOURCES.map((r) => ROOM_TEXT.resourceLabels[r])];
    for (const label of labels) {
      expect(label.length).toBeLessThan(30);
      expect(label).toMatch(/^[A-Z]/);
    }
    expect(new Set(labels).size).toBe(labels.length);
    expect(ROOM_TEXT.endingTitle.length).toBeGreaterThan(0);
    expect(ROOM_TEXT.endingTitle.length).toBeLessThan(40);
    expect(ROOM_TEXT.endingNote.length).toBeGreaterThan(0);
    expect(ROOM_TEXT.endingNote.length).toBeLessThanOrEqual(140);
    expect(ROOM_TEXT.endingNote.endsWith(".")).toBe(true);
  });
});
