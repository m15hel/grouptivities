// The flat layer drawn over the 3D court: the power meter, instructions, big callouts, and confetti.

import type { Palette } from "./basketballPicker";
import { SWEET_SPOT, SWEET_ZONE, isInSweetZone } from "./hoops";

export const OVERLAY_WIDTH = 640;
export const OVERLAY_HEIGHT = 400;
const CONFETTI_COLORS = ["#f472b6", "#60a5fa", "#a78bfa", "#facc15", "#34d399", "#fb923c"];

export interface Confetti {
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  angle: number;
  color: string;
  life: number;
}

/** What kind of moment a callout is, which sets its colors. */
export type CalloutTone = "swish" | "splash" | "blocked" | "clank" | "miss" | "info";

/** Each tone's light top color, deeper bottom color, and dark outline. */
const TONES: Record<Exclude<CalloutTone, "info">, [string, string, string]> = {
  swish: ["#86efac", "#16a34a", "#14532d"],
  splash: ["#7dd3fc", "#0284c7", "#0c4a6e"],
  blocked: ["#fda4af", "#e11d48", "#881337"],
  clank: ["#fdba74", "#ea580c", "#7c2d12"],
  miss: ["#c4b5fd", "#7c3aed", "#3b0764"],
};
const CALLOUT_FONT = "700 42px Fredoka, Nunito, sans-serif";
const BADGE_FONT = "700 20px Fredoka, Nunito, sans-serif";

/** Overshoots a little and settles, like something bouncing into place. */
function bounceIn(progress: number): number {
  const t = Math.min(1, Math.max(0, progress));
  const overshoot = 1.9;
  return 1 + (overshoot + 1) * (t - 1) ** 3 + overshoot * (t - 1) ** 2;
}

/**
 * Big, bubbly cartoon lettering: each letter bounces in one after another, with a white
 * outline inside a dark one, a soft shadow, and a light-to-deep fill. Points ("+3")
 * go in a little badge underneath. The whole thing floats up and fades at the end.
 */
export function drawCallout(c: CanvasRenderingContext2D, text: string, tone: CalloutTone, age: number, timeLeft: number, palette: Palette): void {
  const [top, bottom, outline] = tone === "info" ? [palette.wall, palette.accent, palette.text] : TONES[tone];
  const [word, points] = text.split(" +");
  const letters = [...word];
  c.save();
  c.font = CALLOUT_FONT;
  c.textAlign = "left";
  c.textBaseline = "middle";
  c.lineJoin = "round";
  const widths = letters.map((letter) => c.measureText(letter).width);
  const total = widths.reduce((sum, width) => sum + width, 0);
  const fade = Math.min(1, timeLeft * 3);
  const centerY = 58 - (1 - fade) * 14;
  c.globalAlpha = fade;

  // Where each letter is and how far along its bounce it is.
  let x = OVERLAY_WIDTH / 2 - total / 2;
  const placed = letters.map((letter, i) => {
    const bounce = bounceIn((age - i * 0.035) / 0.3);
    const wobble = Math.sin(age * 7 + i * 0.9) * 1.5;
    const spot = { letter, x: x + widths[i] / 2, y: centerY - (1 - bounce) * 26 + wobble, scale: Math.max(0, bounce), tilt: (i % 2 ? 1 : -1) * 0.04 };
    x += widths[i];
    return spot;
  });
  // Each letter is drawn around its own center, so the gradient runs from just above to just below it.
  const fill = c.createLinearGradient(0, -18, 0, 16);
  fill.addColorStop(0, top);
  fill.addColorStop(1, bottom);

  // Outlines go down for every letter first, so no outline covers a neighbor's fill.
  for (const pass of ["shadow", "outline", "white", "fill"] as const) {
    for (const spot of placed) {
      c.save();
      c.translate(spot.x + (pass === "shadow" ? 2 : 0), spot.y + (pass === "shadow" ? 4 : 0));
      c.rotate(spot.tilt);
      c.scale(spot.scale, spot.scale);
      const left = -c.measureText(spot.letter).width / 2;
      if (pass === "shadow") {
        c.strokeStyle = "rgba(15, 23, 42, 0.18)";
        c.lineWidth = 12;
        c.strokeText(spot.letter, left, 0);
      } else if (pass === "outline") {
        c.strokeStyle = outline;
        c.lineWidth = 12;
        c.strokeText(spot.letter, left, 0);
      } else if (pass === "white") {
        c.strokeStyle = "#ffffff";
        c.lineWidth = 6;
        c.strokeText(spot.letter, left, 0);
      } else {
        c.fillStyle = fill;
        c.fillText(spot.letter, left, 0);
      }
      c.restore();
    }
  }

  if (points) {
    // The points pop in just after the word, in a rounded badge.
    const pop = bounceIn((age - letters.length * 0.035 - 0.1) / 0.25);
    c.font = BADGE_FONT;
    c.textAlign = "center";
    const label = `+${points}`;
    const width = c.measureText(label).width + 24;
    c.translate(OVERLAY_WIDTH / 2, centerY + 38);
    c.scale(Math.max(0, pop), Math.max(0, pop));
    c.fillStyle = outline;
    c.beginPath();
    c.roundRect(-width / 2, -15, width, 30, 15);
    c.fill();
    c.fillStyle = bottom;
    c.beginPath();
    c.roundRect(-width / 2 + 2.5, -12.5, width - 5, 25, 12.5);
    c.fill();
    c.fillStyle = "#ffffff";
    c.fillText(label, 0, 1);
  }
  c.restore();
}

