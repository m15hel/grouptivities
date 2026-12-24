// Things that make the track feel like a real event: a start gantry with three lights, a grandstand of cheering
// spectators, flags that flutter, tire stacks on sharp corners, corner signs and sponsor boards.

import {
  BoxGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  SphereGeometry,
  TorusGeometry,
  type WebGLProgramParametersWithUniforms,
} from "three";
import { crowdLayout, seeded, sharpCorners } from "./kartGeometry";
import { compose } from "./kartScenery";
import { chevronTexture, checkerTexture, signTexture } from "./kartTextures";
import type { Race } from "./race";
import type { TrackTheme } from "./kartTypes";
import type { Track } from "./track";

export interface Trackside {
  group: Group;
  /** Lights the gantry to match the countdown, makes the crowd cheer and the flags flutter. `playerX`/`playerZ` is where the player is. */
  update(race: Race, time: number, playerX: number, playerZ: number): void;
}

/** Which way a flat board must turn to face along (x, z). */
const facing = (x: number, z: number): number => Math.atan2(x, z);

const SPONSORS: [string, string, string][] = [
  ["ZOOMO", "#ff5d73", "#ffffff"],
  ["FIZZ", "#2d9cdb", "#fff7c2"],
  ["NUTTY", "#2f2a41", "#ffd23f"],
  ["SPRINT", "#27ae60", "#ffffff"],
];

/** Lamp colors for the three gantry lights: dark when off. */
const LIGHT_OFF = new Color(0.07, 0.07, 0.08);
const LIGHT_RED = new Color(1.0, 0.0, 0.03);
const LIGHT_GREEN = new Color(0.1, 1.0, 0.3);

