import { describe, expect, it } from "vitest";
import { dropIndex } from "./sortable";

describe("dropIndex", () => {
  const middles = [20, 60, 100];

  it("drops above the first item when the pointer is above its middle", () => {
    expect(dropIndex(5, middles)).toBe(0);
  });

  it("drops between items", () => {
    expect(dropIndex(70, middles)).toBe(2);
  });

  it("drops at the end when the pointer is below everything", () => {
    expect(dropIndex(500, middles)).toBe(3);
  });
});
