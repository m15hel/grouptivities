import { describe, expect, it } from "vitest";
import { friendPixels, SPRITE_HEIGHT, SPRITE_WIDTH } from "./darkSprites";
import type { FriendId } from "./darkTypes";

const IDS: FriendId[] = ["glowy", "puppy", "seal", "otter"];
const asText = (id: FriendId, pose: 0 | 1) => friendPixels(id, pose).map((row) => row.map((color) => (color ? "#" : ".")).join("")).join("\n");
const colorsOf = (id: FriendId) => new Set(friendPixels(id, 0).flat().filter(Boolean));

describe("the friends' pixel pictures", () => {
  it("fill a grid of the right size", () => {
    for (const id of IDS) {
      const grid = friendPixels(id, 0);
      expect(grid, id).toHaveLength(SPRITE_HEIGHT);
      for (const row of grid) expect(row, id).toHaveLength(SPRITE_WIDTH);
    }
  });

  it("have a body, not just a head: the lower rows are filled in", () => {
    for (const id of IDS) {
      const grid = friendPixels(id, 0);
      for (const row of [12, 14, 16]) expect(grid[row].some(Boolean), `${id} row ${row}`).toBe(true);
    }
  });

  it("each have their own silhouette", () => {
    const shapes = IDS.map((id) => asText(id, 0));
    expect(new Set(shapes).size).toBe(IDS.length);
  });

  it("have dark eyes and an outline", () => {
    for (const id of IDS) {
      const colors = colorsOf(id);
      expect(colors.has("#2d2a3a"), `${id} eyes`).toBe(true);
      expect(colors.size, id).toBeGreaterThan(4);
    }
  });

  it("take a different step in each walking pose", () => {
    for (const id of IDS) expect(asText(id, 0)).not.toBe(asText(id, 1));
  });
});
