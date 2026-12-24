import { describe, expect, it } from "vitest";
import type { BusyBlock } from "./busyTimes";
import { clockLabel, layoutDayBlocks } from "./combinedCalendar";

const thursday = new Date(2026, 9, 8);
const event = (person: string, startHour: number, endHour: number): BusyBlock => ({
  person,
  start: new Date(2026, 9, 8, startHour),
  end: new Date(2026, 9, 8, endHour),
});

describe("layoutDayBlocks", () => {
  it("gives a lone event the full column width", () => {
    const [placed] = layoutDayBlocks([event("alex", 9, 11)], thursday);
    expect(placed).toMatchObject({ startHour: 9, endHour: 11, lane: 0, laneCount: 1 });
  });

  it("puts overlapping events side by side", () => {
    const placed = layoutDayBlocks([event("alex", 9, 11), event("sam", 10, 12)], thursday);
    expect(placed.map((item) => [item.lane, item.laneCount])).toEqual([
      [0, 2],
      [1, 2],
    ]);
  });

  it("keeps later events full width after an overlap ends", () => {
    const placed = layoutDayBlocks([event("alex", 9, 11), event("sam", 10, 12), event("priya", 14, 15)], thursday);
    expect(placed[2]).toMatchObject({ lane: 0, laneCount: 1 });
  });

  it("cuts an overnight event off at midnight", () => {
    const overnight: BusyBlock = { person: "alex", start: new Date(2026, 9, 8, 22), end: new Date(2026, 9, 9, 2) };
    expect(layoutDayBlocks([overnight], thursday)[0]).toMatchObject({ startHour: 22, endHour: 24 });
    expect(layoutDayBlocks([overnight], new Date(2026, 9, 9))[0]).toMatchObject({ startHour: 0, endHour: 2 });
  });

  it("leaves out events on other days", () => {
    expect(layoutDayBlocks([event("alex", 9, 11)], new Date(2026, 9, 9))).toEqual([]);
  });
});

describe("clockLabel", () => {
  it("shows minutes only when there are some", () => {
    expect(clockLabel(new Date(2026, 9, 8, 14))).toBe("2 PM");
    expect(clockLabel(new Date(2026, 9, 8, 9, 30))).toBe("9:30 AM");
  });
});
