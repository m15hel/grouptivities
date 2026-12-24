import { describe, expect, it } from "vitest";
import { allEmojiGroups } from "./emojiList";

describe("the full emoji menu", () => {
  const groups = allEmojiGroups();
  const all = groups.flatMap((group) => group.emojis);

  it("has over a thousand emoji in named groups, with no repeats", () => {
    expect(all.length).toBeGreaterThan(1000);
    expect(new Set(all).size).toBe(all.length);
    for (const group of groups) expect(group.emojis.length, group.name).toBeGreaterThan(0);
  });

  it("includes faces, hearts, food, animals, travel, symbols and flags", () => {
    for (const emoji of ["😀", "🥳", "❤️", "🍕", "🐶", "🚗", "✅", "🇺🇸", "👍", "🎉", "😮", "😂"]) expect(all, emoji).toContain(emoji);
  });

  it("leaves out the bare skin tone swatches", () => {
    expect(all).not.toContain("🏽");
  });
});
