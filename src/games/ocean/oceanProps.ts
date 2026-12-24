// Everything in "Gulp" that moves: the hands and their straw, the stream and whirlpool, treasure,
// the merchant, sparkle bursts and the plug. Only builds three.js objects (no renderer, no textures, no DOM).

import * as THREE from "three";
import { createKit, named, part, spanBetween, UP, type Kit } from "./oceanKit";
import { drinkPace } from "./oceanPace";
import { createStraws, onStraw, STRAW_TAIL, STRAW_TIP } from "./oceanStraws";
import { heightAt, MERCHANT_STALL, PLUG, SPAWN } from "./oceanTerrain";
import type { OceanFrame, OceanProps, OceanView, Point, TreasureKind } from "./oceanTypes";

export const SPARKLE_SECONDS = 0.9;
const SPARKLE_POOL = 4;
const SPARKS_PER_BURST = 16;
const DROPLET_COUNT = 28;
const STREAM_SEGMENTS = 14;
const GLOW_FROM_STRAW = 6;
/** How high the whirlpool floats over the sea, so small waves don't swallow it. */
const WHIRLPOOL_LIFT = 0.08;

export interface StrawLook {
  /** Thickness where the hands hold it. */
  radius: number;
  /** How thick the stream of water starts, always wider than the straw. */
  mouthRadius: number;
  glow: boolean;
}

/** The size of the straw in hand: each upgrade is thicker. Their shapes are in oceanStraws.ts. */
export function strawLook(strawIndex: number): StrawLook {
  const level = Math.min(7, Math.max(0, Math.floor(strawIndex)));
  const radius = 0.016 + level * 0.0045;
  return { radius, mouthRadius: radius * (1.25 + level * 0.09), glow: level >= GLOW_FROM_STRAW };
}

/** Radius in meters of the whirlpool, from a tiny ripple (swirl 0) to a huge one (swirl 1). */
export function whirlpoolRadius(swirl: number): number {
  const amount = Math.min(1, Math.max(0, swirl));
  return 0.35 + 3.4 * amount ** 1.3;
}

/** Where a point given in camera space is in the world, for a camera at this view. */
export function cameraToWorld(view: OceanView, local: THREE.Vector3, target = new THREE.Vector3()): THREE.Vector3 {
  // Positive view yaw turns right, which is a negative rotation about y in three.js.
  const turn = new THREE.Euler(view.pitch, -view.yaw, 0, "YXZ");
  return target.copy(local).applyEuler(turn).add(new THREE.Vector3(view.position.x, view.position.y, view.position.z));
}

/** A tube of radius 1 and height 1 with red and white candy-cane stripes painted on its faces. */
function stripedTube(): THREE.BufferGeometry {
  const around = 16;
  const rows = 24;
  const tube = new THREE.CylinderGeometry(1, 1, 1, around, rows, true).toNonIndexed();
  const positions = tube.getAttribute("position");
  const colors = new Float32Array(positions.count * 3);
  const red = new THREE.Color(0xe8283c);
  const white = new THREE.Color(0xfff6ee);
  for (let start = 0; start < positions.count; start += 3) {
    let x = 0;
    let y = 0;
    let z = 0;
    for (let corner = start; corner < start + 3; corner++) {
      x += positions.getX(corner) / 3;
      y += positions.getY(corner) / 3;
      z += positions.getZ(corner) / 3;
    }
    // Two stripes wind around the tube; a whole number of turns lets neighbouring tubes join up.
    const turn = Math.atan2(x, z) / (Math.PI * 2) + 0.5;
    const band = Math.floor((turn * 2 + (y + 0.5) * 6) * 2);
    const color = band % 2 === 0 ? red : white;
    for (let corner = start; corner < start + 3; corner++) color.toArray(colors, corner * 3);
  }
  tube.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return tube;
}

