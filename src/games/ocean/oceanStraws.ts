// The eight silly straws, drawn in the player's hands. Positions are in camera space. Every straw runs from the same
// tail to the same tip and stays straight where the hands grip it, so the hands and the water stream fit them all.

import * as THREE from "three";
import { named, part, spanBetween, UP, type Kit } from "./oceanKit";

/** The two ends of the straw in camera space: lower right corner, pointing to just below the crosshair. */
export const STRAW_TAIL = new THREE.Vector3(0.4, -0.47, -0.58);
export const STRAW_TIP = new THREE.Vector3(0.09, -0.16, -1.05);

const AXIS = STRAW_TIP.clone().sub(STRAW_TAIL);
export const STRAW_LENGTH = AXIS.length();
const FORWARD = AXIS.clone().normalize();
/** Square to the straw: SKYWARD is as close to up as that allows, and ASIDE points right. */
const SKYWARD = UP.clone().addScaledVector(FORWARD, -FORWARD.y).normalize();
const ASIDE = FORWARD.clone().cross(SKYWARD).normalize();
/** The hands hold the straight part below here; the silly shapes go above it. */
const GRIP_END = 0.64;
/** Turns something that faces +z to face the player, who is a little to its left. */
const TOWARD_PLAYER = -0.2;

/** A spot beside the straw: how far along it (0 tail to 1 tip), then how far right and up, in meters. */
export function onStraw(along: number, right = 0, up = 0): THREE.Vector3 {
  return STRAW_TAIL.clone().addScaledVector(AXIS, along).addScaledVector(ASIDE, right).addScaledVector(SKYWARD, up);
}

type Spot3 = readonly [along: number, right: number, up: number];

interface Model {
  /** Moves the funny parts. `time` is in seconds. */
  animate?(time: number, slurping: boolean): void;
}

type Builder = (kit: Kit, root: THREE.Group, radius: number) => Model;

/** A bendy pipe through the spots, straight along the part that is gripped. */
function pipe(
  kit: Kit,
  parent: THREE.Object3D,
  bends: readonly Spot3[],
  radius: number,
  material: THREE.Material,
  sharpness = 0.5,
  segments = 90,
): THREE.Mesh {
  const straight: Spot3[] = [
    [0, 0, 0],
    [0.22, 0, 0],
    [0.44, 0, 0],
    [GRIP_END, 0, 0],
  ];
  const curve = new THREE.CatmullRomCurve3(
    [...straight, ...bends].map((spot) => onStraw(...spot)),
    false,
    "catmullrom",
    sharpness,
  );
  return part(parent, kit.geometry(new THREE.TubeGeometry(curve, segments, radius, 14, false)), material);
}

/** Paints a pipe in bands of color along its length. */
function banded(kit: Kit, mesh: THREE.Mesh, colors: readonly number[], bands: number): void {
  const uv = mesh.geometry.getAttribute("uv");
  const painted = new Float32Array(uv.count * 3);
  const shade = new THREE.Color();
  for (let index = 0; index < uv.count; index++) {
    const band = Math.min(bands - 1, Math.floor(uv.getX(index) * bands));
    shade.set(colors[band % colors.length]).toArray(painted, index * 3);
  }
  mesh.geometry.setAttribute("color", new THREE.BufferAttribute(painted, 3));
  mesh.material = kit.material(new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x222222 }));
}

/** A see-through plastic, so things inside can be seen. */
function clear(kit: Kit, color: number, opacity: number): THREE.Material {
  return kit.material(
    new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.2, transparent: true, opacity, depthWrite: false }),
  );
}

/** A ring around the straw at some distance along it. */
function collar(parent: THREE.Object3D, ring: THREE.BufferGeometry, material: THREE.Material, at: THREE.Vector3, size: number): void {
  const mesh = part(parent, ring, material, [at.x, at.y, at.z], [size, size, size]);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), FORWARD);
}

