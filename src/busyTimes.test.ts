import { describe, expect, it } from "vitest";
import { findEveryoneFreeStretches, freePeopleDuringHour, isBusyDuringHour, upcomingDays, type BusyBlock } from "./busyTimes";

const monday = new Date(2026, 9, 5);

function block(startHour: number, startMinute: number, endHour: number, endMinute: number): BusyBlock {
  return {
    person: "You",
    start: new Date(2026, 9, 5, startHour, startMinute),
    end: new Date(2026, 9, 5, endHour, endMinute),
  };
}

describe("isBusyDuringHour", () => {
  it("marks every hour an event covers as busy", () => {
    const classBlock = [block(18, 0, 20, 0)];
    expect(isBusyDuringHour(classBlock, monday, 18)).toBe(true);
    expect(isBusyDuringHour(classBlock, monday, 19)).toBe(true);
  });

  it("leaves the hours just before and after an event free", () => {
    const classBlock = [block(18, 0, 20, 0)];
    expect(isBusyDuringHour(classBlock, monday, 17)).toBe(false);
    expect(isBusyDuringHour(classBlock, monday, 20)).toBe(false);
  });

  it("counts an hour as busy if an event covers only part of it", () => {
    expect(isBusyDuringHour([block(9, 30, 9, 45)], monday, 9)).toBe(true);
  });

  it("treats an empty calendar as free", () => {
    expect(isBusyDuringHour([], monday, 12)).toBe(false);
  });

  it("doesn't mark the same hour on a different day as busy", () => {
    const tuesday = new Date(2026, 9, 6);
    expect(isBusyDuringHour([block(18, 0, 20, 0)], tuesday, 18)).toBe(false);
  });
});

describe("upcomingDays", () => {
  it("returns consecutive days starting at midnight, across a month boundary", () => {
    const days = upcomingDays(new Date(2026, 9, 30, 15, 45), 3);
    expect(days).toEqual([new Date(2026, 9, 30), new Date(2026, 9, 31), new Date(2026, 10, 1)]);
  });
});

describe("freePeopleDuringHour", () => {
  const alexInClass: BusyBlock = { person: "alex", start: new Date(2026, 9, 5, 18), end: new Date(2026, 9, 5, 20) };
  const samAtGym: BusyBlock = { person: "sam", start: new Date(2026, 9, 5, 19), end: new Date(2026, 9, 5, 21) };
  const people = ["alex", "sam", "priya"];

  it("lists only the people with nothing scheduled that hour", () => {
    expect(freePeopleDuringHour([alexInClass, samAtGym], people, monday, 19)).toEqual(["priya"]);
  });

  it("lists everyone when no one is busy", () => {
    expect(freePeopleDuringHour([alexInClass, samAtGym], people, monday, 12)).toEqual(people);
  });

  it("doesn't let one person's events make someone else busy", () => {
    expect(freePeopleDuringHour([alexInClass], people, monday, 18)).toEqual(["sam", "priya"]);
  });
});

describe("findEveryoneFreeStretches", () => {
  const people = ["alex", "sam"];
  const options = { earliestHour: 9, latestHour: 23, minimumHours: 2, now: new Date(2026, 9, 5, 0, 0) };
  const busy = (person: string, startHour: number, endHour: number): BusyBlock => ({
    person,
    start: new Date(2026, 9, 5, startHour),
    end: new Date(2026, 9, 5, endHour),
  });
  const stretch = (startHour: number, endHour: number) => ({
    start: new Date(2026, 9, 5, startHour),
    end: new Date(2026, 9, 5, endHour),
  });

  it("finds the gaps between anyone's events, within 9 AM to 11 PM", () => {
    const blocks = [busy("alex", 11, 13), busy("sam", 15, 18)];
    expect(findEveryoneFreeStretches(blocks, people, [monday], options)).toEqual([
      stretch(9, 11),
      stretch(13, 15),
      stretch(18, 23),
    ]);
  });

  it("skips stretches shorter than the minimum", () => {
    const blocks = [busy("alex", 9, 12), busy("sam", 13, 23)];
    expect(findEveryoneFreeStretches(blocks, people, [monday], options)).toEqual([]);
  });

  it("doesn't count early-morning free time before 9 AM", () => {
    const blocks = [busy("alex", 10, 23)];
    expect(findEveryoneFreeStretches(blocks, people, [monday], options)).toEqual([]);
  });

  it("skips hours that have already started", () => {
    const afternoon = { ...options, now: new Date(2026, 9, 5, 14, 30) };
    expect(findEveryoneFreeStretches([], people, [monday], afternoon)).toEqual([stretch(15, 23)]);
  });

  it("returns nothing when someone is busy all day", () => {
    expect(findEveryoneFreeStretches([busy("sam", 0, 24)], people, [monday], options)).toEqual([]);
  });
});
