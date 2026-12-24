// Squish Room's picture: a small pixel-art clearing seen from above at an angle, with a fire in the middle,
// trees around the edge and the friends walking about. It is drawn into a tiny canvas that the stylesheet
// scales up, so every pixel stays sharp. The game tells it what is going on; it doesn't know the rules.

import { friendCanvas, SPRITE_HEIGHT, SPRITE_WIDTH } from "./darkSprites";
import { BUILD_STEPS, LANTERNS_NEEDED } from "./darkTypes";
import type { FriendId } from "./darkTypes";

const WIDTH = 192;
const HEIGHT = 108;
const CENTER_X = 96;
const CENTER_Y = 62;
const FRAME_MS = 66;
const MAX_FIRE = 4;

/** Everything the picture needs from the game. */
export interface SceneInput {
  /** 0 is out, up to 4 for roaring. */
  fire: number;
  /** 0 to 100. */
  warmth: number;
  /** When each friend joined (epoch milliseconds). */
  friends: Partial<Record<FriendId, number>>;
  /** How many of the cabin's five pieces stand in the clearing (0 to 5). */
  built: number;
  /** How many lanterns hang around the clearing (0 to 5). */
  lanterns: number;
  /** True once the ending has been reached, which lights the strings of tiny lights. */
  ended: boolean;
  /** Draw a still picture, with no flicker or wandering. */
  reduceMotion: boolean;
}

/** Short bursts of little pixels the screen can ask for. */
export type SceneEffect = "hearts" | "sparkles" | "confetti";

export interface Scene {
  canvas: HTMLCanvasElement;
  update(input: SceneInput): void;
  /** Plays a short burst of pixels (nothing at all under reduced motion). */
  effect(kind: SceneEffect): void;
}

/** Where a spot on the ground goes on the canvas: an angled view, with each ground tile 16 wide and 8 tall. */
function project(groundX: number, groundY: number): { x: number; y: number } {
  return { x: Math.round(CENTER_X + (groundX - groundY) * 8), y: Math.round(CENTER_Y + (groundX + groundY) * 4) };
}

/** Where each friend likes to sit by the fire, in ground coordinates. */
const HOMES: Record<FriendId, { x: number; y: number }> = {
  glowy: { x: -2.2, y: 0.6 },
  puppy: { x: 0.8, y: 2.4 },
  seal: { x: 2.4, y: -0.5 },
  otter: { x: -0.6, y: -2.4 },
};
/** Where friends walk in from, just off the left and right edges. */
const ENTRANCES = [
  { x: -7, y: 6 },
  { x: 6, y: -7 },
];
const TREES = [
  { x: -5, y: -3 },
  { x: -4, y: 4 },
  { x: 5, y: -4 },
  { x: 4, y: 5 },
  { x: -6, y: 1 },
  { x: 6, y: 1 },
  { x: 0, y: -6 },
  { x: -1, y: 6 },
];
const FLAME_HEIGHTS = [0, 5, 8, 11, 14];
const FLAME_WIDTHS = [0, 3, 5, 7, 9];
const WALK_SPEED = 1.4;
const WANDER_SPEED = 0.5;
/** Friends who joined longer ago than this are already sitting in their spot when the picture opens. */
const SETTLED_AFTER_MS = 6000;

/** Where the cabin project's pieces stand, in ground coordinates. */
const BLANKET = { x: -3.4, y: 2.0 };
const LAMP = { x: 1, y: -3.4 };
const BENCH = { x: -3, y: -3.6 };
/** The cabin's nearest corner. */
const CABIN_CORNER = { x: 2.8, y: -4.4 };
const WALL_HEIGHT = 14;
const WALL_WIDTH = 16;
const ROOF_RISE = 18;
/** Where the five lanterns hang, in the order they are hung: round the clearing from the right, along the front and back up the left. */
const LANTERN_SPOTS = [
  { x: 6, y: -2 },
  { x: 3.5, y: 4 },
  { x: -1.5, y: 4.5 },
  { x: -6, y: 3 },
  { x: -5, y: -1 },
];
const LANTERN_POST_HEIGHT = 16;
const CONFETTI_COLORS = ["#ff6b8b", "#ffd25a", "#6fd3c8", "#8fb8ff", "#c79bff", "#ffffff"];
const HEART_ROWS = [".X.X.", "XXXXX", ".XXX.", "..X.."];

interface Particle {
  kind: "heart" | "star" | "dot" | "confetti";
  x: number;
  y: number;
  /** Pixels per second. */
  vx: number;
  vy: number;
  /** When it starts and how long it lasts (milliseconds on the animation clock). */
  born: number;
  life: number;
  color: string;
}

