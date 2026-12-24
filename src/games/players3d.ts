// The Squish toys as 3D basketball players: standing up, with arms that reach, feet that
// step, and the same heads as the Squish toys.

import { CapsuleGeometry, Group, type Mesh, type MeshStandardMaterial, type Object3D } from "three";
import { ToyBuilder, buildToyHead } from "../toys3d";
import type { ToyId } from "../toyInfo";
import type { Vec3 } from "./physics";

/** The players are built about 2.1 units tall, then shrunk to fit the court. */
const PLAYER_SCALE = 0.95;

/**
 * A spot next to a character, `forward` of it and `up` from its feet, measured in
 * fiftieths of a unit (so a raised hand is about { forward: 26, up: 70 }).
 */
export interface Reach {
  forward: number;
  up: number;
}

export const REACH_UNITS = 50;

export interface Pose {
  /** Where its feet are. */
  position: Vec3;
  /** Which way it faces, in radians: 0 faces the camera (+z), π/2 faces the hoop (+x). */
  heading: number;
  /** 0 to 1: how squashed it is from landing. */
  squash: number;
  /** Advances while running; drives the steps and the bounce. */
  runPhase: number;
  running: boolean;
  blinking: boolean;
  /** Forward tilt in radians: forward when running, back when sulking. */
  lean: number;
  /** 0 to 1: how stretched tall it is, rising in a jump. */
  stretch: number;
  /** Seconds of game time, for breathing and tail wags. */
  time: number;
  /** Where its right and left hands reach. */
  frontHand: Reach;
  backHand: Reach;
}

interface Look {
  fur: number;
  belly: number | null;
  headScale: number;
  flippers?: boolean;
  tail?: (build: ToyBuilder) => Object3D;
}

const LOOKS: Record<ToyId, Look> = {
  glowy: { fur: 0xc8f2a6, belly: null, headScale: 0.62 },
  puppy: {
    fur: 0xf3dcc0,
    belly: 0xfaebd7,
    headScale: 0.82,
    tail: (build) => {
      const tail = build.plush(0xc89f7a, [1, 1, 1], [0, 0.18, 0], new CapsuleGeometry(0.08, 0.3, 8, 16));
      tail.rotation.x = -0.7;
      return tail;
    },
  },
  seal: {
    fur: 0xdfe6ef,
    belly: 0xf8fafc,
    headScale: 0.86,
    flippers: true,
    tail: (build) => {
      const tail = new Group();
      for (const side of [-1, 1]) {
        const flipper = build.plush(0xdfe6ef, [0.2, 0.06, 0.16], [0.14 * side, -0.25, -0.05]);
        flipper.rotation.y = 0.6 * side;
        tail.add(flipper);
      }
      return tail;
    },
  },
  otter: {
    fur: 0xb98a6a,
    belly: 0xf1e2cf,
    headScale: 0.86,
    tail: (build) => {
      const tail = build.plush(0xb98a6a, [0.18, 0.07, 0.42], [0, 0, -0.3]);
      tail.rotation.x = 0.5;
      return tail;
    },
  },
};

export interface Player3D {
  /** Positioned at the feet and turned the way the character faces. */
  group: Group;
  /** Leans, squashes, and stretches. */
  body: Group;
  head: Group;
  eyes: Mesh[];
  /** Index 0 is the character's right arm (local -x), 1 its left (local +x). */
  arms: [Group, Group];
  feet: [Mesh, Mesh];
  tail: Object3D | null;
  materials: MeshStandardMaterial[];
}

