// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { createMenuGroup } from "./menuGroup";

const part = (text: string) => Object.assign(document.createElement("p"), { textContent: text });

describe("createMenuGroup", () => {
  it("is a heading that starts closed and opens to show its choices", () => {
    const group = createMenuGroup("Players", [part("who plays")]);
    expect(group.element.tagName.toLowerCase()).toBe("details");
    expect(group.element.open).toBe(false);
    expect(group.element.querySelector("summary .menu-group-name")!.textContent).toBe("Players");
    expect(group.element.textContent).toContain("who plays");
  });

  it("shows a quiet note on the heading, and the note can change", () => {
    const group = createMenuGroup("Players", [], { note: "Otter vs Seal" });
    const note = () => group.element.querySelector("summary .menu-group-note")!.textContent;
    expect(note()).toBe("Otter vs Seal");
    group.setNote("Puppy vs Glowy");
    expect(note()).toBe("Puppy vs Glowy");
  });

  it("has no note area when none is given, until one is set", () => {
    const group = createMenuGroup("Court", []);
    expect(group.element.querySelector(".menu-group-note")).toBeNull();
    group.setNote("Sky");
    expect(group.element.querySelector(".menu-group-note")!.textContent).toBe("Sky");
  });

  it("can be opened and closed from code", () => {
    const group = createMenuGroup("How to play", []);
    group.setOpen(true);
    expect(group.element.open).toBe(true);
    group.setOpen(false);
    expect(group.element.open).toBe(false);
  });
});
