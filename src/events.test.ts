import { describe, expect, it } from "vitest";
import {
  attendanceLabel,
  eventMatchesSearch,
  eventTimeLabel,
  mapsDirectionsUrl,
  mapsEmbedUrl,
  mapsSearchUrl,
  validateEventDraft,
  type EventDraft,
} from "./events";

const now = new Date(2026, 9, 8, 12, 0);
const draft: EventDraft = {
  title: "  Study session ",
  location: "Grainger Library",
  notes: "",
  date: "2026-10-09",
  startTime: "18:00",
  endTime: "20:30",
};

describe("validateEventDraft", () => {
  it("turns the date and times into start and end moments", () => {
    expect(validateEventDraft(draft, now)).toEqual({
      title: "Study session",
      location: "Grainger Library",
      notes: "",
      start: new Date(2026, 9, 9, 18, 0),
      end: new Date(2026, 9, 9, 20, 30),
    });
  });

  it("lets an event end on a later day", () => {
    expect(validateEventDraft({ ...draft, endDate: "2026-10-11", endTime: "14:00" }, now)).toMatchObject({
      start: new Date(2026, 9, 9, 18, 0),
      end: new Date(2026, 9, 11, 14, 0),
    });
  });

  it("treats a blank end date as the day it starts", () => {
    expect(validateEventDraft({ ...draft, endDate: "" }, now)).toMatchObject({ end: new Date(2026, 9, 9, 20, 30) });
  });

  it("refuses an end date before the start date", () => {
    expect(validateEventDraft({ ...draft, endDate: "2026-10-08" }, now)).toEqual({ error: "The event has to end after it starts." });
  });

  it("refuses an event that runs longer than a month", () => {
    expect(validateEventDraft({ ...draft, endDate: "2026-12-25" }, now)).toEqual({ error: "Keep the event under 30 days." });
  });

  it("needs a name", () => {
    expect(validateEventDraft({ ...draft, title: "  " }, now)).toEqual({ error: "Give the event a name." });
  });

  it("refuses an event that ends before it starts", () => {
    expect(validateEventDraft({ ...draft, startTime: "20:00", endTime: "18:00" }, now)).toEqual({
      error: "The event has to end after it starts.",
    });
  });

  it("refuses an event that's already over", () => {
    expect(validateEventDraft({ ...draft, date: "2026-10-07" }, now)).toEqual({ error: "That time has already passed." });
  });

  it("needs a date", () => {
    expect(validateEventDraft({ ...draft, date: "" }, now)).toEqual({ error: "Pick a date." });
  });
});

describe("event labels", () => {
  it("shows the day and time range", () => {
    expect(eventTimeLabel({ start: new Date(2026, 9, 9, 18, 0), end: new Date(2026, 9, 9, 20, 30) })).toMatch(
      /Oct 9 · 6 PM – 8:30 PM$/,
    );
  });

  it("shows both days when an event runs past the day it starts", () => {
    expect(eventTimeLabel({ start: new Date(2026, 10, 6, 18, 0), end: new Date(2026, 10, 8, 14, 0) })).toMatch(
      /Nov 6, 6 PM – .*Nov 8, 2 PM$/,
    );
  });

  it("counts who's going", () => {
    expect(attendanceLabel(0)).toBe("Nobody's going yet");
    expect(attendanceLabel(3)).toBe("3 going");
  });
});

describe("eventMatchesSearch", () => {
  const boba = {
    id: "1",
    title: "Boba run",
    location: "Green St",
    notes: "",
    start: new Date(2026, 9, 10, 14, 0), // a Saturday
    end: new Date(2026, 9, 10, 15, 0),
    createdBy: "s",
    createdByName: "Sam",
    attendees: { m: "Michelle" },
    editedAt: null,
  };

  it("finds an event by name, place, or person, ignoring capitals", () => {
    expect(eventMatchesSearch(boba, "BOBA")).toBe(true);
    expect(eventMatchesSearch(boba, "green")).toBe(true);
    expect(eventMatchesSearch(boba, "michelle")).toBe(true);
  });

  it("finds an event by its day or date", () => {
    expect(eventMatchesSearch(boba, "saturday")).toBe(true);
    expect(eventMatchesSearch(boba, "oct 10")).toBe(true);
    expect(eventMatchesSearch(boba, "10/10")).toBe(true);
  });

  it("needs every word to match", () => {
    expect(eventMatchesSearch(boba, "boba sat")).toBe(true);
    expect(eventMatchesSearch(boba, "boba friday")).toBe(false);
  });

  it("shows everything for an empty search", () => {
    expect(eventMatchesSearch(boba, "   ")).toBe(true);
  });
});

describe("Google Maps links", () => {
  it("builds safe search, directions, and map links for a place", () => {
    const place = "Grainger Library, Urbana & Champaign";
    const encoded = "Grainger%20Library%2C%20Urbana%20%26%20Champaign";
    expect(mapsSearchUrl(place)).toBe(`https://www.google.com/maps/search/?api=1&query=${encoded}`);
    expect(mapsDirectionsUrl(place)).toBe(`https://www.google.com/maps/dir/?api=1&destination=${encoded}`);
    expect(mapsEmbedUrl(place)).toBe(`https://www.google.com/maps?q=${encoded}&output=embed`);
  });
});
