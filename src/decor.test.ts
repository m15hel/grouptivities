// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { peekingToys } from "./decor";
import { TOYS } from "./toyInfo";

describe("peeking toys", () => {
  it("shows all four toys", () => {
    expect(peekingToys().querySelectorAll(".peeker")).toHaveLength(4);
  });

  it("squishes a toy and shows one of its reactions when clicked", () => {
    const row = peekingToys();
    const puppy = row.querySelector<HTMLElement>('[aria-label="Squish Puppy"]')!;
    puppy.click();
    expect(puppy.classList.contains("squished")).toBe(true);
    expect(TOYS.puppy.reactions).toContain(puppy.querySelector(".peeker-bubble")!.textContent);
  });
});
