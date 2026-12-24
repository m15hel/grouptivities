// How the things on the track look: spinning item boxes with a glow and a ring of sparkles, rockets with a fiery
// trail, spiky mines with a blinking light, and oil slicks with a rainbow sheen.

import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  OctahedronGeometry,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector3,
  type BufferGeometry,
} from "three";
import { easeToward } from "../hoops";
import type { ParticlePool } from "./kartEffectsPool";
import { compose, type Part } from "./kartScenery";
import { oilTexture, questionTexture, rainbowSheenTexture, softDot } from "./kartTextures";
import { itemBoxSpots, type Track } from "./track";
import type { Race } from "./race";

const MAX_ROCKETS = 8;
const MAX_MINES = 10;
const MAX_OILS = 10;
const SPARKLES_PER_BOX = 5;
const OIL_SIZE = 66;

export interface ItemVisuals {
  group: Group;
  /** Moves the boxes, rockets, mines and slicks to match the race, and drops the glow and smoke trails behind rockets. */
  update(race: Race, seconds: number, time: number): void;
}

/** The two pools that item visuals drop fire and smoke into. */
export interface Emitters {
  glow: ParticlePool;
  smoke: ParticlePool;
}

function buildRocket(): Group {
  const rocket = new Group();
  const white = new MeshStandardMaterial({ color: 0xf4f6fb, metalness: 0.3, roughness: 0.35 });
  const red = new MeshStandardMaterial({ color: 0xe8454e, metalness: 0.2, roughness: 0.4 });
  const along = (mesh: Mesh, z: number) => {
    mesh.rotation.x = Math.PI / 2;
    mesh.position.z = z;
    rocket.add(mesh);
  };
  along(new Mesh(new CylinderGeometry(4.2, 4.6, 24, 14), white), 0);
  along(new Mesh(new ConeGeometry(4.2, 12, 14), red), 18);
  along(new Mesh(new CylinderGeometry(4.7, 4.7, 3, 14), red), -9);
  for (let i = 0; i < 4; i++) {
    const fin = new Mesh(new BoxGeometry(0.9, 9, 9), red);
    const holder = new Group();
    holder.rotation.z = (i / 4) * Math.PI * 2;
    fin.position.set(0, 7, -9);
    fin.rotation.x = 0.35;
    holder.add(fin);
    rocket.add(holder);
  }
  const flame = new Mesh(new ConeGeometry(3.6, 16, 10), new MeshBasicMaterial({ color: 0xffa640, transparent: true, opacity: 0.9, blending: AdditiveBlending, depthWrite: false }));
  flame.name = "flame";
  along(flame, -20);
  flame.rotation.x = -Math.PI / 2;
  rocket.traverse((object) => {
    if (object instanceof Mesh && object.name !== "flame") object.castShadow = true;
  });
  return rocket;
}

/** A ball with a spike pointing out along each corner of an icosahedron. */
function mineGeometry(): BufferGeometry {
  const up = new Vector3(0, 1, 0);
  const rotation = new Quaternion();
  const direction = new Vector3();
  const corners = new OctahedronGeometry(1, 0).getAttribute("position");
  const seen = new Set<string>();
  const parts: Part[] = [{ geometry: new SphereGeometry(8.5, 16, 12), color: 0x3a3d4a }];
  // The octahedron's six corners, plus the eight directions between its faces, make fourteen spikes.
  const directions: Vector3[] = [];
  for (let i = 0; i < corners.count; i++) {
    direction.fromBufferAttribute(corners, i).normalize();
    const key = direction.toArray().map((v) => v.toFixed(2)).join();
    if (!seen.has(key)) {
      seen.add(key);
      directions.push(direction.clone());
    }
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) directions.push(new Vector3(x, y, z).normalize());
  for (const spikeDirection of directions) {
    const spike = new ConeGeometry(2.4, 9, 7);
    spike.translate(0, 11.5, 0);
    spike.applyQuaternion(rotation.setFromUnitVectors(up, spikeDirection));
    parts.push({ geometry: spike, color: 0x9aa0b4 });
  }
  return compose(parts);
}

