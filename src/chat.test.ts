import { describe, expect, it } from "vitest";
import { MAX_MESSAGE_LENGTH, messageTimeLabel, validateMessage } from "./chat";

describe("validateMessage", () => {
  it("trims a normal message", () => {
    expect(validateMessage("  see you at 6!  ")).toEqual({ text: "see you at 6!" });
  });

  it("refuses an empty message", () => {
    expect(validateMessage("   ")).toEqual({ error: "Type a message first." });
  });

  it("refuses a message that's too long", () => {
    expect(validateMessage("a".repeat(MAX_MESSAGE_LENGTH + 1))).toHaveProperty("error");
  });
});

describe("messageTimeLabel", () => {
  const now = new Date(2026, 9, 8, 18, 0);

  it("shows just the time for today's messages", () => {
    expect(messageTimeLabel(new Date(2026, 9, 8, 14, 30), now)).toBe("2:30 PM");
  });

  it("adds the weekday for older messages", () => {
    expect(messageTimeLabel(new Date(2026, 9, 6, 9, 0), now)).toMatch(/^Tue 9 AM$/);
  });
});
