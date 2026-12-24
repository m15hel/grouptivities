// The 3D picture for "Gulp": sky, sea, island, seabed and everything that stands still in them.
// Moving things (treasure, whirlpool, straw, merchant, sparkles, plug glow) come from oceanProps.ts.
// Everything here is drawing only; the rules live in oceanRules.ts and the ground's shape in oceanTerrain.ts.
import {
  BackSide,
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DodecahedronGeometry,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  Fog,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  Material,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  Quaternion,
  RingGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createOceanProps } from "./oceanProps";
import { patchNoise, scatteredDisc } from "./oceanMesh";
import { oceanRules } from "./oceanRules";
import { outlineAround } from "./oceanSolids";
import { FLOOR_LEVEL, MERCHANT_STALL, PLUG, SHIPWRECK, SPAWN, WALK_RADIUS, heightAt } from "./oceanTerrain";
import { createWaterMaterial } from "./oceanWater";
import type { OceanFrame, OceanScene, OceanView, Point, Spot, Obstacle } from "./oceanTypes";

const FIELD_OF_VIEW = 72;
const NEAR = 0.05;
const FAR = 900;
/** The lagoon's water ends here, hidden inside the high rim. */
const WATER_RADIUS = 112;
/** The ground mesh ends here. Past SKIRT_START it dips under the open sea around the atoll. */
const TERRAIN_RADIUS = 140;
const SKIRT_START = 118;
const SHADOW_HALF_SIZE = 32;
const HORIZON_COLOR = 0xc8ecf7;
const SUN_DIRECTION = new Vector3(0.45, 0.75, 0.35).normalize();
const PIER = { z: 7, fromX: 11, toX: 25, deckY: 0.55, width: 2.2 } as const;
const PLUG_RING_RADIUS = 3.2;
/** Things lower than this above the ground can be stepped over; ones higher than a head can be walked under. */
const STEP_OVER = 0.4;
const HEAD_HEIGHT = 1.9;
/** The clear space kept between a rock and a piece of treasure. */
const TREASURE_ROOM = 0.6;

// ---------------------------------------------------------------- pure helpers

/** The camera rotation for a view: yaw turns right when positive, pitch looks up when positive. */
export function viewToQuaternion(view: Pick<OceanView, "yaw" | "pitch">): Quaternion {
  return new Quaternion().setFromEuler(new Euler(view.pitch, -view.yaw, 0, "YXZ"));
}

/** The sea is hidden once it has all been drunk. */
export function isWaterVisible(waterLevel: number, drained: boolean): boolean {
  return !drained && waterLevel > FLOOR_LEVEL + 0.05;
}

/** Height of the drawn ground: exactly heightAt, except far outside the walkable basin where it dips into the open sea. */
export function drawnHeightAt(x: number, z: number): number {
  const height = heightAt(x, z);
  const t = Math.min(1, Math.max(0, (Math.hypot(x, z) - SKIRT_START) / (TERRAIN_RADIUS - SKIRT_START)));
  return height + (-4 - height) * t * t * (3 - 2 * t);
}

const COLOR_STOPS: readonly [number, Color][] = [
  [FLOOR_LEVEL, new Color(0x3f6066)],
  [-20, new Color(0x547a7a)],
  [-11, new Color(0x7f988a)],
  [-4, new Color(0xb3a678)],
  [-0.9, new Color(0xc4a468)],
  [0.25, new Color(0xc9a566)],
  [0.7, new Color(0xe2c789)],
  [3.2, new Color(0xe9d093)],
];
const JUNGLE_COLOR = new Color(0x5f9e45);
const CLIFF_COLOR = new Color(0x9a8a70);

/** Ground colour: deep teal-grey, then wet sand, then pale dry sand; the high outer rim is rocky with a green top. */
export function terrainColor(height: number, radius: number, target = new Color()): Color {
  const last = COLOR_STOPS[COLOR_STOPS.length - 1];
  if (height <= COLOR_STOPS[0][0]) target.copy(COLOR_STOPS[0][1]);
  else if (height >= last[0]) target.copy(last[1]);
  else {
    const next = COLOR_STOPS.findIndex(([stop]) => stop > height);
    const [low, lowColor] = COLOR_STOPS[next - 1];
    const [high, highColor] = COLOR_STOPS[next];
    target.copy(lowColor).lerp(highColor, (height - low) / (high - low));
  }
  if (radius > WALK_RADIUS + 4 && height > 1) {
    target.lerp(CLIFF_COLOR, Math.min(1, (height - 1) / 2));
    if (height > 6) target.lerp(JUNGLE_COLOR, Math.min(1, (height - 6) / 2.5));
  }
  return target;
}

/** Corners are close together where you walk, and farther apart out at the edge of sight. */
const meshSpacing = (radius: number): number => (radius < 30 ? 0.95 : radius < 112 ? 1.55 : 3.2);

/** The ground mesh geometry, coloured by height. */
export function createTerrainGeometry(): BufferGeometry {
  const geometry = scatteredDisc(TERRAIN_RADIUS, drawnHeightAt, meshSpacing, seededRandom(11));
  const position = geometry.getAttribute("position");
  const colors: number[] = [];
  const color = new Color();
  const random = seededRandom(7);
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const z = position.getZ(i);
    terrainColor(position.getY(i), Math.hypot(x, z), color);
    // Soft patches of lighter and darker ground, with a touch of grain.
    // Height shifts the patches too, so they aren't smeared into streaks down the steep walls.
    const y = position.getY(i);
    color.multiplyScalar(1 + patchNoise(x + y * 1.3, z - y * 0.9) * 0.1 + (random() - 0.5) * 0.03);
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const near = (spot: Spot, x: number, z: number, distance: number): boolean => Math.hypot(x - spot.x, z - spot.z) < distance;

/** True where scattered decoration would get in the way of a landmark. */
export function isKeptClear(x: number, z: number): boolean {
  const onPier = x > PIER.fromX - 2 && x < PIER.toX + 2 && Math.abs(z - PIER.z) < PIER.width;
  return (
    onPier || near(SPAWN, x, z, 3) || near(MERCHANT_STALL, x, z, 3.6) || near(SHIPWRECK, x, z, 11) || near(PLUG, x, z, 6.5)
  );
}

/** `count` random spots in a ring around the middle (fewer if `accept` keeps saying no). */
function scatter(
  random: () => number,
  count: number,
  minRadius: number,
  maxRadius: number,
  accept: (x: number, z: number, y: number) => boolean = () => true,
): Point[] {
  const spots: Point[] = [];
  for (let attempt = 0; attempt < count * 8 && spots.length < count; attempt += 1) {
    // Square-root spacing spreads the spots evenly over the area.
    const radius = Math.sqrt(minRadius ** 2 + random() * (maxRadius ** 2 - minRadius ** 2));
    const angle = random() * Math.PI * 2;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const y = drawnHeightAt(x, z);
    if (!isKeptClear(x, z) && accept(x, z, y)) spots.push({ x, y, z });
  }
  return spots;
}

// ---------------------------------------------------------------- geometry building blocks

/** A copy of a geometry that is non-indexed, placed, and without uv, so any set of parts can be merged. */
function part(source: BufferGeometry, position: [number, number, number], rotation: [number, number, number] = [0, 0, 0]): BufferGeometry {
  const geometry = source.index ? source.toNonIndexed() : source.clone();
  source.dispose();
  geometry.deleteAttribute("uv");
  geometry.applyMatrix4(
    new Matrix4().compose(new Vector3(...position), new Quaternion().setFromEuler(new Euler(...rotation)), new Vector3(1, 1, 1)),
  );
  return geometry;
}

function merge(parts: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(parts);
  for (const item of parts) item.dispose();
  return merged;
}

const box = (
  size: [number, number, number],
  position: [number, number, number],
  rotation?: [number, number, number],
): BufferGeometry => part(new BoxGeometry(...size), position, rotation);

/** A round beam running from one point to another. */
function beam(from: Vector3, to: Vector3, radiusFrom: number, radiusTo = radiusFrom, sides = 6): BufferGeometry {
  const along = to.clone().sub(from);
  const geometry = part(new CylinderGeometry(radiusTo, radiusFrom, along.length(), sides), [0, 0, 0]);
  geometry.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), along.clone().normalize()));
  const middle = from.clone().add(to).multiplyScalar(0.5);
  geometry.translate(middle.x, middle.y, middle.z);
  return geometry;
}

