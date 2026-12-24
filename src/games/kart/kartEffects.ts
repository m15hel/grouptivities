// Everything that happens around the karts that isn't the karts themselves: dust and tire smoke, drift sparks,
// skid marks, boost trails, star sparkles, explosions, confetti, speed lines, and the visuals of items on the track.
// Particles live in fixed pools and the skid marks in a fixed ring, so nothing is created while the race runs.

import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  Sprite,
  SpriteMaterial,
  type PerspectiveCamera,
} from "three";
import { createParticleLayer, createSpeedLines, type ParticleLayer } from "./kartEffectsMaterials";
import { createItemVisuals, type ItemVisuals } from "./kartEffectsItems";
import { ParticlePool } from "./kartEffectsPool";
import { SkidTrail, newPen, type SkidPen } from "./kartEffectsSkid";
import type { Rocket, Mine } from "./items";
import type { Race } from "./race";
import type { TrackTheme } from "./kartTypes";
import { softDot } from "./kartTextures";
import type { Track } from "./track";

/** Where a tire's dust comes from, by what the ground is made of. */
const DUST: Record<TrackTheme["scenery"], number> = { meadow: 0xcbb68c, desert: 0xe0bd88, snow: 0xf4f9ff, night: 0x77748c };
const CONFETTI = [0xff5d73, 0xffd23f, 0x4cc9f0, 0x7bdc6b, 0xb388ff, 0xffffff, 0xff9a3d];
const SPARK_TIERS = { blue: 0x7dd3fc, orange: 0xffb347, purple: 0xb08cff };
const MAX_EXPLOSIONS = 4;
const TAU = Math.PI * 2;

/** What the effects need to know about one kart this frame. The scene fills one of these in and reuses it. */
export interface KartFrame {
  x: number;
  z: number;
  heading: number;
  speed: number;
  /** How hard the kart is sliding sideways (turn rate times speed). */
  slide: number;
  drifting: boolean;
  driftCharge: number;
  onRoad: boolean;
  onGrass: boolean;
  boost: number;
  boostPower: number;
  star: number;
  braking: boolean;
}

/** Per-kart bookkeeping: where its tires' marks end, and timers between puffs. */
export interface KartFxState {
  left: SkidPen;
  right: SkidPen;
  smokeIn: number;
  sparkIn: number;
  trailIn: number;
  starIn: number;
}

export function newKartFxState(): KartFxState {
  return { left: newPen(), right: newPen(), smokeIn: 0, sparkIn: 0, trailIn: 0, starIn: 0 };
}

interface Explosion {
  flash: Sprite;
  ring: Mesh;
  age: number;
  size: number;
}

export interface Effects {
  group: Group;
  /** Point layers that need their size kept in step with the camera. */
  layers: ParticleLayer[];
  /** Puffs, sparks, marks and trails for one kart. */
  emitKart(state: KartFxState, frame: KartFrame, seconds: number): void;
  /** Handles the race's events and items, then moves every particle. */
  update(race: Race, seconds: number, time: number, camera: PerspectiveCamera, pixelHeight: number, speedStrength: number): void;
  /** Clears everything left over from a previous race. */
  reset(): void;
}