/** A flat spiral ribbon of outer radius 1, lying on the water and thinning toward both ends. */
function spiralArm(): THREE.BufferGeometry {
  const steps = 48;
  const points: number[] = [];
  const faces: number[] = [];
  for (let step = 0; step <= steps; step++) {
    const along = step / steps;
    const angle = along * Math.PI * 2.1;
    const radius = 0.16 + 0.84 * along;
    const half = 0.065 * Math.sin(Math.PI * (0.06 + 0.9 * along));
    for (const edge of [radius - half, radius + half]) {
      points.push(Math.cos(angle) * edge, 0, Math.sin(angle) * edge);
    }
    if (step < steps) {
      const base = step * 2;
      faces.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }
  const arm = new THREE.BufferGeometry();
  arm.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  arm.setIndex(faces);
  return arm;
}

/** A disc of radius 1 that is deep teal in the middle and turquoise at the edge: the hollow of the whirlpool. */
function hollowDisc(): THREE.BufferGeometry {
  const disc = new THREE.RingGeometry(0.001, 1, 36, 6);
  disc.rotateX(-Math.PI / 2);
  const positions = disc.getAttribute("position");
  const colors = new Float32Array(positions.count * 3);
  const deep = new THREE.Color(0x03495a);
  const shallow = new THREE.Color(0x38d6cf);
  const mixed = new THREE.Color();
  for (let index = 0; index < positions.count; index++) {
    const radius = Math.min(1, Math.hypot(positions.getX(index), positions.getZ(index)));
    mixed.copy(deep).lerp(shallow, radius).toArray(colors, index * 3);
  }
  disc.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return disc;
}

/** A six-pointed twinkle of size 1: a tiny cube with a long spike on each face. */
function twinkle(): THREE.BufferGeometry {
  const corners: number[] = [];
  const core = 0.13;
  // Going around a face this way keeps its triangles facing outward on the positive side.
  const around = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ];
  for (let axis = 0; axis < 3; axis++) {
    for (const direction of [-1, 1]) {
      const point = (along: number, first: number, second: number): number[] => {
        const result = [0, 0, 0];
        result[axis] = along;
        result[(axis + 1) % 3] = first;
        result[(axis + 2) % 3] = second;
        return result;
      };
      const ring = direction > 0 ? around : [...around].reverse();
      ring.forEach(([first, second], index) => {
        const [nextFirst, nextSecond] = ring[(index + 1) % ring.length];
        corners.push(
          ...point(direction, 0, 0),
          ...point(direction * core, first * core, second * core),
          ...point(direction * core, nextFirst * core, nextSecond * core),
        );
      });
    }
  }
  const star = new THREE.BufferGeometry();
  star.setAttribute("position", new THREE.Float32BufferAttribute(corners, 3));
  star.computeVertexNormals();
  return star;
}

/** A ribbed scallop fan standing upright, about 1 wide. */
function scallop(): THREE.BufferGeometry {
  const ribs = 16;
  const points: number[] = [0, 0, 0];
  const faces: number[] = [];
  for (let rib = 0; rib <= ribs; rib++) {
    const angle = (rib / ribs - 0.5) * Math.PI * 1.25;
    const ridge = rib % 2 === 0 ? 0.1 : -0.02;
    const reach = rib % 2 === 0 ? 0.68 : 0.6;
    points.push(Math.sin(angle) * reach, Math.cos(angle) * reach, ridge);
    if (rib < ribs) faces.push(0, rib + 1, rib + 2);
  }
  const fan = new THREE.BufferGeometry();
  fan.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  fan.setIndex(faces);
  fan.computeVertexNormals();
  return fan;
}

