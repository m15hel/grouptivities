// A kart: a low open-top race car with fenders, bumpers, tail lights, wings, and four real wheels,
// with one of the plush animals sitting in it, paws on the steering wheel.

import {
  AdditiveBlending,
  BoxGeometry,
  CapsuleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  TorusGeometry,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { buildPlayer, posePlayer, type Player3D, type Pose } from "../players3d";
import { createAuraMaterial, createBubbleMaterial } from "./kartEffectsMaterials";
import { KART_LOOKS, paintScheme } from "./kartLooks";
import { beamTexture, numberPlate, softDot } from "./kartTextures";
import type { Racer } from "./race";

export interface KartModel {
  /** Positioned and turned by the scene. The kart faces local +z. */
  group: Group;
  /** The part that leans in turns and rocks with the speed; the wheels stay flat on the ground. */
  body: Group;
  /** All four wheels, front pair first, so they can spin together. */
  wheels: Group[];
  /** The front wheels' pivots, which turn to steer. */
  frontPivots: Group[];
  wheelRadius: number[];
  /** The plush animal at the wheel. */
  driver: Player3D;
  /** The steering wheel, which turns with the steering. */
  steeringWheel: Group;
  /** The two exhaust flames, orange outside and pale inside, shown while boosting. */
  flames: Mesh[];
  flameCores: Mesh[];
  /** A soap-bubble shield, and a rainbow shell for star power. */
  shield: Mesh;
  aura: Mesh;
  sparks: Mesh[];
  /** Glows brighter when braking. */
  tailLight: MeshStandardMaterial;
  headLight: MeshStandardMaterial;
  /** The body paint, which flashes with color during star power. */
  paint: MeshPhysicalMaterial;
  /** A cone of light on the road ahead, and a glow under the kart, both for the dark. */
  beam: Mesh;
  underglow: Mesh;
}

/** How big the driver is, compared with how it's built (about 2 units tall). */
const DRIVER_SCALE = 15.5;

function buildWheel(radius: number, width: number, rubber: MeshStandardMaterial, rim: MeshStandardMaterial): Group {
  const wheel = new Group();
  // The tire is a fat ring, turned so the wheel rolls along z; the rim and spokes sit inside it.
  const tire = new Mesh(new TorusGeometry(radius - width * 0.32, width * 0.5, 16, 32), rubber);
  tire.rotation.y = Math.PI / 2;
  wheel.add(tire);
  const disc = new Mesh(new CylinderGeometry(radius - width * 0.5, radius - width * 0.5, width * 0.7, 24), rim);
  disc.rotation.z = Math.PI / 2;
  wheel.add(disc);
  for (let i = 0; i < 5; i++) {
    const spoke = new Mesh(new BoxGeometry(width * 0.85, radius * 0.14, radius * 1.25), rim);
    spoke.rotation.x = (i / 5) * Math.PI;
    wheel.add(spoke);
  }
  const hub = new Mesh(new CylinderGeometry(radius * 0.2, radius * 0.2, width * 0.9, 12), new MeshStandardMaterial({ color: 0x252833, roughness: 0.5 }));
  hub.rotation.z = Math.PI / 2;
  wheel.add(hub);
  return wheel;
}

/** A kart for this racer. */
export function buildKart(racer: Racer, number: number): KartModel {
  const look = KART_LOOKS[racer.toy];
  const scheme = paintScheme(number);
  const group = new Group();
  const body = new Group();
  group.add(body);

  const paint = new MeshPhysicalMaterial({ color: look.kart, metalness: 0.35, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.05 });
  const white = new MeshPhysicalMaterial({ color: scheme.trim, metalness: 0.1, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.1 });
  const plastic = new MeshStandardMaterial({ color: 0x2a2d38, roughness: 0.55 });
  const seatMaterial = new MeshStandardMaterial({ color: 0x3a3f4f, roughness: 0.85 });
  const chrome = new MeshStandardMaterial({ color: 0xe6eaf1, metalness: 0.95, roughness: 0.16 });
  const rubber = new MeshStandardMaterial({ color: 0x14161b, roughness: 0.95 });
  const glass = new MeshPhysicalMaterial({ color: 0xbfe0ff, transparent: true, opacity: 0.32, roughness: 0.05, metalness: 0.1 });
  const tailLight = new MeshStandardMaterial({ color: 0xff2b3a, emissive: 0xff1428, emissiveIntensity: 1.1, roughness: 0.3 });
  const headLight = new MeshStandardMaterial({ color: 0xfff6dc, emissive: 0xfff0c0, emissiveIntensity: 0.6, roughness: 0.2 });

  const add = (geometry: ConstructorParameters<typeof Mesh>[0], material: MeshStandardMaterial, x: number, y: number, z: number): Mesh => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    body.add(mesh);
    return mesh;
  };

  // The tub: a floor, the nose, the dash, the sides, and a deck over the engine behind the seat.
  add(new RoundedBoxGeometry(28, 3, 54, 2, 1.4), plastic, 0, 5.5, 0);
  const nose = add(new CapsuleGeometry(5.5, 16, 8, 16), paint, 0, 9.5, 27);
  nose.rotation.x = Math.PI / 2;
  nose.scale.set(2.1, 1, 0.85);
  add(new RoundedBoxGeometry(24, 8, 22, 4, 3.5), paint, 0, 10.5, 15);
  add(new RoundedBoxGeometry(26, 11, 9, 4, 3.5), paint, 0, 14, 4.5);
  for (const side of [-1, 1]) add(new RoundedBoxGeometry(5, 10, 30, 4, 2.5), paint, 13.5 * side, 12.5, -5);
  add(new RoundedBoxGeometry(28, 13, 17, 5, 4), paint, 0, 12.5, -18.5);
  add(new RoundedBoxGeometry(15, 6, 13, 3, 2.5), plastic, 0, 20.5, -19);
  // A white racing stripe down the middle, over the nose, dash, and deck.
  add(new RoundedBoxGeometry(5.5, 0.8, 22, 1, 0.3), white, 0, 14.4, 24).rotation.x = -0.08;
  add(new RoundedBoxGeometry(5.5, 0.8, 9, 1, 0.3), white, 0, 19.6, 4.5);
  add(new RoundedBoxGeometry(5.5, 0.8, 17, 1, 0.3), white, 0, 19.1, -18.5);
  // Windscreen, and a mirror on each side.
  const windscreen = add(new PlaneGeometry(18, 7), glass, 0, 22, 5);
  windscreen.rotation.x = -0.55;
  for (const side of [-1, 1]) {
    add(new RoundedBoxGeometry(3.6, 2.4, 1.6, 2, 0.6), paint, 15.5 * side, 20.5, 4);
    add(new BoxGeometry(0.8, 3, 0.8), plastic, 14.5 * side, 18.5, 4);
  }
  // The seat, with a headrest.
  add(new RoundedBoxGeometry(18, 9, 4, 3, 1.8), seatMaterial, 0, 15.5, -11);
  add(new RoundedBoxGeometry(18, 3, 13, 2, 1.2), seatMaterial, 0, 11.5, -4);

  // Bumpers front and back, tail lights, a plate, and two chrome exhausts.
  add(new RoundedBoxGeometry(34, 3.6, 4.5, 2, 1.6), chrome, 0, 6.6, 37);
  add(new RoundedBoxGeometry(30, 4.6, 4, 2, 1.8), plastic, 0, 8, -28);
  for (const side of [-1, 1]) {
    add(new RoundedBoxGeometry(8, 3, 1.2, 1, 0.5), tailLight, 9.5 * side, 14, -26.4);
    const pipe = add(new CylinderGeometry(2.2, 2.6, 8, 14), chrome, 5 * side, 11, -29);
    pipe.rotation.x = Math.PI / 2;
  }
  const plate = new Mesh(new BoxGeometry(10, 4.6, 0.5), new MeshBasicMaterial({ map: numberPlate(number) }));
  plate.position.set(0, 17.6, -27.1);
  plate.rotation.y = Math.PI;
  body.add(plate);

  // Fenders over each wheel.
  for (const [x, z, length] of [[-16.5, 20, 15], [16.5, 20, 15], [-17, -16, 19], [17, -16, 19]] as const) {
    add(new RoundedBoxGeometry(10, 2, length, 2, 0.8), paint, x, z > 0 ? 12.2 : 15.2, z);
  }

  // The rear wing differs from kart to kart: a low spoiler, a tall wing, two small ones, or none.
  if (scheme.wing === "low") {
    add(new RoundedBoxGeometry(28, 1.4, 6, 2, 0.6), white, 0, 21.8, -27);
    for (const side of [-1, 1]) add(new BoxGeometry(2, 3, 3), plastic, 9 * side, 20.2, -26.5);
  } else if (scheme.wing === "high") {
    add(new RoundedBoxGeometry(32, 1.6, 8, 2, 0.7), white, 0, 31, -29);
    for (const side of [-1, 1]) {
      add(new BoxGeometry(1.6, 11, 3), plastic, 9 * side, 26, -27);
      add(new BoxGeometry(1.2, 6, 9), paint, 16 * side, 31, -29);
    }
  } else if (scheme.wing === "twin") {
    for (const side of [-1, 1]) {
      add(new RoundedBoxGeometry(11, 1.4, 6, 2, 0.6), white, 12 * side, 24, -27);
      add(new BoxGeometry(1.6, 5, 2.4), plastic, 12 * side, 21.5, -26);
    }
  }
  // A front wing with end plates, side intakes, a roll hoop, and a little antenna with a bright tip.
  add(new RoundedBoxGeometry(42, 1.4, 6, 2, 0.6), white, 0, 5, 43);
  for (const side of [-1, 1]) {
    add(new RoundedBoxGeometry(1.2, 4.5, 7, 1, 0.4), paint, 21 * side, 6.4, 43);
    add(new RoundedBoxGeometry(1.4, 4.4, 9, 2, 0.5), plastic, 14.9 * side, 12, -8);
  }
  if (scheme.hoop) {
    add(new TorusGeometry(9.5, 1.2, 8, 18, Math.PI), chrome, 0, 18, -13);
  }
  add(new CylinderGeometry(0.35, 0.35, 16, 5), plastic, -10, 29, -23);
  add(new SphereGeometry(1.3, 8, 6), white, -10, 37.5, -23);
  // Headlights on the nose.
  for (const side of [-1, 1]) {
    const lens = add(new RoundedBoxGeometry(6, 3, 2.4, 2, 1), headLight, 7.5 * side, 10.4, 36);
    lens.rotation.x = -0.25;
  }

  // Steering wheel on its column.
  const column = add(new CylinderGeometry(0.9, 0.9, 7, 8), plastic, 0, 20, 4);
  column.rotation.x = -0.75;
  // The wheel sits in a pivot that is tilted like the column, so turning the pivot turns the wheel.
  const steeringWheel = new Group();
  steeringWheel.position.set(0, 23, 1.5);
  steeringWheel.rotation.x = Math.PI / 2 - 0.75;
  steeringWheel.add(new Mesh(new TorusGeometry(3.6, 0.8, 10, 24), plastic), new Mesh(new BoxGeometry(6.4, 0.7, 0.9), plastic));
  body.add(steeringWheel);

  // The driver: the plush animal, with its paws on the wheel. It sits up out of the tub.
  // (Posing a player resets its own position, so the seat is a holder that keeps it where it sits.)
  const driver = buildPlayer(racer.toy);
  const seat = new Group();
  seat.scale.setScalar(DRIVER_SCALE);
  seat.position.set(0, 9.5, -5);
  seat.add(driver.group);
  body.add(seat);
  const rest: Pose = {
    position: { x: 0, y: 0, z: 0 },
    heading: 0,
    squash: 0,
    runPhase: 0,
    running: false,
    blinking: false,
    lean: 0.05,
    stretch: 0,
    time: 0,
    frontHand: { forward: 30, up: 40 },
    backHand: { forward: 30, up: 40 },
  };
  posePlayer(driver, rest);

  // Wheels: bigger and wider at the back. The front ones sit in pivots so they can steer.
  const wheels: Group[] = [];
  const frontPivots: Group[] = [];
  const wheelRadius: number[] = [];
  for (const [x, z, radius, width] of [[-16, 20, 5.6, 6], [16, 20, 5.6, 6], [-16.5, -16, 7, 9.5], [16.5, -16, 7, 9.5]] as const) {
    const wheel = buildWheel(radius, width, rubber, chrome);
    wheels.push(wheel);
    wheelRadius.push(radius);
    const pivot = new Group();
    pivot.position.set(x, radius, z);
    pivot.add(wheel);
    group.add(pivot);
    if (z > 0) frontPivots.push(pivot);
  }

  // Exhaust flames from both pipes: an orange cone with a pale core, pointing backward.
  const flames: Mesh[] = [];
  const flameCores: Mesh[] = [];
  for (const side of [-1, 1]) {
    const flame = new Mesh(new ConeGeometry(3.8, 24, 12), new MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.85, blending: AdditiveBlending, depthWrite: false }));
    flame.rotation.x = -Math.PI / 2;
    flame.position.set(5 * side, 11, -41);
    flame.visible = false;
    const core = new Mesh(new ConeGeometry(2, 16, 10), new MeshBasicMaterial({ color: 0xfff4c8, transparent: true, opacity: 0.95, blending: AdditiveBlending, depthWrite: false }));
    core.rotation.x = -Math.PI / 2;
    core.position.set(5 * side, 11, -37);
    core.visible = false;
    body.add(flame, core);
    flames.push(flame);
    flameCores.push(core);
  }
  const shield = new Mesh(new SphereGeometry(34, 28, 18), createBubbleMaterial());
  shield.position.y = 16;
  shield.visible = false;
  group.add(shield);
  const aura = new Mesh(new SphereGeometry(1, 24, 16), createAuraMaterial());
  aura.scale.set(25, 18, 42);
  aura.position.set(0, 14, 2);
  aura.visible = false;
  group.add(aura);
  const sparks = [-1, 1].map((side) => {
    const spark = new Mesh(new SphereGeometry(2.2, 8, 6), new MeshBasicMaterial({ color: 0x7dd3fc }));
    spark.position.set(17 * side, 3, -24);
    spark.visible = false;
    group.add(spark);
    return spark;
  });

  // For night: a cone of light on the road ahead, and a soft glow of the kart's color beneath it.
  const beam = new Mesh(new PlaneGeometry(52, 150), new MeshBasicMaterial({ map: beamTexture(), transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  beam.rotation.x = -Math.PI / 2;
  beam.position.set(0, 0.95, 112);
  beam.visible = false;
  group.add(beam);
  const underglow = new Mesh(new PlaneGeometry(80, 100), new MeshBasicMaterial({ map: softDot(), color: look.kart, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending }));
  underglow.rotation.x = -Math.PI / 2;
  underglow.position.set(0, 0.9, 0);
  underglow.visible = false;
  group.add(underglow);

  group.traverse((object) => {
    if (object instanceof Mesh) object.castShadow = true;
  });
  for (const glow of [shield, aura, beam, underglow, ...flames, ...flameCores]) glow.castShadow = false;
  windscreen.castShadow = false;
  return { group, body, wheels, frontPivots, wheelRadius, driver, steeringWheel, flames, flameCores, shield, aura, sparks, tailLight, headLight, paint, beam, underglow };
}

