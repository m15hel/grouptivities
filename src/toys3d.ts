// The 3D plush toys for the Squish tab.

import type { ToyId } from "./toyInfo";

import {
  CapsuleGeometry,
  ConeGeometry,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  type BufferGeometry,
  type Object3D,
} from "three";

export interface BuiltToy {
  group: Group;
  /** The part that turns to follow the mouse. */
  head: Object3D;
  /** Every body material, so the toy can glow when the lights go off. */
  bodyMaterials: MeshStandardMaterial[];
  glowColor: number;
}

/** A soft, velvety plush material. */
export function plushMaterial(color: number | string): MeshPhysicalMaterial {
  return new MeshPhysicalMaterial({ color, roughness: 1, sheen: 1, sheenRoughness: 0.6, sheenColor: 0xffffff });
}

/** A shiny material for eyes, noses, and the otter's fish. */
function shinyMaterial(color: number): MeshStandardMaterial {
  return new MeshStandardMaterial({ color, roughness: 0.25 });
}

/** Helps build one toy: `plush` parts get the soft body material, `smooth` parts are shiny. */
export class ToyBuilder {
  readonly bodyMaterials: MeshStandardMaterial[] = [];
  private readonly sphere = new SphereGeometry(1, 48, 32);

  plush(color: number, scale: [number, number, number], position: [number, number, number], geometry: BufferGeometry = this.sphere): Mesh {
    const material = plushMaterial(color);
    this.bodyMaterials.push(material);
    const mesh = new Mesh(geometry, material);
    mesh.scale.set(...scale);
    mesh.position.set(...position);
    return mesh;
  }

  smooth(color: number, scale: [number, number, number], position: [number, number, number]): Mesh {
    const mesh = new Mesh(this.sphere, shinyMaterial(color));
    mesh.scale.set(...scale);
    mesh.position.set(...position);
    return mesh;
  }
}

function buildGlowy(): BuiltToy {
  const build = new ToyBuilder();
  const green = 0xc8f2a6;
  const group = new Group();
  group.add(build.plush(green, [0.82, 0.8, 0.72], [0, 0.55, 0]));
  for (const side of [-1, 1]) {
    const arm = build.plush(green, [1, 1, 1], [0.72 * side, 0.6, 0.1], new CapsuleGeometry(0.14, 0.5, 8, 16));
    arm.rotation.set(0.15, 0, 0.35 * side);
    group.add(arm);
  }
  const { head } = buildToyHead("glowy", build);
  head.position.set(0, 1.7, 0.05);
  group.add(head);
  return { group, head, bodyMaterials: build.bodyMaterials, glowColor: 0xb6f58c };
}

function buildPuppy(): BuiltToy {
  const build = new ToyBuilder();
  const cream = 0xf3dcc0;
  const brown = 0xc89f7a;
  const group = new Group();
  // Sitting body and front paws.
  group.add(build.plush(cream, [0.78, 0.82, 0.74], [0, 0.6, -0.05]));
  for (const side of [-1, 1]) {
    group.add(build.plush(cream, [0.2, 0.32, 0.22], [0.32 * side, 0.3, 0.55]));
    group.add(build.plush(cream, [0.22, 0.14, 0.26], [0.32 * side, 0.08, 0.68]));
  }
  const tail = build.plush(brown, [1, 1, 1], [0, 0.45, -0.85], new CapsuleGeometry(0.1, 0.35, 8, 16));
  tail.rotation.x = -0.8;
  group.add(tail);

  const { head } = buildToyHead("puppy", build);
  head.position.set(0, 1.62, 0.12);
  group.add(head);
  return { group, head, bodyMaterials: build.bodyMaterials, glowColor: 0xffd9a8 };
}

function buildSeal(): BuiltToy {
  const build = new ToyBuilder();
  const gray = 0xdfe6ef;
  const white = 0xf8fafc;
  const group = new Group();
  // A round body lying down, with the head raised up front.
  group.add(build.plush(gray, [0.85, 0.62, 1.15], [0, 0.6, -0.15]));
  group.add(build.plush(white, [0.62, 0.45, 0.6], [0, 0.55, 0.35]));
  for (const side of [-1, 1]) {
    const flipper = build.plush(gray, [0.32, 0.1, 0.2], [0.72 * side, 0.3, 0.35]);
    flipper.rotation.z = -0.5 * side;
    group.add(flipper);
    const tailFlipper = build.plush(gray, [0.26, 0.08, 0.2], [0.22 * side, 0.18, -1.2]);
    tailFlipper.rotation.y = 0.6 * side;
    group.add(tailFlipper);
  }

  const { head } = buildToyHead("seal", build);
  head.position.set(0, 1.45, 0.38);
  group.add(head);
  return { group, head, bodyMaterials: build.bodyMaterials, glowColor: 0xc7dcff };
}

