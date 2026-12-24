// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { renderMemoryCard, type MemoryCardActions } from "./memoriesView";
import type { Memory } from "./memories";

const memory = (over: Partial<Memory> = {}): Memory => ({
  id: "m1",
  photo: "data:image/jpeg;base64,/9j/4AAQ",
  caption: "Best pizza ever",
  eventId: "e1",
  eventTitle: "Pizza night",
  eventStart: new Date(2026, 9, 9),
  createdBy: "ann",
  createdByName: "Ann",
  createdAt: new Date(2026, 9, 10),
  hearts: { ben: "Ben", cy: "Cy" },
  ...over,
});

const actions = (over: Partial<MemoryCardActions> = {}): MemoryCardActions => ({ busyMemoryId: null, heart: vi.fn(), remove: vi.fn(), ...over });

describe("a memory in the scrapbook", () => {
  it("shows the photo, the caption, the event it's about, who added it, and the hearts", () => {
    const card = renderMemoryCard(memory(), "dee", actions());
    expect(card.querySelector("img")!.getAttribute("src")).toContain("data:image/jpeg");
    expect(card.querySelector("img")!.alt).toBe("Best pizza ever");
    expect(card.textContent).toContain("Best pizza ever");
    expect(card.textContent).toContain("Pizza night · ");
    expect(card.textContent).toContain("Added by Ann");
    expect(card.textContent).toContain("2 hearts");
    expect(card.textContent).toContain("Ben, Cy");
  });

  it("works with only a caption, or only a photo, and with no event", () => {
    const words = renderMemoryCard(memory({ photo: "", eventTitle: "", eventId: "", eventStart: null }), "dee", actions());
    expect(words.querySelector("img")).toBeNull();
    expect(words.querySelector(".memory-event")).toBeNull();
    const picture = renderMemoryCard(memory({ caption: "" }), "dee", actions());
    expect(picture.querySelector(".memory-caption")).toBeNull();
    expect(picture.querySelector("img")!.alt).toContain("Ann");
  });

  it("lets you heart it, and take your heart back", () => {
    const act = actions();
    renderMemoryCard(memory(), "dee", act).querySelector<HTMLButtonElement>(".memory-heart")!.click();
    expect(act.heart).toHaveBeenCalledWith(expect.objectContaining({ id: "m1" }), true);
    const loved = renderMemoryCard(memory(), "ben", act);
    const heart = loved.querySelector<HTMLButtonElement>(".memory-heart")!;
    expect(heart.getAttribute("aria-pressed")).toBe("true");
    heart.click();
    expect(act.heart).toHaveBeenLastCalledWith(expect.objectContaining({ id: "m1" }), false);
  });

  it("says there are no hearts yet", () => {
    expect(renderMemoryCard(memory({ hearts: {} }), "dee", actions()).textContent).toContain("No hearts yet");
  });

  it("only offers Delete to the person who added it", () => {
    const find = (id: string) => [...renderMemoryCard(memory(), id, actions()).querySelectorAll("button")].find((b) => b.textContent === "Delete");
    expect(find("ann")).toBeTruthy();
    expect(find("ben")).toBeUndefined();
  });

  it("can't be hearted while the heart is being saved", () => {
    expect(renderMemoryCard(memory(), "dee", actions({ busyMemoryId: "m1" })).querySelector<HTMLButtonElement>(".memory-heart")!.disabled).toBe(true);
  });
});
