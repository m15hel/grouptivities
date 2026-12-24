// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { oceanRules } from "./oceanRules";
import { FLOOR_LEVEL, MERCHANT_STALL, PLUG, SHIPWRECK, SPAWN, WALK_RADIUS, heightAt } from "./oceanTerrain";
import type { OceanSave, OceanView, Point, Spot, Treasure } from "./oceanTypes";

const { STRAWS, TREASURES, TOTAL_WATER } = oceanRules;
const EYE_HEIGHT = 1.6;
const WADING_DEPTH = 0.6;

const distance = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const feetAt = (spot: Spot): Point => ({ x: spot.x, y: heightAt(spot.x, spot.z), z: spot.z });
const saveWith = (changes: Partial<OceanSave>): OceanSave => ({ ...oceanRules.newSave(), ...changes });
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** Every spot on a 1 m grid that can be walked to from the spawn while the sea is at `level`. */
function walkableSpots(level: number): Spot[] {
  const canStand = (spot: Spot) => Math.hypot(spot.x, spot.z) <= WALK_RADIUS && heightAt(spot.x, spot.z) >= level - WADING_DEPTH;
  const seen = new Set([`${SPAWN.x},${SPAWN.z}`]);
  const spots: Spot[] = [SPAWN];
  for (let next = 0; next < spots.length; next++) {
    const { x, z } = spots[next];
    for (const spot of [{ x: x + 1, z }, { x: x - 1, z }, { x, z: z + 1 }, { x, z: z - 1 }]) {
      const key = `${spot.x},${spot.z}`;
      if (seen.has(key) || !canStand(spot)) continue;
      seen.add(key);
      spots.push(spot);
    }
  }
  return spots;
}

/** Whether someone standing here can find a direction that slurps water. */
function canSlurpFrom(spot: Spot, level: number, reach: number): boolean {
  const position = { x: spot.x, y: heightAt(spot.x, spot.z) + EYE_HEIGHT, z: spot.z };
  for (let turn = 0; turn < 16; turn++) {
    for (const pitch of [-0.25, -0.7, -1.2]) {
      if (oceanRules.aimAtWater({ position, yaw: (turn * Math.PI) / 8, pitch }, level, reach)) return true;
    }
  }
  return false;
}

describe("straws", () => {
  it("start free and only get better and dearer", () => {
    expect(STRAWS).toHaveLength(8);
    expect(STRAWS[0].price).toBe(0);
    expect(new Set(STRAWS.map((straw) => straw.id)).size).toBe(STRAWS.length);
    STRAWS.slice(1).forEach((straw, index) => {
      const previous = STRAWS[index];
      expect(straw.price).toBeGreaterThan(previous.price);
      expect(straw.power).toBeGreaterThan(previous.power);
      expect(straw.reach).toBeGreaterThan(previous.reach);
      expect(straw.swirl).toBeGreaterThan(previous.swirl);
    });
    expect(STRAWS.every((straw) => straw.swirl >= 0 && straw.swirl <= 1)).toBe(true);
  });

  it("are bought in order only with enough coins", () => {
    const poor = saveWith({ coins: STRAWS[1].price - 1 });
    expect(oceanRules.buyStraw(poor)).toBe(poor);
    const rich = saveWith({ coins: STRAWS[1].price + 5 });
    expect(oceanRules.nextStraw(rich)).toBe(STRAWS[1]);
    expect(oceanRules.buyStraw(rich)).toMatchObject({ straw: 1, coins: 5 });
    expect(rich).toMatchObject({ straw: 0, coins: STRAWS[1].price + 5 });
    const last = saveWith({ straw: STRAWS.length - 1, coins: 1e9 });
    expect(oceanRules.nextStraw(last)).toBeNull();
    expect(oceanRules.buyStraw(last)).toBe(last);
  });
});

