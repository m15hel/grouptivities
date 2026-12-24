// The flat screen over the 3D race: place, laps, the standings, the item slot, the speedometer, the minimap,
// the drift charge, the countdown, and short messages. Small pure helpers decide what to show; the draw functions only paint.

import { ITEM_LABELS, type ItemKind } from "./items";
import { KART_LOOKS } from "./kartLooks";
import { LONG_DRIFT, MAX_SPEED, SHORT_DRIFT, speedOf } from "./kartPhysics";
import { currentLap, formatTime, ordinal, placeOf, standings, type Race, type Racer } from "./race";
import type { Track } from "./track";

export const VIEW_WIDTH = 640;
export const VIEW_HEIGHT = 400;

export interface TrackPaths {
  /** The minimap's version of the track, scaled to fit its box. */
  minimap: Path2D;
  minimapScale: number;
  minimapOffset: { x: number; y: number };
}

const MINIMAP = { width: 118, height: 84, margin: 10 };

/** Builds the minimap's outline once, since the track never changes. */
export function buildTrackPaths(track: Track): TrackPaths {
  const xs = track.samples.map((sample) => sample.x);
  const ys = track.samples.map((sample) => sample.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const scale = Math.min((MINIMAP.width - 16) / (Math.max(...xs) - minX), (MINIMAP.height - 16) / (Math.max(...ys) - minY));
  const offset = { x: 8 - minX * scale, y: 8 - minY * scale };
  const minimap = new Path2D();
  track.samples.forEach((sample, i) => {
    const x = sample.x * scale + offset.x;
    const y = sample.y * scale + offset.y;
    if (i === 0) minimap.moveTo(x, y);
    else minimap.lineTo(x, y);
  });
  minimap.closePath();
  return { minimap, minimapScale: scale, minimapOffset: offset };
}

function drawMinimap(context: CanvasRenderingContext2D, race: Race, paths: TrackPaths): void {
  context.save();
  context.translate(VIEW_WIDTH - MINIMAP.width - MINIMAP.margin, MINIMAP.margin);
  context.fillStyle = "rgba(255, 255, 255, 0.72)";
  context.beginPath();
  context.roundRect(0, 0, MINIMAP.width, MINIMAP.height, 10);
  context.fill();
  context.lineJoin = "round";
  context.strokeStyle = "#8c92a8";
  context.lineWidth = 5;
  context.stroke(paths.minimap);
  // The others first, so you're drawn on top.
  for (const racer of [...race.racers].sort((a, b) => Number(a.isPlayer) - Number(b.isPlayer))) {
    const x = racer.kart.x * paths.minimapScale + paths.minimapOffset.x;
    const y = racer.kart.y * paths.minimapScale + paths.minimapOffset.y;
    context.fillStyle = KART_LOOKS[racer.toy].kart;
    context.strokeStyle = racer.isPlayer ? "#ffffff" : "rgba(0, 0, 0, 0.35)";
    context.lineWidth = racer.isPlayer ? 2.5 : 1;
    context.beginPath();
    context.arc(x, y, racer.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
    context.fill();
    context.stroke();
  }
  context.restore();
}

const ITEM_COLORS: Record<ItemKind, string> = {
  boost: "#f59e0b",
  shield: "#38bdf8",
  oil: "#6d28d9",
  rocket: "#ef4444",
  star: "#facc15",
  mine: "#475569",
};

/** A small picture of an item, centered on (x, y) and about `size` across. */
export function drawItemIcon(context: CanvasRenderingContext2D, kind: ItemKind, x: number, y: number, size: number): void {
  const r = size / 2;
  context.save();
  context.translate(x, y);
  context.fillStyle = ITEM_COLORS[kind];
  context.strokeStyle = "rgba(20, 24, 36, 0.55)";
  context.lineWidth = 1.5;
  context.lineJoin = "round";
  context.lineCap = "round";
  context.beginPath();
  if (kind === "boost") {
    // Three arrows pointing up the road.
    for (const dx of [-r * 0.9, 0, r * 0.9]) {
      context.moveTo(dx - r * 0.45, r * 0.7);
      context.lineTo(dx, -r * 0.1);
      context.lineTo(dx + r * 0.45, r * 0.7);
      context.lineTo(dx + r * 0.45, r * 0.95);
      context.lineTo(dx, r * 0.15);
      context.lineTo(dx - r * 0.45, r * 0.95);
      context.closePath();
    }
  } else if (kind === "shield") {
    context.moveTo(0, -r);
    context.lineTo(r * 0.85, -r * 0.6);
    context.quadraticCurveTo(r * 0.85, r * 0.5, 0, r);
    context.quadraticCurveTo(-r * 0.85, r * 0.5, -r * 0.85, -r * 0.6);
    context.closePath();
  } else if (kind === "oil") {
    // A drop with a pointed top.
    context.moveTo(0, -r);
    context.bezierCurveTo(r * 0.3, -r * 0.4, r * 0.85, r * 0.1, r * 0.85, r * 0.3);
    context.arc(0, r * 0.3, r * 0.85, 0, Math.PI, false);
    context.bezierCurveTo(-r * 0.85, r * 0.1, -r * 0.3, -r * 0.4, 0, -r);
  } else if (kind === "rocket") {
    // Pointing up: a nose, a body, and two fins.
    context.moveTo(0, -r);
    context.quadraticCurveTo(r * 0.55, -r * 0.4, r * 0.4, r * 0.55);
    context.lineTo(r * 0.85, r);
    context.lineTo(0, r * 0.7);
    context.lineTo(-r * 0.85, r);
    context.lineTo(-r * 0.4, r * 0.55);
    context.quadraticCurveTo(-r * 0.55, -r * 0.4, 0, -r);
  } else if (kind === "star") {
    for (let point = 0; point < 10; point++) {
      const radius = point % 2 === 0 ? r : r * 0.45;
      const angle = -Math.PI / 2 + (point * Math.PI) / 5;
      if (point === 0) context.moveTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
      else context.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    }
    context.closePath();
  } else {
    // A mine: a ball with spikes.
    for (let spike = 0; spike < 16; spike++) {
      const radius = spike % 2 === 0 ? r : r * 0.62;
      const angle = (spike * Math.PI) / 8;
      if (spike === 0) context.moveTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
      else context.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    }
    context.closePath();
  }
  context.fill();
  context.stroke();
  if (kind === "rocket" || kind === "mine") {
    // A window on the rocket and a red light on the mine.
    context.fillStyle = kind === "rocket" ? "#ffffff" : "#ef4444";
    context.beginPath();
    context.arc(0, kind === "rocket" ? -r * 0.1 : 0, r * 0.22, 0, Math.PI * 2);
    context.fill();
  }
  context.restore();
}

/** The held item in a box at the top left. A held item's outline pulses, so it's easy to notice. */
function drawItemSlot(context: CanvasRenderingContext2D, me: Racer, time: number): void {
  context.save();
  context.translate(10, 10);
  context.fillStyle = "rgba(255, 255, 255, 0.78)";
  context.beginPath();
  context.roundRect(0, 0, 104, 50, 12);
  context.fill();
  if (me.item) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 7);
    context.strokeStyle = `rgba(245, 158, 11, ${0.45 + 0.55 * pulse})`;
    context.lineWidth = 2 + pulse * 1.5;
    context.stroke();
    drawItemIcon(context, me.item, 26, 25, 30);
    context.textAlign = "left";
    context.fillStyle = "#1f2937";
    context.font = "700 14px Fredoka, system-ui, sans-serif";
    context.fillText(ITEM_LABELS[me.item], 48, 24);
    context.fillStyle = "#4b5563";
    context.font = "600 10px system-ui, sans-serif";
    context.fillText("E to use", 48, 39);
  } else {
    context.textAlign = "center";
    context.fillStyle = "#6b7280";
    context.font = "600 11px system-ui, sans-serif";
    context.fillText("No item", 52, 22);
    context.fillText("hit a ? box", 52, 37);
  }
  context.restore();
}