/** A group standing at a spot beside the straw, upright and turned toward the player. */
function standing(name: string, parent: THREE.Object3D, spot: Spot3): THREE.Group {
  const group = named(name, parent);
  group.position.copy(onStraw(...spot));
  group.rotation.y = TOWARD_PLAYER;
  return group;
}

const ringShape = (kit: Kit): THREE.BufferGeometry => kit.geometry(new THREE.TorusGeometry(1, 0.22, 8, 22));

/** A sad, tiny, crumpled straw with a taped-up bend and a paper umbrella. */
const teenyPlastic: Builder = (kit, root, radius) => {
  const body = pipe(kit, root, [[0.8, 0, 0], [0.86, 0.012, 0.035], [0.92, 0, -0.012], [1, 0, 0]], radius, kit.paint(0xffffff), 0.1);
  banded(kit, body, [0xf1f6ff, 0xf1f6ff, 0xf1f6ff, 0x8fb8e8], 28);
  const tape = part(root, kit.box, kit.paint(0xe8b98a), [0, 0, 0], [radius * 2.8, radius * 1.6, radius * 2.8], [0.5, 0.2, 0.7]);
  tape.position.copy(onStraw(0.86, 0.012, 0.035));

  const umbrella = named("paper-umbrella", root);
  const top = onStraw(0.69, 0.05, 0.11);
  spanBetween(part(umbrella, kit.cylinder, kit.paint(0xd9a35f)), onStraw(0.69), top, 0.004);
  const canopy = named("canopy", umbrella);
  canopy.position.copy(top);
  // Tipped toward the player, so the stripes on top show.
  canopy.quaternion.setFromUnitVectors(UP, new THREE.Vector3(0.15, 0.72, 0.68).normalize());
  const wedge = kit.geometry(new THREE.ConeGeometry(1, 1, 3, 1, true, 0, Math.PI / 4));
  const papers = [kit.paint(0xff6fa5, 0.3), kit.paint(0xffe066, 0.3)];
  for (let slice = 0; slice < 8; slice++) {
    const mesh = part(canopy, wedge, papers[slice % 2], [0, 0, 0], [0.058, 0.032, 0.058], [0, (slice * Math.PI) / 4, 0]);
    (mesh.material as THREE.Material).side = THREE.DoubleSide;
  }
  part(canopy, kit.sphere, kit.paint(0xd9a35f), [0, 0.022, 0], [0.008, 0.008, 0.008]);

  const face = standing("sad-face", root, [0.755, -0.004, 0.036]);
  face.scale.setScalar(1.3);
  // A round little head, so the face stands out from the thin straw.
  part(face, kit.sphere, kit.paint(0xcfe2ff, 0.3), [0, 0, 0.004], [0.034, 0.031, 0.018]);
  const white = kit.paint(0xffffff, 0.4);
  const ink = kit.paint(0x1d2740, 0);
  for (const side of [-1, 1]) {
    part(face, kit.sphere, white, [side * 0.017, 0.014, 0.018], [0.013, 0.015, 0.008]);
    part(face, kit.sphere, ink, [side * 0.017, 0.01, 0.026], [0.006, 0.007, 0.004]);
    // Worried eyebrows, higher in the middle.
    part(face, kit.box, ink, [side * 0.018, 0.034, 0.022], [0.022, 0.004, 0.003], [0, 0, side * -0.5]);
  }
  const frown = kit.geometry(new THREE.TorusGeometry(0.012, 0.0028, 6, 14, Math.PI));
  part(face, frown, ink, [0, -0.021, 0.024]);
  const tear = part(face, kit.sphere, kit.paint(0x58c4ff, 0.5), [0.032, -0.004, 0.024], [0.005, 0.008, 0.004]);

  return {
    animate(time) {
      tear.position.y = -0.002 - ((time * 0.6) % 1) * 0.035;
    },
  };
};

