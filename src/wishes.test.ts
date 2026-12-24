import { describe, expect, it } from "vitest";
import { MAX_WISH_TITLE_LENGTH, sortWishes, validateWishDraft, votesLabel, type Wish } from "./wishes";

const wish = (title: string, votes: string[], daysAgo = 0): Wish => ({
  id: title,
  title,
  notes: "",
  location: "",
  cost: "",
  createdBy: "a",
  createdByName: "Ann",
  votes: Object.fromEntries(votes.map((uid) => [uid, uid])),
  createdAt: new Date(2026, 9, 20 - daysAgo),
});

describe("checking a new wish", () => {
  it("trims the words and keeps the optional ones empty", () => {
    expect(validateWishDraft({ title: "  Go ice skating ", notes: "", location: " Illinois Ice Arena", cost: " $8 " })).toEqual({
      title: "Go ice skating",
      notes: "",
      location: "Illinois Ice Arena",
      cost: "$8",
    });
  });

  it("needs a name for the wish", () => {
    expect(validateWishDraft({ title: "   ", notes: "", location: "", cost: "" })).toEqual({ error: "Say what you'd like to do." });
  });

  it("rejects words that are too long, naming which one", () => {
    const long = (n: number) => "x".repeat(n);
    expect(validateWishDraft({ title: long(MAX_WISH_TITLE_LENGTH + 1), notes: "", location: "", cost: "" })).toHaveProperty("error");
    expect(validateWishDraft({ title: "ok", notes: long(301), location: "", cost: "" })).toEqual({ error: "Keep the notes under 300 characters." });
    expect(validateWishDraft({ title: "ok", notes: "", location: long(101), cost: "" })).toEqual({ error: "Keep the place under 100 characters." });
    expect(validateWishDraft({ title: "ok", notes: "", location: "", cost: long(41) })).toEqual({ error: "Keep the cost under 40 characters." });
  });
});

describe("ordering the wishlist", () => {
  it("puts the most wanted first, then the newest", () => {
    const sorted = sortWishes([wish("old", ["a"], 5), wish("popular", ["a", "b", "c"], 9), wish("new", ["a"], 1), wish("none", [], 0)]);
    expect(sorted.map((entry) => entry.title)).toEqual(["popular", "new", "old", "none"]);
  });

  it("doesn't change the list it was given", () => {
    const wishes = [wish("a", []), wish("b", ["x"])];
    sortWishes(wishes);
    expect(wishes.map((entry) => entry.title)).toEqual(["a", "b"]);
  });
});

describe("saying how many are in", () => {
  it("says it in words", () => {
    expect(votesLabel(0)).toBe("Nobody's in yet");
    expect(votesLabel(1)).toBe("1 person is in");
    expect(votesLabel(4)).toBe("4 people are in");
  });
});