/** One line of the live standings. */
export interface LeaderboardRow {
  place: number;
  label: string;
  color: string;
  isPlayer: boolean;
}

/** Everyone in race order, ready to draw. You are called "You". */
export function leaderboardRows(race: Race): LeaderboardRow[] {
  return standings(race).map((racer, index) => ({
    place: index + 1,
    label: racer.isPlayer ? "You" : racer.name,
    color: KART_LOOKS[racer.toy].kart,
    isPlayer: racer.isPlayer,
  }));
}

/** The live standings: a column under the item slot with a color chip and a name for each racer. */
function drawLeaderboard(context: CanvasRenderingContext2D, race: Race): void {
  const rows = leaderboardRows(race);
  const rowHeight = 17;
  context.save();
  context.translate(10, 68);
  context.fillStyle = "rgba(20, 24, 36, 0.55)";
  context.beginPath();
  context.roundRect(0, 0, 104, rows.length * rowHeight + 8, 10);
  context.fill();
  context.textBaseline = "middle";
  rows.forEach((row, index) => {
    const y = 4 + index * rowHeight + rowHeight / 2;
    if (row.isPlayer) {
      context.fillStyle = "rgba(255, 255, 255, 0.28)";
      context.beginPath();
      context.roundRect(3, y - rowHeight / 2 + 1, 98, rowHeight - 2, 7);
      context.fill();
    }
    context.fillStyle = row.color;
    context.strokeStyle = "rgba(255, 255, 255, 0.85)";
    context.lineWidth = 1;
    context.beginPath();
    context.roundRect(8, y - 5, 10, 10, 3);
    context.fill();
    context.stroke();
    context.textAlign = "left";
    context.fillStyle = row.isPlayer ? "#fde68a" : "#ffffff";
    context.font = `${row.isPlayer ? 800 : 600} 12px system-ui, sans-serif`;
    context.fillText(`${row.place}  ${row.label}`, 23, y + 0.5);
  });
  context.restore();
}

