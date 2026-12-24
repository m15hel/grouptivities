// The world around the track, themed: round trees and flowers for the meadow, cacti, mesas and arches for the
// desert, snowy pines and drifts under falling snow, and lamps, glowing mushrooms, neon and a lit skyline for night.
// Repeated things are instanced (one draw call for hundreds), and clouds drift overhead.

import {
  BoxGeometry,
  BufferGeometry,
  CapsuleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Euler,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Points,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  Vector3,
  type Material,
  type Texture,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { seeded } from "./kartGeometry";
import { createParticleLayer, finishFragment, type ParticleLayer } from "./kartEffectsMaterials";
import { ParticlePool } from "./kartEffectsPool";
import { cssToHex, lightLevels, mixHex, shadeHex } from "./kartLooks";
import { beamTexture, neonTexture, softDot, windowTexture } from "./kartTextures";
import { locate, type Track } from "./track";
import type { TrackTheme } from "./kartTypes";

interface Spot {
  x: number;
  z: number;
  scale: number;
  turn: number;
}

/** Spots beside the track between two sideways distances past the barrier, keeping clear of other parts of the road. */
function scatter(track: Track, random: () => number, every: number, near: number, far: number, clearance: number): Spot[] {
  const spots: Spot[] = [];
  const edge = track.width / 2 + track.grass;
  for (let i = 0; i < track.samples.length; i += every) {
    for (const side of [-1, 1]) {
      const sample = track.samples[i];
      const lateral = side * (edge + near + random() * (far - near));
      const x = sample.x + sample.nx * lateral;
      const z = sample.y + sample.ny * lateral;
      if (Math.abs(locate(track, x, z).offset) < edge + clearance) continue;
      spots.push({ x, z, scale: 0.75 + random() * 0.8, turn: random() * Math.PI * 2 });
    }
  }
  return spots;
}

/** One piece of a scenery object: a shape, its color, and where it sits in the object. */
export interface Part {
  geometry: BufferGeometry;
  color: number;
  at?: [number, number, number];
  scale?: [number, number, number];
  turn?: [number, number, number];
}

/** Joins the pieces into one shape with their colors painted in, so a whole tree or cactus is a single instance. */
export function compose(parts: Part[]): BufferGeometry {
  const matrix = new Matrix4();
  const baked = parts.map(({ geometry, color, at = [0, 0, 0], scale = [1, 1, 1], turn = [0, 0, 0] }) => {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    flat.deleteAttribute("uv");
    flat.applyMatrix4(matrix.compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(...scale)));
    const paint = new Color(color);
    const count = flat.getAttribute("position").count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) colors.set([paint.r, paint.g, paint.b], i * 3);
    flat.setAttribute("color", new Float32BufferAttribute(colors, 3));
    return flat;
  });
  const merged = mergeGeometries(baked)!;
  for (const piece of baked) piece.dispose();
  for (const { geometry } of parts) geometry.dispose();
  return merged;
}

/** A slightly different near-white tint for each copy, so repeated trees and rocks are not all alike. */
function variation(random: () => number, amount = 0.25): Color {
  return new Color(1 - random() * amount, 1 - random() * amount * 0.8, 1 - random() * amount);
}

/** Puts a copy of a shape at each spot, with its own size, turn, and tint. */
function instances(geometry: BufferGeometry, material: Material, spots: Spot[], random: () => number, { cast = false, lift = 0, size = 1, stretch = [1, 1, 1] as [number, number, number] } = {}): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, Math.max(1, spots.length));
  mesh.count = spots.length;
  const dummy = new Object3D();
  spots.forEach((spot, i) => {
    dummy.position.set(spot.x, lift * spot.scale, spot.z);
    dummy.rotation.set(0, spot.turn, 0);
    dummy.scale.set(spot.scale * size * stretch[0], spot.scale * size * stretch[1], spot.scale * size * stretch[2]);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, variation(random));
  });
  mesh.castShadow = cast;
  mesh.receiveShadow = false;
  return mesh;
}

