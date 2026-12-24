// A small drawing of a track's shape for the menu, painted from the track's corner points in its own colors.

import type { TrackDef } from "./kartTypes";
import type { Point } from "./track";

export interface FittedPoints {
  points: Point[];
  scale: number;
}

/** Scales and moves points so their outline fits a `width` × `height` box with `padding` around it, centered. */
export function fitPoints(points: readonly Point[], width: number, height: number, padding: number): FittedPoints {
  if (points.length === 0) return { points: [], scale: 1 };
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const spanX = Math.max(...xs) - minX;
  const spanY = Math.max(...ys) - minY;
  // A track that's a single point or a straight line has no span in one direction; don't divide by zero.
  const scale = Math.min((width - padding * 2) / (spanX || 1), (height - padding * 2) / (spanY || 1));
  const offsetX = (width - spanX * scale) / 2 - minX * scale;
  const offsetY = (height - spanY * scale) / 2 - minY * scale;
  return { points: points.map((point) => ({ x: point.x * scale + offsetX, y: point.y * scale + offsetY })), scale };
}

/** Traces a closed, rounded loop through the points, curving through the midpoints of each side. */
function traceLoop(context: CanvasRenderingContext2D, points: readonly Point[]): void {
  const count = points.length;
  const mid = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const start = mid(points[count - 1], points[0]);
  context.beginPath();
  context.moveTo(start.x, start.y);
  points.forEach((point, index) => {
    const after = mid(point, points[(index + 1) % count]);
    context.quadraticCurveTo(point.x, point.y, after.x, after.y);
  });
  context.closePath();
}

/** A canvas showing the track: green ground, a road with curbs, and a white dot at the start. Blank if canvas drawing isn't available. */
export function createTrackThumbnail(def: TrackDef, width = 112, height = 70): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.className = "kart-thumbnail";
  const sharpness = 2;
  canvas.width = width * sharpness;
  canvas.height = height * sharpness;
  canvas.setAttribute("aria-hidden", "true");
  const context = canvas.getContext("2d");
  if (!context || def.points.length < 3) return canvas;

  context.scale(sharpness, sharpness);
  const fitted = fitPoints(def.points, width, height, 12);
  const gradient = context.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, def.theme.grass.light);
  gradient.addColorStop(1, def.theme.grass.dark);
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);

  context.lineJoin = "round";
  traceLoop(context, fitted.points);
  context.strokeStyle = def.theme.curbs[0];
  context.lineWidth = Math.max(6, def.width * fitted.scale * 1.5);
  context.stroke();
  context.strokeStyle = def.theme.road;
  context.lineWidth = Math.max(4, def.width * fitted.scale * 1.15);
  context.stroke();

  context.fillStyle = "#ffffff";
  context.strokeStyle = "rgba(0, 0, 0, 0.45)";
  context.lineWidth = 1.5;
  context.beginPath();
  context.arc(fitted.points[0].x, fitted.points[0].y, 3.5, 0, Math.PI * 2);
  context.fill();
  context.stroke();
  return canvas;
}

const SVG_NS = "http://www.w3.org/2000/svg";

/** The same rounded loop the thumbnail paints, as an SVG path (for a kart to follow). */
export function trackLoopPath(points: readonly Point[]): string {
  const count = points.length;
  const mid = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const start = mid(points[count - 1], points[0]);
  const curves = points.map((point, index) => {
    const after = mid(point, points[(index + 1) % count]);
    return `Q${point.x},${point.y} ${after.x},${after.y}`;
  });
  return `M${start.x},${start.y} ${curves.join(" ")} Z`;
}

/** The track's map with a small kart driving round it, for the track cards. The kart stays put if less motion was asked for. */
export function createAnimatedTrackThumbnail(def: TrackDef, width = 112, height = 70): HTMLElement {
  const picture = document.createElement("span");
  picture.className = "kart-map";
  picture.append(createTrackThumbnail(def, width, height));
  if (def.points.length < 3) return picture;

  const overlay = document.createElementNS(SVG_NS, "svg");
  overlay.setAttribute("viewBox", `0 0 ${width} ${height}`);
  overlay.setAttribute("aria-hidden", "true");
  overlay.setAttribute("focusable", "false");
  overlay.setAttribute("class", "kart-map-overlay");
  const path = trackLoopPath(fitPoints(def.points, width, height, 12).points);
  const kart = document.createElementNS(SVG_NS, "circle");
  kart.setAttribute("r", "3.6");
  kart.setAttribute("class", "kart-map-kart");
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    const [, startX, startY] = /^M([\d.-]+),([\d.-]+)/.exec(path) ?? [];
    kart.setAttribute("cx", startX ?? "0");
    kart.setAttribute("cy", startY ?? "0");
  } else {
    const drive = document.createElementNS(SVG_NS, "animateMotion");
    drive.setAttribute("dur", "4s");
    drive.setAttribute("repeatCount", "indefinite");
    drive.setAttribute("path", path);
    kart.append(drive);
  }
  overlay.append(kart);
  picture.append(overlay);
  return picture;
}
