// @vitest-environment jsdom
import { Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, Quaternion, Raycaster, Scene, Vector3 } from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createOceanScene,
  createTerrainGeometry,
  drawnHeightAt,
  isKeptClear,
  isWaterVisible,
  terrainColor,
  viewToQuaternion,
} from "./oceanScene";
import { oceanRules } from "./oceanRules";
import { isBlocked } from "./oceanSolids";
import { FLOOR_LEVEL, MERCHANT_STALL, PLUG, SHIPWRECK, SPAWN, WALK_RADIUS, heightAt } from "./oceanTerrain";
import type { Obstacle, OceanFrame, Spot } from "./oceanTypes";

const fakes = vi.hoisted(() => ({
  webgl: false,
  drawn: [] as unknown[][],
  props: null as null | { update: unknown; sparkle: unknown; dispose: unknown; world: unknown; hands: unknown },
}));

vi.mock("three", async (importOriginal) => {
  const three = await importOriginal<typeof import("three")>();
  // jsdom has no WebGL, so tests choose between "no 3D at all" and a renderer that only records what it was given.
  class FakeRenderer {
    domElement = document.createElement("canvas");
    shadowMap = { enabled: false, type: 0 };
    constructor() {
      if (!fakes.webgl) throw new Error("no WebGL");
    }
    setPixelRatio(): void {}
    setSize(): void {}
    render(scene: unknown, camera: unknown): void {
      fakes.drawn.push([scene, camera]);
    }
    dispose(): void {}
  }
  return { ...three, WebGLRenderer: FakeRenderer };
});

vi.mock("./oceanProps", async () => {
  const { Group: PropsGroup } = await import("three");
  return {
    createOceanProps: () => {
      const props = { world: new PropsGroup(), hands: new PropsGroup(), update: vi.fn(), sparkle: vi.fn(), dispose: vi.fn() };
      fakes.props = props;
      return props;
    },
  };
});

const frame = (overrides: Partial<OceanFrame> = {}): OceanFrame => ({
  view: { position: { x: 1, y: 4.7, z: 6 }, yaw: 0.5, pitch: -0.2 },
  waterLevel: -3,
  treasures: [],
  slurpAt: null,
  straw: { id: "paper", name: "Paper straw", price: 0, power: 1, reach: 8, swirl: 0.2 },
  strawIndex: 0,
  drained: false,
  ...overrides,
});

beforeEach(() => {
  fakes.webgl = false;
  fakes.drawn.length = 0;
  fakes.props = null;
});

describe("viewToQuaternion", () => {
  const forward = (yaw: number, pitch: number): Vector3 =>
    new Vector3(0, 0, -1).applyQuaternion(viewToQuaternion({ yaw, pitch }));

  it("looks toward -z at yaw 0, turns right for positive yaw and up for positive pitch", () => {
    expect(forward(0, 0).z).toBeCloseTo(-1);
    expect(forward(Math.PI / 2, 0).x).toBeCloseTo(1);
    expect(forward(0, 0.5).y).toBeCloseTo(Math.sin(0.5));
  });
});