/** What the scenery gives the scene: the objects to add, glowing dots to keep sized, and things that move each frame. */
export interface Scenery {
  group: Object3D;
  layers: ParticleLayer[];
  /** Moves what moves (falling snow, neon flicker). `anchor` is where the camera is. */
  update(time: number, anchor: Vector3): void;
}

function vertexColored(roughness = 0.95, flatShading = false): MeshStandardMaterial {
  return new MeshStandardMaterial({ vertexColors: true, roughness, flatShading });
}

/** Static glowing dots (lamp halos, mushroom glow) drawn as one batch. */
function glowDots(points: { x: number; y: number; z: number; color: number; size: number; alpha: number }[]): ParticleLayer {
  const pool = new ParticlePool(Math.max(1, points.length));
  for (const dot of points) pool.spawn(dot.x, dot.y, dot.z, 0, 0, 0, 1e9, dot.size, dot.color, dot.alpha);
  const layer = createParticleLayer(pool, "soft", true);
  layer.refresh();
  return layer;
}

// ---------------------------------------------------------------------------------------------- meadow

function buildMeadow(track: Track, random: () => number, group: Group): void {
  const trees = scatter(track, random, 4, 40, 320, 30);
  const leafy = trees.filter((_, i) => i % 3 !== 0);
  const pines = trees.filter((_, i) => i % 3 === 0);
  const bark = 0x7b5a3d;

  // Each leafy tree is three round clumps of leaves on a trunk, nudged around so it isn't a perfect ball.
  const crown = new IcosahedronGeometry(1, 2);
  group.add(
    instances(
      compose([
        { geometry: new CylinderGeometry(4, 6.5, 34, 8), color: bark, at: [0, 17, 0] },
        { geometry: crown.clone(), color: 0x4f9a3c, at: [0, 52, 0], scale: [26, 22, 26] },
        { geometry: crown.clone(), color: 0x62ad46, at: [14, 44, 6], scale: [19, 16, 19] },
        { geometry: crown.clone(), color: 0x57a043, at: [-12, 46, -8], scale: [20, 17, 20] },
      ]),
      vertexColored(),
      leafy,
      random,
      { cast: true },
    ),
  );
  crown.dispose();

  group.add(
    instances(
      compose([
        { geometry: new CylinderGeometry(3.5, 5.5, 30, 8), color: bark, at: [0, 15, 0] },
        { geometry: new ConeGeometry(28, 40, 10), color: 0x2f6b3a, at: [0, 44, 0] },
        { geometry: new ConeGeometry(22, 36, 10), color: 0x37783f, at: [0, 64, 0] },
        { geometry: new ConeGeometry(15, 32, 10), color: 0x3f8445, at: [0, 82, 0] },
      ]),
      vertexColored(),
      pines,
      random,
      { cast: true },
    ),
  );

  // Bushes close to the barrier, rocks further out, and flowers scattered through the grass.
  const bushes = scatter(track, random, 2, 8, 70, 14);
  group.add(instances(compose([{ geometry: new IcosahedronGeometry(1, 1), color: 0x4c9c3e, at: [0, 7, 0], scale: [13, 8, 13] }]), vertexColored(), bushes, random));
  const rocks = scatter(track, random, 7, 20, 200, 20);
  group.add(instances(compose([{ geometry: new DodecahedronGeometry(1, 0), color: 0x9a9ca3, at: [0, 6, 0], scale: [14, 9, 12] }]), vertexColored(0.9, true), rocks, random, { cast: true }));

  const flowers = scatter(track, random, 1, 4, 60, 8);
  const petals = new InstancedMesh(new IcosahedronGeometry(2.4, 0), new MeshStandardMaterial({ roughness: 0.6, emissive: 0x444444 }), flowers.length);
  const dummy = new Object3D();
  const palette = [0xff8fb5, 0xffe066, 0xffffff, 0xb79dff, 0xff9a6a];
  flowers.forEach((spot, i) => {
    dummy.position.set(spot.x, 2, spot.z);
    dummy.scale.setScalar(0.7 + spot.scale * 0.5);
    dummy.updateMatrix();
    petals.setMatrixAt(i, dummy.matrix);
    petals.setColorAt(i, new Color(palette[i % palette.length]));
  });
  group.add(petals);
}