interface Walker {
  id: FriendId;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  /** When to pick a new place to wander to (milliseconds on the animation clock). */
  nextWanderAt: number;
  facing: 1 | -1;
  moving: boolean;
}

function disc(ctx: CanvasRenderingContext2D, centerX: number, centerY: number, radius: number, color: string): void {
  ctx.fillStyle = color;
  for (let dy = -radius; dy <= radius; dy += 1) {
    const half = Math.floor(Math.sqrt(radius * radius - dy * dy));
    ctx.fillRect(centerX - half, centerY + dy, half * 2 + 1, 1);
  }
}

/** A flat oval, drawn in one-pixel rows so its edge stays pixelated. */
function oval(ctx: CanvasRenderingContext2D, centerX: number, centerY: number, radiusX: number, radiusY: number, color: string): void {
  ctx.fillStyle = color;
  for (let dy = -radiusY; dy <= radiusY; dy += 1) {
    const half = Math.floor(radiusX * Math.sqrt(Math.max(0, 1 - (dy * dy) / (radiusY * radiusY))));
    ctx.fillRect(centerX - half, centerY + dy, half * 2 + 1, 1);
  }
}

/** The warm light of a lamp or lantern, as a few soft ovals. */
function glow(ctx: CanvasRenderingContext2D, centerX: number, centerY: number, radius: number, alpha: number): void {
  for (let step = 0; step < 3; step += 1) {
    const r = Math.round(radius * (1 - step / 3));
    oval(ctx, centerX, centerY, r, Math.max(1, Math.round(r / 2)), `rgba(255, 190, 90, ${alpha})`);
  }
}

type Point = { x: number; y: number };

/** Fills a triangle row by row; `colorAt` picks each row's color, so a roof can have bands. */
function fillTriangle(ctx: CanvasRenderingContext2D, corners: [Point, Point, Point], colorAt: (row: number) => string, minX = -Infinity, maxX = Infinity): void {
  const top = Math.min(...corners.map((c) => c.y));
  const bottom = Math.max(...corners.map((c) => c.y));
  for (let y = top; y <= bottom; y += 1) {
    const crossings: number[] = [];
    for (let i = 0; i < 3; i += 1) {
      const a = corners[i];
      const b = corners[(i + 1) % 3];
      if (a.y !== b.y && y >= Math.min(a.y, b.y) && y <= Math.max(a.y, b.y)) crossings.push(a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y));
    }
    if (crossings.length < 2) continue;
    const from = Math.max(minX, Math.round(Math.min(...crossings)));
    const to = Math.min(maxX, Math.round(Math.max(...crossings)));
    ctx.fillStyle = colorAt(y);
    ctx.fillRect(from, y, to - from + 1, 1);
  }
}

