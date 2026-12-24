import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { cameraToWorld, createOceanProps, SPARKLE_SECONDS, strawLook, whirlpoolRadius } from "./oceanProps";
import { drinkPace } from "./oceanPace";
import { oceanRules } from "./oceanRules";
import { heightAt, MERCHANT_STALL, PLUG, SPAWN } from "./oceanTerrain";
import type { OceanFrame, OceanProps, Treasure, TreasureKind } from "./oceanTypes";

const KINDS: TreasureKind[] = ["shell", "coin", "bottle", "pearl", "goblet", "chest", "idol"];

const treasure = (id: number, kind: TreasureKind): Treasure => ({
  id,
  kind,
  value: 5,
  position: { x: id * 2, y: heightAt(id * 2, -20), z: -20 },
});

const frame = (changes: Partial<OceanFrame> = {}): OceanFrame => ({
  view: { position: { x: SPAWN.x, y: 4.6, z: SPAWN.z }, yaw: 0, pitch: 0 },
  waterLevel: 0,
  treasures: [],
  slurpAt: null,
  straw: { id: "paper", name: "Paper straw", price: 0, power: 1, reach: 12, swirl: 0.1 },
  strawIndex: 0,
  drained: false,
  ...changes,
});

const find = (root: THREE.Object3D, name: string): THREE.Object3D => {
  const found = root.getObjectByName(name);
  if (!found) throw new Error(`nothing called ${name}`);
  return found;
};

const visibleBursts = (props: OceanProps): number =>
  find(props.world, "sparkles").children.filter((burst) => burst.visible).length;

const meshes = (root: THREE.Object3D): THREE.Mesh[] => {
  const found: THREE.Mesh[] = [];
  root.traverse((object) => {
    if (object instanceof THREE.Mesh) found.push(object);
  });
  return found;
};

describe("treasure", () => {
  it("appears and disappears with the frame, matched by id", () => {
    const props = createOceanProps();
    const layer = find(props.world, "treasures");
    props.update(frame({ treasures: [treasure(1, "shell"), treasure(2, "chest")] }), 0.016);
    expect(layer.children.map((child) => child.name)).toEqual(["treasure-1", "treasure-2"]);
    const chest = find(layer, "treasure-2");

    props.update(frame({ treasures: [treasure(2, "chest"), treasure(3, "idol")] }), 0.016);
    expect(layer.children.map((child) => child.name)).toEqual(["treasure-2", "treasure-3"]);
    expect(find(layer, "treasure-2")).toBe(chest);

    props.update(frame(), 0.016);
    expect(layer.children).toHaveLength(0);
  });

  it("has a model for every kind, resting where the treasure is", () => {
    const props = createOceanProps();
    const treasures = KINDS.map((kind, index) => treasure(index, kind));
    props.update(frame({ treasures }), 0.016);
    for (const item of treasures) {
      const shown = find(props.world, `treasure-${item.id}`);
      expect(shown.userData.kind).toBe(item.kind);
      expect(shown.position.toArray()).toEqual([item.position.x, item.position.y, item.position.z]);
      expect(meshes(find(shown, item.kind)).length).toBeGreaterThan(1);
    }
  });

  it("shares geometry between two of the same kind", () => {
    const props = createOceanProps();
    props.update(frame({ treasures: [treasure(1, "goblet"), treasure(2, "goblet")] }), 0.016);
    const geometries = (id: number) => meshes(find(props.world, `treasure-${id}`)).map((mesh) => mesh.geometry);
    expect(geometries(1)).toEqual(geometries(2));
    geometries(1).forEach((geometry, index) => expect(geometry).toBe(geometries(2)[index]));
  });
});

describe("slurping", () => {
  const slurpAt = { x: 0, y: 0, z: -10 };
  const parts = ["stream", "whirlpool", "droplets"];

  it("shows the stream, whirlpool and droplets only while slurping", () => {
    const props = createOceanProps();
    for (const name of parts) expect(find(props.world, name).visible).toBe(false);
    props.update(frame({ slurpAt }), 0.016);
    for (const name of parts) expect(find(props.world, name).visible).toBe(true);
    expect(find(props.world, "whirlpool").position.z).toBe(slurpAt.z);
    props.update(frame(), 0.016);
    for (const name of parts) expect(find(props.world, name).visible).toBe(false);
  });

  it("makes a bigger whirlpool for a bigger swirl", () => {
    const props = createOceanProps();
    const base = frame({ slurpAt });
    props.update(base, 0.016);
    const small = find(props.world, "whirlpool").scale.x;
    props.update({ ...base, straw: { ...base.straw, swirl: 1 } }, 0.016);
    expect(find(props.world, "whirlpool").scale.x).toBeGreaterThan(small * 4);
    expect(whirlpoolRadius(-1)).toBe(whirlpoolRadius(0));
    expect(whirlpoolRadius(2)).toBe(whirlpoolRadius(1));
  });

  it("places camera-space points in front of the player, turning right for positive yaw", () => {
    const ahead = new THREE.Vector3(0, 0, -1);
    const view = { position: { x: 1, y: 2, z: 3 }, yaw: Math.PI / 2, pitch: 0 };
    const turned = cameraToWorld(view, ahead);
    expect(turned.x).toBeCloseTo(2);
    expect(turned.y).toBeCloseTo(2);
    expect(turned.z).toBeCloseTo(3);
    expect(cameraToWorld({ ...view, yaw: 0, pitch: 0.5 }, ahead).y).toBeGreaterThan(2);
  });
});