/** Race units per second shown as km/h, so top speed reads about 100 and a boost a bit over. */
export function displaySpeed(unitsPerSecond: number): number {
  return Math.round((Math.max(0, unitsPerSecond) / MAX_SPEED) * 100);
}

/** The speedometer: a dial filling up with speed, and the number in the middle. Bottom right. */
function drawSpeedometer(context: CanvasRenderingContext2D, me: Racer): void {
  const speed = displaySpeed(speedOf(me.kart));
  const x = VIEW_WIDTH - 62;
  const y = VIEW_HEIGHT - 54;
  const start = Math.PI * 0.75;
  const sweep = Math.PI * 1.5;
  context.save();
  context.fillStyle = "rgba(20, 24, 36, 0.55)";
  context.beginPath();
  context.arc(x, y, 46, 0, Math.PI * 2);
  context.fill();
  context.lineCap = "round";
  context.lineWidth = 7;
  context.strokeStyle = "rgba(255, 255, 255, 0.2)";
  context.beginPath();
  context.arc(x, y, 36, start, start + sweep);
  context.stroke();
  // Full at a strong boost (150); purple when boosting, green otherwise.
  context.strokeStyle = me.kart.boost > 0 ? "#c4b5fd" : "#86efac";
  context.beginPath();
  context.arc(x, y, 36, start, start + sweep * Math.min(1, speed / 150));
  context.stroke();
  context.fillStyle = "#ffffff";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = "700 26px Fredoka, system-ui, sans-serif";
  context.fillText(String(speed), x, y - 2);
  context.font = "600 10px system-ui, sans-serif";
  context.fillStyle = "rgba(255, 255, 255, 0.8)";
  context.fillText("km/h", x, y + 18);
  context.restore();
}

/** The race clock and lap at the top, and your place in big letters at the bottom left. */
function drawRaceInfo(context: CanvasRenderingContext2D, race: Race, me: Racer): void {
  context.save();
  const time = race.phase === "countdown" ? "0:00.0" : formatTime(me.finishedAt ?? race.clock);
  const label = `Lap ${currentLap(race, me)}/${race.laps}   ${time}`;
  context.font = "700 17px Fredoka, system-ui, sans-serif";
  const width = context.measureText(label).width + 28;
  context.fillStyle = "rgba(20, 24, 36, 0.55)";
  context.beginPath();
  context.roundRect(VIEW_WIDTH / 2 - width / 2, 10, width, 32, 16);
  context.fill();
  context.fillStyle = "#ffffff";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(label, VIEW_WIDTH / 2, 27);

  const place = ordinal(placeOf(race, me));
  context.textAlign = "left";
  context.textBaseline = "alphabetic";
  context.font = "800 46px Fredoka, system-ui, sans-serif";
  context.lineWidth = 6;
  context.strokeStyle = "rgba(20, 24, 36, 0.6)";
  context.strokeText(place, 16, VIEW_HEIGHT - 16);
  context.fillStyle = placeOf(race, me) === 1 ? "#fde68a" : "#ffffff";
  context.fillText(place, 16, VIEW_HEIGHT - 16);
  context.restore();
}

function drawCountdown(context: CanvasRenderingContext2D, race: Race): void {
  let text = "";
  if (race.phase === "countdown") text = String(Math.max(1, Math.ceil(race.countdown)));
  else if (race.phase === "racing" && race.clock < 0.9) text = "GO!";
  if (!text) return;
  const progress = race.phase === "countdown" ? race.countdown % 1 : race.clock / 0.9;
  context.save();
  context.globalAlpha = race.phase === "racing" ? 1 - progress : 0.6 + 0.4 * (1 - progress);
  context.font = `800 ${88 + (race.phase === "countdown" ? progress * 24 : 0)}px Fredoka, system-ui, sans-serif`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.lineWidth = 8;
  context.strokeStyle = "rgba(0, 0, 0, 0.4)";
  context.strokeText(text, VIEW_WIDTH / 2, VIEW_HEIGHT / 2 - 30);
  context.fillStyle = race.phase === "racing" ? "#86efac" : "#ffffff";
  context.fillText(text, VIEW_WIDTH / 2, VIEW_HEIGHT / 2 - 30);
  context.restore();
}

