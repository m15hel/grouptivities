import { describe, expect, it } from "vitest";
import { parseEventRequest, parseTimeAnswer, parseWhenAnswer } from "./assistant";

// Thursday, October 8, 2026 at 10 AM.
const now = new Date(2026, 9, 8, 10, 0);

describe("parseEventRequest", () => {
  it("understands a name, a time range, and a place", () => {
    expect(parseEventRequest("study session tomorrow 6-8pm at Grainger", now)).toEqual({
      kind: "event",
      event: {
        title: "Study session",
        location: "Grainger",
        start: new Date(2026, 9, 9, 18, 0),
        end: new Date(2026, 9, 9, 20, 0),
      },
    });
  });

  it("makes a one-hour event when there's no end time", () => {
    const result = parseEventRequest("dentist friday at 3pm", now);
    expect(result).toEqual({
      kind: "event",
      event: { title: "Dentist", location: "", start: new Date(2026, 9, 9, 15, 0), end: new Date(2026, 9, 9, 16, 0) },
    });
  });

  it("drops words like \"add\" and \"please\" from the name", () => {
    const result = parseEventRequest("please add lunch with Sam on Oct 20 at noon", now);
    expect(result).toMatchObject({ kind: "event", event: { title: "Lunch with Sam", start: new Date(2026, 9, 20, 12, 0) } });
  });

  it("asks for a time when only the day is given", () => {
    expect(parseEventRequest("dentist friday", now)).toMatchObject({ kind: "needsTime", title: "Dentist" });
  });

  it("asks when it is when there's no date at all", () => {
    expect(parseEventRequest("gym", now)).toEqual({ kind: "needsDate", title: "Gym", location: "" });
  });

  it("refuses a request with no event name", () => {
    expect(parseEventRequest("tomorrow at 4", now)).toMatchObject({ kind: "error" });
  });

  it("refuses an empty request", () => {
    expect(parseEventRequest("   ", now)).toMatchObject({ kind: "error" });
  });
});

describe("follow-up answers", () => {
  const friday = new Date(2026, 9, 10, 12, 0);

  it("reads a time for a day that's already known", () => {
    expect(parseTimeAnswer("3pm", friday, now)).toEqual({
      start: new Date(2026, 9, 10, 15, 0),
      end: new Date(2026, 9, 10, 16, 0),
      location: "",
    });
    expect(parseTimeAnswer("6-8pm", friday, now)).toMatchObject({ start: new Date(2026, 9, 10, 18, 0), end: new Date(2026, 9, 10, 20, 0) });
  });

  it("says when an answer isn't a time", () => {
    expect(parseTimeAnswer("whenever", friday, now)).toBeNull();
  });

  it("reads a day and time for an event with no date yet", () => {
    expect(parseWhenAnswer("tomorrow at 4pm", now)).toEqual({
      start: new Date(2026, 9, 9, 16, 0),
      end: new Date(2026, 9, 9, 17, 0),
      location: "",
    });
    expect(parseWhenAnswer("saturday", now)).toMatchObject({ day: expect.any(Date) });
  });

  it("picks up a place mentioned in the answer", () => {
    expect(parseWhenAnswer("saturday 9-10am at the ARC", now)).toMatchObject({ location: "The ARC" });
    expect(parseTimeAnswer("3pm at McKinley", friday, now)).toMatchObject({ location: "McKinley" });
  });
});