describe("straw in hand", () => {
  /** What makes each straw funny: parts it must have. */
  const FEATURES: Record<string, string[]> = {
    plastic: ["paper-umbrella", "sad-face"],
    bendy: ["googly-eyes", "accordion"],
    boba: ["tea-cup", "boba-pearls"],
    loopy: ["rainbow-loops"],
    bamboo: ["panda"],
    hose: ["rubber-duck"],
    tuba: ["tuba-bell", "music-notes"],
    kraken: ["kraken-eye", "suckers"],
  };

  const shownStraws = (props: OceanProps): THREE.Object3D[] =>
    find(props.hands, "straw").children.filter((child) => child.name.startsWith("straw-model-") && child.visible);

  /** Every corner of every mesh under `root`, in the camera's space. */
  function corners(root: THREE.Object3D, visit: (corner: THREE.Vector3) => void): void {
    root.updateWorldMatrix(true, true);
    const corner = new THREE.Vector3();
    for (const mesh of meshes(root)) {
      const positions = mesh.geometry.getAttribute("position");
      for (let index = 0; index < positions.count; index++) visit(corner.fromBufferAttribute(positions, index).applyMatrix4(mesh.matrixWorld));
    }
  }

  const snapshot = (root: THREE.Object3D): string => {
    root.updateWorldMatrix(true, true);
    return meshes(root)
      .map((mesh) => mesh.matrixWorld.elements.map((value) => value.toFixed(4)).join())
      .join();
  };

  it("has its own funny look for each of the eight straws, one at a time", () => {
    const props = createOceanProps();
    Object.entries(FEATURES).forEach(([id, features], strawIndex) => {
      props.update(frame({ strawIndex }), 0.016);
      const shown = shownStraws(props);
      expect(shown.map((model) => model.name)).toEqual([`straw-model-${id}`]);
      for (const feature of features) expect(meshes(find(shown[0], feature)).length, feature).toBeGreaterThan(0);
    });
    props.update(frame(), 0.016);
    expect(shownStraws(props).map((model) => model.name)).toEqual(["straw-model-plastic"]);
  });

  it("gets thicker with each upgrade and glows for the last two", () => {
    for (let index = 1; index <= 7; index++) {
      expect(strawLook(index).radius).toBeGreaterThan(strawLook(index - 1).radius);
      expect(strawLook(index).mouthRadius).toBeGreaterThan(strawLook(index).radius);
    }
    const props = createOceanProps();
    for (const [strawIndex, glows] of [[0, false], [5, false], [6, true], [7, true]] as const) {
      props.update(frame({ strawIndex }), 0.016);
      expect(find(props.hands, "straw-glow").visible).toBe(glows);
    }
  });

  it("keeps every straw clear of the crosshair, at rest and while slurping", () => {
    const props = createOceanProps();
    for (let strawIndex = 0; strawIndex < 8; strawIndex++) {
      let closest = Infinity;
      let nearest = -Infinity;
      for (let step = 0; step < 12; step++) {
        props.update(frame({ strawIndex, slurpAt: step % 2 ? { x: 0, y: 0, z: -10 } : null }), 0.37);
        corners(shownStraws(props)[0], (corner) => {
          // Distance from the middle of the screen, as a slope from the line of sight.
          closest = Math.min(closest, Math.hypot(corner.x, corner.y) / -corner.z);
          nearest = Math.max(nearest, corner.z);
        });
      }
      expect(closest, `straw ${strawIndex}`).toBeGreaterThan(0.075);
      expect(nearest, `straw ${strawIndex}`).toBeLessThan(-0.3);
    }
  });

  it("reaches from the hands to where the water stream starts", () => {
    const props = createOceanProps();
    for (let strawIndex = 0; strawIndex < 8; strawIndex++) {
      props.update(frame({ strawIndex }), 0.016);
      for (const end of [new THREE.Vector3(0.09, -0.16, -1.05), new THREE.Vector3(0.245, -0.315, -0.815)]) {
        let gap = Infinity;
        corners(shownStraws(props)[0], (corner) => (gap = Math.min(gap, corner.distanceTo(end))));
        expect(gap, `straw ${strawIndex}`).toBeLessThan(0.11);
      }
    }
  });

  it("brings the funny parts to life", () => {
    const props = createOceanProps();
    for (const [strawIndex, name] of [[1, "googly-eyes"], [2, "boba-pearls"], [5, "rubber-duck"], [6, "music-notes"], [7, "straw-model-kraken"]] as const) {
      const moving = frame({ strawIndex, slurpAt: { x: 0, y: 0, z: -10 } });
      props.update(moving, 0.1);
      const part = find(props.hands, name);
      const before = snapshot(part);
      props.update(moving, 0.23);
      // The whole rig bobs too, so compare each part against its own straw.
      expect(snapshot(part), name).not.toBe(before);
    }
  });

  it("makes the kraken blink", () => {
    const props = createOceanProps();
    const heights = new Set<number>();
    for (let step = 0; step < 100; step++) {
      props.update(frame({ strawIndex: 7 }), 0.05);
      heights.add(Math.round(find(props.hands, "kraken-eye").scale.y * 10));
    }
    expect(Math.min(...heights)).toBeLessThan(4);
    expect(Math.max(...heights)).toBe(10);
  });
});