/** Starts loading the callout font, so the first callout doesn't appear in a fallback font. */
export function loadCalloutFont(): void {
  void document.fonts?.load(CALLOUT_FONT).catch(() => undefined);
}

/** A small label above the other player in a live match, so you know who's who. */
export function drawNameTag(c: CanvasRenderingContext2D, x: number, y: number, name: string, palette: Palette): void {
  c.save();
  c.font = "700 13px Nunito, sans-serif";
  const width = c.measureText(name).width + 18;
  c.fillStyle = palette.wall;
  c.strokeStyle = palette.accent;
  c.lineWidth = 1.5;
  c.beginPath();
  c.roundRect(x - width / 2, y - 11, width, 22, 11);
  c.fill();
  c.stroke();
  c.fillStyle = palette.text;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText(name, x, y + 1);
  c.restore();
}

/** The power meter above the shooter: fill shows the release point, green is the sweet spot. */
export function drawMeter(c: CanvasRenderingContext2D, x: number, y: number, meter: number): void {
  const width = 70;
  const left = x - width / 2;
  c.fillStyle = "rgba(30, 41, 59, 0.75)";
  c.beginPath();
  c.roundRect(left - 3, y - 3, width + 6, 14, 7);
  c.fill();
  c.fillStyle = "#4ade80";
  c.fillRect(left + (SWEET_SPOT - SWEET_ZONE) * width, y, SWEET_ZONE * 2 * width, 8);
  c.fillStyle = isInSweetZone(meter) ? "#fde047" : "#ffffff";
  c.fillRect(left, y, meter * width, 8);
  c.fillStyle = "#0f172a";
  c.fillRect(left + meter * width - 1.5, y - 3, 3, 14);
}

export function burstConfetti(pieces: Confetti[], x: number, y: number): void {
  for (let i = 0; i < 20; i++) {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
    const speed = 180 + Math.random() * 260;
    pieces.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      spin: (Math.random() - 0.5) * 14,
      angle: Math.random() * Math.PI,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      life: 1.6,
    });
  }
}

export function updateConfetti(pieces: Confetti[], seconds: number): void {
  for (const piece of pieces) {
    piece.vy += 520 * seconds;
    piece.vx *= Math.pow(0.4, seconds);
    piece.x += piece.vx * seconds;
    piece.y += piece.vy * seconds;
    piece.angle += piece.spin * seconds;
    piece.life -= seconds;
  }
  for (let i = pieces.length - 1; i >= 0; i--) if (pieces[i].life <= 0) pieces.splice(i, 1);
}

export function drawConfetti(c: CanvasRenderingContext2D, pieces: Confetti[]): void {
  for (const piece of pieces) {
    c.save();
    c.globalAlpha = Math.min(1, piece.life * 1.5);
    c.translate(piece.x, piece.y);
    c.rotate(piece.angle);
    c.fillStyle = piece.color;
    c.fillRect(-4, -2, 8, 4);
    c.restore();
  }
}
