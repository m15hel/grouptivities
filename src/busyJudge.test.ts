import { describe, expect, it } from "vitest";
import { freedEventsMessage, splitFreeTimeEvents, type FreeTimeScorer } from "./busyJudge";
import type { BusyBlock } from "./busyTimes";

function block(title: string | undefined): BusyBlock {
  return { person: "me", start: new Date(2026, 10, 3, 15), end: new Date(2026, 10, 3, 16), title };
}

// A stand-in for the AI: it only recognises the word "break".
const fakeScorer: FreeTimeScorer = async (title) => (/break/i.test(title) ? 0.97 : /meeting/i.test(title) ? 0.5 : 0.02);

describe("splitFreeTimeEvents", () => {
  it("keeps studying busy and frees a break", async () => {
    const { busy, freed } = await splitFreeTimeEvents([block("Study for midterm"), block("Break")], fakeScorer);
    expect(busy.map((b) => b.title)).toEqual(["Study for midterm"]);
    expect(freed.map((b) => b.title)).toEqual(["Break"]);
  });

  it("keeps an event busy when the AI is not sure", async () => {
    const { busy, freed } = await splitFreeTimeEvents([block("Weekly meeting")], fakeScorer);
    expect(busy).toHaveLength(1);
    expect(freed).toHaveLength(0);
  });

  it("keeps an event busy when the AI fails on its title", async () => {
    const failing: FreeTimeScorer = async () => {
      throw new Error("model crashed");
    };
    const { busy } = await splitFreeTimeEvents([block("Coffee")], failing);
    expect(busy).toHaveLength(1);
  });

  it("tries a failed title again next time instead of remembering the failure", async () => {
    const failing: FreeTimeScorer = async () => {
      throw new Error("model crashed");
    };
    await splitFreeTimeEvents([block("Tea break")], failing);
    const { freed } = await splitFreeTimeEvents([block("Tea break")], fakeScorer);
    expect(freed).toHaveLength(1);
  });

  it("judges a title only once", async () => {
    let calls = 0;
    const counting: FreeTimeScorer = async () => {
      calls += 1;
      return 0.1;
    };
    await splitFreeTimeEvents([block("Office hours")], counting);
    await splitFreeTimeEvents([block("Office hours")], counting);
    expect(calls).toBe(1);
  });

  it("never judges private or untitled events", async () => {
    const asked: string[] = [];
    const recording: FreeTimeScorer = async (title) => {
      asked.push(title);
      return 1;
    };
    const { busy } = await splitFreeTimeEvents([block("Busy"), block("(No title)"), block(undefined)], recording);
    expect(asked).toEqual([]);
    expect(busy).toHaveLength(3);
  });
});

describe("freedEventsMessage", () => {
  it("is empty when nothing was freed", () => {
    expect(freedEventsMessage([])).toBe("");
  });

  it("lists each freed title once", () => {
    const message = freedEventsMessage([block("Break"), block("Break"), block("Free time")]);
    expect(message).toContain('"Break", "Free time"');
    expect(message.match(/"Break"/g)).toHaveLength(1);
  });
});
