import { describe, expect, it } from "vitest";
import type { Ball } from "./physics";
import type { Pose } from "./players3d";
import { blendPose, fromLiveState, isOpenMatch, resultHeadline, toLiveState, type MatchInfo } from "./versusSync";

const pose: Pose = {
  position: { x: 1.234, y: 0.5, z: -2.5 },
  heading: 0.9,
  squash: 0.2,
  runPhase: 3.456,
  running: true,
  blinking: false,
  lean: 0.12,
  stretch: 0.3,
  time: 5,
  frontHand: { forward: 26, up: 70 },
  backHand: { forward: 18, up: 72 },
};
const ball: Ball = { x: 1, y: 2, z: 3, vx: 4, vy: 5, vz: 6, r: 0.24 };

describe("sending a player's state", () => {
  it("sends what the other side needs to draw the player and ball, with the score", () => {
    const wire = toLiveState(pose, ball, false, 7, false);
    const back = fromLiveState(wire, 9)!;
    expect(back.pose.position).toEqual({ x: 1.23, y: 0.5, z: -2.5 });
    expect(back.pose.running).toBe(true);
    expect(back.pose.frontHand).toEqual({ forward: 26, up: 70 });
    expect(back.pose.time).toBe(9);
    expect(back.ball).toMatchObject({ x: 1, y: 2, z: 3, vx: 4, vy: 5, vz: 6 });
    expect(back.ballHeld).toBe(false);
    expect(back.score).toBe(7);
    expect(back.done).toBe(false);
  });

  it("ignores a broken or missing packet instead of breaking the game", () => {
    expect(fromLiveState(null, 0)).toBeNull();
    expect(fromLiveState({}, 0)).toBeNull();
    const messy = fromLiveState({ pose: { x: "far", y: -4, z: NaN }, ball: { x: Infinity }, score: -3 }, 0)!;
    expect(messy.pose.position).toEqual({ x: 0, y: 0, z: 0 });
    expect(messy.ball.x).toBe(0);
    expect(messy.score).toBe(0);
  });
});

describe("smoothing the other player's moves", () => {
  it("glides toward where they are instead of jumping", () => {
    const start = { ...pose, position: { x: 0, y: 0, z: 0 } };
    const target = { ...pose, position: { x: 10, y: 0, z: 0 } };
    const next = blendPose(start, target, 1 / 60);
    expect(next.position.x).toBeGreaterThan(0);
    expect(next.position.x).toBeLessThan(10);
  });

  it("turns the short way around", () => {
    const start = { ...pose, heading: Math.PI - 0.1 };
    const target = { ...pose, heading: -Math.PI + 0.1 };
    const next = blendPose(start, target, 1);
    // Straight to the target through the near side, not all the way back around.
    expect(Math.abs(Math.sin(next.heading - target.heading))).toBeLessThan(0.01);
  });
});

describe("the group's open matches", () => {
  const match: MatchInfo = {
    id: "m1",
    hostUid: "pat",
    hostName: "Pat",
    hostToy: "seal",
    guestUid: "",
    guestName: "",
    guestToy: "otter",
    status: "waiting",
    createdAt: new Date("2026-10-14T12:00:00Z"),
  };
  const soon = new Date("2026-10-14T12:02:00Z");

  it("lists a match someone is waiting in, for everyone but the person who started it", () => {
    expect(isOpenMatch(match, soon, "me")).toBe(true);
    expect(isOpenMatch(match, soon, "pat")).toBe(false);
  });

  it("doesn't list matches already started, finished, or abandoned long ago", () => {
    expect(isOpenMatch({ ...match, status: "playing", guestUid: "sam" }, soon, "me")).toBe(false);
    expect(isOpenMatch({ ...match, status: "finished" }, soon, "me")).toBe(false);
    expect(isOpenMatch(match, new Date("2026-10-14T13:00:00Z"), "me")).toBe(false);
  });
});

describe("the result", () => {
  it("says who won", () => {
    expect(resultHeadline(10, 8, "Pat")).toBe("You win!");
    expect(resultHeadline(6, 8, "Pat")).toBe("Pat wins!");
    expect(resultHeadline(8, 8, "Pat")).toBe("It's a tie!");
  });
});