/** Builds a standing, posable version of a toy. */
export function buildPlayer(toy: ToyId): Player3D {
  const look = LOOKS[toy];
  const build = new ToyBuilder();
  const group = new Group();
  const body = new Group();
  body.scale.setScalar(PLAYER_SCALE);
  group.add(body);

  body.add(build.plush(look.fur, [0.56, 0.6, 0.5], [0, 0.62, 0]));
  if (look.belly !== null) body.add(build.plush(look.belly, [0.38, 0.42, 0.2], [0, 0.58, 0.36]));

  const feet = [-1, 1].map((side) => {
    const foot = build.plush(look.fur, look.flippers ? [0.22, 0.08, 0.3] : [0.18, 0.12, 0.26], [0.24 * side, 0.1, 0.08]);
    body.add(foot);
    return foot;
  }) as [Mesh, Mesh];

  // Arms hang from a shoulder pivot, so turning the pivot swings the whole arm.
  const arms = [-1, 1].map((side) => {
    const shoulder = new Group();
    shoulder.position.set(0.5 * side, 0.92, 0.05);
    const arm = build.plush(look.fur, [1, 1, 1], [0, -0.26, 0], new CapsuleGeometry(0.11, 0.36, 8, 16));
    const hand = look.flippers
      ? build.plush(look.fur, [0.1, 0.24, 0.06], [0, -0.55, 0])
      : build.plush(look.fur, [0.13, 0.13, 0.13], [0, -0.52, 0]);
    shoulder.add(arm, hand);
    body.add(shoulder);
    return shoulder;
  }) as [Group, Group];

  let tail: Object3D | null = null;
  if (look.tail) {
    const tailPivot = new Group();
    tailPivot.position.set(0, 0.35, -0.42);
    tailPivot.add(look.tail(build));
    body.add(tailPivot);
    tail = tailPivot;
  }

  const { head, eyes } = buildToyHead(toy, build);
  for (const eye of eyes) eye.userData.openHeight = eye.scale.y;
  head.position.set(0, 1.42, 0.04);
  head.scale.setScalar(look.headScale);
  body.add(head);

  if (toy === "glowy") {
    // Glowy glows softly even with the lights on.
    for (const material of build.bodyMaterials) {
      material.emissive.setHex(0x9be36a);
      material.emissiveIntensity = 0.18;
    }
  }
  return { group, body, head, eyes, arms, feet, tail, materials: build.bodyMaterials };
}

/** Turns an arm pivot so the arm points from the shoulder toward `hand`. */
function aimArm(arm: Group, shoulder: Reach, hand: Reach): void {
  arm.rotation.x = Math.atan2(-(hand.forward - shoulder.forward), -(hand.up - shoulder.up));
  // Hold the arm out from the body a little so it doesn't sink into it.
  arm.rotation.z = arm.position.x > 0 ? 0.18 : -0.18;
}

const RIGHT_SHOULDER: Reach = { forward: 8, up: 34 };
const LEFT_SHOULDER: Reach = { forward: -6, up: 36 };

/** Poses a player: places and turns it, leans and squashes it, and moves its arms, feet, tail, and eyes. */
export function posePlayer(player: Player3D, pose: Pose): void {
  const bounce = pose.running ? Math.abs(Math.sin(pose.runPhase)) * 0.06 : 0;
  player.group.position.set(pose.position.x, pose.position.y + bounce, pose.position.z);
  player.group.rotation.y = pose.heading;
  player.body.rotation.x = pose.lean;
  const breathe = pose.running ? 0 : Math.sin(pose.time * 3) * 0.02;
  const wide = 1 + pose.squash * 0.18 - pose.stretch * 0.1;
  player.body.scale.set(PLAYER_SCALE * wide, PLAYER_SCALE * (1 - pose.squash * 0.18 + pose.stretch * 0.14 + breathe), PLAYER_SCALE * wide);

  const [right, left] = player.arms;
  aimArm(right, RIGHT_SHOULDER, pose.frontHand);
  aimArm(left, LEFT_SHOULDER, pose.backHand);

  const step = pose.running ? Math.sin(pose.runPhase) * 0.14 : 0;
  player.feet[0].position.z = 0.08 + step;
  player.feet[1].position.z = 0.08 - step;
  if (player.tail) player.tail.rotation.y = Math.sin(pose.time * (pose.running ? 14 : 4)) * (pose.running ? 0.5 : 0.25);
  player.head.rotation.z = pose.running ? Math.sin(pose.runPhase * 2) * 0.04 : 0;
  for (const eye of player.eyes) eye.scale.y = (eye.userData.openHeight as number) * (pose.blinking ? 0.2 : 1);
}

/** The heading that faces from one point toward another along the floor. */
export function headingToward(from: Vec3, to: Vec3): number {
  return Math.atan2(to.x - from.x, to.z - from.z);
}

/** Turns `current` toward `target` the shorter way around, easing in over time. A lower `rate` turns more lazily. */
export function turnToward(current: number, target: number, seconds: number, rate = 12): number {
  const difference = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + difference * Math.min(1, seconds * rate);
}

/** Where a reach (like a hand) is in the world, for a character standing at `position` facing `heading`. */
export function reachInWorld(position: Vec3, heading: number, reach: Reach): Vec3 {
  const forward = reach.forward / REACH_UNITS;
  return { x: position.x + Math.sin(heading) * forward, y: position.y + reach.up / REACH_UNITS, z: position.z + Math.cos(heading) * forward };
}