// ---------------------------------------------------------------------------------------------- desert

function buildDesert(track: Track, random: () => number, group: Group, theme: TrackTheme): void {
  const sand = cssToHex(theme.grass.light);
  const green = 0x4d8a4f;
  const capsule = (radius: number, length: number) => new CapsuleGeometry(radius, length, 6, 12);
  // A saguaro: a tall trunk with two arms that bend up.
  const cactus = compose([
    { geometry: capsule(6, 70), color: green, at: [0, 41, 0] },
    { geometry: capsule(3.6, 16), color: green, at: [-12, 40, 0], turn: [0, 0, Math.PI / 2] },
    { geometry: capsule(3.6, 24), color: green, at: [-20, 54, 0] },
    { geometry: capsule(3.4, 12), color: green, at: [11, 52, 0], turn: [0, 0, Math.PI / 2] },
    { geometry: capsule(3.4, 18), color: green, at: [18, 62, 0] },
  ]);
  group.add(instances(cactus, vertexColored(), scatter(track, random, 5, 20, 260, 24), random, { cast: true }));

  // Mesas: broad flat-topped towers of banded red rock.
  const bands = [0xb8603e, 0xc9774a, 0xa8553a, 0xd48a58];
  const mesa = compose(
    bands.map((color, i) => ({ geometry: new CylinderGeometry(40 - i * 3 - 2, 40 - i * 3, 32, 9), color, at: [0, 16 + i * 32, 0] as [number, number, number] })),
  );
  group.add(instances(mesa, vertexColored(1, true), scatter(track, random, 28, 160, 520, 60).map((spot) => ({ ...spot, scale: 1.4 + spot.scale * 1.2 })), random, { cast: true }));

  // Natural arches: a half ring of rock standing on two legs.
  const arch = compose([
    { geometry: new TorusGeometry(34, 12, 8, 14, Math.PI), color: 0xc9774a, at: [0, 36, 0] },
    { geometry: new CylinderGeometry(12, 15, 38, 8), color: 0xb8603e, at: [-34, 19, 0] },
    { geometry: new CylinderGeometry(12, 15, 38, 8), color: 0xb8603e, at: [34, 19, 0] },
  ]);
  group.add(instances(arch, vertexColored(1, true), scatter(track, random, 70, 90, 300, 50).map((spot) => ({ ...spot, scale: 1.2 + spot.scale * 0.5 })), random, { cast: true }));

  // Dunes, dry bushes, and rocks.
  const dunes = scatter(track, random, 6, 120, 700, 80);
  group.add(instances(compose([{ geometry: new SphereGeometry(1, 14, 8), color: shadeHex(sand, 0.96), at: [0, 0, 0], scale: [1, 0.2, 0.8] }]), vertexColored(1), dunes, random, { size: 110, lift: -3 }));
  const dry = scatter(track, random, 2, 8, 90, 14);
  group.add(instances(compose([{ geometry: new DodecahedronGeometry(1, 0), color: 0x9a8a55, at: [0, 4, 0], scale: [9, 5, 9] }, { geometry: new DodecahedronGeometry(1, 0), color: 0x7c7040, at: [5, 6, 3], scale: [5, 5, 5] }]), vertexColored(1, true), dry, random));
  const rocks = scatter(track, random, 6, 20, 220, 20);
  group.add(instances(compose([{ geometry: new DodecahedronGeometry(1, 0), color: 0xb08266, at: [0, 6, 0], scale: [15, 10, 13] }]), vertexColored(0.9, true), rocks, random, { cast: true }));
}