/** A wild zigzag with accordion bends and a pair of googly eyes. */
const bendy: Builder = (kit, root, radius) => {
  const bends: Spot3[] = [
    [0.69, 0, 0.055],
    [0.75, 0.01, -0.035],
    [0.82, 0, 0.055],
    [0.88, 0, -0.025],
    [0.94, 0, 0.022],
    [1, 0, 0],
  ];
  banded(kit, pipe(kit, root, bends, radius, kit.paint(0x7bd33a), 0.2), [0x7bd33a, 0xff8a1f], 22);
  const accordion = named("accordion", root);
  const ring = ringShape(kit);
  const ridges = [kit.paint(0xffffff, 0.3), kit.paint(0x2bb3ff, 0.3)];
  for (let ridge = 0; ridge < 9; ridge++) collar(accordion, ring, ridges[ridge % 2], onStraw(0.57 + ridge * 0.012), radius * (1.1 + (ridge % 2) * 0.2));

  const eyes = standing("googly-eyes", root, [0.77, 0, 0.075]);
  const white = kit.paint(0xffffff, 0.45);
  const ink = kit.paint(0x111111, 0);
  const pupils = [-1, 1].map((side) => {
    part(eyes, kit.sphere, white, [side * 0.031, 0, 0], [0.031, 0.031, 0.02]);
    return part(eyes, kit.sphere, ink, [side * 0.031, 0, 0.019], [0.014, 0.014, 0.008]);
  });

  return {
    animate(time, slurping) {
      const speed = slurping ? 17 : 3;
      pupils.forEach((pupil, index) => {
        // Each pupil rolls around its own way, which is what makes them googly.
        const angle = time * speed * (index ? -1.3 : 1) + index * 2;
        pupil.position.x = (index ? 1 : -1) * 0.031 + Math.cos(angle) * 0.013;
        pupil.position.y = Math.sin(angle) * 0.013;
      });
    },
  };
};

/** A fat pink straw stuck in a cup of bubble tea, with tapioca pearls riding up it. */
const bobaBlaster: Builder = (kit, root, radius) => {
  pipe(kit, root, [[0.82, 0, 0], [1, 0, 0]], radius * 1.35, clear(kit, 0xff6fb5, 0.55));
  const ring = ringShape(kit);
  const pink = kit.paint(0xff3d97, 0.3);
  collar(root, ring, pink, onStraw(0.985), radius * 1.35);

  const cup = standing("tea-cup", root, [0.74, 0.07, 0.092]);
  const shell = kit.geometry(new THREE.CylinderGeometry(1, 0.74, 1, 22, 1, true));
  part(cup, shell, kit.paint(0xe7b98c, 0.25), [0, -0.012, 0], [0.047, 0.085, 0.047]);
  part(cup, kit.cylinder, clear(kit, 0xffffff, 0.35), [0, 0.04, 0], [0.049, 0.02, 0.049]);
  part(cup, kit.cylinder, pink, [0, 0.053, 0], [0.052, 0.007, 0.052]);
  const tapioca = kit.paint(0x35201a, 0.1);
  for (let pearl = 0; pearl < 11; pearl++) {
    const angle = -1.1 + (pearl % 6) * 0.44;
    const low = pearl < 6;
    part(cup, kit.sphere, tapioca, [Math.sin(angle) * (low ? 0.034 : 0.037), low ? -0.044 : -0.027, Math.cos(angle) * (low ? 0.034 : 0.037)], [0.01, 0.01, 0.01]);
  }
  // A happy label, so the cup has a face.
  const ink = kit.paint(0x35201a, 0);
  for (const side of [-1, 1]) part(cup, kit.sphere, ink, [side * 0.014, 0.008, 0.044], [0.005, 0.007, 0.003]);
  part(cup, kit.geometry(new THREE.TorusGeometry(0.012, 0.0027, 6, 14, Math.PI)), ink, [0, -0.002, 0.044], [1, 1, 1], [0, 0, Math.PI]);
  spanBetween(part(root, kit.cylinder, pink), onStraw(0.7), onStraw(0.74, 0.065, 0.06), radius * 0.6);

  const pearls = named("boba-pearls", root);
  const riding = Array.from({ length: 6 }, () => part(pearls, kit.sphere, tapioca, [0, 0, 0], [radius, radius, radius]));
  const place = (time: number, speed: number): void => {
    riding.forEach((pearl, index) => {
      const along = 0.62 + ((time * speed + index / riding.length) % 1) * 0.34;
      pearl.position.copy(onStraw(along, 0, Math.sin(index * 2.3) * radius * 0.4));
    });
  };
  place(0, 0);

  return {
    animate(time, slurping) {
      place(time, slurping ? 1.8 : 0.08);
    },
  };
};