function triangles(points: number[]): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
  geometry.computeVertexNormals();
  return geometry;
}

const flat = (color: number, extra: { side?: typeof DoubleSide } = {}): MeshLambertMaterial =>
  new MeshLambertMaterial({ color, flatShading: true, ...extra });

function solid(geometry: BufferGeometry, material: Material, castShadow = true): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  return mesh;
}

interface Placement {
  position: Point;
  scale: number | [number, number, number];
  rotation?: [number, number, number];
  color?: number;
}

function instances(geometry: BufferGeometry, material: Material, placements: Placement[], castShadow = false): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, placements.length);
  const dummy = new Object3D();
  const color = new Color();
  placements.forEach((placement, i) => {
    dummy.position.set(placement.position.x, placement.position.y, placement.position.z);
    if (typeof placement.scale === "number") dummy.scale.setScalar(placement.scale);
    else dummy.scale.set(...placement.scale);
    dummy.rotation.set(...(placement.rotation ?? [0, 0, 0]));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    if (placement.color !== undefined) mesh.setColorAt(i, color.setHex(placement.color));
  });
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

const pick = <T>(random: () => number, list: readonly T[]): T => list[Math.floor(random() * list.length)];

// ---------------------------------------------------------------- sky and water

function createSky(): Group {
  const sky = new Group();
  const dome = new Mesh(
    new SphereGeometry(400, 32, 16),
    new ShaderMaterial({
      uniforms: {
        horizon: { value: new Color(HORIZON_COLOR) },
        middle: { value: new Color(0x78c6f5) },
        top: { value: new Color(0x2f86dc) },
        sunDirection: { value: SUN_DIRECTION },
      },
      vertexShader: `
        varying vec3 vDirection;
        void main() {
          vDirection = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 horizon;
        uniform vec3 middle;
        uniform vec3 top;
        uniform vec3 sunDirection;
        varying vec3 vDirection;
        void main() {
          vec3 direction = normalize(vDirection);
          float up = max(direction.y, 0.0);
          vec3 color = mix(horizon, middle, smoothstep(0.0, 0.25, up));
          color = mix(color, top, smoothstep(0.25, 0.85, up));
          float facing = max(dot(direction, sunDirection), 0.0);
          color += vec3(1.0, 0.85, 0.5) * (pow(facing, 60.0) * 0.35 + smoothstep(0.9990, 0.9994, facing));
          gl_FragColor = vec4(color, 1.0);
          #include <colorspace_fragment>
        }`,
      side: BackSide,
      depthWrite: false,
      depthTest: false,
    }),
  );
  dome.renderOrder = -2;
  sky.add(dome);
  return sky;
}

/** Soft puffy clouds: clusters of squashed balls, high and far away. */
function createClouds(random: () => number): InstancedMesh {
  const placements: Placement[] = [];
  for (let cloud = 0; cloud < 16; cloud += 1) {
    const angle = (cloud / 16) * Math.PI * 2 + random() * 0.3;
    const distance = 240 + random() * 90;
    const height = 55 + random() * 75;
    const size = 8 + random() * 7;
    for (let puff = 0; puff < 7; puff += 1) {
      const offset = (puff - 3) * size * 0.62;
      const radius = size * (1 - Math.abs(puff - 3) * 0.17) * (0.8 + random() * 0.4);
      placements.push({
        position: {
          x: Math.cos(angle) * distance - Math.sin(angle) * offset,
          y: height + radius * 0.25 + random() * 2,
          z: Math.sin(angle) * distance + Math.cos(angle) * offset,
        },
        scale: [radius, radius * 0.62, radius],
      });
    }
  }
  const material = new MeshLambertMaterial({ color: 0xffffff, emissive: 0x8fa9bd, fog: false });
  const clouds = instances(new IcosahedronGeometry(1, 2), material, placements);
  clouds.receiveShadow = false;
  clouds.frustumCulled = false;
  return clouds;
}

function createWater(material: ShaderMaterial): Mesh {
  const geometry = scatteredDisc(WATER_RADIUS, () => 0, meshSpacing, seededRandom(13));
  const position = geometry.getAttribute("position");
  const ground: number[] = [];
  for (let i = 0; i < position.count; i += 1) ground.push(heightAt(position.getX(i), position.getZ(i)));
  geometry.setAttribute("aGround", new Float32BufferAttribute(ground, 1));
  const water = new Mesh(geometry, material);
  water.name = "water";
  // The shader moves the surface, and it is around the player anyway.
  water.frustumCulled = false;
  return water;
}

// ---------------------------------------------------------------- horizon