/** Builds one model per treasure kind; copies share their geometry and materials. */
function createTreasureModels(kit: Kit): Record<TreasureKind, THREE.Group> {
  const gold = kit.paint(0xffc928, 0.35);
  const paleGold = kit.paint(0xffe680, 0.45);
  const pink = kit.paint(0xff9a8b, 0.25);
  pink.side = THREE.DoubleSide;
  const cream = kit.paint(0xffe9cf, 0.2);
  const glass = kit.material(
    new THREE.MeshLambertMaterial({
      color: 0x39c47a,
      emissive: 0x12663c,
      transparent: true,
      opacity: 0.72,
      flatShading: true,
    }),
  );
  const cork = kit.paint(0xa86b32);
  const pearly = kit.paint(0xf6f4ff, 0.55);
  const oyster = kit.paint(0x9b8fc4);
  const ruby = kit.paint(0xe51f55, 0.4);
  const wood = kit.paint(0x94552a);
  const jade = kit.paint(0x22b887, 0.3);
  const dark = kit.paint(0x2b2033, 0);
  const chestGlow = kit.light(0xffd94a, 0.35, true);

  const ring = kit.geometry(new THREE.TorusGeometry(1, 0.12, 8, 20));
  const gem = kit.geometry(new THREE.OctahedronGeometry(1));
  const cup = kit.geometry(
    new THREE.LatheGeometry(
      [
        [0, 0],
        [0.3, 0.02],
        [0.26, 0.08],
        [0.07, 0.14],
        [0.07, 0.36],
        [0.13, 0.4],
        [0.3, 0.52],
        [0.34, 0.78],
        [0.28, 0.76],
        [0, 0.52],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
      14,
    ),
  );
  const lid = kit.geometry(new THREE.CylinderGeometry(0.3, 0.3, 1, 14, 1, false, 0, Math.PI));
  lid.rotateZ(Math.PI / 2);
  const glowCone = kit.geometry(new THREE.CylinderGeometry(0.62, 0.3, 0.8, 16, 1, true));

  const shell = named("shell");
  part(shell, kit.geometry(scallop()), pink, [0, 0.12, 0]);
  part(shell, kit.sphere, cream, [0, 0.12, 0], [0.17, 0.09, 0.09]);

  const coin = named("coin");
  part(coin, kit.cylinder, gold, [0, 0.45, 0], [0.38, 0.1, 0.38], [Math.PI / 2, 0, 0]);
  part(coin, ring, paleGold, [0, 0.45, 0], [0.33, 0.33, 0.55]);
  for (const side of [-1, 1]) part(coin, gem, paleGold, [0, 0.45, side * 0.06], [0.15, 0.2, 0.04]);

  const bottle = named("bottle");
  const tipped = named("tipped", bottle);
  tipped.position.y = 0.42;
  tipped.rotation.z = -0.55;
  part(tipped, kit.cylinder, glass, [0, -0.1, 0], [0.22, 0.5, 0.22]);
  part(tipped, kit.sphere, glass, [0, 0.15, 0], [0.22, 0.14, 0.22]);
  part(tipped, kit.cylinder, glass, [0, 0.33, 0], [0.085, 0.28, 0.085]);
  part(tipped, kit.cylinder, cork, [0, 0.52, 0], [0.095, 0.13, 0.095]);
  part(tipped, kit.cylinder, cream, [0, -0.1, 0], [0.1, 0.36, 0.1], [0, 0, 0.2]);

  const pearl = named("pearl");
  part(pearl, kit.sphere, oyster, [0, 0.12, 0], [0.5, 0.13, 0.4]);
  part(pearl, kit.sphere, oyster, [0, 0.4, -0.38], [0.5, 0.11, 0.4], [1.15, 0, 0]);
  part(pearl, kit.sphere, pink, [0, 0.21, 0], [0.4, 0.06, 0.31]);
  part(pearl, kit.sphere, pearly, [0, 0.43, 0.02], [0.22, 0.22, 0.22]);

  const goblet = named("goblet");
  part(goblet, cup, gold, [0, 0.05, 0], [1.05, 1.05, 1.05]);
  part(goblet, ring, paleGold, [0, 0.86, 0], [0.34, 0.34, 0.34], [Math.PI / 2, 0, 0]);
  for (const side of [-1, 1]) part(goblet, gem, ruby, [0, 0.7, side * 0.34], [0.1, 0.13, 0.07]);

  const chest = named("chest");
  part(chest, kit.box, wood, [0, 0.3, 0], [1, 0.48, 0.6]);
  const hinge = named("lid", chest);
  hinge.position.set(0, 0.54, -0.3);
  hinge.rotation.x = -1.05;
  part(hinge, lid, wood, [0, 0, 0.3]);
  for (const x of [-0.36, 0.36]) {
    part(chest, kit.box, gold, [x, 0.3, 0], [0.1, 0.52, 0.64]);
    part(hinge, lid, gold, [x, 0.005, 0.3], [0.1, 1.04, 1.04]);
  }
  part(chest, kit.box, paleGold, [0, 0.43, 0.32], [0.18, 0.2, 0.05]);
  part(chest, kit.sphere, gold, [0, 0.53, 0], [0.44, 0.17, 0.25]);
  for (const [x, z] of [
    [-0.22, 0.08],
    [0.06, -0.06],
    [0.27, 0.07],
  ]) {
    part(chest, gem, x > 0 ? ruby : paleGold, [x, 0.7, z], [0.09, 0.11, 0.09]);
  }
  part(chest, glowCone, chestGlow, [0, 0.96, 0]);
  chest.scale.setScalar(1.2);

  const idol = named("idol");
  part(idol, kit.cylinder, gold, [0, 0.1, 0], [0.42, 0.2, 0.42]);
  part(idol, kit.box, jade, [0, 0.62, 0], [0.62, 0.84, 0.44]);
  part(idol, kit.box, jade, [0, 0.86, 0.23], [0.66, 0.13, 0.1]);
  part(idol, kit.box, jade, [0, 0.64, 0.26], [0.13, 0.3, 0.14]);
  part(idol, kit.box, dark, [0, 0.38, 0.23], [0.38, 0.14, 0.03]);
  part(idol, kit.box, cream, [0, 0.42, 0.25], [0.3, 0.05, 0.02]);
  for (const side of [-1, 1]) {
    part(idol, kit.sphere, paleGold, [side * 0.17, 0.74, 0.23], [0.09, 0.07, 0.05]);
    part(idol, kit.sphere, gold, [side * 0.38, 0.62, 0], [0.09, 0.2, 0.12]);
    part(idol, gem, gold, [side * 0.22, 1.16, 0], [0.09, 0.2, 0.09]);
  }
  part(idol, gem, ruby, [0, 1.22, 0], [0.15, 0.24, 0.15]);
  idol.scale.setScalar(1.15);

  return { shell, coin, bottle, pearl, goblet, chest, idol };
}

/** A rounded cartoon hand gripping the straw, with a yellow raincoat sleeve leaving toward `elbow`. */
function createHands(kit: Kit) {
  const skin = kit.paint(0xffc29a, 0.22);
  const coat = kit.paint(0xffd21f, 0.25);
  const trim = kit.paint(0xf29c0a, 0.2);
  const stripes = kit.material(
    new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x2a1414, side: THREE.DoubleSide }),
  );
  const glowSkin = kit.light(0x7ffcff, 0.3, true);
  const tube = kit.geometry(stripedTube());
  const glowShell = kit.geometry(new THREE.CylinderGeometry(1, 1, 1, 18, 1, true));
  // Fingers curl most of the way around the straw.
  const curl = kit.geometry(new THREE.TorusGeometry(0.043, 0.016, 8, 18, Math.PI * 1.45));
  const knob = kit.geometry(new THREE.CapsuleGeometry(1, 1.6, 4, 10));

  const root = named("hands");
  const rig = named("rig", root);
  const straw = named("straw", rig);
  const straws = createStraws(kit, straw, (index) => strawLook(index).radius);
  const halo = part(straw, glowShell, glowSkin);
  halo.name = "straw-glow";
  const facing = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), STRAW_TIP.clone().sub(STRAW_TAIL).normalize());
  const direction = STRAW_TIP.clone().sub(STRAW_TAIL).normalize();

  const grips: THREE.Group[] = [];
  const addHand = (along: number, side: 1 | -1, elbow: THREE.Vector3): void => {
    const hand = named("hand", rig);
    const wrist = onStraw(along).add(new THREE.Vector3(side * 0.045, -0.055, 0));
    const grip = named("grip", hand);
    grip.position.copy(onStraw(along));
    grip.quaternion.copy(facing);
    grips.push(grip);
    for (let finger = 0; finger < 4; finger++) {
      part(grip, curl, skin, [0, 0, (finger - 1.5) * 0.028], [1, 1, 1], [0, 0, side > 0 ? -2.5 : -2.9]);
    }
    const palm = part(hand, kit.sphere, skin, [0, 0, 0], [0.065, 0.05, 0.072]);
    palm.position.copy(wrist);
    const thumb = part(hand, knob, skin);
    thumb.position.copy(onStraw(along + 0.1)).add(new THREE.Vector3(side * 0.025, 0.028, 0));
    thumb.quaternion.setFromUnitVectors(UP, direction);
    thumb.scale.setScalar(0.021);

    const toElbow = elbow.clone().sub(wrist).normalize();
    const cuffStart = wrist.clone().addScaledVector(toElbow, 0.035);
    const cuffEnd = wrist.clone().addScaledVector(toElbow, 0.14);
    // The yellow starts inside the orange band. Ending both at the wrist put two colours in one spot, which flickered.
    const insideBand = cuffStart.clone().addScaledVector(toElbow, 0.012);
    spanBetween(part(hand, kit.cylinder, coat), insideBand, cuffEnd, 0.066);
    spanBetween(part(hand, kit.cylinder, trim), cuffStart, cuffStart.clone().addScaledVector(toElbow, 0.025), 0.073);
    spanBetween(part(hand, kit.cylinder, coat), cuffEnd, elbow, 0.057);
  };
  addHand(0.25, 1, new THREE.Vector3(0.82, -0.72, -0.48));
  addHand(0.52, -1, new THREE.Vector3(0.12, -0.9, -0.55));

  let shownIndex = -1;
  const showStraw = (strawIndex: number): void => {
    if (strawIndex === shownIndex) return;
    shownIndex = strawIndex;
    const look = strawLook(strawIndex);
    halo.visible = look.glow;
    // A soft glow around just the tip, so it doesn't hide the straw's shape.
    spanBetween(halo, onStraw(0.94), onStraw(1.015), look.radius * 1.35);
    for (const grip of grips) {
      const fit = Math.min(1.35, Math.max(0.78, (look.radius + 0.016) / 0.043));
      grip.scale.set(fit, fit, 1);
    }
  };
  showStraw(0);
  straws.animate(0, 0, false);

  return {
    root,
    /** Bobs gently, and shakes while slurping. Returns how far the straw has moved from its resting place. */
    animate(time: number, strawIndex: number, slurping: boolean): THREE.Vector3 {
      showStraw(strawIndex);
      straws.animate(time, strawIndex, slurping);
      // A better straw shakes harder. The shake is already as quick as the screen can show, so it grows instead.
      const strength = slurping ? 1 + (drinkPace(strawIndex) - 1) * 0.5 : 0;
      const shake = 0.0035 * strength;
      // One pump of the arms for each big gulp, which comes round sooner as the drinking clock speeds up.
      const pump = slurping ? Math.sin(time * 8) * 0.004 * strength : 0;
      rig.position.set(
        Math.sin(time * 1.1) * 0.004 + Math.sin(time * 47 / drinkPace(slurping ? strawIndex : 0)) * shake,
        Math.sin(time * 2.2) * 0.007 + Math.cos(time * 59 / drinkPace(slurping ? strawIndex : 0)) * shake + pump,
        0,
      );
      halo.scale.x = halo.scale.z = strawLook(strawIndex).radius * (1.35 + Math.sin(time * 7) * 0.12);
      return rig.position;
    },
    stripes,
    tube,
  };
}