describe("drinking", () => {
  it("lowers the sea from 0 to exactly the floor without ever rising", () => {
    expect(oceanRules.waterLevel(oceanRules.newSave())).toBe(0);
    expect(oceanRules.waterLevel(saveWith({ drunk: TOTAL_WATER }))).toBe(FLOOR_LEVEL);
    let previous = 0;
    for (let step = 1; step <= 5000; step++) {
      const level = oceanRules.waterLevel(saveWith({ drunk: (TOTAL_WATER * step) / 5000 }));
      expect(level).toBeLessThanOrEqual(previous);
      expect(previous - level).toBeLessThan(0.7);
      previous = level;
    }
  });

  it("uses the straw's power, counts the time and leaves the old save alone", () => {
    const start = oceanRules.newSave();
    const after = oceanRules.drink(start, 10);
    expect(after.drunk).toBe(STRAWS[0].power * 10);
    expect(after.playSeconds).toBe(10);
    expect(start).toEqual(oceanRules.newSave());
    expect(oceanRules.fractionDrunk(after)).toBeCloseTo(after.drunk / TOTAL_WATER);
  });

  it("stops at the last drop and ignores nonsense times", () => {
    const nearly = saveWith({ drunk: TOTAL_WATER - STRAWS[0].power * 2 });
    const done = oceanRules.drink(nearly, 60);
    expect(done.drunk).toBe(TOTAL_WATER);
    expect(done.playSeconds).toBeCloseTo(2);
    expect(oceanRules.fractionDrunk(done)).toBe(1);
    expect(oceanRules.drink(nearly, -5)).toEqual(nearly);
    expect(oceanRules.drink(nearly, Number.NaN)).toEqual(nearly);
  });

  it("uncovers the first treasure within a minute", () => {
    expect(oceanRules.uncoveredTreasure(oceanRules.newSave())).toHaveLength(0);
    expect(oceanRules.uncoveredTreasure(oceanRules.drink(oceanRules.newSave(), 60)).length).toBeGreaterThanOrEqual(1);
  });
});

describe("aimAtWater", () => {
  const view: OceanView = { position: { x: 0, y: heightAt(0, -14) + EYE_HEIGHT, z: -14 }, yaw: 0, pitch: -0.5 };

  it("finds the surface point ahead when it is within reach", () => {
    const level = heightAt(0, -14) + 0.2;
    const point = oceanRules.aimAtWater(view, level, 6)!;
    expect(point.y).toBe(level);
    expect(point.x).toBeCloseTo(0);
    expect(point.z).toBeLessThan(-14);
  });

  it("turns right with positive yaw", () => {
    const position = { x: 20, y: heightAt(20, 0) + EYE_HEIGHT, z: 0 };
    const point = oceanRules.aimAtWater({ position, yaw: Math.PI / 2, pitch: -0.5 }, heightAt(20, 0) + 0.2, 6)!;
    expect(point.x).toBeGreaterThan(20);
    expect(point.z).toBeCloseTo(0);
  });

  it("is null when looking up, too far, or at dry ground", () => {
    const level = heightAt(0, -14) + 0.2;
    expect(oceanRules.aimAtWater({ ...view, pitch: 0.3 }, level, 6)).toBeNull();
    expect(oceanRules.aimAtWater(view, level, 1)).toBeNull();
    expect(oceanRules.aimAtWater({ position: { x: 0, y: 3 + EYE_HEIGHT, z: 0 }, yaw: 0, pitch: -1.2 }, 0, 20)).toBeNull();
  });

  it("never reaches through the island to the water on the far side", () => {
    const facingIsland: OceanView = { position: { x: 0, y: 3.2, z: 18 }, yaw: 0, pitch: -Math.atan(3.4 / 36) };
    const point = oceanRules.aimAtWater(facingIsland, -0.2, 100);
    if (point) expect(point.z).toBeGreaterThan(10);
  });

  it("finds water you are facing without having to aim precisely", () => {
    const level = heightAt(0, -14) + 0.2;
    for (const pitch of [0, -0.05, -0.25]) {
      expect(oceanRules.aimAtWater({ ...view, pitch }, level, STRAWS[0].reach), `pitch ${pitch}`).not.toBeNull();
    }
    // Facing inland, with dry island ahead for further than the straw can reach.
    expect(oceanRules.aimAtWater({ ...view, yaw: Math.PI, pitch: -0.25 }, level, STRAWS[0].reach)).toBeNull();
  });

  it("keeps a new player slurping from one spot in the shallows for a good while", () => {
    let save = oceanRules.newSave();
    const stand: OceanView = { position: { x: 0, y: heightAt(0, -14.7) + EYE_HEIGHT, z: -14.7 }, yaw: 0, pitch: -0.25 };
    let seconds = 0;
    while (seconds < 60 && oceanRules.aimAtWater(stand, oceanRules.waterLevel(save), STRAWS[0].reach)) {
      save = oceanRules.drink(save, 0.1);
      seconds += 0.1;
    }
    expect(seconds).toBeGreaterThanOrEqual(13);
  });

  it("never leaves a player stuck, even with the first straw", { timeout: 60_000 }, () => {
    for (let level = 0; level >= FLOOR_LEVEL; level -= 0.25) {
      const dryShore = walkableSpots(level).filter((spot) => heightAt(spot.x, spot.z) >= level);
      expect(
        dryShore.some((spot) => canSlurpFrom(spot, level, STRAWS[0].reach)),
        `no drinking spot at level ${level}`,
      ).toBe(true);
    }
  });
});

