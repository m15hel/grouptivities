// The parts of a live head-to-head match that don't touch the database: what gets sent
// between the two players, how the other player's moves are smoothed, and who won.

import type { ToyId } from "../toyInfo";
import type { Ball } from "./physics";
import type { Pose } from "./players3d";

/** How many times a second each player sends their position, ball, and score. */
export const SEND_PER_SECOND = 6;
/** A match nobody has joined after this long is treated as abandoned and not listed. */
export const OPEN_MATCH_MAX_AGE_MS = 10 * 60 * 1000;

/** A match as it appears in the group's list and when it's started. */
export interface MatchInfo {
  id: string;
  hostUid: string;
  hostName: string;
  hostToy: ToyId;
  /** Empty until someone joins. */
  guestUid: string;
  guestName: string;
  guestToy: ToyId;
  status: "waiting" | "playing" | "finished";
  createdAt: Date;
}

/** Someone else's character, as seen from the other side of the match. */
export interface Opponent {
  uid: string;
  name: string;
  toy: ToyId;
}

/** One player's body, small enough to send many times a second. Heights and distances are in game units. */
export interface WirePose {
  x: number;
  y: number;
  z: number;
  heading: number;
  squash: number;
  runPhase: number;
  running: boolean;
  blinking: boolean;
  lean: number;
  stretch: number;
  /** The right and left hands: how far forward and how high. */
  frontForward: number;
  frontUp: number;
  backForward: number;
  backUp: number;
}

export interface WireBall {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** In the player's hands (as opposed to flying). */
  held: boolean;
}

/** Everything one player sends about themselves. */
export interface LiveState {
  pose: WirePose;
  ball: WireBall;
  score: number;
  /** Their 60 seconds are up. */
  done: boolean;
}

const round = (value: number) => Math.round(value * 100) / 100;

/** Packs a player's pose, ball, and score for sending. */
export function toLiveState(pose: Pose, ball: Ball, ballHeld: boolean, score: number, done: boolean): LiveState {
  return {
    pose: {
      x: round(pose.position.x),
      y: round(pose.position.y),
      z: round(pose.position.z),
      heading: round(pose.heading),
      squash: round(pose.squash),
      runPhase: round(pose.runPhase),
      running: pose.running,
      blinking: pose.blinking,
      lean: round(pose.lean),
      stretch: round(pose.stretch),
      frontForward: round(pose.frontHand.forward),
      frontUp: round(pose.frontHand.up),
      backForward: round(pose.backHand.forward),
      backUp: round(pose.backHand.up),
    },
    ball: { x: round(ball.x), y: round(ball.y), z: round(ball.z), vx: round(ball.vx), vy: round(ball.vy), vz: round(ball.vz), held: ballHeld },
    score,
    done,
  };
}

const finite = (value: unknown, fallback = 0): number => (typeof value === "number" && Number.isFinite(value) ? value : fallback);

/** Unpacks what the other player sent, ignoring anything that isn't a number so a bad packet can't break the game. */
export function fromLiveState(raw: unknown, time: number): { pose: Pose; ball: Ball; ballHeld: boolean; score: number; done: boolean } | null {
  const data = raw as Partial<LiveState> | null;
  if (!data || typeof data !== "object" || !data.pose || !data.ball) return null;
  const p = data.pose;
  const b = data.ball;
  return {
    pose: {
      position: { x: finite(p.x), y: Math.max(0, finite(p.y)), z: finite(p.z) },
      heading: finite(p.heading),
      squash: finite(p.squash),
      runPhase: finite(p.runPhase),
      running: p.running === true,
      blinking: p.blinking === true,
      lean: finite(p.lean),
      stretch: finite(p.stretch),
      time,
      frontHand: { forward: finite(p.frontForward), up: finite(p.frontUp) },
      backHand: { forward: finite(p.backForward), up: finite(p.backUp) },
    },
    ball: { x: finite(b.x), y: finite(b.y), z: finite(b.z), vx: finite(b.vx), vy: finite(b.vy), vz: finite(b.vz), r: 0 },
    ballHeld: b.held === true,
    score: Math.max(0, Math.floor(finite(data.score))),
    done: data.done === true,
  };
}

/** The shorter way around from one heading to another, in radians. */
function angleBetween(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

/**
 * Eases the other player's character toward the latest thing they sent, so it glides
 * between updates instead of jumping. Returns a new pose; the inputs aren't changed.
 */
export function blendPose(current: Pose, target: Pose, seconds: number): Pose {
  const amount = Math.min(1, seconds * 14);
  const toward = (from: number, to: number) => from + (to - from) * amount;
  return {
    ...target,
    position: {
      x: toward(current.position.x, target.position.x),
      y: toward(current.position.y, target.position.y),
      z: toward(current.position.z, target.position.z),
    },
    heading: current.heading + angleBetween(current.heading, target.heading) * amount,
    lean: toward(current.lean, target.lean),
    squash: toward(current.squash, target.squash),
    stretch: toward(current.stretch, target.stretch),
    frontHand: { forward: toward(current.frontHand.forward, target.frontHand.forward), up: toward(current.frontHand.up, target.frontHand.up) },
    backHand: { forward: toward(current.backHand.forward, target.backHand.forward), up: toward(current.backHand.up, target.backHand.up) },
  };
}

/** Whether a match in the list is still worth showing: waiting for someone, and recent. */
export function isOpenMatch(match: MatchInfo, now: Date, hostUid?: string): boolean {
  return match.status === "waiting" && match.guestUid === "" && match.hostUid !== hostUid && now.getTime() - match.createdAt.getTime() < OPEN_MATCH_MAX_AGE_MS;
}

/** The headline for the end of a match. */
export function resultHeadline(mine: number, theirs: number, theirName: string): string {
  if (mine > theirs) return "You win!";
  if (mine < theirs) return `${theirName} wins!`;
  return "It's a tie!";
}