// ---------------------------------------------------------------------------------------------- snow

function buildSnow(track: Track, random: () => number, group: Group): void {
  const snowPine = compose([
    { geometry: new CylinderGeometry(3.5, 5.5, 26, 8), color: 0x6b4f3a, at: [0, 13, 0] },
    { geometry: new ConeGeometry(30, 40, 10), color: 0x2d5f4a, at: [0, 40, 0] },
    { geometry: new ConeGeometry(25, 30, 10), color: 0xf4f9ff, at: [0, 43, 0] },
    { geometry: new ConeGeometry(23, 36, 10), color: 0x336a52, at: [0, 62, 0] },
    { geometry: new ConeGeometry(19, 28, 10), color: 0xf4f9ff, at: [0, 65, 0] },
    { geometry: new ConeGeometry(16, 32, 10), color: 0x3a7358, at: [0, 82, 0] },
    { geometry: new ConeGeometry(12, 24, 10), color: 0xffffff, at: [0, 85, 0] },
  ]);
  group.add(instances(snowPine, vertexColored(0.9), scatter(track, random, 3, 40, 320, 30), random, { cast: true }));

  // Snowdrifts, ice boulders that catch the light, and a few snowmen.
  const drifts = scatter(track, random, 3, 10, 160, 14);
  group.add(instances(compose([{ geometry: new SphereGeometry(1, 14, 8), color: 0xf6faff, scale: [1, 0.38, 0.8] }]), vertexColored(0.8), drifts, random, { size: 38, lift: -2 }));
  const ice = new MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.15, flatShading: true, emissive: 0x1d3a5c, emissiveIntensity: 0.5 });
  group.add(instances(compose([{ geometry: new IcosahedronGeometry(1, 0), color: 0xa9dcf5, at: [0, 7, 0], scale: [13, 15, 11] }, { geometry: new IcosahedronGeometry(1, 0), color: 0xcdeeff, at: [10, 4, 4], scale: [7, 8, 6] }]), ice, scatter(track, random, 6, 18, 200, 20), random, { cast: true }));
  const snowman = compose([
    { geometry: new SphereGeometry(10, 14, 10), color: 0xffffff, at: [0, 9, 0] },
    { geometry: new SphereGeometry(7.5, 14, 10), color: 0xffffff, at: [0, 24, 0] },
    { geometry: new SphereGeometry(5.5, 14, 10), color: 0xffffff, at: [0, 35, 0] },
    { geometry: new ConeGeometry(1.2, 6, 8), color: 0xff8a3d, at: [0, 35, 6], turn: [Math.PI / 2, 0, 0] },
    { geometry: new CylinderGeometry(4, 4, 6, 10), color: 0x2a2d3a, at: [0, 42, 0] },
    { geometry: new CylinderGeometry(6.5, 6.5, 1, 12), color: 0x2a2d3a, at: [0, 39.5, 0] },
    { geometry: new SphereGeometry(0.9, 6, 6), color: 0x23262f, at: [-2, 36.5, 5] },
    { geometry: new SphereGeometry(0.9, 6, 6), color: 0x23262f, at: [2, 36.5, 5] },
  ]);
  group.add(instances(snowman, vertexColored(0.8), scatter(track, random, 40, 20, 120, 22), random, { cast: true }));
}