/** The sea outside the atoll (never drunk) and small islands far away. */
function createHorizon(random: () => number): Group {
  const group = new Group();
  const sea = new Mesh(new RingGeometry(124, 700, 64, 1), new MeshLambertMaterial({ color: 0x1f8fc4 }));
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -0.4;
  group.add(sea);

  const hills: Placement[] = [];
  const beaches: Placement[] = [];
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * Math.PI * 2 + random() * 0.5;
    const distance = 210 + random() * 80;
    const x = Math.cos(angle) * distance;
    const z = Math.sin(angle) * distance;
    const width = 20 + random() * 22;
    const height = 28 + random() * 22;
    beaches.push({ position: { x, y: 0, z }, scale: [width * 1.25, 3, width * 1.25] });
    hills.push({ position: { x, y: 0, z }, scale: [width, height, width], rotation: [0, random() * 6, 0] });
    hills.push({ position: { x: x + width * 0.6, y: 0, z: z + width * 0.2 }, scale: [width * 0.6, height * 0.6, width * 0.6] });
  }
  const cone = part(new ConeGeometry(1, 1, 7), [0, 0.5, 0]);
  group.add(instances(cone, flat(0x4f9a63), hills));
  group.add(instances(new CylinderGeometry(0.85, 1, 1, 10), flat(0xe6d29a), beaches));
  return group;
}

// ---------------------------------------------------------------- plants and rocks