describe("treasure", () => {
  it("rests on the seabed, away from the stall and the plug, and is the same every time", async () => {
    expect(new Set(TREASURES.map((treasure) => treasure.id)).size).toBe(TREASURES.length);
    for (const { position, value } of TREASURES) {
      expect(value).toBeGreaterThan(0);
      expect(position.y).toBe(heightAt(position.x, position.z));
      expect(position.y).toBeLessThan(0);
      expect(position.y).toBeGreaterThan(FLOOR_LEVEL + 0.2);
      expect(Math.hypot(position.x, position.z)).toBeLessThan(WALK_RADIUS - 3);
      expect(distance(position, MERCHANT_STALL)).toBeGreaterThan(3.5);
      expect(distance(position, PLUG)).toBeGreaterThan(6);
    }
    vi.resetModules();
    const again = await import("./oceanRules");
    expect(again.oceanRules.TREASURES).toEqual(TREASURES);
  });

  it("can be walked to as soon as it shows", { timeout: 60_000 }, () => {
    for (const treasure of TREASURES) {
      const spots = walkableSpots(treasure.position.y - 0.1);
      expect(
        spots.some((spot) => distance(spot, treasure.position) <= 1.5),
        `treasure ${treasure.id} at depth ${treasure.position.y.toFixed(1)}`,
      ).toBe(true);
    }
  });

  it("has chests by the shipwreck and its finest pieces deep down", () => {
    const chests = TREASURES.filter((treasure) => treasure.kind === "chest");
    expect(chests.length).toBeGreaterThanOrEqual(3);
    expect(chests.every((chest) => distance(chest.position, SHIPWRECK) <= 12)).toBe(true);
    const idol = TREASURES.find((treasure) => treasure.kind === "idol")!;
    expect(idol.position.y).toBeLessThan(-27);
    expect(TREASURES.some((treasure) => treasure.kind === "pearl" && treasure.position.y < -20)).toBe(true);
  });

  it("is picked up only when uncovered and within reach, and only once", () => {
    const first = TREASURES.reduce((best, treasure) => (treasure.position.y > best.position.y ? treasure : best));
    const dry = oceanRules.newSave();
    expect(oceanRules.pickUp(dry, first.position).found).toEqual([]);
    const drained = saveWith({ drunk: TOTAL_WATER });
    const far = { ...first.position, x: first.position.x + 2.5 };
    expect(oceanRules.pickUp(drained, far).found).not.toContain(first);
    const { save, found } = oceanRules.pickUp(drained, { ...first.position, x: first.position.x + 1.5 });
    expect(found).toContain(first);
    expect(save.collected).toContain(first.id);
    expect(save.bag).toContain(first.id);
    expect(drained.collected).toEqual([]);
    expect(oceanRules.uncoveredTreasure(save)).not.toContain(first);
    expect(oceanRules.pickUp(save, first.position).found).not.toContain(first);
  });

  it("is sold from the bag for its value", () => {
    const [a, b] = TREASURES;
    const save = saveWith({ coins: 3, collected: [a.id, b.id], bag: [a.id, b.id] });
    expect(oceanRules.bagValue(save)).toBe(a.value + b.value);
    expect(oceanRules.sellBag(save)).toMatchObject({ coins: 3 + a.value + b.value, bag: [], collected: [a.id, b.id] });
    expect(save.bag).toHaveLength(2);
  });

  it("is worth enough to buy every straw", () => {
    expect(sum(TREASURES.map((treasure) => treasure.value))).toBeGreaterThan(sum(STRAWS.map((straw) => straw.price)) * 1.2);
  });
});

