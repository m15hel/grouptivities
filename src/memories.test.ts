import { describe, expect, it } from "vitest";
import { MAX_CAPTION_LENGTH, eventTagLabel, heartsLabel, sortMemories, validateMemoryDraft, type Memory } from "./memories";
import { MAX_PHOTO_CHARS, fitWithin, photoFits, shrinkPhoto } from "./memoryPhoto";

const JPEG = "data:image/jpeg;base64,/9j/4AAQ";

const memory = (id: string, daysAgo: number): Memory => ({
  id,
  photo: "",
  caption: id,
  eventId: "",
  eventTitle: "",
  eventStart: null,
  createdBy: "a",
  createdByName: "Ann",
  createdAt: new Date(2026, 9, 20 - daysAgo),
  hearts: {},
});

describe("checking a new memory", () => {
  it("accepts a photo alone, a caption alone, or both, and trims the caption", () => {
    expect(validateMemoryDraft({ photo: JPEG, caption: "", event: null })).toEqual({ photo: JPEG, caption: "", event: null });
    expect(validateMemoryDraft({ photo: "", caption: "  Best night  ", event: null })).toEqual({ photo: "", caption: "Best night", event: null });
  });

  it("needs a photo or a caption", () => {
    expect(validateMemoryDraft({ photo: "", caption: "   ", event: null })).toEqual({ error: "Add a photo or write a caption." });
  });

  it("rejects a caption that's too long, a photo that's too big, and a file that isn't a photo", () => {
    expect(validateMemoryDraft({ photo: "", caption: "x".repeat(MAX_CAPTION_LENGTH + 1), event: null })).toHaveProperty("error");
    expect(validateMemoryDraft({ photo: JPEG + "x".repeat(MAX_PHOTO_CHARS), caption: "", event: null })).toEqual({ error: "That photo is too big. Try a different one." });
    expect(validateMemoryDraft({ photo: "data:text/html;base64,PGI+", caption: "", event: null })).toEqual({ error: "That photo can't be used. Try a different one." });
  });

  it("keeps the event it's about", () => {
    const event = { id: "e1", title: "Pizza night", start: new Date(2026, 9, 9) };
    expect((validateMemoryDraft({ photo: JPEG, caption: "", event }) as { event: unknown }).event).toEqual(event);
  });
});

describe("showing memories", () => {
  it("puts the newest first", () => {
    expect(sortMemories([memory("old", 9), memory("new", 1), memory("mid", 4)]).map((m) => m.id)).toEqual(["new", "mid", "old"]);
  });

  it("says how many hearts", () => {
    expect([0, 1, 3].map(heartsLabel)).toEqual(["No hearts yet", "1 heart", "3 hearts"]);
  });

  it("names the event and its date, or just the event if the date is unknown", () => {
    expect(eventTagLabel("Pizza night", new Date(2026, 9, 9))).toContain("Pizza night · ");
    expect(eventTagLabel("Pizza night", null)).toBe("Pizza night");
  });
});

describe("shrinking a photo", () => {
  it("scales the longest side down, keeping the shape, and never enlarges", () => {
    expect(fitWithin(4000, 3000, 1000)).toEqual({ width: 1000, height: 750 });
    expect(fitWithin(3000, 4000, 1000)).toEqual({ width: 750, height: 1000 });
    expect(fitWithin(400, 300, 1000)).toEqual({ width: 400, height: 300 });
  });

  it("tries smaller sizes and lower quality until the picture fits", () => {
    const tries: [number, number, number][] = [];
    const result = shrinkPhoto({ width: 4000, height: 3000 }, (width, height, quality) => {
      tries.push([width, height, quality]);
      return "x".repeat(width * quality > 500 ? MAX_PHOTO_CHARS + 1 : 10);
    });
    expect(result).toBe("x".repeat(10));
    expect(tries.length).toBeGreaterThan(1);
    expect(tries[0]).toEqual([960, 720, 0.8]);
  });

  it("gives up with null if even the smallest is too big", () => {
    expect(shrinkPhoto({ width: 100, height: 100 }, () => "x".repeat(MAX_PHOTO_CHARS + 1))).toBeNull();
  });

  it("knows whether a photo fits", () => {
    expect(photoFits("x".repeat(MAX_PHOTO_CHARS))).toBe(true);
    expect(photoFits("x".repeat(MAX_PHOTO_CHARS + 1))).toBe(false);
  });
});
