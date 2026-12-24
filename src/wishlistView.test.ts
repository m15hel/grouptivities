// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { renderWishCard, type WishCardActions } from "./wishlistView";
import type { Wish } from "./wishes";

const wish = (over: Partial<Wish> = {}): Wish => ({
  id: "w1",
  title: "Go ice skating",
  notes: "Bring warm socks",
  location: "Illinois Ice Arena",
  cost: "$8 each",
  createdBy: "ann",
  createdByName: "Ann",
  votes: { ann: "Ann", ben: "Ben" },
  createdAt: new Date(2026, 9, 20),
  ...over,
});

const actions = (over: Partial<WishCardActions> = {}): WishCardActions => ({ busyWishId: null, isMapOpen: () => false, toggleMap: vi.fn(), vote: vi.fn(), schedule: vi.fn(), remove: vi.fn(), ...over });
const button = (card: HTMLElement, text: string) => [...card.querySelectorAll("button")].find((b) => b.textContent === text);

describe("a wish on the wishlist", () => {
  it("shows what it is, who suggested it, the place, the cost, the notes, and who's in", () => {
    const text = renderWishCard(wish(), "cy", actions()).textContent;
    expect(text).toContain("Go ice skating");
    expect(text).toContain("Suggested by Ann");
    expect(text).toContain("Illinois Ice Arena");
    expect(text).toContain("$8 each");
    expect(text).toContain("Bring warm socks");
    expect(text).toContain("2 people are in");
    expect(text).toContain("Ann, Ben");
  });

  it("leaves out the place, cost, and notes when there aren't any", () => {
    const card = renderWishCard(wish({ location: "", cost: "", notes: "", votes: {} }), "cy", actions());
    expect(card.querySelector(".wish-chips")).toBeNull();
    expect(card.querySelector(".wish-notes")).toBeNull();
    expect(card.textContent).toContain("Nobody's in yet");
  });

  it("lets you say you're in, and take it back", () => {
    const act = actions();
    renderWishCard(wish(), "cy", act).querySelector<HTMLButtonElement>(".wish-vote")!.click();
    expect(act.vote).toHaveBeenCalledWith(expect.objectContaining({ id: "w1" }), true);
    const already = renderWishCard(wish(), "ben", act);
    expect(button(already, "You're in")!.getAttribute("aria-pressed")).toBe("true");
    already.querySelector<HTMLButtonElement>(".wish-vote")!.click();
    expect(act.vote).toHaveBeenLastCalledWith(expect.objectContaining({ id: "w1" }), false);
  });

  it("shows the map links under the place, like Events, and the map itself once it's opened", () => {
    const closed = renderWishCard(wish(), "cy", actions());
    expect(closed.querySelector(".event-map-links")!.textContent).toContain("Open in Google Maps");
    expect(closed.querySelector(".event-map-links")!.textContent).toContain("Directions");
    expect(button(closed, "Show map")).toBeTruthy();
    expect(closed.querySelector("iframe")).toBeNull();
    const open = renderWishCard(wish(), "cy", actions({ isMapOpen: () => true }));
    expect(button(open, "Hide map")).toBeTruthy();
    expect(open.querySelector("iframe.event-map")!.getAttribute("src")).toContain("Illinois%20Ice%20Arena");
  });

  it("hides and shows the map from the link", () => {
    const act = actions();
    button(renderWishCard(wish(), "cy", act), "Show map")!.click();
    expect(act.toggleMap).toHaveBeenCalledWith(expect.objectContaining({ id: "w1" }));
  });

  it("has no map links for a wish without a place", () => {
    const card = renderWishCard(wish({ location: "" }), "cy", actions());
    expect(card.querySelector(".event-map-links")).toBeNull();
    expect(card.querySelector("iframe")).toBeNull();
  });

  it("has a Schedule it button for anyone", () => {
    const act = actions();
    button(renderWishCard(wish(), "cy", act), "Schedule it")!.click();
    expect(act.schedule).toHaveBeenCalledWith(expect.objectContaining({ id: "w1" }));
  });

  it("only offers Remove to the person who suggested it", () => {
    expect(button(renderWishCard(wish(), "ann", actions()), "Remove")).toBeTruthy();
    expect(button(renderWishCard(wish(), "ben", actions()), "Remove")).toBeUndefined();
  });

  it("can't be voted on while its vote is being saved", () => {
    expect(renderWishCard(wish(), "cy", actions({ busyWishId: "w1" })).querySelector<HTMLButtonElement>(".wish-vote")!.disabled).toBe(true);
    expect(renderWishCard(wish(), "cy", actions({ busyWishId: "other" })).querySelector<HTMLButtonElement>(".wish-vote")!.disabled).toBe(false);
  });
});