describe("merchant and plug", () => {
  it("stands the merchant on the ground just behind the stall", () => {
    const merchant = find(createOceanProps().world, "merchant");
    const z = MERCHANT_STALL.z - 0.6;
    expect(merchant.position.toArray()).toEqual([MERCHANT_STALL.x, heightAt(MERCHANT_STALL.x, z), z]);
    expect(merchant.getObjectByName("stall-sign")).toBeDefined();
  });

  it("lights up the plug only when the sea is drained", () => {
    const props = createOceanProps();
    const glow = find(props.world, "plug-glow");
    expect(find(props.world, "plug").position.y).toBe(heightAt(PLUG.x, PLUG.z));
    props.update(frame(), 0.016);
    expect(glow.visible).toBe(false);
    props.update(frame({ drained: true }), 0.016);
    expect(glow.visible).toBe(true);
  });
});

describe("the sleeves", () => {
  it("never show two colours in the very same spot, which makes them flicker", () => {
    const props = createOceanProps();
    props.update(frame(), 0.016);
    props.hands.updateMatrixWorld(true);
    // Look through the lower part of the screen, as the game camera does from the middle of the hands' own space.
    const camera = new THREE.PerspectiveCamera(72, 1.5, 0.05, 900);
    camera.updateMatrixWorld(true);
    const raycaster = new THREE.Raycaster();
    // The sleeves are made of tubes; leaving the fingers out keeps this quick.
    const tubes = meshes(props.hands).filter((mesh) => mesh.parent?.name === "hand" && mesh.geometry.type === "CylinderGeometry");
    expect(tubes).toHaveLength(6);
    const fought: string[] = [];
    for (let x = -0.2; x <= 1; x += 0.004) {
      for (let y = -1; y <= -0.1; y += 0.004) {
        raycaster.setFromCamera(new THREE.Vector2(x, y), camera);
        const [first, second] = raycaster.intersectObjects(tubes, false);
        if (!second || second.distance - first.distance > 0.0002) continue;
        // Parts that merely poke through each other meet at an angle; the ones that flicker lie flat on each other.
        const facing = (hit: THREE.Intersection) => hit.face!.normal.clone().transformDirection(hit.object.matrixWorld);
        if (Math.abs(facing(first).dot(facing(second))) < 0.999) continue;
        const colour = (hit: THREE.Intersection) => ((hit.object as THREE.Mesh).material as THREE.MeshLambertMaterial).color.getHexString();
        if (colour(first) !== colour(second)) fought.push(`${colour(first)} and ${colour(second)} at ${x.toFixed(3)},${y.toFixed(3)}`);
      }
    }
    expect(fought.slice(0, 5)).toEqual([]);
  });
});

describe("sparkles", () => {
  it("bursts where asked and then goes away", () => {
    const props = createOceanProps();
    expect(visibleBursts(props)).toBe(0);
    props.sparkle({ x: 3, y: -4, z: 5 });
    props.update(frame(), SPARKLE_SECONDS / 2);
    expect(visibleBursts(props)).toBe(1);
    const burst = find(props.world, "sparkles").children.find((child) => child.visible);
    expect(burst?.position.toArray()).toEqual([3, -4, 5]);
    props.update(frame(), SPARKLE_SECONDS);
    expect(visibleBursts(props)).toBe(0);
  });

  it("is drawn with spiky stars, not solid diamonds that look like squares up close", () => {
    const props = createOceanProps();
    const burst = find(props.world, "sparkles").children[0];
    const geometry = (burst.children[0] as THREE.Mesh).geometry;
    const position = geometry.getAttribute("position");
    const corner = new THREE.Vector3();
    for (let start = 0; start < position.count; start += 3) {
      const tips = [0, 1, 2].filter((index) => corner.fromBufferAttribute(position, start + index).length() > 0.5);
      expect(tips).toHaveLength(1);
    }
  });

  it("reuses a fixed pool", () => {
    const props = createOceanProps();
    const pooled = find(props.world, "sparkles").children.length;
    for (let index = 0; index < pooled * 3; index++) props.sparkle({ x: index, y: 0, z: 0 });
    expect(find(props.world, "sparkles").children).toHaveLength(pooled);
    expect(visibleBursts(props)).toBe(pooled);
  });
});