describe("terrain", () => {
  it("is pale and warm when dry, and darker and bluish deep down", () => {
    const dry = terrainColor(2, 5);
    const deep = terrainColor(-28, 60);
    expect(dry.r).toBeGreaterThan(dry.b);
    expect(deep.b).toBeGreaterThan(deep.r);
    expect(dry.r + dry.g + dry.b).toBeGreaterThan(deep.r + deep.g + deep.b);
  });

  it("makes the top of the outer rim green", () => {
    const rim = terrainColor(11, 110);
    expect(rim.g).toBeGreaterThan(rim.r);
  });

  it("draws the ground where the player walks on it", () => {
    const ground = new Mesh(createTerrainGeometry(), new MeshBasicMaterial());
    const ray = new Raycaster();
    let worst = 0;
    for (let i = 0; i < 150; i += 1) {
      const radius = ((i + 0.5) / 150) * WALK_RADIUS;
      const x = Math.cos(i * 2.4) * radius;
      const z = Math.sin(i * 2.4) * radius;
      ray.set(new Vector3(x, 100, z), new Vector3(0, -1, 0));
      const hit = ray.intersectObject(ground)[0];
      expect(hit, `ground at ${x}, ${z}`).toBeDefined();
      worst = Math.max(worst, Math.abs(hit.point.y - heightAt(x, z)));
    }
    expect(worst).toBeLessThan(0.25);
  });

  it("is built from an uneven mesh, with no spokes or rings to show through", () => {
    const position = createTerrainGeometry().getAttribute("position");
    const angles = new Set<string>();
    const radii = new Set<string>();
    for (let i = 1; i < position.count; i += 1) {
      angles.add(Math.atan2(position.getZ(i), position.getX(i)).toFixed(3));
      radii.add(Math.hypot(position.getX(i), position.getZ(i)).toFixed(2));
    }
    // A round grid would reuse the same few hundred angles and distances over and over.
    expect(angles.size).toBeGreaterThan(4000);
    expect(radii.size).toBeGreaterThan(4000);
  });

  it("has no holes, overlaps or upside-down triangles", () => {
    const geometry = createTerrainGeometry();
    const position = geometry.getAttribute("position");
    const index = geometry.getIndex()!;
    let area = 0;
    let flipped = 0;
    let rim = 0;
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((corner) => index.getX(i + corner));
      // Twice the triangle's area seen from above; negative means it faces down.
      const doubled =
        (position.getZ(b) - position.getZ(a)) * (position.getX(c) - position.getX(a)) -
        (position.getX(b) - position.getX(a)) * (position.getZ(c) - position.getZ(a));
      if (doubled <= 0) flipped += 1;
      area += doubled / 2;
    }
    for (let i = 0; i < position.count; i += 1) rim = Math.max(rim, Math.hypot(position.getX(i), position.getZ(i)));
    expect(flipped).toBe(0);
    expect(area / (Math.PI * rim * rim)).toBeGreaterThan(0.995);
    expect(area / (Math.PI * rim * rim)).toBeLessThanOrEqual(1);
  });

  it("follows heightAt in the basin and dips under the outer sea far away", () => {
    expect(drawnHeightAt(30, 40)).toBe(heightAt(30, 40));
    expect(drawnHeightAt(140, 0)).toBeCloseTo(-4);
  });
});

describe("isWaterVisible", () => {
  it("hides the water once it has all been drunk", () => {
    expect(isWaterVisible(0, false)).toBe(true);
    expect(isWaterVisible(FLOOR_LEVEL, false)).toBe(false);
    expect(isWaterVisible(-10, true)).toBe(false);
  });
});

describe("isKeptClear", () => {
  it("keeps scattered rocks and plants off the landmarks", () => {
    for (const spot of [SPAWN, MERCHANT_STALL, SHIPWRECK, PLUG]) expect(isKeptClear(spot.x, spot.z)).toBe(true);
    expect(isKeptClear(-40, 30)).toBe(false);
  });
});

describe("createOceanScene without WebGL", () => {
  it("says 3D is unavailable and every method is safe", () => {
    const scene = createOceanScene();
    expect(scene.available).toBe(false);
    expect(scene.canvas).toBeInstanceOf(HTMLCanvasElement);
    expect(() => {
      scene.resize(800, 600);
      scene.render(frame(), 0.016);
      scene.sparkle({ x: 0, y: 0, z: 0 });
      scene.dispose();
      scene.dispose();
    }).not.toThrow();
    expect(fakes.props).toBeNull();
  });
});

