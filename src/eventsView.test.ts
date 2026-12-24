// @vitest-environment jsdom
import type { Auth, User } from "firebase/auth";
import type { Firestore } from "firebase/firestore";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GroupEvent } from "./events";
import { createEventsView } from "./eventsView";

const shared = vi.hoisted(() => ({ events: [] as unknown[] }));

vi.mock("./events", async (original) => ({
  ...(await original<typeof import("./events")>()),
  watchEvents: (_db: unknown, _group: string, onChange: (events: unknown[]) => void) => {
    onChange(shared.events);
    return () => {};
  },
}));
vi.mock("./eventComments", async (original) => ({
  ...(await original<typeof import("./eventComments")>()),
  watchComments: (_db: unknown, _group: string, _event: string, onChange: (comments: unknown[]) => void) => {
    onChange([]);
    return () => {};
  },
}));

const event = (over: Partial<GroupEvent> = {}): GroupEvent => ({
  id: "e1",
  title: "Pizza night",
  location: "Grainger Library",
  notes: "",
  start: new Date(Date.now() + 86_400_000),
  end: new Date(Date.now() + 90_000_000),
  createdBy: "ann",
  createdByName: "Ann",
  attendees: {},
  editedAt: null,
  ...over,
});

function card(viewer: string, over: Partial<GroupEvent> = {}): HTMLElement {
  shared.events = [event(over)];
  const view = createEventsView({} as Firestore, {} as Auth, "g1", () => "Friends");
  document.body.replaceChildren(view.element);
  view.update({ uid: viewer } as User, true, "Me");
  return view.element.querySelector<HTMLElement>(".event-card")!;
}

const texts = (nodes: Iterable<Element>) => [...nodes].map((node) => node.textContent);

beforeEach(() => document.body.replaceChildren());

describe("a tidy event card", () => {
  it("keeps Edit event and Delete event in a ⋯ menu for the person who made it", () => {
    const menu = card("ann").querySelector(".event-options")!;
    expect(menu.querySelector("summary")!.textContent).toBe("⋯");
    expect(texts(menu.querySelectorAll("button"))).toEqual(["Edit event", "Delete event"]);
  });

  it("shows no ⋯ menu to anyone else", () => {
    expect(card("ben").querySelector(".event-options")).toBeNull();
  });

  it("puts the map choices behind one Map button", () => {
    const made = card("ben");
    const menu = made.querySelector(".event-map-menu")!;
    expect(menu.querySelector("summary")!.textContent).toBe("🗺️ Map ▾");
    expect(texts(menu.querySelectorAll(".more-menu-list > *"))).toEqual(["Show map", "Directions", "Open in Google Maps"]);
    expect(made.querySelector(".event-map-links")).toBeNull();
  });

  it("still shows and hides the map", () => {
    const made = card("ben");
    const toggle = () => [...document.querySelectorAll<HTMLButtonElement>(".event-map-menu button")][0];
    expect(made.querySelector("iframe")).toBeNull();
    toggle().click();
    expect(document.querySelector(".event-card iframe")).toBeTruthy();
    expect(toggle().textContent).toBe("Hide map");
  });

  it("has no Map button without a location", () => {
    expect(card("ben", { location: "" }).querySelector(".event-map-menu")).toBeNull();
  });

  it("has one bottom row with the going button first and Comments beside it", () => {
    const footer = card("ben").querySelector(".event-footer")!;
    const buttons = footer.querySelectorAll(":scope > .event-rsvp > button, :scope > .comments > .comments-toggle");
    expect(texts(buttons)).toEqual(["I'm going", "💬 Comments (0)"]);
  });

  it("keeps Click to cancel as a hint beside Going only when you're going", () => {
    expect(card("ben").querySelector(".event-hint")).toBeNull();
    const going = card("ben", { attendees: { ben: "Ben" } }).querySelector(".event-rsvp")!;
    expect(going.querySelector("button")!.textContent).toBe("✓ Going");
    expect(going.querySelector(".event-hint")!.textContent).toBe("Click to cancel");
  });
});