/** The striped stream from the straw to the sea, with the whirlpool and flying droplets where it lands. */
function createSlurp(kit: Kit, tube: THREE.BufferGeometry, stripes: THREE.Material) {
  const stream = named("stream");
  const segments = Array.from({ length: STREAM_SEGMENTS }, () => part(stream, tube, stripes));

  const pool = named("whirlpool");
  const water = kit.material(
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.88, depthWrite: false }),
  );
  const foam = kit.light(0xffffff, 0.92);
  const surf = kit.light(0xc4fbff, 0.75);
  const abyss = kit.light(0x022a38, 0.9);
  const hollow = part(pool, kit.geometry(hollowDisc()), water);
  hollow.renderOrder = 1;
  const eye = part(pool, kit.geometry(new THREE.CircleGeometry(0.2, 24)), abyss, [0, 0.012, 0]);
  eye.rotation.x = -Math.PI / 2;
  eye.renderOrder = 2;

  const arm = kit.geometry(spiralArm());
  const addArms = (count: number, size: number, height: number, material: THREE.Material): THREE.Group => {
    const spinner = named("arms", pool);
    spinner.position.y = height;
    for (let index = 0; index < count; index++) {
      const mesh = part(spinner, arm, material, [0, 0, 0], [size, 1, size], [0, (index / count) * Math.PI * 2, 0]);
      mesh.renderOrder = 3;
    }
    return spinner;
  };
  const outerArms = addArms(5, 1.08, 0.025, foam);
  const innerArms = addArms(3, 0.66, 0.04, surf);

  const loop = kit.geometry(new THREE.TorusGeometry(1, 0.025, 5, 48));
  loop.rotateX(Math.PI / 2);
  const ripples = Array.from({ length: 3 }, () => part(pool, loop, surf));

  const drops = named("droplets");
  const dropShape = kit.geometry(new THREE.IcosahedronGeometry(1, 0));
  const droplets = Array.from({ length: DROPLET_COUNT }, (_, index) =>
    part(drops, dropShape, index % 3 === 0 ? foam : surf),
  );

  const control = new THREE.Vector3();
  const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(), control, new THREE.Vector3());
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  const hide = (): void => {
    stream.visible = pool.visible = drops.visible = false;
  };
  hide();

  return {
    parts: [stream, pool, drops],
    hide,
    show(time: number, tip: THREE.Vector3, at: Point, swirl: number, thickness: number): void {
      stream.visible = pool.visible = drops.visible = true;
      const radius = whirlpoolRadius(swirl);
      pool.position.set(at.x, at.y + WHIRLPOOL_LIFT, at.z);
      pool.scale.set(radius, 1, radius);
      outerArms.rotation.y = time * 4.5;
      innerArms.rotation.y = time * 7.5;
      ripples.forEach((ripple, index) => {
        // Rings are drawn in toward the middle, over and over.
        const drawn = (time * 0.7 + index / ripples.length) % 1;
        const size = 1.25 - drawn * 1.05;
        ripple.scale.set(size, 1, size);
        ripple.position.y = 0.03 + Math.sin(drawn * Math.PI) * 0.03;
      });

      curve.v0.copy(tip);
      curve.v2.set(at.x, at.y + WHIRLPOOL_LIFT, at.z);
      control.copy(curve.v0).lerp(curve.v2, 0.5);
      control.y += 0.12 + curve.v0.distanceTo(curve.v2) * 0.025;
      segments.forEach((segment, index) => {
        const start = index / STREAM_SEGMENTS;
        const end = (index + 1) / STREAM_SEGMENTS;
        curve.getPoint(start, from);
        curve.getPoint(end, to);
        // It starts as thin as the straw and widens toward the water, with gulps travelling up it.
        const gulp = 1 + 0.22 * Math.max(0, Math.sin(start * 18 + time * 16));
        const width = thickness * (1 + start * (0.6 + swirl * 1.6)) * gulp;
        spanBetween(segment, from, to, width);
        segment.rotateY(-time * 8);
      });

      droplets.forEach((droplet, index) => {
        const progress = (time * (0.75 + (index % 5) * 0.09) + index * 0.618) % 1;
        const angle = index * 2.4 + time * 3.5 + progress * 4;
        const spread = radius * (0.85 - (index % 4) * 0.12) * (1 - progress);
        // Drops leave the rim, arc upward and close in on the straw.
        const pull = progress * progress;
        droplet.position.set(
          at.x + Math.cos(angle) * spread + (tip.x - at.x) * pull,
          at.y + WHIRLPOOL_LIFT + (tip.y - at.y) * pull + Math.sin(progress * Math.PI) * (0.35 + radius * 0.3),
          at.z + Math.sin(angle) * spread + (tip.z - at.z) * pull,
        );
        droplet.scale.setScalar((0.025 + swirl * 0.07) * (1 - progress * 0.65));
      });
    },
  };
}

