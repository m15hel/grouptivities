// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { BusyBlock } from "./busyTimes";
import { countEventsInDays, nextEvent, nextEventLabel, renderMemberCalendar } from "./membersView";

const at = (person: string, day: number, startHour: number, endHour: number, title?: string): BusyBlock => ({
  person,
  title,
  start: new Date(2026, 9, day, startHour),
  end: new Date(2026, 9, day, endHour),
});
const week = Array.from({ length: 7 }, (_, i) => new Date(2026, 9, 8 + i));
const blocks = [at("sam", 9, 18, 20, "Study group"), at("sam", 20, 9, 10), at("michelle", 10, 14, 15, "Gym")];

describe("member card details", () => {
  it("counts only this person's events in the shown week", () => {
    expect(countEventsInDays(blocks, "sam", week)).toBe(1);
    expect(countEventsInDays(blocks, "michelle", week)).toBe(1);
    expect(countEventsInDays(blocks, "priya", week)).toBe(0);
  });

  it("finds the person's next event", () => {
    const now = new Date(2026, 9, 8, 12);
    expect(nextEvent(blocks, "sam", now)?.title).toBe("Study group");
    expect(nextEventLabel(nextEvent(blocks, "sam", now), now)).toMatch(/^Next: Fri 6 PM · Study group$/);
  });

  it("says when an event is happening right now", () => {
    const now = new Date(2026, 9, 9, 19);
    expect(nextEventLabel(nextEvent(blocks, "sam", now), now)).toBe("Now: Study group (until 8 PM)");
  });

  it("handles someone with nothing coming up", () => {
    expect(nextEventLabel(nextEvent(blocks, "priya", new Date(2026, 9, 8)), new Date(2026, 9, 8))).toBe(
      "Nothing coming up this week",
    );
  });
});

describe("a person's own calendar page", () => {
  it("still shows an event the AI counted as free, marked as free time", () => {
    const member = { id: "sam", name: "Sam", color: "#38bdf8", profile: null };
    const page = renderMemberCalendar(member, [{ ...at("sam", 9, 15, 16, "Break"), free: true }, at("sam", 9, 18, 19, "Study group")], week, () => undefined);
    expect(page.textContent).toContain("Break (free time)");
    expect(page.textContent).toContain("Study group");
  });
});
