import { describe, expect, it } from "vitest";
import { stretchLengthLabel, stretchTimeLabel } from "./bestTimes";

describe("best time labels", () => {
  it("shows an afternoon stretch's hours and length", () => {
    const stretch = { start: new Date(2026, 9, 8, 13), end: new Date(2026, 9, 8, 17) };
    expect(stretchTimeLabel(stretch)).toBe("1 PM – 5 PM");
    expect(stretchLengthLabel(stretch)).toBe("4 hrs");
  });

  it("labels a stretch ending at 11 PM correctly", () => {
    const stretch = { start: new Date(2026, 9, 8, 20), end: new Date(2026, 9, 8, 23) };
    expect(stretchTimeLabel(stretch)).toBe("8 PM – 11 PM");
  });
});