function createMerchant(kit: Kit) {
  const yellow = kit.paint(0xffcf24, 0.25);
  const blue = kit.paint(0x2476e0, 0.2);
  const navy = kit.paint(0x174a96, 0.15);
  const skin = kit.paint(0xf2a878, 0.2);
  const white = kit.paint(0xfffaf0, 0.3);
  const dark = kit.paint(0x2b2033, 0);
  const brown = kit.paint(0x8a4b22);
  const gold = kit.paint(0xffc928, 0.5);
  const paleGold = kit.paint(0xffe680, 0.6);

  const x = MERCHANT_STALL.x;
  const z = MERCHANT_STALL.z - 0.6;
  const merchant = named("merchant");
  merchant.position.set(x, heightAt(x, z), z);
  // He faces the same way as his counter: toward where the player starts.
  merchant.rotation.y = Math.atan2(SPAWN.x - MERCHANT_STALL.x, SPAWN.z - MERCHANT_STALL.z);
  const body = named("body", merchant);
  for (const side of [-1, 1]) {
    part(merchant, kit.cylinder, navy, [side * 0.2, 0.32, 0], [0.15, 0.64, 0.15]);
    part(merchant, kit.sphere, brown, [side * 0.2, 0.08, 0.08], [0.18, 0.11, 0.26]);
  }
  part(body, kit.sphere, yellow, [0, 1.02, 0], [0.52, 0.56, 0.4]);
  part(body, kit.sphere, blue, [0, 0.78, 0.015], [0.54, 0.34, 0.42]);
  part(body, kit.box, blue, [0, 1.07, 0.38], [0.46, 0.36, 0.08]);
  for (const side of [-1, 1]) {
    part(body, kit.box, blue, [side * 0.2, 1.31, 0.32], [0.09, 0.3, 0.08], [-0.45, 0, 0]);
    part(body, kit.sphere, gold, [side * 0.18, 1.19, 0.43], [0.05, 0.05, 0.03]);
  }

  const head = named("head", body);
  head.position.y = 1.74;
  part(head, kit.sphere, skin, [0, 0, 0], [0.34, 0.33, 0.32]);
  part(head, kit.sphere, skin, [0, -0.03, 0.33], [0.1, 0.09, 0.1]);
  for (const side of [-1, 1]) {
    part(head, kit.sphere, white, [side * 0.12, 0.07, 0.28], [0.08, 0.09, 0.05]);
    part(head, kit.sphere, dark, [side * 0.12, 0.07, 0.33], [0.035, 0.045, 0.025]);
    part(head, kit.sphere, white, [side * 0.12, -0.13, 0.29], [0.16, 0.065, 0.06], [0, 0, side * 0.3]);
  }
  part(head, kit.cylinder, yellow, [0, 0.24, 0], [0.52, 0.06, 0.52]);
  part(head, kit.cylinder, yellow, [0, 0.41, 0], [0.3, 0.3, 0.3]);
  part(head, kit.cylinder, blue, [0, 0.31, 0], [0.315, 0.09, 0.315]);

  const addArm = (side: 1 | -1): THREE.Group => {
    const shoulder = named("arm", body);
    shoulder.position.set(side * 0.46, 1.3, 0);
    part(shoulder, kit.cylinder, yellow, [side * 0.1, -0.24, 0], [0.13, 0.5, 0.13], [0, 0, side * 0.4]);
    part(shoulder, kit.sphere, skin, [side * 0.21, -0.52, 0], [0.13, 0.13, 0.13]);
    return shoulder;
  };
  addArm(-1);
  const waving = addArm(1);

  const sign = named("stall-sign", merchant);
  const rim = kit.geometry(new THREE.TorusGeometry(0.56, 0.08, 8, 28));
  const gem = kit.geometry(new THREE.OctahedronGeometry(1));
  part(sign, kit.cylinder, gold, [0, 0, 0], [0.56, 0.15, 0.56], [Math.PI / 2, 0, 0]);
  part(sign, rim, paleGold);
  for (const side of [-1, 1]) part(sign, gem, paleGold, [0, 0, side * 0.09], [0.26, 0.34, 0.06]);
  const arrow = kit.geometry(new THREE.ConeGeometry(0.24, 0.42, 4));
  const pointer = part(sign, arrow, yellow, [0, -0.95, 0], [1, 1, 1], [Math.PI, 0, 0]);
  pointer.name = "sign-arrow";

  return {
    root: merchant,
    animate(time: number): void {
      body.position.y = Math.sin(time * 2.4) * 0.035;
      head.rotation.z = Math.sin(time * 1.2) * 0.07;
      waving.rotation.z = 1.5 + Math.sin(time * 5) * 0.35 * Math.max(0, Math.sin(time * 0.8));
      // High enough that the arrow clears the stall roof.
      sign.position.y = 5.1 + Math.sin(time * 2) * 0.18;
      sign.rotation.y = time * 1.4;
    },
  };
}

