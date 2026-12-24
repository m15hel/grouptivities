// The pixel pictures of Squish Room's friends, drawn to match the Squish toys: big round heads, floppy ears on the
// puppy, round ears and a cream face on the otter, a long body and tail on the seal. Each is built from a few
// ovals laid onto a small grid, with an outline added around the whole shape, so the silhouettes stay clean.
// The feet come in two poses so walking looks like steps.

import type { FriendId } from "./darkTypes";

export const SPRITE_WIDTH = 16;
export const SPRITE_HEIGHT = 18;

interface Oval {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  color: string;
}

interface Design {
  outline: string;
  /** Drawn first, behind the body (ears, tails). */
  behind: Oval[];
  body: Oval[];
  /** The feet for each walking pose, drawn in front of the body. */
  feet: [Oval[], Oval[]];
  /** The face, drawn last, without an outline. */
  face: Oval[];
}

const EYE = "#2d2a3a";
const SPARKLE = "#ffffff";
const BLUSH = "#f9a8d4";

/** A pair of eyes with a sparkle in each, centered on `x`, `gap` pixels from the middle. */
function eyes(x: number, y: number, gap: number): Oval[] {
  return [
    { cx: x - gap, cy: y, rx: 1, ry: 1.6, color: EYE },
    { cx: x + gap, cy: y, rx: 1, ry: 1.6, color: EYE },
    { cx: x - gap - 0.5, cy: y - 1, rx: 0.6, ry: 0.6, color: SPARKLE },
    { cx: x + gap - 0.5, cy: y - 1, rx: 0.6, ry: 0.6, color: SPARKLE },
  ];
}

function cheeks(x: number, y: number, gap: number): Oval[] {
  return [
    { cx: x - gap, cy: y, rx: 1.6, ry: 1, color: BLUSH },
    { cx: x + gap, cy: y, rx: 1.6, ry: 1, color: BLUSH },
  ];
}

function feetPair(color: string, spread: [number, number]): [Oval[], Oval[]] {
  const pair = (gap: number): Oval[] => [
    { cx: 8 - gap, cy: 16.8, rx: 2, ry: 1.1, color },
    { cx: 8 + gap, cy: 16.8, rx: 2, ry: 1.1, color },
  ];
  return [pair(spread[0]), pair(spread[1])];
}