function buildOtter(): BuiltToy {
  const build = new ToyBuilder();
  const brown = 0xb98a6a;
  const cream = 0xf1e2cf;
  const group = new Group();
  // Sitting up, with a cream belly, little feet, and a flat tail behind.
  group.add(build.plush(brown, [0.74, 0.86, 0.66], [0, 0.62, -0.05]));
  group.add(build.plush(cream, [0.5, 0.58, 0.3], [0, 0.58, 0.38]));
  for (const side of [-1, 1]) {
    group.add(build.plush(brown, [0.2, 0.12, 0.26], [0.3 * side, 0.1, 0.42]));
    // Small paws at each end of the fish, holding it without hiding it.
    group.add(build.plush(brown, [0.1, 0.1, 0.1], [0.3 * side + 0.03, 0.83, 0.8]));
  }
  // A little fish held across the paws: a body, a tail fin, and an eye.
  const fish = new Group();
  fish.position.set(0.04, 0.84, 0.8);
  fish.rotation.z = -0.12;
  fish.add(build.smooth(0x93c5fd, [0.34, 0.14, 0.09], [0, 0, 0]));
  const tailFin = new Mesh(new ConeGeometry(0.13, 0.22, 16), shinyMaterial(0x7aa9e8));
  tailFin.position.set(0.42, 0, 0);
  tailFin.rotation.z = Math.PI / 2;
  tailFin.scale.z = 0.5;
  fish.add(tailFin, build.smooth(0x1e293b, [0.03, 0.03, 0.02], [-0.21, 0.035, 0.08]));
  group.add(fish);
  const tail = build.plush(brown, [0.24, 0.1, 0.55], [0, 0.18, -0.75]);
  tail.rotation.x = 0.25;
  group.add(tail);

  const { head } = buildToyHead("otter", build);
  head.position.set(0, 1.62, 0.05);
  group.add(head);
  return { group, head, bodyMaterials: build.bodyMaterials, glowColor: 0xffd2a8 };
}

export interface ToyHead {
  head: Group;
  /** The eyes, so a toy can blink by squashing them. */
  eyes: Mesh[];
}

/** Each toy's head and face, shared by the Squish toys and the basketball players. Faces look toward +z. */
export function buildToyHead(id: ToyId, build: ToyBuilder): ToyHead {
  const head = new Group();
  const eyes: Mesh[] = [];
  const eye = (color: number, scale: [number, number, number], position: [number, number, number]) => {
    const mesh = build.smooth(color, scale, position);
    eyes.push(mesh);
    head.add(mesh);
  };
  if (id === "glowy") {
    const green = 0xc8f2a6;
    head.add(build.plush(green, [0.98, 0.94, 0.92], [0, 0, 0]));
    for (const side of [-1, 1]) {
      eye(0x3f4d38, [0.07, 0.095, 0.05], [0.3 * side, 0.02, 0.9]);
      head.add(build.smooth(0xf9a8d4, [0.13, 0.07, 0.03], [0.46 * side, -0.18, 0.82]));
    }
  } else if (id === "puppy") {
    head.add(build.plush(0xf3dcc0, [0.8, 0.74, 0.74], [0, 0, 0]));
    head.add(build.plush(0xfaebd7, [0.34, 0.26, 0.3], [0, -0.2, 0.62]));
    head.add(build.smooth(0x2d2622, [0.11, 0.08, 0.07], [0, -0.1, 0.96]));
    for (const side of [-1, 1]) {
      eye(0x2d2622, [0.075, 0.095, 0.05], [0.28 * side, 0.1, 0.75]);
      const ear = build.plush(0xc89f7a, [0.2, 0.42, 0.12], [0.66 * side, -0.05, 0]);
      ear.rotation.z = 0.35 * side;
      head.add(ear);
      head.add(build.smooth(0xf9a8d4, [0.1, 0.055, 0.03], [0.42 * side, -0.2, 0.66]));
    }
  } else if (id === "seal") {
    head.add(build.plush(0xdfe6ef, [0.68, 0.62, 0.64], [0, 0, 0]));
    head.add(build.plush(0xf8fafc, [0.32, 0.22, 0.24], [0, -0.17, 0.52]));
    head.add(build.smooth(0x2b2f36, [0.09, 0.06, 0.05], [0, -0.07, 0.8]));
    for (const side of [-1, 1]) {
      eye(0x2b2f36, [0.08, 0.095, 0.05], [0.25 * side, 0.1, 0.64]);
      head.add(build.smooth(0xf9a8d4, [0.09, 0.05, 0.03], [0.38 * side, -0.12, 0.57]));
    }
  } else {
    const brown = 0xb98a6a;
    head.add(build.plush(brown, [0.7, 0.62, 0.62], [0, 0, 0]));
    head.add(build.plush(0xf1e2cf, [0.42, 0.3, 0.3], [0, -0.16, 0.42]));
    head.add(build.smooth(0x3a2a22, [0.1, 0.07, 0.06], [0, -0.05, 0.74]));
    for (const side of [-1, 1]) {
      head.add(build.plush(brown, [0.13, 0.12, 0.08], [0.55 * side, 0.36, -0.05]));
      eye(0x2d2622, [0.07, 0.085, 0.05], [0.25 * side, 0.12, 0.6]);
      head.add(build.smooth(0xf9a8d4, [0.09, 0.05, 0.03], [0.4 * side, -0.12, 0.55]));
    }
  }
  return { head, eyes };
}

export function buildToy(id: ToyId): BuiltToy {
  return { glowy: buildGlowy, puppy: buildPuppy, seal: buildSeal, otter: buildOtter }[id]();
}