/** Snow falling around the camera: the flakes live in a box that follows it, and wrap around, all worked out on the graphics card. */
function buildSnowfall(): { points: Points; update(time: number, anchor: Vector3): void } {
  const random = seeded(7);
  const count = 900;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count * 3; i++) positions[i] = random();
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  const material = new ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAnchor: { value: new Vector3() }, uScale: { value: 400 } },
    vertexShader: `
      uniform float uTime; uniform vec3 uAnchor; uniform float uScale; varying float vFade;
      void main() {
        vec3 box = vec3(700.0, 330.0, 700.0);
        vec3 p = position * box;
        p.y -= uTime * (28.0 + position.x * 22.0);
        p.x += sin(uTime * 0.7 + position.z * 20.0) * 14.0;
        p.z += cos(uTime * 0.5 + position.x * 20.0) * 14.0;
        vec3 world = uAnchor + mod(p - uAnchor + box * 0.5, box) - box * 0.5;
        world.y = mod(p.y, box.y);
        vec4 view = viewMatrix * vec4(world, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp((1.2 + position.y * 1.4) * uScale / max(1.0, -view.z), 1.0, 9.0);
        vFade = smoothstep(900.0, 60.0, -view.z);
      }`,
    fragmentShader: finishFragment(`
      varying float vFade;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(vec3(1.0), smoothstep(1.0, 0.2, d) * 0.85 * vFade);
      }`),
    transparent: true,
    depthWrite: false,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 6;
  return {
    points,
    update(time, anchor) {
      material.uniforms.uTime.value = time;
      material.uniforms.uAnchor.value.copy(anchor);
    },
  };
}

// ---------------------------------------------------------------------------------------------- night

/** Sets a building box's texture coordinates so the windows keep their size on every wall, and the roof is dark. */
function windowedBox(width: number, height: number, depth: number): BoxGeometry {
  const box = new BoxGeometry(width, height, depth);
  const normal = box.getAttribute("normal");
  const uv = box.getAttribute("uv");
  const cell = 112;
  for (let i = 0; i < uv.count; i++) {
    if (Math.abs(normal.getY(i)) > 0.5) {
      uv.setXY(i, 0.01, 0.01);
    } else {
      const across = Math.abs(normal.getX(i)) > 0.5 ? depth : width;
      uv.setXY(i, uv.getX(i) * (across / cell), uv.getY(i) * (height / cell));
    }
  }
  return box;
}

