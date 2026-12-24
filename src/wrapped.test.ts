import { describe, expect, it } from "vitest";
import type { BusyBlock } from "./busyTimes";
import { WRAPPED_DAYS, computeWrapped, type WrappedEvent, type WrappedPerson } from "./wrapped";

/** A Wednesday afternoon, so the 30 days before it are easy to reason about. */
const NOW = new Date(2026, 9, 21, 15, 0);

const daysAgo = (days: number, hour = 0) => {
  const date = new Date(NOW);
  date.setHours(hour, 0, 0, 0);
  date.setDate(date.getDate() - days);
  return date;
};

/** A person whose calendar covers the whole month. */
const person = (id: string, name = id): WrappedPerson => ({ id, name, knownFrom: daysAgo(WRAPPED_DAYS) });

const busy = (personId: string, start: Date, hours: number): BusyBlock => ({
  person: personId,
  start,
  end: new Date(start.getTime() + hours * 3_600_000),
});

describe("free time together", () => {
  it("counts every 9 AM–11 PM hour of the past month when nobody has anything on", () => {
    const stats = computeWrapped([person("a"), person("b")], [], [], NOW);
    // 29 full days plus today up to 3 PM (hours 9 to 14).
    expect(stats.freeTogetherHours).toBe(29 * 14 + 6);
  });

  it("doesn't count an hour when anyone is busy, and ignores hours that haven't happened yet", () => {
    const people = [person("a"), person("b")];
    const stats = computeWrapped(people, [busy("a", daysAgo(3, 10), 2), busy("b", daysAgo(3, 11), 2)], [], NOW);
    // Hours 10, 11 and 12 on that day each have someone busy.
    expect(stats.freeTogetherHours).toBe(29 * 14 + 6 - 3);
  });

  it("only counts hours we have everyone's calendar for", () => {
    const newcomer: WrappedPerson = { id: "n", name: "New", knownFrom: daysAgo(2) };
    const stats = computeWrapped([person("a"), newcomer], [], [], NOW);
    expect(stats.freeTogetherHours).toBe(2 * 14 + 6);
    expect(stats.daysCovered).toBe(2);
  });

  it("is zero with nobody in the group", () => {
    expect(computeWrapped([], [], [], NOW).freeTogetherHours).toBe(0);
  });
});

describe("the favorite free evening", () => {
  it("picks the weekday evening when most of the group is free, and the best hour", () => {
    const people = [person("a"), person("b")];
    // Everyone is busy on every Monday and Tuesday evening of the month; other days are free.
    const blocks: BusyBlock[] = [];
    for (let ago = 0; ago < WRAPPED_DAYS; ago++) {
      const day = daysAgo(ago);
      if (day.getDay() === 1 || day.getDay() === 2) for (const p of people) blocks.push(busy(p.id, daysAgo(ago, 17), 6));
    }
    const favorite = computeWrapped(people, blocks, [], NOW).favoriteEvening!;
    expect([1, 2]).not.toContain(favorite.weekday);
    expect(favorite.freeShare).toBe(1);
    expect(favorite.bestHour).toBe(17);
  });

  it("reports a share between none and everyone when only some are free", () => {
    const people = [person("a"), person("b")];
    const blocks: BusyBlock[] = [];
    for (let ago = 0; ago < WRAPPED_DAYS; ago++) blocks.push(busy("a", daysAgo(ago, 17), 6));
    const favorite = computeWrapped(people, blocks, [], NOW).favoriteEvening!;
    expect(favorite.freeShare).toBeCloseTo(0.5, 5);
  });

  it("is null when there's too little history to say", () => {
    const brandNew: WrappedPerson = { id: "n", name: "New", knownFrom: NOW };
    expect(computeWrapped([brandNew], [], [], NOW).favoriteEvening).toBeNull();
  });
});

describe("busiest and freest", () => {
  it("ranks people by how much of their time is booked, busiest first", () => {
    const people = [person("a", "Ann"), person("b", "Ben"), person("c", "Cy")];
    const blocks = [busy("a", daysAgo(5, 9), 8), busy("a", daysAgo(6, 9), 8), busy("b", daysAgo(5, 9), 2)];
    const { load } = computeWrapped(people, blocks, [], NOW);
    expect(load.map((entry) => entry.name)).toEqual(["Ann", "Ben", "Cy"]);
    expect(load[0].busyHours).toBe(16);
    expect(load[2].busyShare).toBe(0);
  });

  it("leaves out someone with too little data to compare fairly", () => {
    const newcomer: WrappedPerson = { id: "n", name: "New", knownFrom: daysAgo(1) };
    expect(computeWrapped([person("a"), newcomer], [], [], NOW).load.map((entry) => entry.id)).toEqual(["a"]);
  });
});

describe("hangouts", () => {
  const event = (title: string, ago: number, going: string[]): WrappedEvent => ({
    title,
    start: daysAgo(ago, 18),
    attendees: Object.fromEntries(going.map((id) => [id, id])),
  });

  it("counts events from the past month, their RSVPs, and the most popular one", () => {
    const stats = computeWrapped(
      [person("a")],
      [],
      [event("Pizza", 4, ["a", "b", "c"]), event("Study", 10, ["a"]), event("Ancient", 40, ["a", "b"])],
      NOW,
    );
    expect(stats.hangouts).toMatchObject({ planned: 2, rsvps: 4, topTitle: "Pizza", topGoing: 3 });
  });

  it("counts events still to come separately", () => {
    const stats = computeWrapped([person("a")], [], [event("Later", -3, ["a"])], NOW);
    expect(stats.hangouts).toMatchObject({ planned: 0, upcoming: 1, topTitle: null });
  });
});