describe("places", () => {
  it("knows the stall", () => {
    expect(oceanRules.nearStall({ x: MERCHANT_STALL.x + 3, z: MERCHANT_STALL.z })).toBe(true);
    expect(oceanRules.nearStall({ x: MERCHANT_STALL.x + 4, z: MERCHANT_STALL.z })).toBe(false);
  });

  it("opens the plug only when drained, close by and not already finished", () => {
    const drained = saveWith({ drunk: TOTAL_WATER });
    expect(oceanRules.canOpenPlug(drained, feetAt(PLUG))).toBe(true);
    expect(oceanRules.canOpenPlug(drained, feetAt({ x: PLUG.x + 6, z: PLUG.z }))).toBe(false);
    // The stone wall around the drain keeps you about 4 m away.
    expect(oceanRules.canOpenPlug(drained, feetAt({ x: PLUG.x + 4.5, z: PLUG.z }))).toBe(true);
    expect(oceanRules.canOpenPlug(saveWith({ drunk: TOTAL_WATER - 1 }), feetAt(PLUG))).toBe(false);
    expect(oceanRules.canOpenPlug({ ...drained, finished: true }, feetAt(PLUG))).toBe(false);
  });
});

describe("saving", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it("survives a round trip and can be cleared", () => {
    const save = saveWith({ drunk: 500, coins: 12, straw: 2, collected: [1, 2], bag: [2], playSeconds: 90 });
    oceanRules.storeSave(save);
    expect(localStorage.getItem("ocean.save")).not.toBeNull();
    expect(oceanRules.loadSave()).toEqual(save);
    oceanRules.clearSave();
    expect(oceanRules.loadSave()).toEqual(oceanRules.newSave());
  });

  it.each(["not json", "null", "7", '"text"', "[]", "{}"])("starts fresh from %s", (stored) => {
    localStorage.setItem("ocean.save", stored);
    expect(oceanRules.loadSave()).toEqual(oceanRules.newSave());
  });

  it("cleans up damaged values", () => {
    const stored = { drunk: -5, coins: "lots", straw: 99, collected: [1, 1, 2, 9999, "3", 2.5], bag: [2, 2, 3], playSeconds: -1, finished: "yes", extra: 1 };
    localStorage.setItem("ocean.save", JSON.stringify(stored));
    expect(oceanRules.loadSave()).toEqual(saveWith({ straw: STRAWS.length - 1, collected: [1, 2], bag: [2] }));
    localStorage.setItem("ocean.save", JSON.stringify({ drunk: TOTAL_WATER * 2, straw: 1.5, collected: "1", finished: true }));
    expect(oceanRules.loadSave()).toEqual(saveWith({ drunk: TOTAL_WATER, straw: 1, finished: true }));
    localStorage.setItem("ocean.save", JSON.stringify({ drunk: 10, straw: -2, finished: true }));
    expect(oceanRules.loadSave()).toEqual(saveWith({ drunk: 10 }));
  });

  it("never throws when storage is blocked", () => {
    for (const method of ["getItem", "setItem", "removeItem"] as const) {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new Error("blocked");
      });
    }
    expect(oceanRules.loadSave()).toEqual(oceanRules.newSave());
    expect(() => oceanRules.storeSave(oceanRules.newSave())).not.toThrow();
    expect(() => oceanRules.clearSave()).not.toThrow();
  });
});