function buildNight(track: Track, random: () => number, group: Group, layers: ParticleLayer[], theme: TrackTheme): { update(time: number): void } {
  const glow = lightLevels(theme.night).glow;
  const edge = track.width / 2 + track.grass;
  const warm = new Color(1.7, 1.45, 0.95);

  // Street lamps beside the barrier, alternating sides, each with a halo and a pool of light on the road edge.
  const poles = new InstancedMesh(
    compose([
      { geometry: new CylinderGeometry(1.6, 2.4, 78, 8), color: 0x2a2f45, at: [0, 39, 0] },
      { geometry: new BoxGeometry(2, 2, 22), color: 0x2a2f45, at: [0, 78, 8] },
    ]),
    vertexColored(0.6),
    Math.ceil(track.samples.length / 6) + 1,
  );
  const heads = new InstancedMesh(new BoxGeometry(7, 2.4, 12), new MeshBasicMaterial({ color: warm, toneMapped: false }), poles.count);
  const pools = new InstancedMesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: softDot(), color: new Color(1.0, 0.82, 0.5), transparent: true, opacity: 0.55, depthWrite: false, blending: 2 }), poles.count);
  const halos: { x: number; y: number; z: number; color: number; size: number; alpha: number }[] = [];
  const dummy = new Object3D();
  let lamps = 0;
  for (let i = 0; i < track.samples.length; i += 6) {
    const side = (i / 6) % 2 === 0 ? -1 : 1;
    const sample = track.samples[i];
    const lateral = side * (edge + 14);
    const x = sample.x + sample.nx * lateral;
    const z = sample.y + sample.ny * lateral;
    // The arm reaches toward the road: face the pole's +z arm toward the track.
    dummy.position.set(x, 0, z);
    dummy.rotation.set(0, Math.atan2(-sample.nx * side, -sample.ny * side), 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    poles.setMatrixAt(lamps, dummy.matrix);
    const headAt = new Vector3(0, 76.6, 8).applyMatrix4(dummy.matrix);
    dummy.position.copy(headAt);
    dummy.updateMatrix();
    heads.setMatrixAt(lamps, dummy.matrix);
    halos.push({ x: headAt.x, y: headAt.y, z: headAt.z, color: 0xffd9a0, size: 46, alpha: 0.85 });
    const poolX = sample.x + sample.nx * side * (edge - 60);
    const poolZ = sample.y + sample.ny * side * (edge - 60);
    dummy.position.set(poolX, 0.9, poolZ);
    dummy.rotation.set(-Math.PI / 2, 0, 0);
    dummy.scale.set(190, 190, 1);
    dummy.updateMatrix();
    pools.setMatrixAt(lamps, dummy.matrix);
    lamps++;
  }
  for (const mesh of [poles, heads, pools]) {
    mesh.count = lamps;
    group.add(mesh);
  }
  poles.castShadow = true;
  layers.push(glowDots(halos));

  // Glowing mushrooms in teal, pink, and violet.
  const mushrooms = scatter(track, random, 3, 14, 150, 18);
  const capColors = [0x5ff2d6, 0xff6fb5, 0xa68bff];
  const mushroomMaterial = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const stems = new InstancedMesh(compose([{ geometry: new CylinderGeometry(2.6, 3.4, 13, 8), color: 0xe9e4f5, at: [0, 6.5, 0] }]), vertexColored(0.8), mushrooms.length);
  const caps = new InstancedMesh(compose([{ geometry: new SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), color: 0xffffff, at: [0, 11, 0], scale: [9, 6.5, 9] }]), mushroomMaterial, mushrooms.length);
  const dots: typeof halos = [];
  mushrooms.forEach((spot, i) => {
    dummy.position.set(spot.x, 0, spot.z);
    dummy.rotation.set(0, spot.turn, 0);
    dummy.scale.setScalar(spot.scale * 1.3);
    dummy.updateMatrix();
    stems.setMatrixAt(i, dummy.matrix);
    caps.setMatrixAt(i, dummy.matrix);
    const color = capColors[i % capColors.length];
    caps.setColorAt(i, new Color(color).multiplyScalar(1.5));
    if (i % 2 === 0) dots.push({ x: spot.x, y: 12 * spot.scale, z: spot.z, color, size: 34 * spot.scale, alpha: 0.5 });
  });
  group.add(stems, caps);
  layers.push(glowDots(dots));

  // Neon signs on posts, in three styles.
  const neonTextures = [neonTexture("DISCO", "#ff4fd8"), neonTexture("GO GO", "#4ff2ff"), neonTexture("ZOOM", "#ffe14f")];
  const neonSpots = scatter(track, random, 14, 6, 60, 10);
  neonSpots.forEach((spot, i) => {
    const sign = new Mesh(new PlaneGeometry(46, 17), new MeshBasicMaterial({ map: neonTextures[i % neonTextures.length], toneMapped: false, color: new Color(1.4, 1.4, 1.4) }));
    const post = new Mesh(new CylinderGeometry(1.3, 1.3, 44, 6), new MeshStandardMaterial({ color: 0x2a2f45 }));
    sign.position.set(spot.x, 54, spot.z);
    // Face the middle of the track.
    const toTrack = locate(track, spot.x, spot.z);
    const near = track.samples[toTrack.index];
    sign.rotation.y = Math.atan2(near.x - spot.x, near.y - spot.z);
    post.position.set(spot.x, 22, spot.z);
    group.add(sign, post);
  });

  // Dark pines, and a skyline of lit towers behind everything.
  group.add(
    instances(
      compose([
        { geometry: new CylinderGeometry(3.5, 5.5, 30, 8), color: 0x1c1c26, at: [0, 15, 0] },
        { geometry: new ConeGeometry(28, 40, 10), color: 0x142a2e, at: [0, 44, 0] },
        { geometry: new ConeGeometry(22, 36, 10), color: 0x183236, at: [0, 64, 0] },
        { geometry: new ConeGeometry(15, 32, 10), color: 0x1c3a3e, at: [0, 82, 0] },
      ]),
      vertexColored(),
      scatter(track, random, 6, 40, 280, 30),
      random,
      { cast: true },
    ),
  );
  const windows = windowTexture();
  const towerMaterial = new MeshStandardMaterial({ color: 0x1b2040, roughness: 0.8, emissive: 0xffffff, emissiveMap: windows, emissiveIntensity: 0.9 * (0.5 + glow * 0.5) });
  const sizes: [number, number, number][] = [[70, 220, 70], [90, 340, 80], [60, 150, 90], [110, 260, 70]];
  const towerSpots = scatter(track, random, 4, 260, 800, 80);
  sizes.forEach(([width, height, depth], k) => {
    const mine = towerSpots.filter((_, i) => i % sizes.length === k);
    const mesh = new InstancedMesh(windowedBox(width, height, depth), towerMaterial, Math.max(1, mine.length));
    mesh.count = mine.length;
    mine.forEach((spot, i) => {
      dummy.position.set(spot.x, (height / 2) * spot.scale, spot.z);
      dummy.rotation.set(0, spot.turn, 0);
      dummy.scale.set(spot.scale, spot.scale, spot.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    group.add(mesh);
  });

  // The neon boards flicker a little.
  return {
    update(time) {
      const flicker = 1 + 0.08 * Math.sin(time * 31) * Math.sin(time * 7.3);
      warm.set(1.7 * flicker, 1.45 * flicker, 0.95 * flicker);
      (heads.material as MeshBasicMaterial).color.copy(warm);
    },
  };
}

/** The scenery that suits the theme, scattered around the outside of the track. */
export function buildScenery(track: Track, theme: TrackTheme): Scenery {
  const random = seeded(12345);
  const group = new Group();
  const layers: ParticleLayer[] = [];
  const updates: ((time: number, anchor: Vector3) => void)[] = [];

  if (theme.scenery === "desert") {
    buildDesert(track, random, group, theme);
  } else if (theme.scenery === "snow") {
    buildSnow(track, random, group);
    const snowfall = buildSnowfall();
    group.add(snowfall.points);
    updates.push(snowfall.update);
  } else if (theme.scenery === "night") {
    const night = buildNight(track, random, group, layers, theme);
    updates.push(night.update);
  } else {
    buildMeadow(track, random, group);
  }
  return {
    group,
    layers,
    update(time, anchor) {
      for (const update of updates) update(time, anchor);
    },
  };
}

/** Clouds drifting high up (dim and bluish at night). Call `drift` each frame to move them. */
export function buildClouds(texture: Texture, theme: TrackTheme): { group: Object3D; drift(seconds: number): void } {
  const random = seeded(5);
  const group = new Group();
  const clouds: Sprite[] = [];
  const tint = mixHex(0xffffff, 0x2a3566, theme.night * 0.85);
  const count = theme.scenery === "desert" ? 8 : 18;
  for (let i = 0; i < count; i++) {
    const sprite = new Sprite(new SpriteMaterial({ map: texture, color: tint, transparent: true, opacity: 0.85 - theme.night * 0.35, depthWrite: false, fog: false }));
    const width = 900 + random() * 1100;
    sprite.scale.set(width, width * 0.5, 1);
    sprite.position.set((random() - 0.5) * 9000, 900 + random() * 700, (random() - 0.5) * 9000);
    group.add(sprite);
    clouds.push(sprite);
  }
  return {
    group,
    drift(seconds) {
      for (const cloud of clouds) {
        cloud.position.x += seconds * 14;
        if (cloud.position.x > 4800) cloud.position.x = -4800;
      }
    },
  };
}

/** A soft beam texture shared by anything that wants a light cone on the ground. */
export const lightBeamTexture = beamTexture;
