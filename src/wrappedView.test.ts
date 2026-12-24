// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { renderWrapped } from "./wrappedView";
import type { WrappedStats } from "./wrapped";

const stats = (over: Partial<WrappedStats> = {}): WrappedStats => ({
  people: 3,
  freeTogetherHours: 42,
  daysCovered: 30,
  favoriteEvening: { weekday: 4, freeShare: 0.82, bestHour: 19 },
  load: [
    { id: "a", name: "Ann", busyHours: 100, knownHours: 400, busyShare: 0.25 },
    { id: "c", name: "Cy", busyHours: 20, knownHours: 400, busyShare: 0.05 },
  ],
  hangouts: { planned: 3, upcoming: 1, rsvps: 7, topTitle: "Pizza night", topGoing: 4 },
  ...over,
});

const text = (element: HTMLElement) => element.textContent ?? "";

describe("the Wrapped recap", () => {
  it("shows the four recap cards with the group's numbers", () => {
    const view = renderWrapped(stats(), false);
    expect(view.querySelectorAll(".wrapped-card")).toHaveLength(4);
    expect(text(view)).toContain("42");
    expect(text(view)).toContain("all 3 of you were free");
    expect(text(view)).toContain("Thursdays");
    expect(text(view)).toContain("82%");
    expect(text(view)).toContain("7 PM");
    expect(text(view)).toContain("Busiest: Ann");
    expect(text(view)).toContain("Freest: Cy");
    expect(text(view)).toContain("7 RSVPs");
    expect(text(view)).toContain("Pizza night (4 going)");
  });

  it("tells you to add your calendar when nobody has", () => {
    const view = renderWrapped(stats({ people: 0 }), false);
    expect(view.querySelector(".wrapped-card")).toBeNull();
    expect(text(view)).toContain("Add your calendar");
  });

  it("explains that the recap rests on less than a month, and how to fill it in", () => {
    expect(text(renderWrapped(stats({ daysCovered: 6 }), false))).toContain("6 days of everyone's calendars");
    expect(renderWrapped(stats({ daysCovered: 30 }), false).querySelector(".wrapped-note")).toBeNull();
  });

  it("says there isn't enough history yet instead of guessing", () => {
    const view = renderWrapped(stats({ favoriteEvening: null, load: [], daysCovered: 0, freeTogetherHours: 0 }), false);
    expect(text(view)).toContain("Not enough");
    expect(text(view)).toContain("Not enough shared history");
  });

  it("handles a group with no events yet, and events that couldn't be loaded", () => {
    const none = renderWrapped(stats({ hangouts: { planned: 0, upcoming: 0, rsvps: 0, topTitle: null, topGoing: 0 } }), false);
    expect(text(none)).toContain("Plan one in Events");
    expect(text(renderWrapped(stats(), true))).toContain("Couldn't load the group's events");
  });

  it("speaks to one person alone as 'you'", () => {
    const solo = renderWrapped(stats({ people: 1, load: [{ id: "a", name: "Ann", busyHours: 100, knownHours: 400, busyShare: 0.25 }] }), false);
    expect(text(solo)).toContain("hours you were free");
    expect(text(solo)).toContain("You: Ann");
  });
});