/** The drift charge (seconds) at which the bar turns purple, past the strong boost's orange. */
export const PURPLE_DRIFT = LONG_DRIFT + 0.8;
/** A drift this short hasn't charged anything yet. */
const MIN_CHARGE = 0.2;

export type DriftTier = 0 | 1 | 2 | 3;

/** 0 while the drift is barely started, then 1 (blue) for the short boost, 2 (orange) for the strong one, and 3 (purple) for holding it longer. */
export function driftTier(charge: number): DriftTier {
  if (charge >= PURPLE_DRIFT) return 3;
  if (charge >= LONG_DRIFT) return 2;
  if (charge >= SHORT_DRIFT) return 1;
  return 0;
}

export const DRIFT_TIER_COLORS: Record<DriftTier, string> = { 0: "#d1d5db", 1: "#38bdf8", 2: "#fb923c", 3: "#c084fc" };

/** How full the drift bar is, from 0 to 1. */
export const driftFill = (charge: number): number => Math.min(1, Math.max(0, charge) / PURPLE_DRIFT);

/** The drift bar under the kart, shown while you're drifting; it fills and changes color as the boost gets stronger. */
function drawDriftBar(context: CanvasRenderingContext2D, me: Racer): void {
  if (me.kart.driftSide === 0 || me.kart.driftCharge < MIN_CHARGE) return;
  const width = 150;
  const height = 10;
  const x = VIEW_WIDTH / 2 - width / 2;
  const y = VIEW_HEIGHT - 28;
  const tier = driftTier(me.kart.driftCharge);
  context.save();
  context.fillStyle = "rgba(20, 24, 36, 0.6)";
  context.beginPath();
  context.roundRect(x - 3, y - 3, width + 6, height + 6, 8);
  context.fill();
  context.fillStyle = DRIFT_TIER_COLORS[tier];
  context.beginPath();
  context.roundRect(x, y, Math.max(height, width * driftFill(me.kart.driftCharge)), height, 5);
  context.fill();
  // Marks where the blue and orange boosts begin.
  context.fillStyle = "rgba(255, 255, 255, 0.8)";
  for (const mark of [SHORT_DRIFT, LONG_DRIFT]) context.fillRect(x + width * driftFill(mark) - 1, y, 2, height);
  context.restore();
}

/** What the wrong-way check remembers between frames. */
export interface WrongWayState {
  /** Where the player was along the track last frame, or null at the start. */
  lastProgress: number | null;
  /** Smoothed speed along the track in units per second; negative means backward. */
  rate: number;
  active: boolean;
}

export const newWrongWayState = (): WrongWayState => ({ lastProgress: null, rate: 0, active: false });

/** It turns on once you've been going backward this fast, and off only after you're clearly going forward again. */
const WRONG_WAY_ON = -35;
const WRONG_WAY_OFF = 10;

/**
 * Decides whether the player is going the wrong way, from how their progress along the track changes. The speed is
 * smoothed, and the on and off thresholds differ (hysteresis), so a bump or a quick spin doesn't make the warning flicker.
 */
export function nextWrongWay(state: WrongWayState, progress: number, seconds: number): WrongWayState {
  if (state.lastProgress === null || seconds <= 0) return { ...state, lastProgress: progress };
  const instant = (progress - state.lastProgress) / seconds;
  const rate = state.rate + (instant - state.rate) * Math.min(1, seconds * 5);
  const active = state.active ? rate < WRONG_WAY_OFF : rate < WRONG_WAY_ON;
  return { lastProgress: progress, rate, active };
}

/** How long the FINAL LAP banner and the new-best-lap toast stay up. */
const BANNER_SECONDS = 2.4;
const TOAST_SECONDS = 3;

/** Everything the HUD remembers from frame to frame. */
export interface HudState {
  /** The best lap on this track so far in milliseconds, 0 if none; the game saves it when the race ends. */
  bestLapMs: number;
  /** How many of your laps have been looked at, to notice a new one. */
  lapsSeen: number;
  finalLapShown: boolean;
  finalLapLeft: number;
  toast: { text: string; left: number } | null;
  wrongWay: WrongWayState;
  /** Seconds of racing so far, for things that pulse. */
  time: number;
}

