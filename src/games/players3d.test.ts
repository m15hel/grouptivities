import { describe, expect, it } from "vitest";
import { TOY_IDS } from "../toyInfo";
import { buildPlayer, headingToward, posePlayer, reachInWorld, turnToward, type Pose } from "./players3d";

const standing: Pose = {
  position: { x: 0, y: 0, z: 0 },
  heading: 0,
  squash: 0,
  runPhase: 0,
  running: false,
  blinking: false,
  lean: 0,
  stretch: 0,
  time: 0,
  frontHand: { forward: 14, up: 20 },
  backHand: { forward: -12, up: 22 },
};

describe("3D basketball players", () => {
  it.each(TOY_IDS)("builds a %s with two arms, two feet, and eyes that can blink", (id) => {
    const player = buildPlayer(id);
    expect(player.arms).toHaveLength(2);
    expect(player.feet).toHaveLength(2);
    expect(player.eyes.length).toBeGreaterThan(0);
    const openHeight = player.eyes[0].scale.y;
    posePlayer(player, { ...standing, blinking: true });
    expect(player.eyes[0].scale.y).toBeLessThan(openHeight);
  });

  it("stands where it's told and faces the way it's told", () => {
    const player = buildPlayer("otter");
    posePlayer(player, { ...standing, position: { x: 2, y: 0, z: -1 }, heading: Math.PI / 2 });
    expect(player.group.position.x).toBe(2);
    expect(player.group.position.z).toBe(-1);
    expect(player.group.rotation.y).toBeCloseTo(Math.PI / 2);
  });

  it("raises an arm reaching up to shoot", () => {
    const player = buildPlayer("puppy");
    posePlayer(player, { ...standing, frontHand: { forward: 26, up: 70 } });
    // Pointing up means the arm has swung most of the way around from hanging down.
    expect(Math.abs(player.arms[0].rotation.x)).toBeGreaterThan(2.5);
  });
});

describe("facing and reaching", () => {
  it("faces the hoop side when the hoop is to the right", () => {
    expect(headingToward({ x: 0, y: 0, z: 0 }, { x: 5, y: 4, z: 0 })).toBeCloseTo(Math.PI / 2);
  });

  it("turns the short way around", () => {
    // From just left of straight back to just right of it: a small turn, not a full spin.
    const turned = turnToward(Math.PI - 0.1, -Math.PI + 0.1, 1);
    expect(Math.abs(Math.sin(turned) - Math.sin(-Math.PI + 0.1))).toBeLessThan(0.01);
  });

  it("turns more lazily when asked to, but still ends up facing the same way", () => {
    const quick = turnToward(0, 1, 0.05);
    const lazy = turnToward(0, 1, 0.05, 6);
    expect(lazy).toBeGreaterThan(0);
    expect(lazy).toBeLessThan(quick);
    let heading = 0;
    for (let i = 0; i < 200; i++) heading = turnToward(heading, 1, 0.05, 6);
    expect(heading).toBeCloseTo(1, 3);
  });

  it("puts a raised hand in front of a character facing the hoop", () => {
    const hand = reachInWorld({ x: 1, y: 0, z: 2 }, Math.PI / 2, { forward: 25, up: 80 });
    expect(hand.x).toBeCloseTo(1.5);
    expect(hand.y).toBeCloseTo(1.6);
    expect(hand.z).toBeCloseTo(2);
  });
});