export const FRIEND_DESIGNS: Record<FriendId, Design> = {
  glowy: {
    outline: "#79b45a",
    behind: [],
    body: [
      { cx: 8, cy: 13.6, rx: 4.6, ry: 3, color: "#c8f2a6" },
      { cx: 2.7, cy: 12.6, rx: 1.5, ry: 3, color: "#c8f2a6" },
      { cx: 13.3, cy: 12.6, rx: 1.5, ry: 3, color: "#c8f2a6" },
      { cx: 8, cy: 6.5, rx: 6.4, ry: 6.3, color: "#c8f2a6" },
    ],
    feet: feetPair("#c8f2a6", [2.6, 1.2]),
    face: [...eyes(8, 7, 2.7), ...cheeks(8, 9.6, 4.8), { cx: 8, cy: 9.7, rx: 1.3, ry: 0.5, color: EYE }],
  },
  puppy: {
    outline: "#8a6a50",
    behind: [
      { cx: 2, cy: 8.5, rx: 2, ry: 4.6, color: "#c89f7a" },
      { cx: 14, cy: 8.5, rx: 2, ry: 4.6, color: "#c89f7a" },
      { cx: 13.6, cy: 12.5, rx: 1.3, ry: 2.4, color: "#c89f7a" },
    ],
    body: [
      { cx: 8, cy: 13.8, rx: 4.6, ry: 3, color: "#f3dcc0" },
      { cx: 8, cy: 6.8, rx: 6.2, ry: 6.2, color: "#f3dcc0" },
    ],
    feet: feetPair("#faebd7", [2.6, 1.2]),
    face: [
      { cx: 8, cy: 9.3, rx: 3.2, ry: 2.3, color: "#faebd7" },
      { cx: 8, cy: 8.4, rx: 1.3, ry: 0.9, color: EYE },
      ...eyes(8, 6.2, 2.9),
      ...cheeks(8, 9.2, 4.6),
    ],
  },
  seal: {
    outline: "#8795a8",
    behind: [{ cx: 14.6, cy: 13, rx: 1.6, ry: 1.3, color: "#dfe6ef" }],
    body: [
      { cx: 9.4, cy: 12.6, rx: 6, ry: 3.6, color: "#dfe6ef" },
      { cx: 6.2, cy: 6.4, rx: 5.7, ry: 5.7, color: "#dfe6ef" },
    ],
    feet: [
      [{ cx: 6.5, cy: 16.8, rx: 2.4, ry: 1.1, color: "#dfe6ef" }, { cx: 11.5, cy: 16.5, rx: 1.8, ry: 1, color: "#dfe6ef" }],
      [{ cx: 7.5, cy: 16.5, rx: 2.4, ry: 1.1, color: "#dfe6ef" }, { cx: 10.5, cy: 16.8, rx: 1.8, ry: 1, color: "#dfe6ef" }],
    ],
    face: [
      { cx: 8.3, cy: 13.6, rx: 3.4, ry: 2, color: "#f8fafc" },
      { cx: 6.2, cy: 8.3, rx: 2.8, ry: 1.9, color: "#f8fafc" },
      { cx: 6.2, cy: 7.6, rx: 1.2, ry: 0.8, color: EYE },
      ...eyes(6.2, 5.8, 2.5),
      ...cheeks(6.2, 8.4, 4.1),
    ],
  },
  otter: {
    outline: "#7a5238",
    behind: [
      { cx: 3.2, cy: 2.2, rx: 1.9, ry: 1.9, color: "#b98a6a" },
      { cx: 12.8, cy: 2.2, rx: 1.9, ry: 1.9, color: "#b98a6a" },
      { cx: 13.4, cy: 15.4, rx: 2.4, ry: 1.1, color: "#b98a6a" },
    ],
    body: [
      { cx: 8, cy: 13.6, rx: 4.4, ry: 3.2, color: "#b98a6a" },
      { cx: 8, cy: 6.6, rx: 6.4, ry: 5.5, color: "#b98a6a" },
    ],
    feet: feetPair("#b98a6a", [2.6, 1.2]),
    face: [
      { cx: 8, cy: 14, rx: 2.8, ry: 2.4, color: "#f1e2cf" },
      { cx: 8, cy: 8.6, rx: 3.9, ry: 2.4, color: "#f1e2cf" },
      { cx: 8, cy: 7.6, rx: 1.3, ry: 0.9, color: EYE },
      ...eyes(8, 6, 2.9),
      ...cheeks(8, 8.8, 4.8),
    ],
  },
};

type Grid = (string | null)[][];

function emptyGrid(): Grid {
  return Array.from({ length: SPRITE_HEIGHT }, () => Array.from({ length: SPRITE_WIDTH }, () => null));
}

function paint(grid: Grid, ovals: Oval[]): void {
  for (const { cx, cy, rx, ry, color } of ovals) {
    for (let y = 0; y < SPRITE_HEIGHT; y += 1) {
      for (let x = 0; x < SPRITE_WIDTH; x += 1) {
        const dx = (x + 0.5 - cx) / rx;
        const dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1) grid[y][x] = color;
      }
    }
  }
}

/** The friend's pixels for one walking pose: a grid of colors, with null where it is see-through. */
export function friendPixels(id: FriendId, pose: 0 | 1): Grid {
  const design = FRIEND_DESIGNS[id];
  const grid = emptyGrid();
  paint(grid, design.behind);
  paint(grid, design.body);
  paint(grid, design.feet[pose]);
  const outlined = grid.map((row) => [...row]);
  for (let y = 0; y < SPRITE_HEIGHT; y += 1) {
    for (let x = 0; x < SPRITE_WIDTH; x += 1) {
      if (!grid[y][x]) continue;
      const edges = [grid[y - 1]?.[x], grid[y + 1]?.[x], grid[y]?.[x - 1], grid[y]?.[x + 1]];
      if (edges.some((neighbor) => !neighbor)) outlined[y][x] = design.outline;
    }
  }
  paint(outlined, design.face);
  return outlined;
}

const drawn = new Map<string, HTMLCanvasElement>();

/** The friend as a small canvas for one of its two walking poses, drawn once and reused. Null where canvas isn't available. */
export function friendCanvas(id: FriendId, pose: 0 | 1): HTMLCanvasElement | null {
  const key = `${id}${pose}`;
  const cached = drawn.get(key);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = SPRITE_WIDTH;
  canvas.height = SPRITE_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  friendPixels(id, pose).forEach((row, y) => {
    row.forEach((color, x) => {
      if (!color) return;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    });
  });
  drawn.set(key, canvas);
  return canvas;
}