function boulderGeometry(): BufferGeometry {
  const geometry = new DodecahedronGeometry(1, 0);
  const position = geometry.getAttribute("position");
  // Nudge each corner by an amount based on where it is, so shared corners stay together.
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const bump = 1 + 0.2 * Math.sin(x * 5.1 + y * 3.7 + z * 4.3);
    position.setXYZ(i, x * bump, y * bump, z * bump);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Ground whose normal points less upward than this is a wall, where rocks become flat outcrops. */
const OUTCROP_BELOW = 0.82;
const OUTCROP_THICKNESS = 0.26;

/** The direction pointing straight out of the ground, measured across `reach` meters each way. */
function slopeNormal({ x, z }: Spot, reach: number): Vector3 {
  return new Vector3(
    heightAt(x - reach, z) - heightAt(x + reach, z),
    reach * 2,
    heightAt(x, z - reach) - heightAt(x, z + reach),
  ).normalize();
}

/** The lowest ground on a circle around a spot. */
function lowestGround(spot: Spot, radius: number): number {
  const heights = Array.from({ length: 8 }, (_, step) => {
    const angle = (step / 8) * Math.PI * 2;
    return heightAt(spot.x + Math.cos(angle) * radius, spot.z + Math.sin(angle) * radius);
  });
  return Math.min(...heights);
}

/** A rock is a little narrower where you bump into it than at its widest point. */
const ROCK_FOOTPRINT = 0.9;

const circle = (x: number, z: number, radius: number): Obstacle => ({ kind: "circle", x, z, radius });

/** Remembers which parts of a piece of scenery are solid. */
function makeSolid<T extends Object3D>(object: T, obstacles: Obstacle[]): T {
  object.userData.obstacles = obstacles;
  return object;
}

const buriesTreasure = (spot: Spot, radius: number): boolean =>
  oceanRules.TREASURES.some((treasure) => near(treasure.position, spot.x, spot.z, radius + TREASURE_ROOM));

function createBoulders(random: () => number): InstancedMesh {
  const tones = [0x8d8176, 0x9c8d7b, 0x7b746d, 0xa49686] as const;
  const rock = (spot: Point, size: number): Placement => {
    const tall = size * (0.6 + random() * 0.35);
    const deep = size * (0.8 + random() * 0.4);
    const [leanX, turn, leanZ] = [random() * 0.3, random() * Math.PI * 2, random() * 0.3];
    const color = pick(random, tones);
    const away = slopeNormal(spot, Math.max(0.5, size * 0.6));
    if (away.y > OUTCROP_BELOW) {
      return {
        // Seated on the lowest ground it covers, so the downhill side never hangs in the air on a slope.
        position: { x: spot.x, y: lowestGround(spot, size * 0.75) + tall * 0.22, z: spot.z },
        scale: [size, tall, deep],
        rotation: [leanX, turn, leanZ],
        color,
      };
    }
    // On a steep wall, a separate rock looks like it's floating. These are ledges of the cliff instead: flat
    // against it, stretched sideways along it, and in the wall's own color.
    const along = new Vector3(0, 1, 0).cross(away).normalize();
    const against = new Matrix4().makeBasis(along, away, along.clone().cross(away));
    const { x, y, z } = new Euler().setFromRotationMatrix(against);
    const height = heightAt(spot.x, spot.z);
    const cliff = terrainColor(height, Math.hypot(spot.x, spot.z));
    return {
      position: { x: spot.x, y: height, z: spot.z },
      scale: [size * 1.35, size * OUTCROP_THICKNESS, deep * 0.55],
      rotation: [x, y, z],
      color: cliff.multiplyScalar(0.84 + (turn / (Math.PI * 2)) * 0.24).getHex(),
    };
  };
  const placements = [
    ...scatter(random, 14, 9, 17).map((spot) => rock(spot, 0.3 + random() * 0.6)),
    ...scatter(random, 110, 18, 84).map((spot) => rock(spot, 0.4 + random() ** 2 * 1.5)),
    // Big rocks line the foot of the rim, past where the player walks.
    ...scatter(random, 110, WALK_RADIUS + 2, 105).map((spot) => rock(spot, 1.4 + random() * 2.6)),
  ]
    .map((placement) => {
      const [wide, , deep] = placement.scale as [number, number, number];
      return { placement, radius: ((wide + deep) / 2) * ROCK_FOOTPRINT };
    })
    // Dropped after every rock is made, so the others stay where they were.
    .filter(({ placement, radius }) => !buriesTreasure(placement.position, radius));
  const boulders = instances(boulderGeometry(), flat(0xffffff), placements.map(({ placement }) => placement), true);
  boulders.name = "boulders";
  return makeSolid(boulders, placements.map(({ placement, radius }) => circle(placement.position.x, placement.position.z, radius)));
}

function tuftGeometry(): BufferGeometry {
  const points: number[] = [];
  for (let blade = 0; blade < 7; blade += 1) {
    const angle = (blade / 7) * Math.PI * 2;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const tall = 0.75 + (blade % 3) * 0.2;
    points.push(dx * 0.1 - dz * 0.07, 0, dz * 0.1 + dx * 0.07);
    points.push(dx * 0.1 + dz * 0.07, 0, dz * 0.1 - dx * 0.07);
    points.push(dx * 0.45, tall, dz * 0.45);
  }
  return triangles(points);
}

function createGrass(random: () => number): InstancedMesh {
  const tuft = (spot: Point, size: number): Placement => ({
    position: spot,
    scale: size,
    rotation: [0, random() * Math.PI * 2, 0],
    color: pick(random, [0x6fb04a, 0x86bd4f, 0x5c9c43]),
  });
  const placements = [
    ...scatter(random, 110, 2, 12, (_x, _z, y) => y > 1.2).map((spot) => tuft(spot, 0.22 + random() * 0.25)),
    ...scatter(random, 500, 100, 118, (_x, _z, y) => y > 6).map((spot) => tuft(spot, 0.9 + random() * 1.1)),
  ];
  return instances(tuftGeometry(), flat(0xffffff, { side: DoubleSide }), placements);
}

/** One palm: a leaning, ringed trunk with drooping fronds. Returned as trunk and leaf shapes so many can be instanced. */
const PALM_TRUNK_RADIUS = 0.32;

function palmGeometries(): { trunk: BufferGeometry; leaves: BufferGeometry; coconuts: BufferGeometry } {
  const bend = (t: number): Vector3 => new Vector3(1.4 * t * t, 5.2 * t, 0);
  const segments: BufferGeometry[] = [];
  for (let i = 0; i < 7; i += 1) {
    const radius = 0.3 - i * 0.022;
    segments.push(beam(bend(i / 7), bend((i + 1) / 7), radius, radius * 0.78, 7));
  }
  const crown = bend(1);
  const leafPoints: number[] = [];
  for (let leaf = 0; leaf < 8; leaf += 1) {
    const angle = (leaf / 8) * Math.PI * 2;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const spine = (t: number): Vector3 =>
      new Vector3(crown.x + dx * 3 * t, crown.y + 1.5 * t - 2.4 * t * t + (leaf % 2) * 0.2 * t, crown.z + dz * 3 * t);
    for (let step = 0; step < 4; step += 1) {
      const a = spine(step / 4);
      const b = spine((step + 1) / 4);
      for (const side of [-1, 1]) {
        // A jagged half-leaflet on each side of the spine.
        const width = 0.65 * (1 - (step + 0.4) / 4.4) * side;
        leafPoints.push(a.x, a.y, a.z, b.x, b.y, b.z, a.x - dz * width, a.y - 0.18, a.z + dx * width);
      }
    }
  }
  const nuts = [0, 1, 2].map((i) =>
    part(new IcosahedronGeometry(0.23, 0), [crown.x + Math.cos(i * 2.1) * 0.25, crown.y - 0.25, Math.sin(i * 2.1) * 0.25]),
  );
  return { trunk: merge(segments), leaves: triangles(leafPoints), coconuts: merge(nuts) };
}

function createPalms(random: () => number): Group {
  const island: [number, number, number, number][] = [
    [-9.5, 2.5, 1.1, 2.8],
    [-2.5, -9, 0.95, 1.4],
    [7.5, -5.5, 1.2, -0.5],
  ];
  const placements: Placement[] = island.map(([x, z, scale, turn]) => ({
    position: { x, y: heightAt(x, z) - 0.15, z },
    scale,
    rotation: [0, turn, 0],
  }));
  for (const spot of scatter(random, 46, 106, 117, (_x, _z, y) => y > 6)) {
    placements.push({
      position: { x: spot.x, y: spot.y - 0.3, z: spot.z },
      scale: 1 + random() * 0.8,
      rotation: [0, random() * Math.PI * 2, 0],
    });
  }
  const { trunk, leaves, coconuts } = palmGeometries();
  const group = new Group();
  group.add(instances(trunk, flat(0xa9794a), placements, true));
  group.add(instances(leaves, flat(0x3f9b3a, { side: DoubleSide }), placements, true));
  group.add(instances(coconuts, flat(0x6b4a2a), placements, true));
  group.name = "palms";
  return makeSolid(group, placements.map(({ position, scale }) => circle(position.x, position.z, PALM_TRUNK_RADIUS * (scale as number))));
}

/** Coral, seaweed and starfish that show up as the sea goes down. */
function createSeabedLife(random: () => number): Group {
  const group = new Group();
  const bright = [0xff7a8a, 0xff9c4a, 0xc67be8, 0xf2d24e, 0xff5f6d] as const;
  const placed = (spot: Point, size: number, color: number, lift = 0): Placement => ({
    position: { x: spot.x, y: spot.y + lift, z: spot.z },
    scale: size,
    rotation: [0, random() * Math.PI * 2, 0],
    color,
  });
  const onSeabed = (count: number, deepEnough: number): Point[] =>
    scatter(random, count, 16, 84, (_x, _z, y) => y < deepEnough);

  const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
  const branches = merge([
    beam(v(0, -0.1, 0), v(0, 0.6, 0), 0.14, 0.1, 5),
    beam(v(0, 0.3, 0), v(0.45, 0.85, 0.1), 0.09, 0.05, 5),
    beam(v(0, 0.45, 0), v(-0.4, 1.05, -0.1), 0.09, 0.05, 5),
    beam(v(0, 0.6, 0), v(0.1, 1.3, -0.25), 0.08, 0.05, 5),
    beam(v(-0.2, 0.75, -0.05), v(-0.2, 1.1, 0.35), 0.06, 0.04, 5),
  ]);
  group.add(instances(branches, flat(0xffffff), onSeabed(90, -2.5).map((s) => placed(s, 0.5 + random() * 0.9, pick(random, bright)))));
  group.add(
    instances(
      new IcosahedronGeometry(0.55, 1),
      flat(0xffffff),
      onSeabed(60, -2.5).map((s) => placed(s, 0.4 + random() * 0.9, pick(random, [0xd98c6a, 0xb7a25c, 0x9a7fc0]), 0.1)),
    ),
  );

  const tubes = merge(
    [
      [0, 0, 0.8],
      [0.24, 0.1, 0.55],
      [-0.16, 0.22, 0.4],
      [0.02, -0.25, 0.65],
    ].map(([x, z, tall]) => part(new CylinderGeometry(0.14, 0.09, tall, 7, 1, true), [x, tall / 2 - 0.05, z])),
  );
  group.add(
    instances(
      tubes,
      flat(0xffffff, { side: DoubleSide }),
      onSeabed(45, -4).map((s) => placed(s, 0.6 + random() * 0.8, pick(random, [0x5fc8d8, 0xf07fb4, 0xf5b14a]))),
    ),
  );

  const weedPoints: number[] = [];
  for (let blade = 0; blade < 4; blade += 1) {
    const x = Math.cos(blade * 1.9) * 0.18;
    const z = Math.sin(blade * 1.9) * 0.18;
    const tall = 0.9 + blade * 0.22;
    let left = [x - 0.07, 0, z];
    let right = [x + 0.07, 0, z];
    for (let step = 1; step <= 4; step += 1) {
      const t = step / 4;
      const sway = Math.sin(t * 4 + blade) * 0.16;
      const half = 0.07 * (1 - t * 0.85);
      const nextLeft = [x + sway - half, tall * t, z + sway * 0.5];
      const nextRight = [x + sway + half, tall * t, z + sway * 0.5];
      weedPoints.push(...left, ...right, ...nextLeft, ...right, ...nextRight, ...nextLeft);
      left = nextLeft;
      right = nextRight;
    }
  }
  group.add(
    instances(
      triangles(weedPoints),
      flat(0xffffff, { side: DoubleSide }),
      onSeabed(220, -1.8).map((s) => placed(s, 0.5 + random() * 1.1, pick(random, [0x2f8f5b, 0x4aa36a, 0x7d9a3c]))),
    ),
  );

  // A five-pointed star lying flat: a fan of triangles around a raised middle.
  const starPoints: number[] = [];
  const rim = (i: number): [number, number, number] => {
    const radius = i % 2 === 0 ? 0.42 : 0.16;
    const angle = (i / 10) * Math.PI * 2;
    return [Math.cos(angle) * radius, 0.03, Math.sin(angle) * radius];
  };
  for (let i = 0; i < 10; i += 1) starPoints.push(0, 0.14, 0, ...rim(i + 1), ...rim(i));
  group.add(
    instances(
      triangles(starPoints),
      flat(0xffffff, { side: DoubleSide }),
      scatter(random, 70, 12, 70, (_x, _z, y) => y < -0.3).map((s) =>
        placed(s, 0.5 + random() * 0.6, pick(random, [0xff7b39, 0xef5675, 0xffb13d]), 0.03),
      ),
    ),
  );
  return group;
}

// ---------------------------------------------------------------- landmarks

/** The posts, and the deck wherever it is too high to step over and too low to walk under. */
function pierObstacles(): Obstacle[] {
  const obstacles: Obstacle[] = [];
  for (let x = PIER.fromX + 1; x <= PIER.toX; x += 3.2) {
    for (const side of [-1, 1]) obstacles.push(circle(x, PIER.z + (side * PIER.width) / 2, 0.17));
  }
  const slice = 0.5;
  for (let x = PIER.fromX; x < PIER.toX; x += slice) {
    const clearance = PIER.deckY - heightAt(x + slice / 2, PIER.z);
    if (clearance > STEP_OVER && clearance < HEAD_HEIGHT) {
      obstacles.push(boxOutline(x + slice / 2, PIER.z, slice / 2, PIER.width / 2));
    }
  }
  return obstacles;
}

/** A rectangle's outline: its middle, half its width and depth, and the way it is turned. */
function boxOutline(x: number, z: number, halfWide: number, halfDeep: number, turn = 0): Obstacle {
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const corner = (across: number, forward: number): Spot => ({ x: x + across * cos + forward * sin, z: z - across * sin + forward * cos });
  return {
    kind: "polygon",
    corners: [corner(-halfWide, -halfDeep), corner(halfWide, -halfDeep), corner(halfWide, halfDeep), corner(-halfWide, halfDeep)],
  };
}

/** A wooden dock from the beach out over the water. The planks start level with the sand. */
function createPier(): Group {
  const planks: BufferGeometry[] = [];
  const posts: BufferGeometry[] = [];
  const count = Math.floor((PIER.toX - PIER.fromX) / 0.55);
  for (let i = 0; i < count; i += 1) {
    const x = PIER.fromX + i * 0.55;
    planks.push(box([0.48, 0.12, PIER.width + (i % 3) * 0.08], [x, PIER.deckY, PIER.z], [0, (i % 5) * 0.012 - 0.024, 0]));
  }
  for (let x = PIER.fromX + 1; x <= PIER.toX; x += 3.2) {
    for (const side of [-1, 1]) {
      const z = PIER.z + (side * PIER.width) / 2;
      const top = PIER.deckY + 0.55;
      posts.push(beam(new Vector3(x, heightAt(x, z) - 0.3, z), new Vector3(x, top, z), 0.17, 0.14, 7));
    }
  }
  for (const side of [-1, 1]) {
    posts.push(box([PIER.toX - PIER.fromX, 0.14, 0.14], [(PIER.fromX + PIER.toX) / 2 - 0.3, PIER.deckY - 0.13, PIER.z + side * 0.85]));
  }
  const group = new Group();
  group.add(solid(merge(planks), flat(0xb9854f)), solid(merge(posts), flat(0x7a5434)));
  group.name = "pier";
  return makeSolid(group, pierObstacles());
}

/** The merchant's stall. Its middle is left empty for the merchant, who comes from oceanProps. */
function createStall(): Group {
  const wood: BufferGeometry[] = [box([2.9, 0.14, 0.75], [0, 1.0, 0.85])];
  const darkWood: BufferGeometry[] = [];
  const red: BufferGeometry[] = [];
  const white: BufferGeometry[] = [];
  // Counter front made of upright planks; they reach a little into the sand so uneven ground never shows a gap.
  for (let i = 0; i < 9; i += 1) wood.push(box([0.29, 1.35, 0.1], [-1.26 + i * 0.315, 0.3, 1.1]));
  for (const x of [-1.35, 1.35]) wood.push(box([0.1, 1.35, 0.6], [x, 0.3, 0.82]));
  for (const x of [-1.5, 1.5]) {
    darkWood.push(box([0.15, 3.4, 0.15], [x, 1.35, 1.15]), box([0.15, 3.8, 0.15], [x, 1.55, -1.15]));
  }
  // Back shelf with a few jars and a crate.
  darkWood.push(box([2.9, 0.1, 0.3], [0, 1.15, -1.15]), box([2.9, 0.1, 0.1], [0, 2.1, -1.15]));
  wood.push(box([0.6, 0.55, 0.55], [1.95, 0.25, 0.5], [0, 0.35, 0]), box([0.45, 0.4, 0.45], [1.95, 0.72, 0.5], [0, 0.9, 0]));
  const stripes = 8;
  const stripeWidth = 3.5 / stripes;
  for (let i = 0; i < stripes; i += 1) {
    const x = -1.75 + stripeWidth * (i + 0.5);
    const list = i % 2 === 0 ? red : white;
    list.push(box([stripeWidth, 0.08, 2.75], [x, 3.2, 0.12], [0.18, 0, 0]));
    // Rounded flap hanging along the front edge.
    list.push(box([stripeWidth, 0.2, 0.05], [x, 2.88, 1.49]));
    list.push(part(new CircleGeometry(stripeWidth / 2, 8, Math.PI, Math.PI), [x, 2.78, 1.52]));
  }
  const jars = [-0.9, -0.35, 0.2, 0.85].map((x, i) =>
    part(new CylinderGeometry(0.12, 0.15, 0.3 + (i % 2) * 0.12, 8), [x, 1.37 + (i % 2) * 0.06, -1.15]),
  );
  const group = new Group();
  group.add(
    solid(merge(wood), flat(0xc08a52)),
    solid(merge(darkWood), flat(0x7c5232)),
    solid(merge(red), flat(0xe23f36, { side: DoubleSide })),
    solid(merge(white), flat(0xfff6e6, { side: DoubleSide })),
    solid(merge(jars), flat(0x4fb8b0)),
  );
  group.name = "stall";
  group.position.set(MERCHANT_STALL.x, heightAt(MERCHANT_STALL.x, MERCHANT_STALL.z), MERCHANT_STALL.z);
  // Turn the counter to face where the player starts.
  group.rotation.y = Math.atan2(SPAWN.x - MERCHANT_STALL.x, SPAWN.z - MERCHANT_STALL.z);
  // The whole stall, with the merchant inside it, and the crates standing beside it.
  const crates = new Vector3(1.95, 0, 0.5).applyEuler(group.rotation).add(group.position);
  return makeSolid(group, [
    boxOutline(MERCHANT_STALL.x, MERCHANT_STALL.z, 1.62, 1.25, group.rotation.y),
    boxOutline(crates.x, crates.z, 0.4, 0.4, group.rotation.y),
  ]);
}

/** Half the ship's width at a point along it: -1 is the stern, 1 the bow. */
const hullHalfWidth = (along: number): number => (along < 0 ? 2.6 - 0.8 * along ** 4 : 2.6 * Math.max(0.04, 1 - along ** 2.4));
const HULL_HALF_LENGTH = 8;
const DECK_HEIGHT = 3;

/** A point on the hull's skin: `down` runs from 0 at the deck edge to 1 at the keel. */
function hullPoint(along: number, down: number, side: number): [number, number, number] {
  const angle = down * (Math.PI / 2);
  const keel = along > 0.6 ? (along - 0.6) ** 2 * 6 : 0;
  return [along * HULL_HALF_LENGTH, DECK_HEIGHT - (DECK_HEIGHT - keel) * Math.sin(angle), side * hullHalfWidth(along) * Math.cos(angle) ** 0.6];
}

/** How the wreck lies: along the slope, leaning with the ground plus a list of its own. */
function shipwreckPose(): { position: Vector3; quaternion: Quaternion } {
  const reach = 4;
  const normal = new Vector3(
    heightAt(SHIPWRECK.x - reach, SHIPWRECK.z) - heightAt(SHIPWRECK.x + reach, SHIPWRECK.z),
    reach * 2,
    heightAt(SHIPWRECK.x, SHIPWRECK.z - reach) - heightAt(SHIPWRECK.x, SHIPWRECK.z + reach),
  ).normalize();
  // Lying across the slope keeps both ends near the ground.
  const heading = Math.atan2(-SHIPWRECK.x, -SHIPWRECK.z);
  const quaternion = new Quaternion()
    .setFromUnitVectors(new Vector3(0, 1, 0), normal)
    .multiply(new Quaternion().setFromEuler(new Euler(0.14, heading, 0.04, "YXZ")));
  return { position: new Vector3(SHIPWRECK.x, heightAt(SHIPWRECK.x, SHIPWRECK.z) - 0.5, SHIPWRECK.z), quaternion };
}

function createShipwreck(random: () => number): Group {
  const planksA: number[] = [];
  const planksB: number[] = [];
  const slices = 20;
  const strakes = 6;
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < slices; i += 1) {
      for (let j = 0; j < strakes; j += 1) {
        const a0 = -1 + (2 * i) / slices;
        const a1 = -1 + (2 * (i + 1)) / slices;
        const d0 = j / strakes;
        const d1 = (j + 0.93) / strakes;
        // A ragged hole in one side shows the ribs.
        if (side === 1 && ((i - 8) / 3.2) ** 2 + ((j - 2) / 1.8) ** 2 < 1) continue;
        const corners = [hullPoint(a0, d0, side), hullPoint(a1, d0, side), hullPoint(a1, d1, side), hullPoint(a0, d1, side)];
        (j % 2 === 0 ? planksA : planksB).push(...corners[0], ...corners[1], ...corners[2], ...corners[0], ...corners[2], ...corners[3]);
      }
    }
  }
  // Flat stern.
  for (let j = 0; j < strakes; j += 1) {
    const top = j / strakes;
    const bottom = (j + 1) / strakes;
    const corners = [hullPoint(-1, top, -1), hullPoint(-1, top, 1), hullPoint(-1, bottom, 1), hullPoint(-1, bottom, -1)];
    (j % 2 === 0 ? planksB : planksA).push(...corners[0], ...corners[1], ...corners[2], ...corners[0], ...corners[2], ...corners[3]);
  }

  const trim: BufferGeometry[] = [];
  const deck: BufferGeometry[] = [];
  const v = (point: [number, number, number]): Vector3 => new Vector3(...point);
  for (let i = 0; i < slices; i += 1) {
    const a0 = -1 + (2 * i) / slices;
    const a1 = -1 + (2 * (i + 1)) / slices;
    for (const side of [-1, 1]) trim.push(beam(v(hullPoint(a0, 0, side)), v(hullPoint(a1, 0, side)), 0.17));
    trim.push(beam(v(hullPoint(a0, 1, 1)), v(hullPoint(a1, 1, 1)), 0.2));
    // Ribs inside the hull and a railing above it, some posts missing.
    if (i % 2 === 0) {
      for (const side of [-1, 1]) {
        for (let j = 0; j < 4; j += 1) {
          trim.push(beam(v(hullPoint(a0, j / 4, side * 0.96)), v(hullPoint(a0, (j + 1) / 4, side * 0.96)), 0.1));
        }
        if (random() > 0.25) {
          const base = v(hullPoint(a0, 0, side));
          trim.push(beam(base, base.clone().add(new Vector3(0, 0.75, 0)), 0.08));
        }
      }
    }
    // Deck boards, with a few gone.
    if (i !== 7 && i !== 12 && i < slices - 1) {
      const middle = (a0 + a1) / 2;
      deck.push(box([(2 * HULL_HALF_LENGTH) / slices - 0.08, 0.14, hullHalfWidth(middle) * 1.92], [middle * HULL_HALF_LENGTH, DECK_HEIGHT - 0.12, 0]));
    }
  }
  // Raised cabin at the stern and the pointed bowsprit.
  deck.push(box([3.2, 0.16, 4.6], [-6.2, 4.5, 0]), box([0.2, 1.5, 4.4], [-4.7, 3.75, 0]), box([0.2, 1.5, 3.8], [-7.7, 3.75, 0]));
  for (const z of [-2.2, 2.2]) deck.push(box([3.1, 1.5, 0.16], [-6.2, 3.75, z]));
  trim.push(beam(new Vector3(6.8, 3.1, 0), new Vector3(11.2, 4.7, 0), 0.22, 0.08));

  const mainTop = new Vector3(1.9, 13.2, -1.3);
  trim.push(beam(new Vector3(0.5, 1, 0), mainTop, 0.34, 0.15, 8));
  trim.push(beam(new Vector3(1.55, 10.7, -4.3), new Vector3(1.55, 10.1, 2.2), 0.14));
  trim.push(beam(new Vector3(-4, 1, 0), new Vector3(-5.4, 9.6, 1.2), 0.28, 0.13, 8));
  trim.push(beam(new Vector3(-5, 7.6, -1.4), new Vector3(-5, 7, 3.2), 0.11));
  // A broken mast lying across the deck.
  trim.push(beam(new Vector3(3.5, 3.1, -2.9), new Vector3(5.6, 3.7, 3.6), 0.24, 0.18, 8));
  for (const z of [-2.4, 2.4]) trim.push(beam(new Vector3(0.4, 3, z), mainTop, 0.035));

  // Torn sail: a bent sheet with a ragged bottom edge and holes.
  const sailPoints: number[] = [];
  const columns = 10;
  const rows = 8;
  const sailPoint = (column: number, row: number): [number, number, number] => {
    const across = column / columns;
    const drop = row / rows;
    const ragged = row === rows ? Math.sin(column * 2.7) * 0.6 : 0;
    return [1.65 + Math.sin(across * Math.PI) * drop * 1.2 - drop * 0.5, 10.6 - across * 0.55 - drop * 5 + ragged, -4 + across * 5.9];
  };
  const holes = new Set(["2,3", "3,3", "3,4", "7,5", "8,7", "0,7", "1,7", "5,7", "6,1", "9,6"]);
  for (let column = 0; column < columns; column += 1) {
    for (let row = 0; row < rows; row += 1) {
      if (holes.has(`${column},${row}`)) continue;
      const a = sailPoint(column, row);
      const b = sailPoint(column + 1, row);
      const c = sailPoint(column + 1, row + 1);
      const d = sailPoint(column, row + 1);
      sailPoints.push(...a, ...b, ...c);
      // A torn corner on every few squares.
      if ((column * 3 + row) % 7 !== 3) sailPoints.push(...a, ...c, ...d);
    }
  }

  const ship = new Group();
  ship.add(
    solid(triangles(planksA), flat(0x8a5a35, { side: DoubleSide })),
    solid(triangles(planksB), flat(0x714728, { side: DoubleSide })),
    solid(merge(deck), flat(0x9c6c40)),
    solid(merge(trim), flat(0x57371f)),
    solid(triangles(sailPoints), flat(0xe8dcc0, { side: DoubleSide })),
  );
  const pose = shipwreckPose();
  ship.position.copy(pose.position);
  ship.quaternion.copy(pose.quaternion);

  const group = new Group();
  group.name = "shipwreck";
  group.add(ship, createRopeLadder(ship));
  return makeSolid(group, [hullObstacle(ship)]);
}

