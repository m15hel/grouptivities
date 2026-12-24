import { describe, expect, it } from "vitest";
import { answer, listNames, type ScheduleContext } from "./assistantBrain";

// Thursday, October 8, 2026 at 10 AM.
const now = new Date(2026, 9, 8, 10, 0);
const event = (person: string, day: number, start: number, end: number, title: string) => ({
  person,
  title,
  start: new Date(2026, 9, day, start),
  end: new Date(2026, 9, day, end),
});
const context: ScheduleContext = {
  meId: "m",
  people: [
    { id: "m", name: "Michelle" },
    { id: "s", name: "Sam" },
  ],
  blocks: [
    event("s", 8, 18, 19, "Gym"),
    event("m", 9, 10, 11, "CS lecture"),
    event("s", 9, 13, 15, "Lab"),
  ],
  now,
};

describe("schedule questions", () => {
  it("says who's busy tonight and with what", () => {
    expect(answer("who's busy tonight?", context)).toBe("Busy tonight: Sam: Gym (6 PM – 7 PM). Michelle has nothing.");
  });

  it("finds my next event", () => {
    expect(answer("what's my next event?", context)).toBe("Your next event is CS lecture, tomorrow 10 AM – 11 AM.");
  });

  it("checks whether I'm free at a time", () => {
    expect(answer("am I free tomorrow at 10:30?", context)).toBe("You're busy tomorrow at 10:30 AM: CS lecture (10 AM – 11 AM).");
    expect(answer("am I free tomorrow at 4pm?", context)).toBe("You're free tomorrow at 4 PM!");
  });

  it("checks whether everyone's free at a time", () => {
    expect(answer("is everyone free friday at 2pm?", context)).toBe("Not everyone: Sam is busy tomorrow at 2 PM.");
  });

  it("finds when everyone's free on a day, skipping everyone's events", () => {
    expect(answer("when is everyone free tomorrow?", context)).toBe(
      "Everyone's free tomorrow 9 AM – 10 AM, 11 AM – 1 PM, and 3 PM – 11 PM.",
    );
  });

  it("lists what I have on a day", () => {
    expect(answer("what do I have friday?", context)).toBe("You have 1 thing tomorrow: CS lecture (10 AM – 11 AM).");
  });
});

describe("small talk", () => {
  it("says hello and explains what it can do", () => {
    expect(answer("hey there", context)).toMatch(/^Hi! I can answer questions/);
  });

  it("says you're welcome", () => {
    expect(answer("thanks!", context)).toBe("You're welcome! 😊");
  });
});

describe("messages it leaves for others", () => {
  it("leaves requests to add events to the event reader", () => {
    expect(answer("add gym tomorrow at 5pm", context)).toBeNull();
  });

  it("doesn't pretend to understand unrelated questions", () => {
    expect(answer("what's the weather like?", context)).toBeNull();
  });
});

describe("listNames", () => {
  it("joins names naturally", () => {
    expect(listNames(["Sam"])).toBe("Sam");
    expect(listNames(["Sam", "Priya"])).toBe("Sam and Priya");
    expect(listNames(["Sam", "Priya", "Alex"])).toBe("Sam, Priya, and Alex");
  });
});