export function createHudState(bestLapMs: number): HudState {
  return { bestLapMs, lapsSeen: 0, finalLapShown: false, finalLapLeft: 0, toast: null, wrongWay: newWrongWayState(), time: 0 };
}

/** The text of the new-best-lap toast. */
export const bestLapToast = (lapSeconds: number): string => `New best lap! ${formatTime(lapSeconds)}`;

/** Moves the HUD's memory forward by one frame of the race. Call it only while the race is running (not paused). */
export function updateHud(hud: HudState, race: Race, seconds: number): void {
  const me = race.racers.find((racer) => racer.isPlayer)!;
  hud.time += seconds;
  hud.finalLapLeft = Math.max(0, hud.finalLapLeft - seconds);
  if (hud.toast) {
    hud.toast.left -= seconds;
    if (hud.toast.left <= 0) hud.toast = null;
  }
  hud.wrongWay =
    race.phase === "racing" && me.finishedAt === null ? nextWrongWay(hud.wrongWay, me.progress, seconds) : newWrongWayState();

  if (me.lapTimes.length > hud.lapsSeen) {
    const lapSeconds = me.lapTimes[me.lapTimes.length - 1];
    hud.lapsSeen = me.lapTimes.length;
    const lapMs = Math.round(lapSeconds * 1000);
    if (hud.bestLapMs === 0 || lapMs < hud.bestLapMs) {
      hud.bestLapMs = lapMs;
      hud.toast = { text: bestLapToast(lapSeconds), left: TOAST_SECONDS };
    }
  }
  if (!hud.finalLapShown && race.laps > 1 && me.finishedAt === null && me.lapsDone === race.laps - 1) {
    hud.finalLapShown = true;
    hud.finalLapLeft = BANNER_SECONDS;
  }
}

/** A line of big text with a dark outline, centered at (VIEW_WIDTH / 2, y). */
function drawBanner(context: CanvasRenderingContext2D, text: string, y: number, color: string, size: number, alpha = 1): void {
  context.save();
  context.globalAlpha = alpha;
  context.font = `800 ${size}px Fredoka, system-ui, sans-serif`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.lineJoin = "round";
  context.lineWidth = 7;
  context.strokeStyle = "rgba(20, 24, 36, 0.7)";
  context.strokeText(text, VIEW_WIDTH / 2, y);
  context.fillStyle = color;
  context.fillText(text, VIEW_WIDTH / 2, y);
  context.restore();
}

/** The messages in the middle of the screen: wrong way, final lap, and a new best lap. */
function drawAlerts(context: CanvasRenderingContext2D, hud: HudState): void {
  if (hud.wrongWay.active) {
    const blink = 0.55 + 0.45 * Math.sin(hud.time * 9);
    drawBanner(context, "WRONG WAY", 118, "#fca5a5", 38, blink);
  }
  if (hud.finalLapLeft > 0) {
    const slide = Math.min(1, (BANNER_SECONDS - hud.finalLapLeft) * 6);
    drawBanner(context, "FINAL LAP", 158, "#fde68a", 44, Math.min(1, hud.finalLapLeft * 2) * slide);
  }
  if (hud.toast) {
    drawBanner(context, hud.toast.text, VIEW_HEIGHT - 70, "#bbf7d0", 22, Math.min(1, hud.toast.left));
  }
}

/** Draws the flat screen for one frame, over the 3D race. `hud` carries the drift, wrong-way and banner memory (see `updateHud`). */
export function drawHud(
  context: CanvasRenderingContext2D,
  race: Race,
  paths: TrackPaths,
  notice: { text: string; age: number } | null,
  hud: HudState = createHudState(0),
): void {
  context.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  const me = race.racers.find((racer) => racer.isPlayer)!;
  drawMinimap(context, race, paths);
  drawItemSlot(context, me, hud.time);
  drawLeaderboard(context, race);
  drawRaceInfo(context, race, me);
  drawSpeedometer(context, me);
  drawDriftBar(context, me);
  drawCountdown(context, race);
  drawAlerts(context, hud);
  if (notice) {
    context.save();
    context.globalAlpha = Math.max(0, 1 - notice.age / 1.6);
    context.font = "700 24px Fredoka, system-ui, sans-serif";
    context.textAlign = "center";
    context.lineWidth = 5;
    context.strokeStyle = "rgba(0, 0, 0, 0.45)";
    const y = 78 - Math.min(notice.age, 1) * 12;
    context.strokeText(notice.text, VIEW_WIDTH / 2, y);
    context.fillStyle = "#ffffff";
    context.fillText(notice.text, VIEW_WIDTH / 2, y);
    context.restore();
  }
}