/** A rainbow crazy straw that loops the loop twice. */
const loopDeLoop: Builder = (kit, root, radius) => {
  const loop = (center: number, size: number, drift: number): Spot3[] =>
    Array.from({ length: 9 }, (_, step) => {
      const angle = (step / 8) * Math.PI * 2;
      return [
        center + (Math.sin(angle) * size) / STRAW_LENGTH + (step - 4) * 0.004,
        drift * (step / 8 - 0.5),
        size * (1 - Math.cos(angle)),
      ];
    });
  const loops = named("rainbow-loops", root);
  const mesh = pipe(kit, loops, [...loop(0.71, 0.05, 0.045), ...loop(0.86, 0.036, -0.035), [1, 0, 0]], radius * 0.85, kit.paint(0xff0000), 0.5, 220);
  banded(kit, mesh, [0xff3b3b, 0xff9f1c, 0xffe53b, 0x3ddc68, 0x2bb3ff, 0x9b5cff], 30);
  collar(root, ringShape(kit), kit.paint(0xffffff, 0.4), onStraw(0.99), radius * 1.15);
  return {};
};

/** A bamboo pole with a little panda hugging it. */
const bambooGulper: Builder = (kit, root, radius) => {
  const stalks = [kit.paint(0x9ccb3b), kit.paint(0x86b52f)];
  const knot = kit.paint(0x5d7f1f);
  const ring = ringShape(kit);
  const joints = 7;
  for (let joint = 0; joint < joints; joint++) {
    spanBetween(part(root, kit.cylinder, stalks[joint % 2]), onStraw(joint / joints), onStraw((joint + 1) / joints), radius);
    collar(root, ring, knot, onStraw((joint + 1) / joints - 0.004), radius * 1.04);
  }
  const leaf = kit.paint(0x3fae3f, 0.2);
  for (const [along, tilt] of [[0.88, 0.5], [0.9, -0.4], [0.93, 1.1]] as const) {
    const from = onStraw(along);
    const mesh = part(root, kit.sphere, leaf);
    spanBetween(mesh, from, from.clone().add(new THREE.Vector3(Math.cos(tilt) * 0.075, Math.sin(tilt) * 0.06, 0)), 0.014);
    mesh.scale.set(0.015, mesh.scale.y * 0.5, 0.005);
  }

  const panda = standing("panda", root, [0.73, 0, radius + 0.04]);
  const white = kit.paint(0xfffdf5, 0.3);
  const black = kit.paint(0x1c1c22, 0.05);
  part(panda, kit.sphere, white, [0, -0.012, -0.004], [0.042, 0.044, 0.034]);
  const head = named("panda-head", panda);
  head.position.set(0, 0.052, 0.006);
  part(head, kit.sphere, white, [0, 0, 0], [0.042, 0.036, 0.034]);
  for (const side of [-1, 1]) {
    part(head, kit.sphere, black, [side * 0.032, 0.03, 0], [0.016, 0.016, 0.01]);
    part(head, kit.sphere, black, [side * 0.017, 0.003, 0.029], [0.013, 0.016, 0.008], [0, 0, side * 0.5]);
    part(head, kit.sphere, white, [side * 0.015, 0.006, 0.037], [0.004, 0.004, 0.002]);
    // Arms and legs wrap down around the bamboo.
    part(panda, kit.sphere, black, [side * 0.036, -0.012, 0.012], [0.015, 0.032, 0.017], [0, 0, side * 0.9]);
    part(panda, kit.sphere, black, [side * 0.028, -0.05, 0.004], [0.021, 0.017, 0.025]);
  }
  part(head, kit.sphere, black, [0, -0.012, 0.035], [0.008, 0.006, 0.005]);

  return {
    animate(time, slurping) {
      head.rotation.z = Math.sin(time * (slurping ? 9 : 1.6)) * 0.18;
    },
  };
};