describe("createOceanScene with a stand-in renderer", () => {
  const drawnScene = (): { scene: Scene; camera: PerspectiveCamera } => {
    const [scene, camera] = fakes.drawn[fakes.drawn.length - 1] as [Scene, PerspectiveCamera];
    return { scene, camera };
  };

  it("builds the world, places the camera and moves the water", () => {
    fakes.webgl = true;
    const ocean = createOceanScene();
    expect(ocean.available).toBe(true);
    ocean.resize(800, 600);
    ocean.render(frame(), 0.016);
    const { scene, camera } = drawnScene();
    const props = fakes.props!;
    expect(camera.position.toArray()).toEqual([1, 4.7, 6]);
    expect(camera.aspect).toBeCloseTo(800 / 600);
    expect((props.hands as Group).parent).toBe(camera);
    expect(camera.parent).toBe(scene);
    expect((props.world as Group).parent).toBe(scene);
    expect(props.update).toHaveBeenCalledOnce();
    for (const name of ["ground", "stall", "shipwreck", "plugRing", "boulders"]) {
      expect(scene.getObjectByName(name), name).toBeDefined();
    }
    expect(scene.getObjectByName("water")!.position.y).toBe(-3);
    expect(scene.getObjectByName("water")!.visible).toBe(true);
    ocean.render(frame({ waterLevel: FLOOR_LEVEL, drained: true }), 0.016);
    expect(scene.getObjectByName("water")!.visible).toBe(false);
    ocean.dispose();
  });

  it("contains no broken numbers and stays within a modest triangle budget", () => {
    fakes.webgl = true;
    const ocean = createOceanScene();
    ocean.render(frame(), 0.016);
    let triangleCount = 0;
    drawnScene().scene.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      const position = object.geometry.getAttribute("position");
      expect(Array.from(position.array as Float32Array).every(Number.isFinite)).toBe(true);
      const copies = (object as Mesh & { count?: number }).count ?? 1;
      triangleCount += ((object.geometry.index?.count ?? position.count) / 3) * copies;
    });
    console.log("triangles", triangleCount);
    expect(triangleCount).toBeLessThan(300_000);
    ocean.dispose();
  });

  it("beds every boulder into the ground, even on the steep outer slope, so none looks like it floats", () => {
    fakes.webgl = true;
    const ocean = createOceanScene();
    ocean.render(frame(), 0.016);
    const boulders = drawnScene().scene.getObjectByName("boulders") as InstancedMesh;
    const matrix = new Matrix4();
    let hanging = 0;
    let steep = 0;
    for (let i = 0; i < boulders.count; i += 1) {
      boulders.getMatrixAt(i, matrix);
      const position = new Vector3();
      const turn = new Quaternion();
      const scale = new Vector3();
      matrix.decompose(position, turn, scale);
      const x = position.x;
      const z = position.z;
      const slope = Math.hypot(heightAt(x + 0.5, z) - heightAt(x - 0.5, z), heightAt(x, z + 0.5) - heightAt(x, z - 0.5));
      if (slope > 0.75) {
        steep += 1;
        // On a steep wall a rock lies flat against it, like part of the cliff.
        const up = new Vector3(0, 1, 0).applyQuaternion(turn);
        const away = new Vector3(heightAt(x - 0.5, z) - heightAt(x + 0.5, z), 1, heightAt(x, z - 0.5) - heightAt(x, z + 0.5)).normalize();
        if (up.dot(away) < 0.9 || scale.y > scale.x * 0.45) hanging += 1;
      }
      // The underside's edge, a little way out from the middle, must be down in the ground.
      for (let step = 0; step < 8; step += 1) {
        const angle = (step / 8) * Math.PI * 2;
        const edge = new Vector3(Math.cos(angle) * 0.6, -0.5, Math.sin(angle) * 0.6).applyMatrix4(matrix);
        if (edge.y > heightAt(edge.x, edge.z) + 0.2 * scale.x) hanging += 1;
      }
    }
    expect(steep).toBeGreaterThan(40);
    expect(hanging).toBe(0);
    ocean.dispose();
  });

  it("builds the plug's wall from stones of many different sizes, like an old ruin", () => {
    fakes.webgl = true;
    const ocean = createOceanScene();
    ocean.render(frame(), 0.016);
    const ring = drawnScene().scene.getObjectByName("plugRing") as InstancedMesh;
    const matrix = new Matrix4();
    const sizes = new Set<string>();
    for (let i = 0; i < ring.count; i += 1) {
      ring.getMatrixAt(i, matrix);
      const scale = new Vector3();
      matrix.decompose(new Vector3(), new Quaternion(), scale);
      sizes.add(scale.toArray().map((value) => value.toFixed(2)).join());
    }
    expect(sizes.size).toBeGreaterThan(ring.count * 0.8);
    // Rough stones, not perfect boxes.
    const position = ring.geometry.getAttribute("position");
    const reaches = Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i).length());
    // A plain box's corners and face middles sit at only a few distances from its center.
    expect(new Set(reaches.map((reach) => reach.toFixed(2))).size).toBeGreaterThan(8);
    ocean.dispose();
  });

  it("rests each pillar's cap on top of its pillar, with no gap and no overhang off the side", () => {
    fakes.webgl = true;
    const ocean = createOceanScene();
    ocean.render(frame(), 0.016);
    const ring = drawnScene().scene.getObjectByName("plugRing") as InstancedMesh;
    const matrix = new Matrix4();
    const stones = Array.from({ length: ring.count }, (_, i) => {
      ring.getMatrixAt(i, matrix);
      const position = new Vector3();
      const scale = new Vector3();
      matrix.decompose(position, new Quaternion(), scale);
      return { position, scale };
    });
    // The last sixteen are the eight pillars, each followed by its cap.
    const pillars = stones.slice(-16);
    for (let i = 0; i < pillars.length; i += 2) {
      const [pillar, cap] = [pillars[i], pillars[i + 1]];
      const gap = cap.position.y - cap.scale.y / 2 - (pillar.position.y + pillar.scale.y / 2);
      expect(gap).toBeLessThan(0);
      expect(Math.hypot(cap.position.x - pillar.position.x, cap.position.z - pillar.position.z)).toBeLessThan(0.08);
    }
    ocean.dispose();
  });

  it("forwards sparkles and disposes the props once", () => {
    fakes.webgl = true;
    const ocean = createOceanScene();
    ocean.sparkle({ x: 1, y: 2, z: 3 });
    ocean.dispose();
    ocean.dispose();
    ocean.render(frame(), 0.016);
    expect(fakes.props!.sparkle).toHaveBeenCalledWith({ x: 1, y: 2, z: 3 });
    expect(fakes.props!.dispose).toHaveBeenCalledOnce();
    expect(fakes.drawn).toHaveLength(0);
  });
});