function buildGantry(track: Track): { group: Group; lamps: MeshBasicMaterial[] } {
  const start = track.samples[0];
  const group = new Group();
  group.position.set(start.x, 0, start.y);
  // Local +z points down the track, and local x goes across it.
  group.rotation.y = -Math.atan2(start.ty, start.tx) + Math.PI / 2;

  const line = new Mesh(new PlaneGeometry(track.width - 22, 18), new MeshBasicMaterial({ map: checkerTexture(12, 2), polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  line.rotation.x = -Math.PI / 2;
  line.position.y = 0.75;
  group.add(line);

  const steel = new MeshStandardMaterial({ color: 0xd8dce6, metalness: 0.7, roughness: 0.35 });
  const dark = new MeshStandardMaterial({ color: 0x1d2030, roughness: 0.5 });
  const half = track.width / 2 + 22;
  for (const side of [-1, 1]) {
    const post = new Mesh(new BoxGeometry(8, 112, 8), steel);
    post.position.set(half * side, 56, 0);
    post.castShadow = true;
    group.add(post);
  }
  const banner = new Mesh(new BoxGeometry(track.width + 44, 24, 4), new MeshStandardMaterial({ map: checkerTexture(24, 2), roughness: 0.6 }));
  banner.position.y = 100;
  banner.castShadow = true;
  group.add(banner);

  // The light box hangs under the beam, facing the karts lined up behind the line (local -z).
  const box = new Mesh(new BoxGeometry(62, 20, 7), dark);
  box.position.set(0, 80, 0);
  group.add(box);
  const lamps = [-1, 0, 1].map((place) => {
    const material = new MeshBasicMaterial({ color: LIGHT_OFF.clone(), toneMapped: false });
    const lamp = new Mesh(new CircleGeometry(7.2, 20), material);
    lamp.rotation.y = Math.PI;
    lamp.position.set(place * 19, 80, -3.7);
    group.add(lamp);
    return material;
  });
  return { group, lamps };
}

/** A stand of tiered seats, a roof, and instanced spectators that bob. */
function buildGrandstand(track: Track): { group: Group; update(time: number, playerX: number, playerZ: number, cheer: number): void } {
  const start = track.samples[0];
  const outer = track.width / 2 + track.grass;
  // Put it on whichever side has more room.
  const spaceOn = (side: number) => {
    const x = start.x + start.nx * side * (outer + 140);
    const z = start.y + start.ny * side * (outer + 140);
    return Math.min(...track.samples.map((sample) => Math.hypot(sample.x - x, sample.y - z)));
  };
  const side = spaceOn(1) >= spaceOn(-1) ? 1 : -1;

  const group = new Group();
  const centerX = start.x + start.nx * side * (outer + 90);
  const centerZ = start.y + start.ny * side * (outer + 90);
  group.position.set(centerX, 0, centerZ);
  // The stand faces the track, and is as long as the stretch of road it looks over.
  group.rotation.y = facing(-start.nx * side, -start.ny * side);

  const columns = 26;
  const rows = 6;
  const spacing = 7;
  const riser = 7;
  const depth = 7.5;
  const width = columns * spacing + 10;
  const concrete = new MeshStandardMaterial({ color: 0xb9bcc8, roughness: 0.9 });
  for (let row = 0; row < rows; row++) {
    const step = new Mesh(new BoxGeometry(width, (row + 1) * riser, depth), concrete);
    step.position.set(0, ((row + 1) * riser) / 2, row * depth);
    step.receiveShadow = true;
    step.castShadow = row === rows - 1;
    group.add(step);
  }
  const roof = new Mesh(new BoxGeometry(width + 8, 2.5, rows * depth + 14), new MeshStandardMaterial({ color: 0xe8545e, roughness: 0.6 }));
  roof.position.set(0, rows * riser + 38, (rows * depth) / 2 - 2);
  roof.castShadow = true;
  group.add(roof);
  for (const x of [-width / 2 + 3, width / 2 - 3]) {
    const pillar = new Mesh(new BoxGeometry(3, rows * riser + 38, 3), concrete);
    pillar.position.set(x, (rows * riser + 38) / 2, rows * depth - 1);
    group.add(pillar);
  }

  const figures = crowdLayout(columns, rows, spacing, riser, depth, seeded(404));
  const bodies = new InstancedMesh(compose([{ geometry: new CylinderGeometry(1.7, 2.1, 6, 8), color: 0xffffff, at: [0, 3, 0] }]), new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), figures.length);
  const heads = new InstancedMesh(new SphereGeometry(1.9, 8, 6), new MeshStandardMaterial({ roughness: 0.8 }), figures.length);
  const shirts = [0xff5d73, 0xffd23f, 0x2d9cdb, 0x27ae60, 0xb388ff, 0xffffff, 0xff9a3d];
  const skins = [0xf2c9a0, 0xd9a273, 0x9a6a47, 0x6d4630, 0xf7d9bd];
  figures.forEach((figure, i) => {
    bodies.setColorAt(i, new Color(shirts[Math.floor(figure.hue * shirts.length)]));
    heads.setColorAt(i, new Color(skins[Math.floor(((figure.hue * 97) % 1) * skins.length)]));
  });
  group.add(bodies, heads);

  const dummy = new Object3D();
  const place = (index: number, bob: number) => {
    const figure = figures[index];
    dummy.position.set(figure.x, figure.y + bob, figure.z + 1);
    dummy.scale.set(1, figure.height / 9, 1);
    dummy.updateMatrix();
    bodies.setMatrixAt(index, dummy.matrix);
    dummy.position.y += figure.height * 0.75 + 1.4;
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    heads.setMatrixAt(index, dummy.matrix);
  };
  figures.forEach((_, i) => place(i, 0));
  let nextBob = 0;
  return {
    group,
    update(time, playerX, playerZ, cheer) {
      // Only bother animating the crowd when the player can see it.
      if (Math.hypot(playerX - centerX, playerZ - centerZ) > 1100 || time < nextBob) return;
      nextBob = time + 1 / 30;
      figures.forEach((figure, i) => place(i, Math.abs(Math.sin(time * (3 + cheer * 4) + figure.phase)) * (1.2 + cheer * 2.4)));
      bodies.instanceMatrix.needsUpdate = true;
      heads.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Pennant flags on poles along the barrier, fluttering by a vertex shader. Returns the group and a function to advance the wind. */
function buildFlags(track: Track, theme: TrackTheme): { group: Group; setTime(time: number): void } {
  const group = new Group();
  const outer = track.width / 2 + track.grass;
  const spots: { x: number; z: number; turn: number }[] = [];
  for (let i = 4; i < track.samples.length; i += 9) {
    const sample = track.samples[i];
    const side = (i / 9) % 2 < 1 ? 1 : -1;
    spots.push({ x: sample.x + sample.nx * side * (outer + 5), z: sample.y + sample.ny * side * (outer + 5), turn: Math.atan2(sample.tx, sample.ty) });
  }
  const poles = new InstancedMesh(new CylinderGeometry(0.9, 0.9, 74, 6), new MeshStandardMaterial({ color: 0xe6eaf1, metalness: 0.6, roughness: 0.4 }), spots.length);
  const flagMaterial = new MeshBasicMaterial({ side: DoubleSide });
  let timeUniform: { value: number } | null = null;
  flagMaterial.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uTime = { value: 0 };
    timeUniform = shader.uniforms.uTime;
    shader.vertexShader = "uniform float uTime;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
       float along = position.x / 26.0 + 0.5;
       transformed.z += sin(uTime * 5.0 + along * 6.0 + instanceMatrix[3].x * 0.03) * along * 5.0;
       transformed.y += sin(uTime * 3.0 + along * 4.0 + instanceMatrix[3].z * 0.03) * along * 1.5;`,
    );
  };
  const flags = new InstancedMesh(new PlaneGeometry(26, 15, 8, 1), flagMaterial, spots.length);
  const palette = [theme.curbs[0], theme.curbs[1], theme.barrier[1]].map((css) => new Color(css));
  const dummy = new Object3D();
  spots.forEach((spot, i) => {
    dummy.position.set(spot.x, 37, spot.z);
    dummy.rotation.set(0, spot.turn, 0);
    dummy.updateMatrix();
    poles.setMatrixAt(i, dummy.matrix);
    // The flag streams out to one side of its pole.
    dummy.position.set(spot.x + Math.cos(spot.turn) * 13, 66, spot.z - Math.sin(spot.turn) * 13);
    dummy.updateMatrix();
    flags.setMatrixAt(i, dummy.matrix);
    flags.setColorAt(i, palette[i % palette.length]);
  });
  flags.frustumCulled = false;
  group.add(poles, flags);
  return {
    group,
    setTime(time) {
      if (timeUniform) timeUniform.value = time;
    },
  };
}

/** Stacks of tires on the inside of sharp corners, and arrow boards on the outside. */
function buildCornerMarkers(track: Track): Group {
  const group = new Group();
  const edge = track.width / 2;
  const corners = sharpCorners(track, { every: 3 });
  const stack = compose([0, 1, 2].map((level) => ({ geometry: new TorusGeometry(5.4, 2.6, 8, 14), color: 0xffffff, at: [0, 2.6 + level * 5.2, 0] as [number, number, number], turn: [Math.PI / 2, 0, 0] as [number, number, number] })));
  const tires = new InstancedMesh(stack, new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), Math.max(1, corners.length));
  tires.count = corners.length;
  const boards = new InstancedMesh(new PlaneGeometry(26, 26), new MeshBasicMaterial({ map: chevronTexture(), side: DoubleSide }), Math.max(1, Math.ceil(corners.length / 3)));
  const posts = new InstancedMesh(new CylinderGeometry(1, 1, 22, 6), new MeshStandardMaterial({ color: 0x555a6a }), boards.count);
  let boardCount = 0;
  const dummy = new Object3D();
  corners.forEach((corner, i) => {
    const sample = track.samples[corner.index];
    const tireLateral = corner.inside * (edge + 22);
    dummy.position.set(sample.x + sample.nx * tireLateral, 0, sample.y + sample.ny * tireLateral);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    tires.setMatrixAt(i, dummy.matrix);
    tires.setColorAt(i, new Color(i % 2 === 0 ? 0x2a2c33 : 0xe8545e));
    if (i % 3 === 0 && boardCount < boards.count) {
      const boardLateral = -corner.inside * (edge + 34);
      const x = sample.x + sample.nx * boardLateral;
      const z = sample.y + sample.ny * boardLateral;
      dummy.position.set(x, 34, z);
      dummy.rotation.set(0, facing(sample.nx * corner.inside, sample.ny * corner.inside), 0);
      dummy.updateMatrix();
      boards.setMatrixAt(boardCount, dummy.matrix);
      dummy.position.set(x, 11, z);
      dummy.updateMatrix();
      posts.setMatrixAt(boardCount, dummy.matrix);
      boardCount++;
    }
  });
  boards.count = posts.count = boardCount;
  group.add(tires, boards, posts);
  tires.castShadow = true;
  return group;
}

/** Sponsor boards along the inside of the barrier, in four styles. */
function buildSponsorBoards(track: Track): Group {
  const group = new Group();
  const outer = track.width / 2 + track.grass - 0.8;
  const dummy = new Object3D();
  SPONSORS.forEach(([name, background, foreground], k) => {
    const spots: { x: number; z: number; turn: number }[] = [];
    for (let i = 2 + k * 3; i < track.samples.length; i += 12) {
      const sample = track.samples[i];
      const side = (Math.floor(i / 12) + k) % 2 === 0 ? 1 : -1;
      spots.push({ x: sample.x + sample.nx * side * outer, z: sample.y + sample.ny * side * outer, turn: facing(-sample.nx * side, -sample.ny * side) });
    }
    const boards = new InstancedMesh(new PlaneGeometry(40, 13), new MeshBasicMaterial({ map: signTexture(name, background, foreground), side: DoubleSide }), spots.length);
    spots.forEach((spot, i) => {
      dummy.position.set(spot.x, 11, spot.z);
      dummy.rotation.set(0, spot.turn, 0);
      dummy.updateMatrix();
      boards.setMatrixAt(i, dummy.matrix);
    });
    group.add(boards);
  });
  return group;
}

/** The start gantry, grandstand, flags, tire stacks and signs for a track. */
export function buildTrackside(track: Track, theme: TrackTheme): Trackside {
  const group = new Group();
  const gantry = buildGantry(track);
  const stand = buildGrandstand(track);
  const flags = buildFlags(track, theme);
  group.add(gantry.group, stand.group, flags.group, buildCornerMarkers(track), buildSponsorBoards(track));
  let cheer = 0;
  const lampStates: Color[] = [LIGHT_OFF, LIGHT_OFF, LIGHT_OFF];
  return {
    group,
    update(race, time, playerX, playerZ) {
      // Two red lights as the count drops from 3 and 2, the third red at 1, then all green at "Go".
      const counting = race.phase === "countdown";
      lampStates.fill(LIGHT_OFF);
      if (counting) {
        if (race.countdown <= 3) lampStates[0] = LIGHT_RED;
        if (race.countdown <= 2) lampStates[1] = LIGHT_RED;
        if (race.countdown <= 1) lampStates[2] = LIGHT_RED;
      } else if (race.phase === "racing" && race.clock < 2.5) {
        lampStates.fill(LIGHT_GREEN);
      }
      gantry.lamps.forEach((material, i) => material.color.copy(lampStates[i]));
      // The crowd goes wild when the race starts and as the first racer finishes.
      const excited = race.phase === "racing" && (race.clock < 6 || race.racers.some((racer) => racer.finishedAt !== null));
      cheer += ((excited || race.phase === "finished" ? 1 : 0) - cheer) * 0.05;
      stand.update(time, playerX, playerZ, cheer);
      flags.setTime(time);
    },
  };
}