export function createEffects(track: Track, theme: TrackTheme): Effects {
  const group = new Group();
  const smoke = new ParticlePool(320);
  const glow = new ParticlePool(520);
  const sparkle = new ParticlePool(260);
  const confetti = new ParticlePool(700);
  const smokeLayer = createParticleLayer(smoke, "soft", false);
  const glowLayer = createParticleLayer(glow, "soft", true);
  const sparkleLayer = createParticleLayer(sparkle, "spark", true);
  const confettiLayer = createParticleLayer(confetti, "square", false);
  const layers = [smokeLayer, glowLayer, sparkleLayer, confettiLayer];
  const pools = [smoke, glow, sparkle, confetti];
  for (const layer of layers) group.add(layer.points);

  // Skid marks: a ring of dark quads just above the road.
  const trail = new SkidTrail(1400, 16, 0.65);
  const skidGeometry = new BufferGeometry();
  skidGeometry.setAttribute("position", new BufferAttribute(trail.positions, 3).setUsage(DynamicDrawUsage));
  const skidColors = new BufferAttribute(trail.colors, 4).setUsage(DynamicDrawUsage);
  skidGeometry.setAttribute("color", skidColors);
  const indices = new Uint32Array(trail.capacity * 6);
  for (let quad = 0; quad < trail.capacity; quad++) indices.set([0, 1, 2, 1, 3, 2].map((corner) => quad * 4 + corner), quad * 6);
  skidGeometry.setIndex(new BufferAttribute(indices, 1));
  const skidMesh = new Mesh(skidGeometry, new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  skidMesh.frustumCulled = false;
  skidMesh.renderOrder = 1;
  group.add(skidMesh);

  const speedLines = createSpeedLines();
  group.add(speedLines.mesh);

  const items: ItemVisuals = createItemVisuals(track, { glow, smoke });
  group.add(items.group);

  // Explosions: a flash and a shock ring, plus particles.
  const flashMap = softDot();
  const explosions: Explosion[] = Array.from({ length: MAX_EXPLOSIONS }, () => {
    const flash = new Sprite(new SpriteMaterial({ map: flashMap, color: 0xffd27a, transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: 0 }));
    const ring = new Mesh(new RingGeometry(0.82, 1, 40), new MeshBasicMaterial({ color: 0xffc46b, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, opacity: 0 }));
    ring.rotation.x = -Math.PI / 2;
    flash.visible = ring.visible = false;
    group.add(flash, ring);
    return { flash, ring, age: 99, size: 1 };
  });
  let nextExplosion = 0;

  // The rockets and mines seen last frame, so one that has vanished can be turned into a bang.
  const seenRockets: Rocket[] = [];
  const seenMines: Mine[] = [];
  const handled = new WeakSet<object>();
  const dust = DUST[theme.scenery];

  const burst = (pool: ParticlePool, x: number, y: number, z: number, count: number, speed: number, life: number, size: number, colors: number[], alpha: number, grow = 0, gravity = 0, lift = 0.4) => {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * TAU;
      const power = speed * (0.4 + Math.random() * 0.6);
      pool.spawn(x, y, z, Math.cos(angle) * power, power * lift * (0.5 + Math.random()), Math.sin(angle) * power, life * (0.7 + Math.random() * 0.5), size * (0.7 + Math.random() * 0.6), colors[i % colors.length], alpha, grow, gravity);
    }
  };

  const explode = (x: number, z: number, big: boolean) => {
    const scale = big ? 1 : 0.6;
    const e = explosions[nextExplosion];
    nextExplosion = (nextExplosion + 1) % explosions.length;
    e.age = 0;
    e.size = 130 * scale;
    e.flash.position.set(x, 16, z);
    e.ring.position.set(x, 3, z);
    e.flash.visible = e.ring.visible = true;
    burst(glow, x, 14, z, 26, 260 * scale, 0.55, 20, [0xffe08a, 0xff9a3d, 0xff5a2a], 0.95, -18, 120, 0.6);
    burst(smoke, x, 12, z, 16, 80 * scale, 1.3, 20, [0x3a3a44, 0x5a5a66, 0x2a2a30], 0.7, 38, 0, 1);
    burst(confetti, x, 12, z, 20, 230 * scale, 1.1, 4, [0x2a2a30, 0x6a6a74, 0xff9a3d], 1, 0, 520, 1.2);
    burst(sparkle, x, 16, z, 14, 200 * scale, 0.7, 11, [0xffffff, 0xffe08a], 1, -6, 200, 0.9);
  };

  const racerPosition = (race: Race, id: string): { x: number; z: number } | null => {
    for (const racer of race.racers) if (racer.id === id) return { x: racer.kart.x, z: racer.kart.y };
    return null;
  };

  function react(race: Race): void {
    for (const event of race.events) {
      if (handled.has(event)) continue;
      handled.add(event);
      if (event.kind === "finish") {
        const start = track.samples[0];
        const racer = race.racers.find((candidate) => candidate.id === event.racerId);
        const count = racer?.isPlayer ? 150 : 50;
        for (let i = 0; i < count; i++) {
          const side = (Math.random() - 0.5) * track.width * 0.9;
          const lift = 150 + Math.random() * 190;
          confetti.spawn(start.x + start.nx * side, 70, start.y + start.ny * side, (Math.random() - 0.5) * 90, lift, (Math.random() - 0.5) * 90, 3 + Math.random() * 1.6, 4 + Math.random() * 3, CONFETTI[i % CONFETTI.length], 1, 0, 120);
        }
        continue;
      }
      if (event.kind === "item-box") {
        const at = racerPosition(race, event.racerId);
        if (at) burst(sparkle, at.x, 24, at.z, 14, 130, 0.7, 12, [0xfff0a0, 0xff9cb8, 0x8fc7ff], 1, -6, 60, 0.9);
        continue;
      }
      if (!("racerId" in event)) continue;
      const at = racerPosition(race, event.racerId);
      if (!at) continue;
      if (event.kind === "spin-out") {
        burst(sparkle, at.x, 34, at.z, 10, 60, 0.9, 11, [0xffe066, 0xffffff], 1, 0, -40, 0.8);
        burst(smoke, at.x, 6, at.z, 8, 60, 0.9, 14, [0xe9e9f0], 0.55, 28, 0, 0.2);
      } else if (event.kind === "shield-block") {
        burst(glow, at.x, 16, at.z, 20, 160, 0.5, 16, [0x7dd3fc, 0xc4b5fd], 0.9, 20, 0, 0.1);
      } else if (event.kind === "boost") {
        burst(glow, at.x, 12, at.z, 12, event.strong ? 140 : 90, 0.4, 12, [event.strong ? 0xa78bfa : 0xffb347, 0xfff4c8], 0.9, 10, 0, 0.3);
      } else if (event.kind === "bump") {
        const other = racerPosition(race, event.otherId);
        if (other) burst(sparkle, (at.x + other.x) / 2, 14, (at.z + other.z) / 2, 8, 150, 0.35, 8, [0xffd27a, 0xffffff], 1, 0, 300, 0.7);
      }
    }
  }

  function watchProjectiles(race: Race): void {
    for (const rocket of seenRockets) if (!race.rockets.includes(rocket)) explode(rocket.x, rocket.y, rocket.life > 0.05);
    for (const mine of seenMines) if (!race.mines.includes(mine)) explode(mine.x, mine.y, true);
    seenRockets.length = 0;
    seenRockets.push(...race.rockets);
    seenMines.length = 0;
    seenMines.push(...race.mines);
  }

  return {
    group,
    layers,

    reset() {
      for (const pool of pools) pool.clear();
      seenRockets.length = 0;
      seenMines.length = 0;
      for (const e of explosions) {
        e.age = 99;
        e.flash.visible = e.ring.visible = false;
      }
    },

    emitKart(state, f, seconds) {
      const c = Math.cos(f.heading);
      const s = Math.sin(f.heading);
      // The two rear tires, and the exhausts between them.
      const leftX = f.x - c * 16 + s * 16.5;
      const leftZ = f.z - s * 16 - c * 16.5;
      const rightX = f.x - c * 16 - s * 16.5;
      const rightZ = f.z - s * 16 + c * 16.5;

      const skidding = f.onRoad && f.speed > 110 && (f.drifting || f.slide > 520);
      if (skidding) {
        trail.stroke(state.left, leftX, leftZ, 3.6, f.drifting ? 0.62 : 0.4);
        trail.stroke(state.right, rightX, rightZ, 3.6, f.drifting ? 0.62 : 0.4);
      } else {
        trail.lift(state.left);
        trail.lift(state.right);
      }

      // Dust off the ground, and white tire smoke when drifting or sliding.
      state.smokeIn -= seconds;
      if (f.speed > 70 && (f.onGrass || skidding) && state.smokeIn <= 0) {
        state.smokeIn = 0.035;
        const color = f.onGrass ? dust : 0xeeeef4;
        for (const [x, z] of [[leftX, leftZ], [rightX, rightZ]]) {
          smoke.spawn(x + (Math.random() - 0.5) * 6, 3, z + (Math.random() - 0.5) * 6, -c * f.speed * 0.12 + (Math.random() - 0.5) * 20, 12 + Math.random() * 16, -s * f.speed * 0.12 + (Math.random() - 0.5) * 20, 0.6 + Math.random() * 0.5, f.onGrass ? 14 : 11, color, f.onGrass ? 0.5 : 0.42, 32);
        }
      }

      // Drift sparks fly off the tires, in the color of the boost the drift has earned.
      state.sparkIn -= seconds;
      if (f.drifting && f.speed > 90 && state.sparkIn <= 0) {
        state.sparkIn = 0.03;
        const color = f.driftCharge >= 1.5 ? SPARK_TIERS.purple : f.driftCharge >= 0.7 ? SPARK_TIERS.orange : SPARK_TIERS.blue;
        for (const [x, z] of [[leftX, leftZ], [rightX, rightZ]]) {
          sparkle.spawn(x, 3, z, -c * 90 + (Math.random() - 0.5) * 120, 40 + Math.random() * 70, -s * 90 + (Math.random() - 0.5) * 120, 0.35 + Math.random() * 0.25, 6 + Math.random() * 4, color, 1, 0, 420);
        }
      }

      // Boost: a trail of fire behind the exhausts.
      state.trailIn -= seconds;
      if (f.boost > 0 && state.trailIn <= 0) {
        state.trailIn = 0.018;
        const color = f.boostPower > 1 ? 0xa78bfa : 0xffb347;
        for (const side of [-1, 1]) {
          const x = f.x - c * 42 - s * 5 * side;
          const z = f.z - s * 42 + c * 5 * side;
          glow.spawn(x, 11, z, -c * 60 + (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 12, -s * 60 + (Math.random() - 0.5) * 20, 0.35, 13, color, 0.8, -22);
        }
      }

      // Star power: sparkles of every color around the kart.
      state.starIn -= seconds;
      if (f.star > 0 && state.starIn <= 0) {
        state.starIn = 0.03;
        const angle = Math.random() * TAU;
        const radius = 18 + Math.random() * 14;
        sparkle.spawn(f.x + Math.cos(angle) * radius, 6 + Math.random() * 26, f.z + Math.sin(angle) * radius, 0, 30 + Math.random() * 30, 0, 0.6, 9 + Math.random() * 6, [0xff6b9a, 0xffe066, 0x7bdc6b, 0x4cc9f0, 0xb388ff][Math.floor(Math.random() * 5)], 1, -8);
      }
    },

    update(race, seconds, time, camera, pixelHeight, speedStrength) {
      react(race);
      watchProjectiles(race);
      items.update(race, seconds, time);

      for (const pool of pools) pool.update(seconds);
      trail.update(seconds);
      skidColors.needsUpdate = true;
      (skidGeometry.getAttribute("position") as BufferAttribute).needsUpdate = true;
      const pixelsPerUnit = pixelHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
      for (const layer of layers) {
        layer.setScale(pixelsPerUnit);
        layer.refresh();
      }

      for (const e of explosions) {
        if (e.age > 1) continue;
        e.age += seconds;
        const t = Math.min(1, e.age / 0.6);
        e.flash.scale.setScalar(e.size * (0.4 + t * 1.2));
        (e.flash.material as SpriteMaterial).opacity = Math.max(0, 1 - t) * 0.95;
        e.ring.scale.setScalar(e.size * (0.2 + t * 1.2));
        (e.ring.material as MeshBasicMaterial).opacity = Math.max(0, 1 - t) * 0.8;
        if (t >= 1) e.flash.visible = e.ring.visible = false;
      }

      speedLines.set(speedStrength, time, camera.aspect);
    },
  };
}