describe("solid scenery", () => {
  const BODY = 0.35;
  const GRID = 0.4;

  function obstaclesInWorld(): readonly Obstacle[] {
    fakes.webgl = true;
    const ocean = createOceanScene();
    const { obstacles } = ocean;
    ocean.dispose();
    return obstacles;
  }

  /** Whether the player can walk from the start to within `reach` of a spot while the sea is at `level`. */
  function canWalkTo(obstacles: readonly Obstacle[], goal: Spot, reach: number, level: number): boolean {
    const nearby = new Map<string, Obstacle[]>();
    const blocked = (spot: Spot): boolean => {
      // Only the objects close to this part of the map are checked, to keep the search quick.
      const cell = { x: Math.round(spot.x / 8) * 8, z: Math.round(spot.z / 8) * 8 };
      const key = `${cell.x},${cell.z}`;
      if (!nearby.has(key)) {
        nearby.set(
          key,
          obstacles.filter((obstacle) => {
            const points = obstacle.kind === "circle" ? [obstacle] : obstacle.corners;
            return points.some((point) => Math.hypot(point.x - cell.x, point.z - cell.z) < 24);
          }),
        );
      }
      return isBlocked(spot, nearby.get(key)!, BODY);
    };
    const seen = new Set(["0,0"]);
    const queue: [number, number][] = [[0, 0]];
    for (let next = 0; next < queue.length; next++) {
      const [column, row] = queue[next];
      if (Math.hypot(SPAWN.x + column * GRID - goal.x, SPAWN.z + row * GRID - goal.z) <= reach) return true;
      for (const [c, r] of [[column + 1, row], [column - 1, row], [column, row + 1], [column, row - 1]] as const) {
        const key = `${c},${r}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const spot = { x: SPAWN.x + c * GRID, z: SPAWN.z + r * GRID };
        if (Math.hypot(spot.x, spot.z) <= WALK_RADIUS && heightAt(spot.x, spot.z) >= level - 0.6 && !blocked(spot)) queue.push([c, r]);
      }
    }
    return false;
  }

  it("covers the stall, wreck, plug, rocks, palms and pier, and leaves the start clear", () => {
    const obstacles = obstaclesInWorld();
    expect(obstacles.length).toBeGreaterThan(150);
    expect(isBlocked(SPAWN, obstacles, 1.5)).toBe(false);
    for (const spot of [MERCHANT_STALL, SHIPWRECK, PLUG, { x: -9.5, z: 2.5 }, { x: 12, z: 5.9 }]) {
      expect(isBlocked(spot, obstacles, 0.1), `${spot.x}, ${spot.z}`).toBe(true);
    }
  });

  it("buries no treasure inside an object", () => {
    const obstacles = obstaclesInWorld();
    const buried = oceanRules.TREASURES.filter((treasure) => isBlocked(treasure.position, obstacles, 0.2));
    expect(buried).toEqual([]);
  });

  it("still lets the player walk to every treasure, the stall and the plug", { timeout: 60_000 }, () => {
    const obstacles = obstaclesInWorld();
    const unreachable = oceanRules.TREASURES.filter(
      (treasure) => !canWalkTo(obstacles, treasure.position, 1.8, treasure.position.y - 0.1),
    );
    expect(unreachable).toEqual([]);
    expect(canWalkTo(obstacles, MERCHANT_STALL, 3.3, 0)).toBe(true);
    expect(canWalkTo(obstacles, PLUG, 4.8, FLOOR_LEVEL)).toBe(true);
  });
});