const RUN_SPEED = 8;
/** Real paths wind around dunes and water, so walks are longer than a straight line. */
const DETOUR = 1.3;
const BATCH_SIZE = 3;
const PATIENCE_SECONDS = 240;

/** An ideal player: drinks, fetches treasure a few pieces at a time, and buys each straw as soon as it can be paid for. */
function playThrough() {
  let save = oceanRules.newSave();
  let walkSeconds = 0;
  let here: Spot = SPAWN;
  let lastRewardAt = 0;
  let longestWait = 0;
  const upgradeTimes: number[] = [];
  const upgradeLevels: number[] = [];
  const clock = () => save.playSeconds + walkSeconds;
  const walkTo = (spot: Spot) => {
    walkSeconds += (distance(here, spot) * DETOUR) / RUN_SPEED;
    here = spot;
  };
  const reward = () => {
    longestWait = Math.max(longestWait, clock() - lastRewardAt);
    lastRewardAt = clock();
  };
  const collect = (targets: Treasure[]) => {
    const remaining = [...targets];
    while (remaining.length) {
      remaining.sort((a, b) => distance(here, a.position) - distance(here, b.position));
      const target = remaining.shift()!;
      if (save.collected.includes(target.id)) continue;
      walkTo(target.position);
      save = oceanRules.pickUp(save, target.position).save;
      reward();
    }
  };

  while (save.drunk < TOTAL_WATER && clock() < 6 * 3600) {
    save = oceanRules.drink(save, 1);
    const showing = oceanRules.uncoveredTreasure(save);
    const next = oceanRules.nextStraw(save);
    const worth = save.coins + oceanRules.bagValue(save) + sum(showing.map((treasure) => treasure.value));
    const canUpgrade = next !== null && worth >= next.price;
    const impatient = showing.length > 0 && clock() - lastRewardAt > PATIENCE_SECONDS;
    if (!canUpgrade && !impatient && showing.length < BATCH_SIZE) continue;

    const shore = here;
    collect(showing);
    if (canUpgrade) {
      walkTo(MERCHANT_STALL);
      save = oceanRules.sellBag(save);
      while (oceanRules.buyStraw(save) !== save) {
        save = oceanRules.buyStraw(save);
        upgradeTimes.push(clock());
        upgradeLevels.push(oceanRules.waterLevel(save));
        reward();
      }
      walkTo(shore);
    }
  }
  collect(oceanRules.uncoveredTreasure(save));
  walkTo(PLUG);
  reward();
  return { save, seconds: clock(), walkSeconds, upgradeTimes, upgradeLevels, longestWait };
}

describe("pacing", () => {
  const run = playThrough();

  it("takes an ideal player about 15 minutes to finish", () => {
    console.info(
      `finish ${(run.seconds / 60).toFixed(1)} min, walking ${(run.walkSeconds / 60).toFixed(1)} min, ` +
        `longest wait ${(run.longestWait / 60).toFixed(1)} min, straws at ${run.upgradeTimes.map((time) => (time / 60).toFixed(1)).join(", ")}`,
    );
    expect(oceanRules.canOpenPlug(run.save, feetAt(PLUG))).toBe(true);
    expect(run.seconds / 60).toBeGreaterThan(11);
    expect(run.seconds / 60).toBeLessThan(15);
  });

  it("buys every straw, the first one early", () => {
    expect(run.upgradeTimes).toHaveLength(STRAWS.length - 1);
    expect(run.upgradeTimes[0]).toBeLessThan(75);
  });

  it("never goes long without a new straw or treasure", () => {
    expect(run.longestWait).toBeLessThan(2 * 60);
  });

  it("finds all the treasure", () => {
    expect(run.save.collected).toHaveLength(TREASURES.length);
  });

  it("has plenty of treasure to spare at every upgrade, so missing some never soft locks", () => {
    let spent = 0;
    run.upgradeLevels.forEach((level, index) => {
      spent += STRAWS[index + 1].price;
      const nearby = sum(TREASURES.filter((treasure) => treasure.position.y > level - 1.5).map((treasure) => treasure.value));
      expect(nearby, STRAWS[index + 1].name).toBeGreaterThanOrEqual(spent * 1.15);
    });
  });
});