/** A flat rug on the ground, with stripes, a pale edge and two cushions. */
function drawBlanket(ctx: CanvasRenderingContext2D): void {
  const center = project(BLANKET.x, BLANKET.y);
  for (let y = center.y - 9; y <= center.y + 9; y += 1) {
    for (let x = center.x - 17; x <= center.x + 17; x += 1) {
      const dx = (x - CENTER_X) / 8;
      const dy = (y - CENTER_Y) / 4;
      const u = (dx + dy) / 2 - BLANKET.x;
      const v = (dy - dx) / 2 - BLANKET.y;
      if (Math.abs(u) > 1.2 || Math.abs(v) > 0.8) continue;
      const edge = Math.abs(u) > 1.08 || Math.abs(v) > 0.68;
      ctx.fillStyle = edge ? "#fff0d2" : Math.floor((u + 1.2) * 2.5) % 2 === 0 ? "#e0566b" : "#f7c75e";
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const pink = project(BLANKET.x - 0.5, BLANKET.y - 0.1);
  const teal = project(BLANKET.x + 0.3, BLANKET.y + 0.3);
  oval(ctx, pink.x, pink.y - 1, 3, 2, "#ff9ec4");
  oval(ctx, pink.x - 1, pink.y - 2, 1, 1, "#ffd6e6");
  oval(ctx, teal.x, teal.y - 1, 3, 2, "#58c9bd");
  oval(ctx, teal.x - 1, teal.y - 2, 1, 1, "#a6efe6");
}

/** An iron lamp post with a little glass lantern on top. */
function drawLampPost(ctx: CanvasRenderingContext2D): void {
  const { x, y } = project(LAMP.x, LAMP.y);
  oval(ctx, x, y, 4, 1, "rgba(0, 0, 0, 0.3)");
  ctx.fillStyle = "#59617a";
  ctx.fillRect(x - 1, y - 2, 3, 2);
  ctx.fillRect(x, y - 19, 1, 18);
  ctx.fillRect(x - 3, y - 26, 7, 1);
  ctx.fillRect(x - 2, y - 20, 5, 1);
  ctx.fillRect(x - 2, y - 25, 1, 5);
  ctx.fillRect(x + 2, y - 25, 1, 5);
  ctx.fillStyle = "#ffe9a0";
  ctx.fillRect(x - 1, y - 25, 3, 5);
}

/** A wooden bench seen from the front, facing the fire. */
function drawBench(ctx: CanvasRenderingContext2D): void {
  const { x, y } = project(BENCH.x, BENCH.y);
  oval(ctx, x, y, 9, 2, "rgba(0, 0, 0, 0.3)");
  ctx.fillStyle = "#5a3a1f";
  ctx.fillRect(x - 7, y - 4, 2, 4);
  ctx.fillRect(x + 6, y - 4, 2, 4);
  ctx.fillStyle = "#7a5230";
  ctx.fillRect(x - 7, y - 11, 15, 2);
  ctx.fillRect(x - 7, y - 8, 15, 1);
  ctx.fillStyle = "#b98046";
  ctx.fillRect(x - 8, y - 6, 17, 2);
  ctx.fillStyle = "#d39a5c";
  ctx.fillRect(x - 8, y - 6, 17, 1);
}

/** A hanging paper lantern on a short post. */
function drawLanternPost(ctx: CanvasRenderingContext2D, groundX: number, groundY: number): void {
  const { x, y } = project(groundX, groundY);
  oval(ctx, x, y, 3, 1, "rgba(0, 0, 0, 0.3)");
  ctx.fillStyle = "#4a3322";
  ctx.fillRect(x, y - LANTERN_POST_HEIGHT, 1, LANTERN_POST_HEIGHT);
  ctx.fillRect(x, y - LANTERN_POST_HEIGHT, 5, 1);
  ctx.fillRect(x + 3, y - LANTERN_POST_HEIGHT + 1, 1, 1);
  ctx.fillStyle = "#e8553a";
  ctx.fillRect(x + 1, y - LANTERN_POST_HEIGHT + 2, 5, 6);
  ctx.fillStyle = "#ff9a4a";
  ctx.fillRect(x + 2, y - LANTERN_POST_HEIGHT + 3, 3, 4);
  ctx.fillStyle = "#4a3322";
  ctx.fillRect(x + 1, y - LANTERN_POST_HEIGHT + 8, 5, 1);
}

/** Where a lantern's light shines from, on the canvas. */
function lanternLight(index: number): Point {
  const { x, y } = project(LANTERN_SPOTS[index].x, LANTERN_SPOTS[index].y);
  return { x: x + 3, y: y - LANTERN_POST_HEIGHT + 5 };
}

/** One of the cabin's two visible walls: `side` -1 faces the fire, 1 faces the viewer's right. Rows count up from the wall's foot. */
function wallRect(ctx: CanvasRenderingContext2D, corner: Point, side: -1 | 1, from: number, to: number, bottomRow: number, topRow: number, color: string): void {
  ctx.fillStyle = color;
  for (let i = from; i < to; i += 1) {
    const foot = corner.y - (i >> 1);
    ctx.fillRect(side === 1 ? corner.x + i : corner.x - 1 - i, foot - topRow, 1, topRow - bottomRow);
  }
}

/** The cabin's door and windows, as columns and rows on its two walls. */
const DOOR = { from: 3, to: 9, top: 9 };
const WINDOWS: { side: -1 | 1; from: number; to: number }[] = [
  { side: -1, from: 11, to: 15 },
  { side: 1, from: 5, to: 11 },
];
const WINDOW_ROWS = { bottom: 5, top: 11 };

function drawCabin(ctx: CanvasRenderingContext2D, roof: boolean): void {
  const corner = project(CABIN_CORNER.x, CABIN_CORNER.y);
  oval(ctx, corner.x, corner.y - 4, 22, 6, "rgba(0, 0, 0, 0.3)");
  for (const side of [-1, 1] as const) {
    const wall = side === -1 ? "#b98046" : "#8c5e32";
    const plank = side === -1 ? "#9a6a38" : "#744c27";
    wallRect(ctx, corner, side, 0, WALL_WIDTH, 0, WALL_HEIGHT, wall);
    for (let row = 3; row < WALL_HEIGHT; row += 3) wallRect(ctx, corner, side, 0, WALL_WIDTH, row, row + 1, plank);
    wallRect(ctx, corner, side, 0, WALL_WIDTH, 0, 2, "#6d6a66");
  }
  ctx.fillStyle = "#6b4524";
  ctx.fillRect(corner.x - 1, corner.y - WALL_HEIGHT, 2, WALL_HEIGHT);
  wallRect(ctx, corner, -1, DOOR.from, DOOR.to, 0, DOOR.top, "#e2b36e");
  wallRect(ctx, corner, -1, DOOR.from + 1, DOOR.to - 1, 0, DOOR.top - 1, "#5a3519");
  wallRect(ctx, corner, -1, DOOR.to - 3, DOOR.to - 2, 4, 5, "#f2d27a");
  for (const window of WINDOWS) {
    wallRect(ctx, corner, window.side, window.from, window.to, WINDOW_ROWS.bottom, WINDOW_ROWS.top, "#5a3519");
    wallRect(ctx, corner, window.side, window.from + 1, window.to - 1, WINDOW_ROWS.bottom + 1, WINDOW_ROWS.top - 1, "#f6d98c");
  }
  if (roof) drawRoof(ctx, corner);
}

function drawRoof(ctx: CanvasRenderingContext2D, corner: Point): void {
  const eave = corner.y - WALL_HEIGHT + 3;
  const front = { x: corner.x, y: eave };
  const left = { x: corner.x - WALL_WIDTH - 3, y: eave - WALL_WIDTH / 2 - 3 };
  const right = { x: corner.x + WALL_WIDTH + 3, y: left.y };
  const peak = { x: corner.x, y: corner.y - WALL_HEIGHT - ROOF_RISE };
  fillTriangle(ctx, [front, left, peak], (row) => (((row - peak.y) >> 1) % 2 === 0 ? "#c4503f" : "#a8402f"), -Infinity, corner.x - 1);
  fillTriangle(ctx, [front, right, peak], (row) => (((row - peak.y) >> 1) % 2 === 0 ? "#9a3a2c" : "#822f23"), corner.x, Infinity);
  // The chimney sits on the right slope, with a bright cap.
  const chimneyTop = peak.y + 2;
  ctx.fillStyle = "#8a4b3d";
  ctx.fillRect(corner.x + 8, chimneyTop, 4, 9);
  ctx.fillStyle = "#a8604d";
  ctx.fillRect(corner.x + 8, chimneyTop + 3, 4, 1);
  ctx.fillRect(corner.x + 8, chimneyTop + 6, 4, 1);
  ctx.fillStyle = "#4a3a3a";
  ctx.fillRect(corner.x + 7, chimneyTop - 1, 6, 1);
}

/** Lamp glow, window glow and lantern glow, drawn over the night so they shine. */
function drawWarmLights(ctx: CanvasRenderingContext2D, built: number, lanterns: number, time: number, still: boolean): void {
  const flicker = (seed: number): number => (still ? 1 : 0.85 + Math.sin(time / 260 + seed * 2.3) * 0.15);
  if (built >= 2) {
    const lamp = project(LAMP.x, LAMP.y);
    glow(ctx, lamp.x, lamp.y - 22, Math.round(26 * flicker(0)), 0.09);
    ctx.fillStyle = "#fff6c4";
    ctx.fillRect(lamp.x, lamp.y - 24, 1, 3);
  }
  if (built >= 4) {
    const corner = project(CABIN_CORNER.x, CABIN_CORNER.y);
    for (const window of WINDOWS) {
      wallRect(ctx, corner, window.side, window.from + 1, window.to - 1, WINDOW_ROWS.bottom + 1, WINDOW_ROWS.top - 1, "#ffe9a0");
    }
    glow(ctx, corner.x - 8, corner.y - 4, 20, 0.07);
  }
  for (let i = 0; i < lanterns; i += 1) {
    const light = lanternLight(i);
    glow(ctx, light.x, light.y, Math.round(15 * flicker(i + 1)), 0.1);
    ctx.fillStyle = "#ffe08a";
    ctx.fillRect(light.x - 1, light.y - 1, 2, 2);
  }
}

/** The tiny string lights between the lanterns, which twinkle once the ending has come. */
function drawStringLights(ctx: CanvasRenderingContext2D, time: number, still: boolean): void {
  const colors = ["#ffe08a", "#ff9ec4", "#8fe6d8", "#ffffff"];
  for (let i = 0; i < LANTERN_SPOTS.length - 1; i += 1) {
    const from = lanternLight(i);
    const to = lanternLight(i + 1);
    const dots = Math.max(4, Math.round(Math.hypot(to.x - from.x, to.y - from.y) / 5));
    for (let d = 1; d < dots; d += 1) {
      const along = d / dots;
      const sag = Math.sin(along * Math.PI) * 5;
      const lit = still || Math.sin(time / 240 + d * 1.7 + i * 2.9) > -0.35;
      if (!lit) continue;
      ctx.fillStyle = colors[(d + i) % colors.length];
      ctx.fillRect(Math.round(from.x + (to.x - from.x) * along), Math.round(from.y - 4 + (to.y - from.y) * along + sag), 1, 1);
    }
  }
}

function drawGround(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = "#0b1226";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  for (let gx = -16; gx <= 16; gx += 1) {
    for (let gy = -16; gy <= 16; gy += 1) {
      const { x, y } = project(gx, gy);
      if (x < -8 || x > WIDTH + 8 || y < -4 || y > HEIGHT + 4) continue;
      ctx.fillStyle = (gx + gy) % 2 === 0 ? "#1f3a2a" : "#244331";
      for (let row = 0; row < 8; row += 1) {
        const half = Math.min(row, 7 - row) * 2 + 2;
        ctx.fillRect(x - half, y - 4 + row, half * 2, 1);
      }
    }
  }
}

function drawTree(ctx: CanvasRenderingContext2D, groundX: number, groundY: number): void {
  const { x, y } = project(groundX, groundY);
  if (x < -10 || x > WIDTH + 10 || y < 14 || y > HEIGHT + 20) return;
  oval(ctx, x, y, 6, 2, "#0f2218");
  ctx.fillStyle = "#5b3a21";
  ctx.fillRect(x - 1, y - 6, 3, 6);
  disc(ctx, x, y - 13, 7, "#1d5a34");
  disc(ctx, x - 4, y - 10, 5, "#1d5a34");
  disc(ctx, x + 4, y - 10, 5, "#1d5a34");
  disc(ctx, x - 2, y - 16, 4, "#2c7a44");
  disc(ctx, x + 2, y - 12, 2, "#2c7a44");
}

function drawFirePit(ctx: CanvasRenderingContext2D): void {
  const stones: [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1], [-0.7, -0.7], [0.7, 0.7], [0.7, -0.7], [-0.7, 0.7]];
  for (const [gx, gy] of stones) {
    const { x, y } = project(gx * 1.1, gy * 1.1);
    ctx.fillStyle = "#6e7480";
    ctx.fillRect(x - 2, y - 2, 4, 3);
    ctx.fillStyle = "#9aa1ad";
    ctx.fillRect(x - 2, y - 2, 4, 1);
  }
  const base = project(0, 0);
  ctx.fillStyle = "#4a2f1a";
  ctx.fillRect(base.x - 4, base.y - 1, 8, 2);
  ctx.fillStyle = "#6b4423";
  ctx.fillRect(base.x - 3, base.y - 2, 6, 1);
}

/** The warm light the fire throws, as steps of paler circles, and the night around it. */
function drawLighting(ctx: CanvasRenderingContext2D, fireGlow: number, lanterns: number): void {
  ctx.fillStyle = `rgba(8, 10, 38, ${Math.max(0.1, 0.7 - fireGlow * 0.45 - lanterns * 0.03)})`;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  if (fireGlow <= 0) return;
  const base = project(0, 0);
  const reach = 14 + fireGlow * 56;
  for (let step = 0; step < 5; step += 1) {
    const radius = reach * (1 - step / 5);
    oval(ctx, base.x, base.y, Math.round(radius), Math.round(radius / 2), `rgba(255, 170, 70, ${0.06 + fireGlow * 0.04})`);
  }
}

/** The still part of the picture: grass, rug, fire pit, and the trees and cabin pieces from far to near. */
function paintWorld(ctx: CanvasRenderingContext2D, built: number, lanterns: number): void {
  drawGround(ctx);
  if (built >= 1) drawBlanket(ctx);
  drawFirePit(ctx);
  const things: { depth: number; draw: () => void }[] = TREES.map((tree) => ({ depth: tree.x + tree.y, draw: () => drawTree(ctx, tree.x, tree.y) }));
  if (built >= 2) things.push({ depth: LAMP.x + LAMP.y, draw: () => drawLampPost(ctx) });
  if (built >= 3) things.push({ depth: BENCH.x + BENCH.y, draw: () => drawBench(ctx) });
  if (built >= 4) things.push({ depth: CABIN_CORNER.x + CABIN_CORNER.y, draw: () => drawCabin(ctx, built >= 5) });
  LANTERN_SPOTS.slice(0, lanterns).forEach((spot) => things.push({ depth: spot.x + spot.y, draw: () => drawLanternPost(ctx, spot.x, spot.y) }));
  things.sort((a, b) => a.depth - b.depth);
  for (const thing of things) thing.draw();
}

/** The spot on the canvas where a newly finished cabin piece pops in (0 is the rug, 4 the roof). */
function pieceCenter(index: number): Point {
  const corner = project(CABIN_CORNER.x, CABIN_CORNER.y);
  const spots: Point[] = [
    project(BLANKET.x, BLANKET.y),
    { x: project(LAMP.x, LAMP.y).x, y: project(LAMP.x, LAMP.y).y - 20 },
    { x: project(BENCH.x, BENCH.y).x, y: project(BENCH.x, BENCH.y).y - 6 },
    { x: corner.x, y: corner.y - 8 },
    { x: corner.x, y: corner.y - WALL_HEIGHT - 10 },
  ];
  return spots[index];
}

function drawFlame(ctx: CanvasRenderingContext2D, level: number, time: number, still: boolean): void {
  const base = project(0, 0);
  if (level === 0) {
    ctx.fillStyle = "#3a2a2a";
    ctx.fillRect(base.x - 2, base.y - 3, 2, 1);
    ctx.fillRect(base.x + 1, base.y - 3, 1, 1);
    return;
  }
  const height = FLAME_HEIGHTS[level];
  const width = FLAME_WIDTHS[level];
  const clock = still ? 0 : time;
  for (let row = 0; row < height; row += 1) {
    const along = height > 1 ? row / (height - 1) : 1;
    const half = Math.max(0, Math.round((width / 2) * Math.pow(along, 0.7)));
    const sway = Math.round(Math.sin(clock / 120 + row * 0.5) * (1 - along) * 1.3);
    const y = base.y - 2 - height + row;
    ctx.fillStyle = "#ff7a2f";
    ctx.fillRect(base.x - half + sway, y, half * 2 + 1, 1);
    const middle = Math.round(half * 0.65);
    if (along > 0.2) {
      ctx.fillStyle = "#ffb637";
      ctx.fillRect(base.x - middle + sway, y, middle * 2 + 1, 1);
    }
    const core = Math.round(half * 0.3);
    if (along > 0.45) {
      ctx.fillStyle = "#fff2a8";
      ctx.fillRect(base.x - core + sway, y, core * 2 + 1, 1);
    }
  }
  if (level >= 3 && !still) {
    for (let spark = 0; spark < 4; spark += 1) {
      const age = ((clock / 60 + spark * 37) % 60) / 60;
      ctx.fillStyle = `rgba(255, 220, 130, ${1 - age})`;
      ctx.fillRect(Math.round(base.x + Math.sin(spark * 2.1 + age * 3) * 4), Math.round(base.y - 2 - height - age * 14), 1, 1);
    }
  }
}

function drawFriend(ctx: CanvasRenderingContext2D, walker: Walker, time: number, still: boolean): void {
  const sprite = friendCanvas(walker.id, walker.moving && !still && Math.floor(time / 170) % 2 === 1 ? 1 : 0);
  if (!sprite) return;
  const { x, y } = project(walker.x, walker.y);
  oval(ctx, x, y - 1, 6, 2, "rgba(0, 0, 0, 0.28)");
  const bob = walker.moving && !still ? -Math.round(Math.abs(Math.sin(time / 110))) : 0;
  if (walker.id === "glowy") {
    oval(ctx, x, y - 6, 9, 7, "rgba(155, 245, 184, 0.12)");
    oval(ctx, x, y - 6, 7, 5, "rgba(155, 245, 184, 0.12)");
  }
  ctx.save();
  ctx.translate(x, y - SPRITE_HEIGHT + bob);
  if (walker.facing === -1) {
    ctx.translate(SPRITE_WIDTH / 2, 0);
    ctx.scale(-1, 1);
    ctx.translate(-SPRITE_WIDTH / 2, 0);
  } else {
    ctx.translate(-SPRITE_WIDTH / 2, 0);
  }
  ctx.drawImage(sprite, 0, 0);
  ctx.restore();
}

/** Makes the picture. It runs its own animation while it is on the page, and stops when it isn't. */
export function createScene(): Scene {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  canvas.className = "room-canvas";
  canvas.setAttribute("role", "img");

  const walkers = new Map<FriendId, Walker>();
  let input: SceneInput = { fire: 0, warmth: 0, friends: {}, built: 0, lanterns: 0, ended: false, reduceMotion: false };
  let started = false;
  let particles: Particle[] = [];
  /** The still part of the picture, kept so it is only redrawn when the cabin or lanterns change. */
  let world: HTMLCanvasElement | null = null;
  let worldKey = "";
  let timer: ReturnType<typeof setInterval> | null = null;
  let lastFrame = 0;

  function glowOf(): number {
    return Math.min(1, (Math.min(MAX_FIRE, input.fire) / MAX_FIRE) * 0.7 + (Math.min(100, input.warmth) / 100) * 0.3);
  }

  function pickWanderTarget(walker: Walker, time: number): void {
    const home = HOMES[walker.id];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const x = home.x + (Math.random() - 0.5) * 2.4;
      const y = home.y + (Math.random() - 0.5) * 2.4;
      if (Math.hypot(x, y) >= 1.9) {
        walker.targetX = x;
        walker.targetY = y;
        break;
      }
    }
    walker.nextWanderAt = time + 2500 + Math.random() * 3500;
  }

  function syncFriends(now: number, time: number): void {
    for (const id of walkers.keys()) {
      if (input.friends[id] === undefined) walkers.delete(id);
    }
    (Object.keys(input.friends) as FriendId[]).forEach((id, index) => {
      const joinedAt = input.friends[id];
      if (joinedAt === undefined || walkers.has(id)) return;
      const home = HOMES[id];
      const arriving = now - joinedAt < SETTLED_AFTER_MS && !input.reduceMotion;
      const entrance = ENTRANCES[index % 2];
      walkers.set(id, {
        id,
        x: arriving ? entrance.x : home.x,
        y: arriving ? entrance.y : home.y,
        targetX: home.x,
        targetY: home.y,
        nextWanderAt: time + 3000,
        facing: arriving && index % 2 === 1 ? -1 : 1,
        moving: arriving,
      });
    });
  }

  function step(seconds: number, time: number): void {
    for (const walker of walkers.values()) {
      const dx = walker.targetX - walker.x;
      const dy = walker.targetY - walker.y;
      const distance = Math.hypot(dx, dy);
      const arrived = Math.abs(walker.x - HOMES[walker.id].x) < 0.05 && Math.abs(walker.y - HOMES[walker.id].y) < 0.05;
      const speed = arrived || distance < 3 ? WANDER_SPEED : WALK_SPEED;
      if (distance > 0.05) {
        const move = Math.min(distance, speed * seconds);
        walker.x += (dx / distance) * move;
        walker.y += (dy / distance) * move;
        // On screen, moving along the ground's x minus y axis is moving sideways.
        if (Math.abs(dx - dy) > 0.01) walker.facing = dx - dy >= 0 ? 1 : -1;
        walker.moving = true;
      } else {
        walker.moving = false;
        if (time >= walker.nextWanderAt) pickWanderTarget(walker, time);
      }
    }
  }

  /** Draws the still part into its own canvas (or straight onto the picture if that isn't possible). */
  function drawWorld(ctx: CanvasRenderingContext2D, built: number, lanterns: number): void {
    const key = `${built},${lanterns}`;
    if (!world) {
      world = document.createElement("canvas");
      world.width = WIDTH;
      world.height = HEIGHT;
    }
    const worldCtx = world.getContext("2d");
    if (!worldCtx) {
      paintWorld(ctx, built, lanterns);
      return;
    }
    if (key !== worldKey) {
      worldCtx.imageSmoothingEnabled = false;
      paintWorld(worldCtx, built, lanterns);
      worldKey = key;
    }
    ctx.drawImage(world, 0, 0);
  }

  function spawnBurst(center: Point, time: number): void {
    for (let i = 0; i < 10; i += 1) {
      const angle = (i / 10) * Math.PI * 2 + Math.random() * 0.4;
      const speed = 14 + Math.random() * 16;
      particles.push({
        kind: i % 3 === 0 ? "star" : "dot",
        x: center.x,
        y: center.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed * 0.7,
        born: time,
        life: 500 + Math.random() * 300,
        color: i % 2 === 0 ? "#fff2a8" : "#ffd25a",
      });
    }
  }

  function drawParticles(ctx: CanvasRenderingContext2D, time: number): void {
    particles = particles.filter((p) => time < p.born + p.life);
    for (const p of particles) {
      const age = (time - p.born) / p.life;
      if (age < 0) continue;
      const seconds = (time - p.born) / 1000;
      const x = Math.round(p.x + p.vx * seconds + (p.kind === "heart" ? Math.sin(seconds * 4 + p.born) * 2 : 0));
      const y = Math.round(p.y + p.vy * seconds);
      ctx.globalAlpha = p.kind === "confetti" ? 1 : Math.min(1, (1 - age) * 2);
      ctx.fillStyle = p.color;
      if (p.kind === "heart") {
        HEART_ROWS.forEach((row, dy) => [...row].forEach((cell, dx) => cell === "X" && ctx.fillRect(x + dx - 2, y + dy, 1, 1)));
      } else if (p.kind === "star") {
        ctx.fillRect(x - 1, y, 3, 1);
        ctx.fillRect(x, y - 1, 1, 3);
      } else if (p.kind === "confetti") {
        const turned = Math.floor(seconds * 6 + p.born) % 2 === 0;
        ctx.fillRect(x + Math.round(Math.sin(seconds * 3 + p.vx) * 3), y, turned ? 2 : 1, turned ? 1 : 2);
      } else {
        ctx.fillRect(x, y, 2, 2);
      }
    }
    ctx.globalAlpha = 1;
  }

  function draw(time: number): void {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    const built = Math.min(BUILD_STEPS, Math.max(0, Math.floor(input.built)));
    const lanterns = Math.min(LANTERNS_NEEDED, Math.max(0, Math.floor(input.lanterns)));
    drawWorld(ctx, built, lanterns);
    drawLighting(ctx, glowOf(), lanterns);
    drawWarmLights(ctx, built, lanterns, time, input.reduceMotion);
    drawFlame(ctx, Math.min(MAX_FIRE, Math.max(0, Math.round(input.fire))), time, input.reduceMotion);
    const ordered = [...walkers.values()].sort((a, b) => a.x + a.y - (b.x + b.y));
    for (const walker of ordered) drawFriend(ctx, walker, time, input.reduceMotion);
    if (input.ended && lanterns === LANTERNS_NEEDED) drawStringLights(ctx, time, input.reduceMotion);
    drawParticles(ctx, time);
  }

  function frame(): void {
    if (!canvas.isConnected) {
      stop();
      return;
    }
    const time = performance.now();
    const seconds = lastFrame === 0 ? 0 : Math.min(0.25, (time - lastFrame) / 1000);
    lastFrame = time;
    if (!input.reduceMotion) step(seconds, time);
    draw(time);
  }

  function stop(): void {
    if (timer !== null) clearInterval(timer);
    timer = null;
    lastFrame = 0;
  }

  function describe(): string {
    const names = Object.keys(input.friends).join(", ");
    const cabin = input.built > 0 ? ` The cabin has ${input.built} of ${BUILD_STEPS} pieces built.` : "";
    const lanterns = input.lanterns > 0 ? ` ${input.lanterns} of ${LANTERNS_NEEDED} lanterns are hung.` : "";
    return `A campfire at level ${Math.round(input.fire)} of ${MAX_FIRE}${names ? `, with ${names} sitting nearby` : ""}.${cabin}${lanterns}`;
  }

  return {
    canvas,
    effect(kind) {
      if (input.reduceMotion) return;
      const time = performance.now();
      const fire = project(0, 0);
      if (kind === "hearts") {
        const sitters = [...walkers.values()].map((w) => project(w.x, w.y));
        for (const spot of sitters.length > 0 ? sitters : [{ x: fire.x, y: fire.y - 10 }]) {
          for (let i = 0; i < 3; i += 1) {
            particles.push({
              kind: "heart",
              x: spot.x + (Math.random() - 0.5) * 8,
              y: spot.y - SPRITE_HEIGHT,
              vx: 0,
              vy: -12 - Math.random() * 6,
              born: time + i * 260 + Math.random() * 150,
              life: 1500,
              color: i % 2 === 0 ? "#ff6b8b" : "#ffa0bd",
            });
          }
        }
      } else if (kind === "sparkles") {
        for (let i = 0; i < 16; i += 1) {
          particles.push({
            kind: "star",
            x: fire.x + (Math.random() - 0.5) * 52,
            y: fire.y - 4 - Math.random() * 22,
            vx: 0,
            vy: -3,
            born: time + Math.random() * 1200,
            life: 600 + Math.random() * 500,
            color: i % 2 === 0 ? "#ffe08a" : "#ffffff",
          });
        }
      } else {
        for (let i = 0; i < 70; i += 1) {
          particles.push({
            kind: "confetti",
            x: Math.random() * WIDTH,
            y: -4,
            vx: Math.random() * 6,
            vy: 40 + Math.random() * 10,
            born: time + Math.random() * 1400,
            life: 2600,
            color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
          });
        }
      }
      if (canvas.isConnected && timer === null) timer = setInterval(frame, FRAME_MS);
    },
    update(next) {
      const time = performance.now();
      if (started && !next.reduceMotion) {
        for (let piece = input.built; piece < Math.min(BUILD_STEPS, next.built); piece += 1) spawnBurst(pieceCenter(piece), time);
        for (let lantern = input.lanterns; lantern < Math.min(LANTERNS_NEEDED, next.lanterns); lantern += 1) spawnBurst(lanternLight(lantern), time);
      }
      started = true;
      input = next;
      syncFriends(Date.now(), performance.now());
      canvas.setAttribute("aria-label", describe());
      draw(performance.now());
      if (canvas.isConnected && timer === null && !input.reduceMotion) timer = setInterval(frame, FRAME_MS);
      if (input.reduceMotion) stop();
    },
  };
}