/** A coiled garden hose with a brass nozzle, and a rubber duck along for the ride. */
const gardenHose: Builder = (kit, root, radius) => {
  const coil: Spot3[] = Array.from({ length: 25 }, (_, step) => {
    const angle = (step / 8) * Math.PI * 2;
    // The loops grow out of the straight hose and shrink back into it.
    const size = 0.048 * Math.min(1, step / 4, (24 - step) / 4);
    return [0.66 + step * 0.0105, Math.sin(angle) * size, (1 - Math.cos(angle)) * size * 0.8];
  });
  banded(kit, pipe(kit, root, [...coil, [0.93, 0, 0], [1, 0, 0]], radius * 0.72, kit.paint(0x2f9e44), 0.5, 240), [0x2f9e44, 0x2f9e44, 0x57c46a], 36);
  const brass = kit.paint(0xd9a521, 0.3);
  spanBetween(part(root, kit.cylinder, brass), onStraw(0.93), onStraw(1), radius * 1.05);
  const ring = ringShape(kit);
  collar(root, ring, brass, onStraw(0.995), radius * 1.15);
  collar(root, ring, brass, onStraw(0.935), radius * 1.05);

  const duck = standing("rubber-duck", root, [0.76, 0, 0.12]);
  const yellow = kit.paint(0xffdd22, 0.35);
  const ink = kit.paint(0x161616, 0);
  part(duck, kit.sphere, yellow, [0, 0, 0], [0.056, 0.038, 0.042]);
  part(duck, kit.sphere, yellow, [0.05, 0.016, 0], [0.018, 0.014, 0.018], [0, 0, 0.8]);
  part(duck, kit.sphere, yellow, [-0.022, 0.044, 0.008], [0.031, 0.03, 0.029]);
  part(duck, kit.sphere, kit.paint(0xff8c1a, 0.3), [-0.056, 0.039, 0.016], [0.022, 0.009, 0.017]);
  for (const side of [-1, 1]) part(duck, kit.sphere, ink, [-0.03 + side * 0.012, 0.054, 0.033], [0.0055, 0.0065, 0.004]);
  part(duck, kit.sphere, kit.paint(0xffc800, 0.3), [0.008, 0.002, 0.038], [0.028, 0.019, 0.01], [0, 0, 0.25]);
  const rest = duck.position.y;

  return {
    animate(time, slurping) {
      duck.position.y = rest + Math.sin(time * (slurping ? 11 : 2.4)) * (slurping ? 0.012 : 0.004);
      duck.rotation.z = Math.sin(time * (slurping ? 8 : 1.7)) * (slurping ? 0.28 : 0.08);
    },
  };
};