describe("robustness", () => {
  it("copes with zero, huge, negative and broken time steps", () => {
    const props = createOceanProps();
    const busy = frame({
      slurpAt: { x: 0, y: 0, z: -10 },
      treasures: KINDS.map((kind, index) => treasure(index, kind)),
      strawIndex: 99,
      drained: true,
    });
    props.sparkle({ x: 0, y: 0, z: 0 });
    for (const delta of [0, 1000, 1e9, -1, Number.NaN, Number.POSITIVE_INFINITY, 0.016]) {
      expect(() => props.update(busy, delta)).not.toThrow();
    }
    props.world.updateMatrixWorld(true);
    props.world.traverse((object) => {
      expect(object.matrixWorld.elements.every(Number.isFinite)).toBe(true);
    });
  });

  it("copes with slurping right at the straw tip", () => {
    const props = createOceanProps();
    const base = frame();
    const tip = cameraToWorld(base.view, new THREE.Vector3(0.09, -0.16, -1.05));
    expect(() => props.update({ ...base, slurpAt: { x: tip.x, y: tip.y, z: tip.z } }, 0)).not.toThrow();
  });

  it("frees its geometry and materials when disposed", () => {
    const props = createOceanProps();
    const scene = new THREE.Scene();
    scene.add(props.world, props.hands);
    props.update(frame({ treasures: [treasure(1, "pearl")] }), 0.016);
    const used = [...meshes(props.world), ...meshes(props.hands)];
    const freed = vi.fn();
    const resources = new Set<THREE.BufferGeometry | THREE.Material>();
    for (const mesh of used) {
      resources.add(mesh.geometry);
      resources.add(mesh.material as THREE.Material);
    }
    for (const resource of resources) {
      (resource as THREE.EventDispatcher<{ dispose: object }>).addEventListener("dispose", freed);
    }
    props.dispose();
    expect(freed).toHaveBeenCalledTimes(resources.size);
    expect(scene.children).toHaveLength(0);
  });
});

describe("drinking speeds up with better straws", () => {
  const slurpAt = { x: 0, y: 0, z: -10 };
  /** How far the water stream's stripes turn in one short frame of drinking. */
  const streamTurn = (strawIndex: number, drinking = true): number => {
    const props = createOceanProps();
    const drink = frame({ strawIndex, slurpAt: drinking ? slurpAt : null });
    props.update(drink, 0.01);
    const segment = find(props.world, "stream").children[0];
    const before = segment.quaternion.clone();
    props.update(drink, 0.01);
    return before.angleTo(segment.quaternion);
  };
  /** How far the hands travel over half a second. */
  const handTravel = (strawIndex: number, drinking: boolean): number => {
    const props = createOceanProps();
    const rig = find(props.hands, "rig");
    const now = frame({ strawIndex, slurpAt: drinking ? slurpAt : null });
    props.update(now, 0.01);
    const last = rig.position.clone();
    let travelled = 0;
    for (let step = 0; step < 50; step++) {
      props.update(now, 0.01);
      travelled += rig.position.distanceTo(last);
      last.copy(rig.position);
    }
    return travelled;
  };

  it("starts at the normal pace and gets quicker with every straw, to about three times", () => {
    expect(drinkPace(0)).toBe(1);
    for (let index = 1; index < oceanRules.STRAWS.length; index++) {
      expect(drinkPace(index) / drinkPace(index - 1)).toBeGreaterThan(1.15);
    }
    expect(drinkPace(oceanRules.STRAWS.length - 1)).toBeGreaterThan(2.8);
    expect(drinkPace(oceanRules.STRAWS.length - 1)).toBeLessThan(3.5);
  });

  it("spins the water going into the straw faster with each straw", () => {
    for (let index = 1; index < oceanRules.STRAWS.length; index++) {
      expect(streamTurn(index)).toBeGreaterThan(streamTurn(index - 1) * 1.1);
    }
  });

  it("pumps the hands harder and faster with a better straw, but only while drinking", () => {
    expect(handTravel(7, true)).toBeGreaterThan(handTravel(0, true) * 1.6);
    expect(handTravel(7, false)).toBeCloseTo(handTravel(0, false), 5);
  });
});