function createPlug(kit: Kit) {
  const wood = kit.paint(0xa4612c);
  const darkWood = kit.paint(0x6e3b19);
  const stone = kit.paint(0x8d93a6);
  const iron = kit.paint(0x45495c);
  const portalCore = kit.light(0x7b3cff, 0.85);
  const portalFoam = kit.light(0x7ffcff, 0.9);
  const beamOuter = kit.light(0x58e8ff, 0.28, true);
  const beamInner = kit.light(0xfff3a8, 0.42, true);
  // The light must stay visible from the far side of the lagoon.
  beamOuter.fog = beamInner.fog = false;

  const plug = named("plug");
  plug.position.set(PLUG.x, heightAt(PLUG.x, PLUG.z), PLUG.z);
  const rimShape = kit.geometry(new THREE.TorusGeometry(1.85, 0.26, 8, 24));
  part(plug, rimShape, stone, [0, 0.28, 0], [1, 1, 1], [Math.PI / 2, 0, 0]);
  part(plug, kit.cylinder, wood, [0, 0.25, 0], [1.75, 0.5, 1.75]);
  for (const x of [-1.05, -0.35, 0.35, 1.05]) {
    const span = 2 * Math.sqrt(1.7 ** 2 - x ** 2);
    part(plug, kit.box, darkWood, [x, 0.505, 0], [0.06, 0.03, span]);
  }
  const handle = kit.geometry(new THREE.TorusGeometry(0.5, 0.09, 8, 24));
  part(plug, handle, iron, [0, 0.62, 0], [1, 1, 1], [Math.PI / 2, 0, 0]);

  const glow = named("plug-glow", plug);
  glow.visible = false;
  const disc = kit.geometry(new THREE.CircleGeometry(1.7, 32));
  disc.rotateX(-Math.PI / 2);
  part(glow, disc, portalCore, [0, 0.76, 0]);
  const swirl = named("portal-swirl", glow);
  swirl.position.y = 0.79;
  const arm = kit.geometry(spiralArm());
  for (let index = 0; index < 4; index++) {
    part(swirl, arm, portalFoam, [0, 0, 0], [1.75, 1, 1.75], [0, (index / 4) * Math.PI * 2, 0]);
  }
  const outer = kit.geometry(new THREE.CylinderGeometry(2.4, 1.7, 70, 24, 1, true));
  const inner = kit.geometry(new THREE.CylinderGeometry(0.55, 0.9, 70, 16, 1, true));
  const beams = [part(glow, outer, beamOuter, [0, 35.5, 0]), part(glow, inner, beamInner, [0, 35.5, 0])];
  const star = kit.geometry(twinkle());
  const motes = Array.from({ length: 14 }, () => part(glow, star, portalFoam));

  return {
    root: plug,
    animate(time: number, drained: boolean): void {
      glow.visible = drained;
      if (!drained) return;
      swirl.rotation.y = time * 3;
      beams.forEach((beam, index) => {
        const pulse = 1 + Math.sin(time * 3 + index * 2) * 0.08;
        beam.scale.set(pulse, 1, pulse);
      });
      motes.forEach((mote, index) => {
        const rise = (time * 0.22 + index / motes.length) % 1;
        const angle = index * 2.4 + time;
        mote.position.set(Math.cos(angle) * 1.6, 0.8 + rise * 9, Math.sin(angle) * 1.6);
        mote.scale.setScalar(0.28 * Math.sin(rise * Math.PI) + 0.02);
        mote.rotation.y = time * 2 + index;
      });
    },
  };
}