/** A brass tuba, with pumping valves and music notes floating out of its bell. */
const slurpingTuba: Builder = (kit, root, radius) => {
  const brass = kit.material(new THREE.MeshPhongMaterial({ color: 0xf2b627, emissive: 0x4a3000, shininess: 90, side: THREE.DoubleSide }));
  const silver = kit.paint(0xe8edf5, 0.3);
  pipe(kit, root, [[0.82, 0, 0], [1, 0, 0]], radius * 0.85, brass);
  const ring = ringShape(kit);
  collar(root, ring, brass, onStraw(0.99), radius * 1.2);
  // The big round loop of tubing.
  const loop = kit.geometry(new THREE.TorusGeometry(0.052, 0.014, 10, 30));
  part(root, loop, brass, [0, 0, 0], [1.25, 1, 1], [0, TOWARD_PLAYER, 0.5]).position.copy(onStraw(0.69, 0.012, 0.02));

  const bell = standing("tuba-bell", root, [0.69, 0.082, 0.085]);
  // Tipped toward the player, so you can see into it.
  bell.rotation.set(0.55, TOWARD_PLAYER, -0.35);
  const flare = kit.geometry(
    new THREE.LatheGeometry(
      [
        [0.016, -0.065],
        [0.019, -0.02],
        [0.028, 0.012],
        [0.045, 0.036],
        [0.07, 0.05],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
      26,
    ),
  );
  part(bell, flare, brass);
  part(bell, kit.geometry(new THREE.TorusGeometry(0.07, 0.005, 8, 30)), silver, [0, 0.05, 0], [1, 1, 1], [Math.PI / 2, 0, 0]);
  spanBetween(part(root, kit.cylinder, brass), onStraw(0.69, 0.01), onStraw(0.69, 0.07, 0.03), 0.017);

  const valves = [0.78, 0.84, 0.9].map((along) => {
    spanBetween(part(root, kit.cylinder, brass), onStraw(along), onStraw(along, 0, radius + 0.035), 0.012);
    return part(root, kit.cylinder, silver, [0, 0, 0], [0.016, 0.008, 0.016]);
  });

  const notes = named("music-notes", root);
  const colors = [kit.paint(0xff3d97, 0.6), kit.paint(0x7b3cff, 0.6), kit.paint(0x1f8fff, 0.6), kit.paint(0xff7a00, 0.6)];
  const floating = colors.map((color) => {
    const note = named("note", notes);
    part(note, kit.sphere, color, [0, 0, 0], [0.016, 0.012, 0.008], [0, 0, 0.4]);
    part(note, kit.box, color, [0.013, 0.025, 0], [0.005, 0.05, 0.005]);
    part(note, kit.box, color, [0.023, 0.044, 0], [0.022, 0.009, 0.005], [0, 0, -0.5]);
    return note;
  });

  const animate = (time: number, slurping: boolean): void => {
    const mouth = bell.position;
    floating.forEach((note, index) => {
      const rise = (time * (slurping ? 0.9 : 0.28) + index / floating.length) % 1;
      // Notes drift up and to the right, away from the middle of the screen.
      note.position.set(mouth.x + 0.02 + rise * 0.09 + Math.sin(rise * 9 + index) * 0.012, mouth.y + 0.07 + rise * 0.14, mouth.z);
      note.rotation.z = Math.sin(time * 3 + index) * 0.3;
      note.scale.setScalar(0.25 + Math.sin(rise * Math.PI) * 0.85);
    });
    valves.forEach((cap, index) => {
      const pushed = slurping ? Math.max(0, Math.sin(time * 14 + index * 2.1)) * 0.016 : 0;
      cap.position.copy(onStraw(0.78 + index * 0.06, 0, radius + 0.038 - pushed));
      cap.quaternion.setFromUnitVectors(UP, SKYWARD);
    });
  };
  animate(0, false);
  return { animate };
};

/** A purple tentacle that wiggles, with suckers down its side and one blinking eye. */
const krakensProboscis: Builder = (kit, root, radius) => {
  const skins = [kit.paint(0x7b3fc4, 0.2), kit.paint(0x8e4fd8, 0.2)];
  const pink = kit.paint(0xff9ad0, 0.35);
  const hollow = kit.paint(0x8a2f6e, 0.2);
  const count = 46;
  const lumps = Array.from({ length: count }, (_, index) => part(root, kit.sphere, skins[index % 4 === 0 ? 1 : 0]));
  /** Thick at the base, slimmer toward the tip. */
  const girth = (along: number): number => radius * (along < GRIP_END ? 1.12 : 1.12 - ((along - GRIP_END) / (1 - GRIP_END)) * 0.4);

  const suckers = named("suckers", root);
  const cups = Array.from({ length: 9 }, () => {
    const sucker = named("sucker", suckers);
    part(sucker, kit.sphere, pink, [0, 0, 0], [1, 1, 0.45]);
    part(sucker, kit.sphere, hollow, [0, 0, 0.38], [0.45, 0.45, 0.2]);
    return sucker;
  });
  const lip = part(root, ringShape(kit), pink);
  lip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), FORWARD);

  const eye = standing("kraken-eye", root, [0.74, 0, 0.08]);
  part(eye, kit.sphere, skins[0], [0, -0.006, -0.014], [0.05, 0.049, 0.036]);
  part(eye, kit.sphere, kit.paint(0xfffbea, 0.45), [0, 0, 0.01], [0.037, 0.037, 0.024]);
  part(eye, kit.sphere, kit.paint(0xffc21a, 0.5), [-0.004, 0, 0.031], [0.021, 0.021, 0.007]);
  const pupil = part(eye, kit.sphere, kit.paint(0x120818, 0), [-0.004, 0, 0.038], [0.007, 0.018, 0.004]);

  /** How far the wiggle has pushed the tentacle aside here: nothing where it is held, or at the tip. */
  const sway = (along: number, time: number, strength: number): number => {
    if (along <= GRIP_END) return 0;
    const share = (along - GRIP_END) / (1 - GRIP_END);
    return Math.sin(along * 22 - time) * Math.sin(share * Math.PI) * strength;
  };
  const animate = (time: number, slurping: boolean): void => {
    const phase = time * (slurping ? 13 : 3);
    const strength = slurping ? 0.04 : 0.022;
    lumps.forEach((lump, index) => {
      const along = index / (count - 1);
      lump.position.copy(onStraw(along, sway(along, phase + 1.6, strength * 0.6), sway(along, phase, strength)));
      lump.scale.setScalar(girth(along));
    });
    cups.forEach((sucker, index) => {
      const along = 0.58 + index * 0.047;
      const side = girth(along) * 0.82;
      sucker.position.copy(onStraw(along, sway(along, phase + 1.6, strength * 0.6) + side * 0.45, sway(along, phase, strength) - side * 0.2));
      sucker.position.z += side * 0.75;
      sucker.scale.setScalar(girth(along) * 0.52);
    });
    lip.position.copy(STRAW_TIP);
    lip.scale.setScalar(radius * 0.85);
    eye.position.copy(onStraw(0.75, sway(0.75, phase + 1.6, strength * 0.6), sway(0.75, phase, strength) + 0.07));
    // A quick blink every few seconds.
    const blink = (time % 3.2) / 0.22;
    eye.scale.y = blink < 1 ? 1 - Math.sin(blink * Math.PI) * 0.88 : 1;
    pupil.position.x = -0.004 + Math.sin(time * 0.9) * 0.008;
  };
  animate(0, false);
  return { animate };
};

const BUILDERS: readonly (readonly [string, Builder])[] = [
  ["plastic", teenyPlastic],
  ["bendy", bendy],
  ["boba", bobaBlaster],
  ["loopy", loopDeLoop],
  ["bamboo", bambooGulper],
  ["hose", gardenHose],
  ["tuba", slurpingTuba],
  ["kraken", krakensProboscis],
];

/** Builds all eight and shows one at a time. `radiusOf` says how thick each is where the hands hold it. */
export function createStraws(kit: Kit, parent: THREE.Object3D, radiusOf: (strawIndex: number) => number) {
  const models = BUILDERS.map(([id, build], index) => {
    const root = named(`straw-model-${id}`, parent);
    root.visible = false;
    return { root, ...build(kit, root, radiusOf(index)) } as Model & { root: THREE.Group };
  });
  return {
    animate(time: number, strawIndex: number, slurping: boolean): void {
      const shown = Math.min(models.length - 1, Math.max(0, Math.floor(strawIndex)));
      models.forEach((model, index) => (model.root.visible = index === shown));
      models[shown].animate?.(time, slurping);
    },
  };
}
