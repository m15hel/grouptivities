import { describe, expect, it } from "vitest";
import { BOX_RADIUS, MINE_LIFETIME, OIL_LIFETIME, ROCKET_TURN_RATE, SHIELD_SECONDS, STAR_SECONDS, dropMine, fireRocket, hitByStar, hitMine, hitOil, hitRocket, stepRocket, pickItem, touchesBox, useItem, type ItemBox, type ItemKind, type Oil } from "./items";
import { KART_RADIUS, newKart } from "./kartPhysics";

/** How often each item comes up over the whole range of rolls. */
function shares(place: number, total: number): Record<ItemKind, number> {
  const counts: Record<ItemKind, number> = { boost: 0, oil: 0, shield: 0, rocket: 0, star: 0, mine: 0 };
  for (let i = 0; i < 1000; i++) counts[pickItem(place, total, i / 1000)] += 1;
  return counts;
}

describe("picking an item", () => {
  it("gives every kind of item sometimes, to everyone", () => {
    for (const place of [0, 1, 2, 3]) {
      const counts = shares(place, 4);
      for (const kind of ["boost", "oil", "shield", "mine", "rocket"] as const) expect(counts[kind]).toBeGreaterThan(40);
    }
  });

  it("gives stars only to the back half, and rockets more to those behind", () => {
    expect(shares(0, 4).star).toBe(0);
    expect(shares(1, 4).star).toBe(0);
    expect(shares(3, 4).star).toBeGreaterThan(30);
    expect(shares(3, 4).rocket).toBeGreaterThan(shares(0, 4).rocket + 100);
    expect(shares(0, 4).mine).toBeGreaterThan(shares(3, 4).mine);
  });

  it("gives boosts more often to whoever is behind, to help them catch up", () => {
    expect(shares(3, 4).boost).toBeGreaterThan(shares(0, 4).boost + 100);
    expect(shares(0, 4).shield).toBeGreaterThan(shares(3, 4).shield);
  });

  it("copes with a race of one", () => {
    expect(["boost", "oil", "shield", "mine", "rocket"]).toContain(pickItem(0, 1, 0.5));
  });
});

describe("item boxes", () => {
  const box = (respawnIn = 0): ItemBox => ({ x: 100, y: 100, respawnIn });

  it("can be picked up by a kart that drives into them, but not while they're away", () => {
    expect(touchesBox(newKart(100 + BOX_RADIUS, 100, 0), box())).toBe(true);
    expect(touchesBox(newKart(100 + BOX_RADIUS + KART_RADIUS + 1, 100, 0), box())).toBe(false);
    expect(touchesBox(newKart(100, 100, 0), box(2))).toBe(false);
  });
});

describe("using items", () => {
  it("a boost makes the kart go faster for a moment", () => {
    const kart = newKart(0, 0, 0);
    expect(useItem("boost", kart, "me")).toBeNull();
    expect(kart.boost).toBeGreaterThan(0.5);
  });

  it("a shield protects the kart for a while", () => {
    const kart = newKart(0, 0, 0);
    useItem("shield", kart, "me");
    expect(kart.shield).toBe(SHIELD_SECONDS);
  });

  it("oil is dropped behind the kart, not on top of it", () => {
    const kart = newKart(100, 50, 0);
    const oil = useItem("oil", kart, "me")!;
    expect(oil.x).toBeLessThan(kart.x - KART_RADIUS);
    expect(oil.y).toBeCloseTo(50, 5);
    expect(oil).toMatchObject({ owner: "me", life: OIL_LIFETIME });
  });
});

describe("driving over oil", () => {
  const slick = (over: Partial<Oil> = {}): Oil => ({ x: 0, y: 0, life: 10, owner: "cpu", armIn: 0, ...over });

  it("spins out a kart that hits it", () => {
    const kart = newKart(0, 0, 0);
    expect(hitOil(kart, slick(), "me")).toBe("spun");
    expect(kart.spin).toBeGreaterThan(0);
  });

  it("does nothing to a kart that misses it", () => {
    expect(hitOil(newKart(200, 0, 0), slick(), "me")).toBe("missed");
  });

  it("is soaked up by a shield, which is then used up", () => {
    const kart = newKart(0, 0, 0);
    kart.shield = 5;
    expect(hitOil(kart, slick(), "me")).toBe("blocked");
    expect(kart.shield).toBe(0);
    expect(kart.spin).toBe(0);
  });

  it("doesn't catch the one who just dropped it, until it's had a moment to settle", () => {
    expect(hitOil(newKart(0, 0, 0), slick({ owner: "me", armIn: 0.5 }), "me")).toBe("missed");
    expect(hitOil(newKart(0, 0, 0), slick({ owner: "me", armIn: 0 }), "me")).toBe("spun");
  });

  it("doesn't spin a kart that's already spinning", () => {
    const kart = newKart(0, 0, 0);
    kart.spin = 0.5;
    expect(hitOil(kart, slick(), "me")).toBe("missed");
  });
});