/** The hull's outline as it lies, leaning, on the seabed. */
function hullObstacle(ship: Group): Obstacle {
  ship.updateMatrix();
  const spots: Spot[] = [];
  for (let along = -1; along <= 1; along += 0.1) {
    for (const side of [-1, 1]) {
      for (const down of [0, 0.5, 1]) {
        const { x, z } = new Vector3(...hullPoint(Math.min(1, along), down, side)).applyMatrix4(ship.matrix);
        spots.push({ x, z });
      }
    }
  }
  return outlineAround(spots);
}

/** A rope ladder from the deck rail down to the seabed, on the side facing the island. Built in world space. */
function createRopeLadder(ship: Group): Mesh {
  ship.updateMatrix();
  const toWorld = (point: [number, number, number]): Vector3 => new Vector3(...point).applyMatrix4(ship.matrix);
  const islandward = (side: number): number => toWorld(hullPoint(-0.15, 0, side)).setY(0).length();
  const side = islandward(1) < islandward(-1) ? 1 : -1;
  const ropes: BufferGeometry[] = [];
  const rails = [-0.22, -0.13].map((along) => {
    const top = toWorld(hullPoint(along, 0, side));
    const out = toWorld(hullPoint(along, 0, side * 1.45));
    return { top, bottom: new Vector3(out.x, heightAt(out.x, out.z), out.z) };
  });
  for (const rail of rails) ropes.push(beam(rail.top, rail.bottom, 0.05, 0.05, 5));
  const rungs = Math.max(3, Math.round(rails[0].top.distanceTo(rails[0].bottom) / 0.45));
  for (let i = 1; i < rungs; i += 1) {
    const [from, to] = rails.map((rail) => rail.top.clone().lerp(rail.bottom, i / rungs));
    ropes.push(beam(from, to, 0.045, 0.045, 5));
  }
  return solid(merge(ropes), flat(0xd2b377));
}

