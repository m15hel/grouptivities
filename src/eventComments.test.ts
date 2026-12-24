import { describe, expect, it } from "vitest";
import { MAX_COMMENT_LENGTH, QUICK_REACTIONS, readReactions, summarizeReactions, validateComment } from "./eventComments";

describe("checking a comment before posting it", () => {
  it("trims it", () => {
    expect(validateComment("  can we start at 7?  ")).toEqual({ text: "can we start at 7?" });
  });

  it("refuses an empty one, or one that is too long", () => {
    expect(validateComment("   ")).toHaveProperty("error");
    expect(validateComment("a".repeat(MAX_COMMENT_LENGTH + 1))).toHaveProperty("error");
    expect(validateComment("a".repeat(MAX_COMMENT_LENGTH))).toHaveProperty("text");
  });
});

describe("the quick reactions", () => {
  it("are a small fixed set", () => {
    expect(QUICK_REACTIONS).toEqual(["👍", "❤️", "😂", "😮", "🎉"]);
  });
});

describe("adding up reactions", () => {
  const reactions = { ann: ["👍", "🎉"], ben: ["👍"] };

  it("counts each emoji, in the order first seen, and marks the viewer's own", () => {
    expect(summarizeReactions(reactions, "ben")).toEqual([
      { emoji: "👍", count: 2, mine: true },
      { emoji: "🎉", count: 1, mine: false },
    ]);
  });

  it("is empty when nobody has reacted", () => {
    expect(summarizeReactions({}, "ann")).toEqual([]);
  });
});

describe("reading saved reactions", () => {
  it("keeps emoji and drops anything else someone might have saved", () => {
    const saved = { ann: ["👍", "👍", "👨‍👩‍👧", "🇺🇸", "not an emoji at all, a long sentence", "hi", 4], ben: "👍" };
    expect(readReactions(saved)).toEqual({ ann: ["👍", "👨‍👩‍👧", "🇺🇸"] });
  });

  it("copes with nothing saved", () => {
    expect(readReactions(undefined)).toEqual({});
  });
});