describe("star, mine and rocket", () => {
  it("a star makes the kart invincible for a while", () => {
    const kart = newKart(0, 0, 0);
    useItem("star", kart, "me");
    expect(kart.star).toBe(STAR_SECONDS);
  });

  it("a mine is dropped behind the kart and the owner can't set it off at first", () => {
    const kart = newKart(100, 50, 0);
    const mine = dropMine(kart, "me");
    expect(mine.x).toBeLessThan(kart.x - KART_RADIUS);
    expect(mine).toMatchObject({ owner: "me", life: MINE_LIFETIME });
    expect(hitMine(newKart(mine.x, mine.y, 0), mine, "me")).toBe("missed");
    expect(hitMine(newKart(mine.x, mine.y, 0), mine, "you")).toBe("spun");
  });

  it("a mine spins longer than oil, is soaked up by a shield, and ignored by a star", () => {
    const mine = { x: 0, y: 0, life: 10, owner: "cpu", armIn: 0 };
    const hit = newKart(0, 0, 0);
    hitMine(hit, mine, "me");
    const slipped = newKart(0, 0, 0);
    hitOil(slipped, { x: 0, y: 0, life: 10, owner: "cpu", armIn: 0 }, "me");
    expect(hit.spin).toBeGreaterThan(slipped.spin);
    const shielded = newKart(0, 0, 0);
    shielded.shield = 3;
    expect(hitMine(shielded, mine, "me")).toBe("blocked");
    expect(shielded.shield).toBe(0);
    const starry = newKart(0, 0, 0);
    starry.star = 3;
    expect(hitMine(starry, mine, "me")).toBe("missed");
    expect(starry.spin).toBe(0);
    expect(hitMine(newKart(300, 0, 0), mine, "me")).toBe("missed");
  });

  it("oil does nothing to a kart with a star", () => {
    const kart = newKart(0, 0, 0);
    kart.star = 3;
    expect(hitOil(kart, { x: 0, y: 0, life: 10, owner: "cpu", armIn: 0 }, "me")).toBe("missed");
  });

  it("oil only spins the same kart once, even if it stays on the slick", () => {
    const slick: Oil = { x: 0, y: 0, life: 10, owner: "cpu", armIn: 0 };
    const kart = newKart(0, 0, 0);
    expect(hitOil(kart, slick, "me")).toBe("spun");
    kart.spin = 0;
    expect(hitOil(kart, slick, "me")).toBe("missed");
  });

  it("a rocket starts in front of its owner and targets the nearest racer ahead", () => {
    const kart = newKart(0, 0, 0);
    const racers = [
      { id: "me", kart, progress: 100 },
      { id: "far", kart: newKart(900, 0, 0), progress: 900 },
      { id: "near", kart: newKart(300, 0, 0), progress: 300 },
      { id: "behind", kart: newKart(-300, 0, 0), progress: -300 },
    ];
    const rocket = fireRocket(kart, "me", 100, racers);
    expect(rocket.targetId).toBe("near");
    expect(rocket.x).toBeGreaterThan(KART_RADIUS);
    expect(fireRocket(kart, "me", 5000, racers).targetId).toBeNull();
  });

  it("a rocket flies fast, turns only so fast, and runs out of time", () => {
    const rocket = { x: 0, y: 0, heading: 0, owner: "me", targetId: null, life: 6 };
    stepRocket(rocket, { x: 0, y: 1000 }, 0.1);
    expect(rocket.x).toBeGreaterThan(40);
    expect(rocket.heading).toBeCloseTo(ROCKET_TURN_RATE * 0.1, 5);
    for (let i = 0; i < 70; i++) stepRocket(rocket, { x: 0, y: 1000 }, 0.1);
    expect(rocket.life).toBeLessThan(0);
  });

  it("a rocket spins out a kart it reaches, but not its owner, a shielded kart, or a star", () => {
    const rocket = { x: 0, y: 0, heading: 0, owner: "me", targetId: null, life: 3 };
    expect(hitRocket(newKart(0, 0, 0), rocket, "me")).toBe("missed");
    expect(hitRocket(newKart(500, 0, 0), rocket, "you")).toBe("missed");
    const shielded = newKart(0, 0, 0);
    shielded.shield = 3;
    expect(hitRocket(shielded, rocket, "you")).toBe("blocked");
    const starry = newKart(0, 0, 0);
    starry.star = 3;
    expect(hitRocket(starry, rocket, "you")).toBe("ignored");
    const plain = newKart(0, 0, 0);
    expect(hitRocket(plain, rocket, "you")).toBe("spun");
    expect(plain.spin).toBeGreaterThan(0);
  });

  it("a kart with a star spins out a kart it bumps, unless that one has a shield or a star", () => {
    const star = newKart(0, 0, 0);
    star.star = 3;
    const plain = newKart(0, 0, 0);
    expect(hitByStar(star, plain)).toBe("spun");
    const shielded = newKart(0, 0, 0);
    shielded.shield = 2;
    expect(hitByStar(star, shielded)).toBe("blocked");
    const other = newKart(0, 0, 0);
    other.star = 2;
    expect(hitByStar(star, other)).toBe("none");
    expect(hitByStar(newKart(0, 0, 0), newKart(0, 0, 0))).toBe("none");
  });
});