/** A block whose corners and faces are knocked about, so it reads as hewn stone. */
function roughBlock(): BufferGeometry {
  const geometry = new BoxGeometry(1, 1, 1, 2, 2, 2);
  const position = geometry.getAttribute("position");
  // Nudged by an amount based on where each corner is, so faces that share a corner stay joined.
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const wear = Math.hypot(x, y, z) > 0.8 ? 0.86 : 1;
    const bump = wear * (1 + 0.1 * Math.sin(x * 11.3 + y * 7.9 + z * 9.7));
    position.setXYZ(i, x * bump, y * bump, z * bump);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** The old stone ring around the drain. The glow inside it comes from oceanProps. */
function createPlugRing(random: () => number): InstancedMesh {
  const placements: Placement[] = [];
  /** A number a little above or below 1. */
  const roughly = (spread: number): number => 1 + (random() - 0.5) * 2 * spread;
  const worn = (color: number): number => new Color(color).multiplyScalar(roughly(0.1)).getHex();
  // Every wall stone is a bit off in size, place and tilt, like a ruin that has settled.
  const stone = (radius: number, angle: number, [wide, tall, deep]: [number, number, number], lift: number, color: number): void => {
    const out = radius + (random() - 0.5) * 0.16;
    const round = angle + (random() - 0.5) * 0.07;
    const x = PLUG.x + Math.cos(round) * out;
    const z = PLUG.z + Math.sin(round) * out;
    placements.push({
      position: { x, y: heightAt(x, z) + lift, z },
      scale: [wide * roughly(0.14), tall * roughly(0.12), deep * roughly(0.2)],
      rotation: [(random() - 0.5) * 0.14, -round + (random() - 0.5) * 0.3, (random() - 0.5) * 0.14],
      color: worn(color),
    });
  };
  for (let i = 0; i < 18; i += 1) {
    stone(PLUG_RING_RADIUS, (i / 18) * Math.PI * 2, [0.85, 0.7 + random() * 0.12, 1.02], 0.25, i % 2 === 0 ? 0x9b9c93 : 0x85877f);
  }
  for (let i = 0; i < 24; i += 1) {
    stone(PLUG_RING_RADIUS + 0.85, (i / 24) * Math.PI * 2 + 0.1, [0.7, 0.28, 0.95], 0.08, 0x74786f);
  }
  // Standing stones, some broken short. Each cap is placed from its own pillar's size, so it always rests on top.
  for (let i = 0; i < 8; i += 1) {
    const height = (i % 3 === 0 ? 1.1 : 2.4) * roughly(0.18);
    const angle = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const x = PLUG.x + Math.cos(angle) * 5.4;
    const z = PLUG.z + Math.sin(angle) * 5.4;
    const base = heightAt(x, z) - 0.1;
    const turn = -angle + (random() - 0.5) * 0.4;
    const thickness = 0.28 * roughly(0.2);
    placements.push({
      position: { x, y: base + height / 2, z },
      scale: [0.65 * roughly(0.14), height, 0.65 * roughly(0.14)],
      rotation: [0, turn, 0],
      color: worn(0x8e9189),
    });
    placements.push({
      // Sunk a little into the pillar's rough top, so no daylight shows between them.
      position: { x, y: base + height + thickness / 2 - 0.12, z },
      scale: [0.88 * roughly(0.1), thickness, 0.88 * roughly(0.1)],
      rotation: [0, turn + (random() - 0.5) * 0.5, 0],
      color: worn(0xa7a89d),
    });
  }
  const ring = instances(roughBlock(), flat(0xffffff), placements, true);
  ring.name = "plugRing";
  // The drain's wooden drum, the knee-high wall around it, and the standing stones.
  const obstacles = [circle(PLUG.x, PLUG.z, 2.05)];
  for (let i = 0; i < 36; i += 1) {
    const angle = (i / 36) * Math.PI * 2;
    obstacles.push(circle(PLUG.x + Math.cos(angle) * PLUG_RING_RADIUS, PLUG.z + Math.sin(angle) * PLUG_RING_RADIUS, 0.42));
  }
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * Math.PI * 2 + Math.PI / 8;
    obstacles.push(circle(PLUG.x + Math.cos(angle) * 5.4, PLUG.z + Math.sin(angle) * 5.4, 0.45));
  }
  return makeSolid(ring, obstacles);
}