interface ShownTreasure {
  root: THREE.Group;
  model: THREE.Group;
  stars: THREE.Mesh[];
}

interface Burst {
  root: THREE.Group;
  sparks: THREE.Mesh[];
  /** Seconds since it started; at SPARKLE_SECONDS or more it is free to reuse. */
  age: number;
}

export function createOceanProps(): OceanProps {
  const kit = createKit();
  const world = named("ocean-props");
  const hands = createHands(kit);
  const slurp = createSlurp(kit, hands.tube, hands.stripes);
  const merchant = createMerchant(kit);
  const plug = createPlug(kit);
  const treasureLayer = named("treasures", world);
  const sparkleLayer = named("sparkles", world);
  world.add(...slurp.parts, merchant.root, plug.root);

  const models = createTreasureModels(kit);
  const star = kit.geometry(twinkle());
  const sunStar = kit.light(0xffe14d);
  const whiteStar = kit.light(0xfffbe0);
  const shown = new Map<number, ShownTreasure>();

  const bursts: Burst[] = Array.from({ length: SPARKLE_POOL }, () => {
    const root = named("sparkle-burst", sparkleLayer);
    root.visible = false;
    const sparks = Array.from({ length: SPARKS_PER_BURST }, (_, index) =>
      part(root, star, index % 3 === 0 ? whiteStar : sunStar),
    );
    return { root, sparks, age: SPARKLE_SECONDS };
  });

  let time = 0;
  let drinkClock = 0;

  const showTreasures = (frame: OceanFrame): void => {
    const present = new Set(frame.treasures.map((treasure) => treasure.id));
    for (const [id, entry] of shown) {
      if (present.has(id)) continue;
      treasureLayer.remove(entry.root);
      shown.delete(id);
    }
    for (const treasure of frame.treasures) {
      let entry = shown.get(treasure.id);
      if (!entry) {
        const root = named(`treasure-${treasure.id}`, treasureLayer);
        root.userData.kind = treasure.kind;
        // Cloning copies the object tree only, so geometry and materials stay shared.
        const model = models[treasure.kind].clone();
        root.add(model);
        const stars = Array.from({ length: 3 }, (_, index) => part(root, star, index === 0 ? whiteStar : sunStar));
        entry = { root, model, stars };
        shown.set(treasure.id, entry);
      }
      const { x, y, z } = treasure.position;
      entry.root.position.set(x, y, z);
      const offset = treasure.id * 1.7;
      entry.model.position.y = 0.18 + Math.sin(time * 2.2 + offset) * 0.1;
      // Flat things sway to keep their good side in view more often; the rest spin all the way around.
      const flat = treasure.kind === "shell" || treasure.kind === "idol" || treasure.kind === "chest";
      entry.model.rotation.y = flat ? Math.sin(time * 0.9 + offset) * 0.8 : time * 1.3 + offset;
      entry.stars.forEach((twinkling, index) => {
        const angle = time * 0.8 + offset + (index / 3) * Math.PI * 2;
        twinkling.position.set(Math.cos(angle) * 0.75, 0.75 + index * 0.35, Math.sin(angle) * 0.75);
        twinkling.scale.setScalar(0.03 + 0.2 * Math.max(0, Math.sin(time * 3.5 + offset + index * 2.1)) ** 2);
        twinkling.rotation.y = angle;
      });
    }
  };

  const showBursts = (seconds: number): void => {
    for (const burst of bursts) {
      if (!burst.root.visible) continue;
      burst.age += seconds;
      if (burst.age >= SPARKLE_SECONDS) {
        burst.root.visible = false;
        continue;
      }
      const progress = burst.age / SPARKLE_SECONDS;
      const travelled = 1 - (1 - progress) ** 2;
      burst.sparks.forEach((spark, index) => {
        const angle = index * 2.4;
        const reach = (0.7 + (index % 4) * 0.28) * travelled;
        spark.position.set(
          Math.cos(angle) * reach,
          0.4 + (0.8 + (index % 5) * 0.3) * travelled - progress * progress * 0.7,
          Math.sin(angle) * reach,
        );
        spark.scale.setScalar(0.02 + 0.14 * (1 - progress));
        spark.rotation.set(progress * 5, angle + progress * 7, 0);
      });
    }
  };

  const tip = new THREE.Vector3();
  const localTip = new THREE.Vector3();

  return {
    world,
    hands: hands.root,
    update(frame, deltaSeconds) {
      const seconds = Number.isFinite(deltaSeconds) ? Math.max(0, deltaSeconds) : 0;
      // Every looping motion is worked out from the clock, so a long pause can't throw anything off course.
      time = (time + seconds) % 3600;
      const slurping = frame.slurpAt !== null;
      // Straws, hands and water run on their own clock, which races ahead while drinking with a better straw.
      drinkClock = (drinkClock + seconds * (slurping ? drinkPace(frame.strawIndex) : 1)) % 3600;
      const sway = hands.animate(drinkClock, frame.strawIndex, slurping);
      if (frame.slurpAt) {
        localTip.copy(STRAW_TIP).add(sway);
        cameraToWorld(frame.view, localTip, tip);
        const thickness = strawLook(frame.strawIndex).mouthRadius * 0.8;
        slurp.show(drinkClock, tip, frame.slurpAt, frame.straw.swirl, thickness);
      } else {
        slurp.hide();
      }
      showTreasures(frame);
      showBursts(seconds);
      merchant.animate(time);
      plug.animate(time, frame.drained);
    },
    sparkle(at) {
      // Take a finished burst, or else the one closest to finishing.
      const burst = bursts.reduce((oldest, next) => (next.age > oldest.age ? next : oldest));
      burst.age = 0;
      burst.root.visible = true;
      burst.root.position.set(at.x, at.y, at.z);
      for (const spark of burst.sparks) {
        spark.position.set(0, 0.4, 0);
        spark.scale.setScalar(0.16);
      }
    },
    dispose() {
      kit.dispose();
      shown.clear();
      world.clear();
      hands.root.clear();
      world.removeFromParent();
      hands.root.removeFromParent();
    },
  };
}