export function createItemVisuals(track: Track, emitters: Emitters): ItemVisuals {
  const group = new Group();
  const dummy = new Object3D();
  const tint = new Color();

  // Item boxes: a spinning cube, a colored glow behind it, and sparkles circling it.
  const spots = itemBoxSpots(track);
  const boxTexture = questionTexture();
  const boxMaterial = new MeshStandardMaterial({ map: boxTexture, emissive: 0xffffff, emissiveMap: boxTexture, emissiveIntensity: 0.55, roughness: 0.3 });
  const glowTexture = softDot();
  const boxes = spots.map((spot) => {
    const mesh = new Mesh(new BoxGeometry(24, 24, 24), boxMaterial);
    mesh.position.set(spot.x, 20, spot.y);
    mesh.castShadow = true;
    const glow = new Sprite(new SpriteMaterial({ map: glowTexture, color: 0xfff0a0, transparent: true, opacity: 0.55, depthWrite: false, blending: AdditiveBlending }));
    glow.scale.setScalar(78);
    glow.position.set(spot.x, 20, spot.y);
    group.add(mesh, glow);
    return { mesh, glow, appear: 1 };
  });
  const sparkles = new InstancedMesh(new OctahedronGeometry(1.7, 0), new MeshBasicMaterial({ color: new Color(2.2, 2, 1.4), blending: AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }), Math.max(1, boxes.length * SPARKLES_PER_BOX));
  sparkles.frustumCulled = false;
  group.add(sparkles);

  // Rockets, mines and oil slicks wait in pools and are shown for as many as the race has.
  const rocketMeshes = Array.from({ length: MAX_ROCKETS }, () => {
    const rocket = buildRocket();
    rocket.visible = false;
    group.add(rocket);
    return rocket;
  });
  const mineMaterial = new MeshStandardMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.4, flatShading: true });
  const mineGeo = mineGeometry();
  const mines = Array.from({ length: MAX_MINES }, () => {
    const holder = new Group();
    const ball = new Mesh(mineGeo, mineMaterial);
    ball.castShadow = true;
    const lightMaterial = new MeshBasicMaterial({ color: new Color(3, 0.2, 0.2), toneMapped: false });
    const bulb = new Mesh(new SphereGeometry(3.2, 10, 8), lightMaterial);
    bulb.position.y = 11.5;
    holder.add(ball, bulb);
    holder.visible = false;
    group.add(holder);
    return { holder, lightMaterial, owner: null as object | null, age: 0 };
  });
  const oilMap = oilTexture();
  const sheenMap = rainbowSheenTexture();
  const oils = Array.from({ length: MAX_OILS }, () => {
    const puddle = new Mesh(new PlaneGeometry(1, 1), new MeshStandardMaterial({ map: oilMap, transparent: true, roughness: 0.08, metalness: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    const sheen = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: sheenMap, transparent: true, opacity: 0.6, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    for (const layer of [puddle, sheen]) layer.rotation.x = -Math.PI / 2;
    puddle.position.y = 0.9;
    sheen.position.y = 0.95;
    puddle.visible = sheen.visible = false;
    group.add(puddle, sheen);
    return { puddle, sheen, owner: null as object | null, age: 0 };
  });

  return {
    group,
    update(race, seconds, time) {
      boxes.forEach((box, i) => {
        const state = race.boxes[i];
        const here = state !== undefined && state.respawnIn <= 0;
        box.appear = easeToward(box.appear, here ? 1 : 0, seconds, here ? 7 : 20);
        const visible = box.appear > 0.03;
        box.mesh.visible = box.glow.visible = visible;
        box.mesh.scale.setScalar(Math.max(0.01, box.appear));
        box.mesh.rotation.y = time * 1.6;
        box.mesh.rotation.x = 0.35;
        box.mesh.position.y = 20 + Math.sin(time * 3 + i) * 3;
        box.glow.position.y = box.mesh.position.y;
        box.glow.scale.setScalar(70 * box.appear + 8 * Math.sin(time * 4 + i));
        tint.setHSL((time * 0.25 + i * 0.13) % 1, 0.8, 0.7);
        (box.glow.material as SpriteMaterial).color.copy(tint);
        for (let k = 0; k < SPARKLES_PER_BOX; k++) {
          const angle = time * 2.1 + (k / SPARKLES_PER_BOX) * Math.PI * 2;
          dummy.position.set(box.mesh.position.x + Math.cos(angle) * 22 * box.appear, box.mesh.position.y + Math.sin(angle * 1.7 + k) * 10, box.mesh.position.z + Math.sin(angle) * 22 * box.appear);
          dummy.scale.setScalar(visible ? 0.7 + 0.5 * Math.sin(time * 9 + k * 2 + i) : 0.001);
          dummy.rotation.set(time * 3 + k, time * 2, 0);
          dummy.updateMatrix();
          sparkles.setMatrixAt(i * SPARKLES_PER_BOX + k, dummy.matrix);
        }
      });
      sparkles.count = boxes.length * SPARKLES_PER_BOX;
      sparkles.instanceMatrix.needsUpdate = true;

      rocketMeshes.forEach((mesh, i) => {
        const rocket = race.rockets[i];
        mesh.visible = rocket !== undefined;
        if (!rocket) return;
        const c = Math.cos(rocket.heading);
        const s = Math.sin(rocket.heading);
        mesh.position.set(rocket.x, 13 + Math.sin(time * 18 + i) * 0.6, rocket.y);
        mesh.rotation.set(0, Math.PI / 2 - rocket.heading, Math.sin(time * 14 + i) * 0.1);
        const flame = mesh.getObjectByName("flame")!;
        flame.scale.set(1, 0.7 + Math.random() * 0.7, 1);
        emitters.glow.spawn(rocket.x - c * 22, 13, rocket.y - s * 22, -c * 40, 4, -s * 40, 0.3, 11, 0xffa640, 0.9, -20);
        emitters.smoke.spawn(rocket.x - c * 26, 13, rocket.y - s * 26, -c * 15, 10, -s * 15, 0.8, 7, 0xb9bcc8, 0.5, 30);
      });

      mines.forEach((slot, i) => {
        const mine = race.mines[i];
        slot.holder.visible = mine !== undefined;
        if (!mine) {
          slot.owner = null;
          return;
        }
        if (slot.owner !== mine) {
          slot.owner = mine;
          slot.age = 0;
        }
        slot.age += seconds;
        // A freshly dropped mine bounces once before settling.
        const bounce = Math.abs(Math.sin(slot.age * 9)) * 14 * Math.exp(-slot.age * 4);
        slot.holder.position.set(mine.x, 10 + bounce, mine.y);
        slot.holder.rotation.y = time * 0.8;
        const armed = mine.armIn <= 0;
        const on = Math.sin(time * (armed ? 9 : 3)) > 0;
        slot.lightMaterial.color.setRGB(on ? 3 : 0.4, armed ? 0.15 : 1.2, 0.15);
        if (on && armed) emitters.glow.spawn(mine.x, 22 + bounce, mine.y, 0, 0, 0, 0.08, 24, 0xff3030, 0.7);
      });

      oils.forEach((slot, i) => {
        const oil = race.oils[i];
        slot.puddle.visible = slot.sheen.visible = oil !== undefined;
        if (!oil) {
          slot.owner = null;
          return;
        }
        if (slot.owner !== oil) {
          slot.owner = oil;
          slot.age = 0;
        }
        slot.age += seconds;
        const fade = Math.min(1, oil.life / 2);
        const size = OIL_SIZE * Math.min(1, 0.3 + slot.age * 3);
        slot.puddle.position.set(oil.x, 0.9, oil.y);
        slot.sheen.position.set(oil.x, 0.95, oil.y);
        slot.puddle.scale.set(size, size * 0.8, 1);
        slot.sheen.scale.set(size * 0.95, size * 0.76, 1);
        slot.sheen.rotation.z = time * 0.4 + i;
        (slot.puddle.material as MeshStandardMaterial).opacity = 0.95 * fade;
        (slot.sheen.material as MeshBasicMaterial).opacity = 0.55 * fade;
      });
    },
  };
}