function createGround(): Mesh {
  const ground = solid(createTerrainGeometry(), new MeshLambertMaterial({ vertexColors: true, flatShading: true }), false);
  ground.name = "ground";
  return ground;
}

// ---------------------------------------------------------------- scene

function unavailableScene(): OceanScene {
  const noop = (): void => {};
  return {
    canvas: document.createElement("canvas"),
    available: false,
    obstacles: [],
    resize: noop,
    render: noop,
    sparkle: noop,
    dispose: noop,
  };
}

/** Frees every geometry and material under `root`. */
function disposeObjects(root: Object3D): void {
  const owned = new Set<{ dispose(): void }>();
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    owned.add(object.geometry);
    for (const material of [object.material].flat()) owned.add(material);
    if (object instanceof InstancedMesh) owned.add(object);
  });
  for (const item of owned) item.dispose();
}

export function createOceanScene(): OceanScene {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  } catch {
    return unavailableScene();
  }

  const pixelRatio = (): number => Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(pixelRatio());
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.style.cssText = "width:100%;height:100%;display:block";

  const scene = new Scene();
  scene.fog = new Fog(HORIZON_COLOR, 75, 430);
  const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, NEAR, FAR);
  camera.rotation.order = "YXZ";

  const world = new Group();
  const random = seededRandom(2026);
  const sky = createSky();
  const clouds = createClouds(random);
  const waterMaterial = createWaterMaterial(SUN_DIRECTION);
  const water = createWater(waterMaterial);
  world.add(
    sky,
    clouds,
    createHorizon(random),
    createGround(),
    water,
    createBoulders(random),
    createGrass(random),
    createPalms(random),
    createSeabedLife(random),
    createPier(),
    createStall(),
    createShipwreck(random),
    createPlugRing(random),
  );

  const skyLight = new HemisphereLight(0xcfeaff, 0xc9a777, 0.75);
  const sun = new DirectionalLight(0xfff0cf, 1.05);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  const shadowCamera = sun.shadow.camera;
  shadowCamera.left = shadowCamera.bottom = -SHADOW_HALF_SIZE;
  shadowCamera.right = shadowCamera.top = SHADOW_HALF_SIZE;
  shadowCamera.near = 1;
  shadowCamera.far = 150;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.06;
  sun.shadow.radius = 3;

  const props = createOceanProps();
  camera.add(props.hands);
  scene.add(world, skyLight, sun, sun.target, camera, props.world);
  const obstacles = world.children.flatMap((child) => (child.userData.obstacles ?? []) as Obstacle[]);

  let time = 0;
  let disposed = false;

  return {
    canvas,
    available: true,
    obstacles,

    resize(width: number, height: number): void {
      if (disposed || width <= 0 || height <= 0) return;
      renderer.setPixelRatio(pixelRatio());
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    },

    render(frame: OceanFrame, deltaSeconds: number): void {
      if (disposed) return;
      const dt = Math.min(Math.max(deltaSeconds, 0), 0.1);
      time += dt;
      const { position } = frame.view;
      camera.position.set(position.x, position.y, position.z);
      camera.quaternion.copy(viewToQuaternion(frame.view));
      sky.position.copy(camera.position);
      clouds.rotation.y = time * 0.004;

      water.visible = isWaterVisible(frame.waterLevel, frame.drained);
      water.position.y = frame.waterLevel;
      waterMaterial.uniforms.uTime.value = time;
      waterMaterial.uniforms.uLevel.value = frame.waterLevel;

      // Shadows are only drawn near the player. Moving in whole meters keeps their edges from shimmering.
      sun.target.position.set(Math.round(position.x), Math.round(position.y), Math.round(position.z));
      sun.position.copy(sun.target.position).addScaledVector(SUN_DIRECTION, 70);

      props.update(frame, dt);
      renderer.render(scene, camera);
    },

    sparkle(at: Point): void {
      if (!disposed) props.sparkle(at);
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      // The props free their own things.
      camera.remove(props.hands);
      scene.remove(props.world);
      props.dispose();
      disposeObjects(world);
      sun.dispose();
      scene.clear();
      renderer.dispose();
      canvas.remove();
    },
  };
}
