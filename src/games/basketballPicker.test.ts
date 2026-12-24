// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";

import { createPicker } from "./basketballPicker";

beforeEach(() => {
  localStorage.clear();
});

const groups = (root: HTMLElement) => [...root.querySelectorAll<HTMLDetailsElement>("details.menu-group")];
const group = (root: HTMLElement, name: string) => groups(root).find((node) => node.querySelector(".menu-group-name")!.textContent === name)!;
const note = (root: HTMLElement, name: string) => group(root, name).querySelector(".menu-group-note")!.textContent;
const cardLabelled = (root: HTMLElement, rowLabel: string, toy: string) =>
  [...root.querySelectorAll<HTMLElement>(`[aria-label="${rowLabel}"] .character-card`)].find((card) => card.lastElementChild!.textContent === toy)!;

describe("the Basketball picker", () => {
  it("shows two closed headings, Players and Court", () => {
    const { element } = createPicker();
    expect(groups(element).map((node) => node.querySelector(".menu-group-name")!.textContent)).toEqual(["Players", "Court"]);
    for (const node of groups(element)) expect(node.open).toBe(false);
  });

  it("keeps who you play as, who defends, and the court inside their headings", () => {
    const { element } = createPicker();
    const players = group(element, "Players");
    expect(players.querySelector('[aria-label="You play as"]')).toBeTruthy();
    expect(players.querySelector('[aria-label="Defending"]')).toBeTruthy();
    expect(group(element, "Court").querySelector(".court-swatch")).toBeTruthy();
  });

  it("says who is playing whom on the Players heading", () => {
    const { element, picks } = createPicker();
    expect(note(element, "Players")).toBe("Otter vs Seal");
    expect(picks).toEqual({ player: "otter", defender: "seal" });
  });

  it("updates the note, remembers the choice, and stays open when a character is picked", () => {
    const { element, picks } = createPicker();
    group(element, "Players").open = true;
    cardLabelled(element, "You play as", "Puppy").click();
    expect(picks.player).toBe("puppy");
    expect(note(element, "Players")).toBe("Puppy vs Seal");
    expect(group(element, "Players").open).toBe(true);
    expect(group(element, "Court").open).toBe(false);
    expect(createPicker().picks.player).toBe("puppy");
  });

  it("swaps the two sides when you pick the character who is defending", () => {
    const { element, picks } = createPicker();
    cardLabelled(element, "You play as", "Seal").click();
    expect(picks).toEqual({ player: "seal", defender: "otter" });
    expect(note(element, "Players")).toBe("Seal vs Otter");
  });

  it("shows the chosen court on the Court heading and keeps that group open after picking", () => {
    const { element } = createPicker();
    expect(note(element, "Court")).toBe("Match app");
    group(element, "Court").open = true;
    element.querySelector<HTMLElement>('.court-swatch[aria-label="Peach"]')!.click();
    expect(note(element, "Court")).toBe("Peach");
    expect(group(element, "Court").open).toBe(true);
  });
});
