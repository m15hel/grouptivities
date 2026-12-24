import { describe, expect, it } from "vitest";
import { driveAI } from "./ai";
import { bestLapOf, COUNTDOWN_SECONDS, createRace, currentLap, formatTime, ordinal, placeOf, standings, updateRace, type Race } from "./race";
import { dropMine, fireRocket } from "./items";
import type { Difficulty, RaceEvent } from "./kartTypes";
import { NO_INPUT, speedOf } from "./kartPhysics";
import { createTrack, locate, onRoad, pointAt } from "./track";

const track = createTrack();
/** A repeatable stream of "random" numbers. */
const seeded = (seed: number) => {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
};

const racerNamed = (race: Race, id: string) => race.racers.find((racer) => racer.id === id)!;

/** Lets a computer driver take the player's place, to run a whole race with nobody at the keyboard. */
function autopilot(race: Race, seconds: number, useItems = true): void {
  const me = race.racers[0];
  // A little slower than the best driver, so the player runs with the pack and gets hit by items like the rest.
  me.driver.skill = 0.9;
  for (let i = 0; i < seconds * 30 && race.phase !== "finished"; i++) {
    const input = driveAI(me.kart, race.track, me.here, me.driver, 1 / 30, 0);
    updateRace(race, input, useItems && me.item !== null, 1 / 30);
  }
}

describe("starting a race", () => {
  it("has you and three computer racers, each a different character, on the grid behind the line", () => {
    const race = createRace(track, "otter", seeded(1));
    expect(race.racers).toHaveLength(4);
    expect(new Set(race.racers.map((racer) => racer.toy)).size).toBe(4);
    expect(race.racers.filter((racer) => racer.isPlayer)).toHaveLength(1);
    expect(race.racers[0].toy).toBe("otter");
    for (const racer of race.racers) {
      expect(racer.progress).toBeLessThan(0);
      expect(onRoad(track, racer.here.offset)).toBe(true);
    }
    expect(race.boxes).toHaveLength(12);
  });

  it("counts down with everyone sitting still, then starts the clock at Go", () => {
    const race = createRace(track, "otter", seeded(1));
    updateRace(race, { throttle: 1, steer: 0, drift: false }, false, COUNTDOWN_SECONDS - 0.5);
    expect(race.phase).toBe("countdown");
    expect(race.racers.every((racer) => speedOf(racer.kart) === 0)).toBe(true);
    updateRace(race, { throttle: 1, steer: 0, drift: false }, false, 0.6);
    expect(race.phase).toBe("racing");
    expect(race.clock).toBeLessThan(0.2);
  });

  it("uses the character you pick, and picks the other three for the computer", () => {
    for (const toy of ["glowy", "puppy", "seal", "otter"] as const) {
      const race = createRace(track, toy, seeded(1));
      expect(race.racers[0].toy).toBe(toy);
      expect(new Set(race.racers.map((racer) => racer.toy)).size).toBe(4);
    }
  });
});

describe("a whole race", () => {
  it("is finished by everyone after three laps, with a winner and a finishing order", () => {
    const race = createRace(track, "otter", seeded(7));
    autopilot(race, 240);
    expect(race.phase).toBe("finished");
    for (const racer of race.racers) {
      expect(racer.lapsDone).toBe(3);
      expect(racer.lapTimes).toHaveLength(3);
      expect(racer.finishedAt).not.toBeNull();
    }
    const order = standings(race);
    for (let i = 1; i < order.length; i++) expect(order[i].finishedAt!).toBeGreaterThanOrEqual(order[i - 1].finishedAt!);
  });

  it("takes about a minute, with laps of 14 to 50 seconds", () => {
    const race = createRace(track, "otter", seeded(7));
    autopilot(race, 240);
    for (const racer of race.racers) {
      for (const lap of racer.lapTimes) {
        expect(lap).toBeGreaterThan(14);
        expect(lap).toBeLessThan(50);
      }
    }
  });

  it("keeps every racer on or near the road the whole way", () => {
    const race = createRace(track, "otter", seeded(3));
    let worst = 0;
    for (let i = 0; i < 100 * 30 && race.phase !== "finished"; i++) {
      const me = race.racers[0];
      updateRace(race, driveAI(me.kart, race.track, me.here, me.driver, 1 / 30, 0), me.item !== null, 1 / 30);
      for (const racer of race.racers) worst = Math.max(worst, Math.abs(racer.here.offset));
    }
    expect(worst).toBeLessThanOrEqual(track.width / 2 + track.grass + 1);
  });

  it("reports the player's best lap, which is the quickest of their laps", () => {
    const race = createRace(track, "otter", seeded(5));
    autopilot(race, 240);
    const me = race.racers[0];
    expect(bestLapOf(me)).toBe(Math.min(...me.lapTimes));
    expect(bestLapOf({ ...me, lapTimes: [] })).toBeNull();
  });

  it("doesn't count driving backward or cutting across as progress", () => {
    const race = createRace(track, "otter", seeded(2));
    updateRace(race, NO_INPUT, false, COUNTDOWN_SECONDS + 0.1);
    updateRace(race, { throttle: -1, steer: 0, drift: false }, false, 3);
    expect(race.racers[0].lapsDone).toBe(0);
    expect(race.racers[0].progress).toBeLessThan(0);
  });
});

describe("ending a race", () => {
  it("ends a while after the first racer finishes even if you never do, and lists you as not finished", () => {
    const race = createRace(track, "otter", seeded(9));
    // The player just sits there while the computer racers do all three laps.
    for (let i = 0; i < 200 * 30 && race.phase !== "finished"; i++) updateRace(race, NO_INPUT, false, 1 / 30);
    expect(race.phase).toBe("finished");
    expect(race.racers[0].finishedAt).toBeNull();
    expect(standings(race)[3]).toBe(race.racers[0]);
    expect(race.racers.slice(1).some((racer) => racer.finishedAt !== null)).toBe(true);
  });

  it("stops moving once it's finished", () => {
    const race = createRace(track, "otter", seeded(9));
    race.phase = "finished";
    const before = race.clock;
    updateRace(race, { throttle: 1, steer: 0, drift: false }, false, 1);
    expect(race.clock).toBe(before);
  });
});

describe("positions", () => {
  it("ranks by how far along each racer is, and puts finishers first", () => {
    const race = createRace(track, "otter", seeded(1));
    race.racers[0].progress = 500;
    race.racers[1].progress = 900;
    race.racers[2].progress = 100;
    race.racers[3].progress = 300;
    expect(standings(race).map((racer) => racer.id)).toEqual([race.racers[1].id, race.racers[0].id, race.racers[3].id, race.racers[2].id]);
    race.racers[2].finishedAt = 40;
    expect(standings(race)[0]).toBe(race.racers[2]);
    expect(placeOf(race, race.racers[1])).toBe(2);
  });

  it("works out the lap you're on, up to the last one", () => {
    const race = createRace(track, "otter", seeded(1));
    const me = race.racers[0];
    expect(currentLap(race, me)).toBe(1);
    me.lapsDone = 2;
    expect(currentLap(race, me)).toBe(3);
    me.lapsDone = 3;
    expect(currentLap(race, me)).toBe(3);
  });

  it("writes times as minutes, seconds, and tenths", () => {
    expect([0, 5.04, 17.26, 59.99, 65.3, 600].map(formatTime)).toEqual(["0:00.0", "0:05.0", "0:17.2", "0:59.9", "1:05.3", "10:00.0"]);
    expect(formatTime(-3)).toBe("0:00.0");
  });

  it("writes places in words", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd"]);
  });
});

describe("items in a race", () => {
  it("gives a racer an item when it drives into a box, and the box goes away then comes back", () => {
    const race = startRacing(4);
    const me = racerNamed(race, "player");
    const box = race.boxes[0];
    me.kart.x = box.x;
    me.kart.y = box.y;
    updateRace(race, NO_INPUT, false, 1 / 60);
    expect(me.item).not.toBeNull();
    expect(box.respawnIn).toBeGreaterThan(3);
    expect(race.notes.some((note) => note.startsWith("Got "))).toBe(true);
    updateRace(race, NO_INPUT, false, 4.1);
    expect(box.respawnIn).toBe(0);
  });

  it("doesn't give a second item to a racer who's already holding one", () => {
    const race = startRacing(4);
    const me = racerNamed(race, "player");
    me.item = "shield";
    me.kart.x = race.boxes[0].x;
    me.kart.y = race.boxes[0].y;
    updateRace(race, NO_INPUT, false, 1 / 60);
    expect(me.item).toBe("shield");
    expect(race.boxes[0].respawnIn).toBe(0);
  });

  it("uses the player's item when asked, and then they have none", () => {
    const race = startRacing(4);
    const me = racerNamed(race, "player");
    me.item = "oil";
    updateRace(race, NO_INPUT, true, 1 / 60);
    expect(me.item).toBeNull();
    expect(race.oils).toHaveLength(1);
  });

  it("spins out a racer who drives over oil, and a shield soaks it up instead", () => {
    const race = startRacing(4);
    const me = racerNamed(race, "player");
    race.oils.push({ x: me.kart.x, y: me.kart.y, life: 10, owner: "cpu-0", armIn: 0 });
    updateRace(race, NO_INPUT, false, 1 / 60);
    expect(me.kart.spin).toBeGreaterThan(0);
    expect(race.notes).toContain("Slipped on oil!");

    const race2 = startRacing(4);
    const guarded = racerNamed(race2, "player");
    guarded.kart.shield = 5;
    race2.oils.push({ x: guarded.kart.x, y: guarded.kart.y, life: 10, owner: "cpu-0", armIn: 0 });
    updateRace(race2, NO_INPUT, false, 1 / 60);
    expect(guarded.kart.spin).toBe(0);
    expect(race2.notes).toContain("Your shield took the hit!");
    expect(race2.oils).toHaveLength(0);
  });

  it("lets oil wear off after a while", () => {
    const race = startRacing(4);
    race.oils.push({ x: 5000, y: 5000, life: 1, owner: "cpu-0", armIn: 0 });
    updateRace(race, NO_INPUT, false, 1.1);
    expect(race.oils).toHaveLength(0);
  });
});

/** Starts the race and lets the countdown finish. */
function startRacing(seed: number, difficulty: Difficulty = "normal"): Race {
  const race = createRace(track, "otter", seeded(seed), 3, { difficulty });
  updateRace(race, NO_INPUT, false, COUNTDOWN_SECONDS + 0.05);
  race.events.length = 0;
  return race;
}

/** Puts a racer on the track at a sample, `across` units left of the middle, facing along the track and standing still. */
function place(race: Race, id: string, index: number, across = 0): void {
  const racer = racerNamed(race, id);
  const spot = pointAt(race.track, index, across);
  racer.kart.x = spot.x;
  racer.kart.y = spot.y;
  racer.kart.heading = spot.heading;
  racer.kart.vx = 0;
  racer.kart.vy = 0;
  racer.here = locate(race.track, spot.x, spot.y);
  racer.progress = racer.here.s;
}

/** Runs the race a while with the player standing still, collecting every event. */
function run(race: Race, seconds: number, usePlayerItem = false): RaceEvent[] {
  const seen: RaceEvent[] = [];
  for (let i = 0; i < seconds * 60; i++) {
    updateRace(race, NO_INPUT, i === 0 && usePlayerItem, 1 / 60);
    seen.push(...race.events);
    race.events.length = 0;
  }
  return seen;
}

const ofKind = <K extends RaceEvent["kind"]>(events: RaceEvent[], kind: K) => events.filter((event): event is Extract<RaceEvent, { kind: K }> => event.kind === kind);

describe("race events", () => {
  it("announces 3, 2, 1 and then Go, once each, in order", () => {
    const race = createRace(track, "otter", seeded(1));
    updateRace(race, NO_INPUT, false, COUNTDOWN_SECONDS + 0.5);
    expect(race.events.map((event) => (event.kind === "countdown" ? event.count : event.kind))).toEqual([3, 2, 1, "go"]);
  });

  it("reports picking up an item box and using the item", () => {
    const race = startRacing(4);
    const me = racerNamed(race, "player");
    me.kart.x = race.boxes[0].x;
    me.kart.y = race.boxes[0].y;
    expect(ofKind(run(race, 0.05), "item-box")).toEqual([{ kind: "item-box", racerId: "player" }]);
    me.item = "oil";
    expect(ofKind(run(race, 0.05, true), "item-use")).toEqual([{ kind: "item-use", racerId: "player", item: "oil" }]);
  });

  it("reports a boost from an item as a mild one", () => {
    const race = startRacing(4);
    racerNamed(race, "player").item = "boost";
    expect(ofKind(run(race, 0.05, true), "boost")).toEqual([{ kind: "boost", racerId: "player", strong: false }]);
  });

  it("reports the start of a drift, and a strong boost when a long drift is let go", () => {
    // On a track with room to spare, so the circle the drift drives doesn't end at the barrier.
    const race = createRace({ ...track, grass: 5000 }, "otter", seeded(4));
    updateRace(race, NO_INPUT, false, COUNTDOWN_SECONDS + 0.05);
    race.events.length = 0;
    const me = racerNamed(race, "player");
    place(race, "player", 100);
    me.kart.vx = Math.cos(me.kart.heading) * 280;
    me.kart.vy = Math.sin(me.kart.heading) * 280;
    const seen: RaceEvent[] = [];
    for (let i = 0; i < 160; i++) {
      updateRace(race, { throttle: 1, steer: 0.5, drift: i < 140 }, false, 1 / 60);
      seen.push(...race.events);
      race.events.length = 0;
    }
    expect(ofKind(seen, "drift-start")).toEqual([{ kind: "drift-start", racerId: "player" }]);
    expect(ofKind(seen, "boost").some((event) => event.racerId === "player" && event.strong)).toBe(true);
  });

  it("reports a spin-out once, and a shield blocking instead", () => {
    const race = startRacing(4);
    const me = racerNamed(race, "player");
    race.oils.push({ x: me.kart.x, y: me.kart.y, life: 10, owner: "cpu-0", armIn: 0 });
    const seen = run(race, 0.5);
    expect(ofKind(seen, "spin-out").filter((event) => event.racerId === "player")).toHaveLength(1);

    const guarded = startRacing(4);
    racerNamed(guarded, "player").kart.shield = 5;
    guarded.oils.push({ x: racerNamed(guarded, "player").kart.x, y: racerNamed(guarded, "player").kart.y, life: 10, owner: "cpu-0", armIn: 0 });
    const blocked = run(guarded, 0.1);
    expect(ofKind(blocked, "shield-block")).toEqual([{ kind: "shield-block", racerId: "player" }]);
    expect(ofKind(blocked, "spin-out").filter((event) => event.racerId === "player")).toHaveLength(0);
  });

  it("reports a bump between karts that hit each other hard, but not a gentle touch or a stream of them", () => {
    const race = startRacing(4);
    place(race, "player", 100);
    place(race, "cpu-0", 100, 20);
    racerNamed(race, "player").kart.vy = 200;
    const hard = ofKind(run(race, 0.1), "bump");
    expect(hard.length).toBeGreaterThanOrEqual(1);
    expect(hard.length).toBeLessThanOrEqual(1);

    const gentle = startRacing(4);
    place(gentle, "player", 100);
    place(gentle, "cpu-0", 100, 25);
    expect(ofKind(run(gentle, 0.05), "bump")).toHaveLength(0);
  });

  it("reports each lap as it is completed and the finish with the place", () => {
    const race = createRace(track, "otter", seeded(7));
    const seen: RaceEvent[] = [];
    const me = race.racers[0];
    me.driver.skill = 0.9;
    for (let i = 0; i < 240 * 30 && race.phase !== "finished"; i++) {
      updateRace(race, driveAI(me.kart, race.track, me.here, me.driver, 1 / 30, 0), false, 1 / 30);
      seen.push(...race.events);
      race.events.length = 0;
    }
    expect(ofKind(seen, "lap").filter((event) => event.racerId === "player").map((event) => event.lap)).toEqual([1, 2, 3]);
    const finishes = ofKind(seen, "finish");
    expect(finishes.filter((event) => event.racerId === "player")).toHaveLength(1);
    expect(finishes.map((event) => event.place)).toEqual(finishes.map((_, i) => i + 1));
  });

  it("keeps only the latest 200 events when nobody clears them", () => {
    const race = createRace(track, "otter", seeded(7));
    autopilot(race, 240);
    expect(race.events.length).toBeLessThanOrEqual(200);
    expect(race.events.length).toBeGreaterThan(100);
    expect(race.events[race.events.length - 1].kind).toBe("finish");
  });
});

describe("rockets", () => {
  it("is fired at the closest racer ahead and spins it out", () => {
    const race = startRacing(4);
    place(race, "player", 100);
    place(race, "cpu-0", 120);
    racerNamed(race, "player").item = "rocket";
    updateRace(race, NO_INPUT, true, 1 / 60);
    expect(race.rockets).toHaveLength(1);
    expect(race.rockets[0]).toMatchObject({ owner: "player", targetId: "cpu-0" });
    const seen = run(race, 1);
    expect(racerNamed(race, "cpu-0").kart.spin).toBeGreaterThan(0);
    expect(ofKind(seen, "spin-out").map((event) => event.racerId)).toContain("cpu-0");
    expect(race.rockets).toHaveLength(0);
    expect(racerNamed(race, "player").kart.spin).toBe(0);
  });

  it("steers around a bend toward its target instead of flying off the road", () => {
    const race = startRacing(4);
    // Far enough round the lap that the road bends between the two.
    place(race, "player", 40);
    place(race, "cpu-1", 90);
    race.rockets.push(fireRocket(racerNamed(race, "player").kart, "player", racerNamed(race, "player").progress, race.racers));
    expect(race.rockets[0].targetId).toBe("cpu-1");
    run(race, 1.5);
    expect(racerNamed(race, "cpu-1").kart.spin).toBeGreaterThan(0);
  });

  it("is used up by a shield, with a shield-block event, and shrugged off by star power", () => {
    const race = startRacing(4);
    place(race, "player", 100);
    place(race, "cpu-0", 120);
    racerNamed(race, "cpu-0").kart.shield = 5;
    race.rockets.push(fireRocket(racerNamed(race, "player").kart, "player", racerNamed(race, "player").progress, race.racers));
    const seen = run(race, 1);
    expect(racerNamed(race, "cpu-0").kart.spin).toBe(0);
    expect(racerNamed(race, "cpu-0").kart.shield).toBe(0);
    expect(ofKind(seen, "shield-block")).toEqual([{ kind: "shield-block", racerId: "cpu-0" }]);

    const starry = startRacing(4);
    place(starry, "player", 100);
    place(starry, "cpu-0", 120);
    racerNamed(starry, "cpu-0").kart.star = 5;
    starry.rockets.push(fireRocket(racerNamed(starry, "player").kart, "player", racerNamed(starry, "player").progress, starry.racers));
    run(starry, 1);
    expect(racerNamed(starry, "cpu-0").kart.spin).toBe(0);
    expect(starry.rockets).toHaveLength(0);
  });

  it("fizzles out when its time runs out or it flies off the track", () => {
    const race = startRacing(4);
    place(race, "player", 100);
    race.rockets.push({ x: race.racers[0].kart.x, y: race.racers[0].kart.y + 3000, heading: 0, owner: "cpu-0", targetId: null, life: 6 });
    race.rockets.push({ x: 0, y: 0, heading: 0, owner: "cpu-0", targetId: null, life: 0.05 });
    run(race, 0.2);
    expect(race.rockets).toHaveLength(0);
  });
});

describe("mines", () => {
  it("is dropped behind the kart and spins out a racer who drives onto it, for longer than oil", () => {
    const race = startRacing(4);
    place(race, "player", 100);
    racerNamed(race, "player").item = "mine";
    updateRace(race, NO_INPUT, true, 1 / 60);
    expect(race.mines).toHaveLength(1);
    const mine = race.mines[0];
    expect(mine.life).toBeGreaterThan(20);
    place(race, "cpu-2", 100);
    racerNamed(race, "cpu-2").kart.x = mine.x;
    racerNamed(race, "cpu-2").kart.y = mine.y;
    updateRace(race, NO_INPUT, false, 1 / 60);
    expect(racerNamed(race, "cpu-2").kart.spin).toBeGreaterThan(1.2);
    expect(race.mines).toHaveLength(0);
    expect(race.notes).not.toContain("Blown up by a mine!");
  });

  it("doesn't blow up its owner straight away, but a shield or star lets a kart survive it", () => {
    const race = startRacing(4);
    const me = racerNamed(race, "player");
    race.mines.push(dropMine(me.kart, "player"));
    race.mines[0].x = me.kart.x;
    race.mines[0].y = me.kart.y;
    updateRace(race, NO_INPUT, false, 1 / 60);
    expect(me.kart.spin).toBe(0);

    const shielded = startRacing(4);
    const guarded = racerNamed(shielded, "player");
    guarded.kart.shield = 5;
    shielded.mines.push({ x: guarded.kart.x, y: guarded.kart.y, life: 20, owner: "cpu-0", armIn: 0 });
    const seen = run(shielded, 0.05);
    expect(guarded.kart.spin).toBe(0);
    expect(shielded.mines).toHaveLength(0);
    expect(ofKind(seen, "shield-block")).toHaveLength(1);

    const starry = startRacing(4);
    const invincible = racerNamed(starry, "player");
    invincible.kart.star = 5;
    starry.mines.push({ x: invincible.kart.x, y: invincible.kart.y, life: 20, owner: "cpu-0", armIn: 0 });
    run(starry, 0.05);
    expect(invincible.kart.spin).toBe(0);
    expect(starry.mines).toHaveLength(1);
  });

  it("goes away after about 25 seconds", () => {
    const race = startRacing(4);
    race.mines.push({ x: 9000, y: 9000, life: 25, owner: "cpu-0", armIn: 0 });
    run(race, 24);
    expect(race.mines).toHaveLength(1);
    run(race, 1.5);
    expect(race.mines).toHaveLength(0);
  });
});

describe("stars", () => {
  it("makes the one who used it immune to oil, and spins out a kart it bumps into", () => {
    const race = startRacing(4);
    place(race, "player", 100);
    racerNamed(race, "player").item = "star";
    updateRace(race, NO_INPUT, true, 1 / 60);
    expect(racerNamed(race, "player").kart.star).toBeGreaterThan(5);
    race.oils.push({ x: racerNamed(race, "player").kart.x, y: racerNamed(race, "player").kart.y, life: 10, owner: "cpu-0", armIn: 0 });
    place(race, "cpu-0", 100, 20);
    const seen = run(race, 0.1);
    expect(racerNamed(race, "player").kart.spin).toBe(0);
    expect(racerNamed(race, "cpu-0").kart.spin).toBeGreaterThan(0);
    expect(ofKind(seen, "spin-out").map((event) => event.racerId)).toEqual(["cpu-0"]);
  });
});

describe("the barrier", () => {
  it("bounces a kart that hits it back toward the road, slower than it came", () => {
    const race = startRacing(4);
    const limit = track.width / 2 + track.grass;
    place(race, "cpu-0", 100, limit - 2);
    const kart = racerNamed(race, "cpu-0").kart;
    const sample = track.samples[100];
    kart.vx = sample.nx * 150;
    kart.vy = sample.ny * 150;
    updateRace(race, NO_INPUT, false, 1 / 60);
    const outward = kart.vx * sample.nx + kart.vy * sample.ny;
    expect(outward).toBeLessThan(0);
    expect(outward).toBeGreaterThan(-100);
  });

  it("lets a computer racer facing the barrier get itself free and carry on", () => {
    const race = startRacing(4);
    const limit = track.width / 2 + track.grass;
    place(race, "cpu-0", 100, limit - 1);
    const racer = racerNamed(race, "cpu-0");
    racer.kart.heading += Math.PI / 2;
    const before = racer.progress;
    run(race, 7);
    expect(racer.progress).toBeGreaterThan(before + 300);
    expect(Math.abs(racer.here.offset)).toBeLessThanOrEqual(limit + 1);
  });
});

describe("difficulty", () => {
  it("is normal unless asked, and is kept on the race", () => {
    expect(createRace(track, "otter", seeded(1)).difficulty).toBe("normal");
    expect(createRace(track, "otter", seeded(1), 3, { difficulty: "hard" }).difficulty).toBe("hard");
  });

  it("gives harder computer racers more speed, fewer mistakes, and a stronger grip on the corners", () => {
    const drivers = (difficulty: Difficulty) => createRace(track, "otter", seeded(1), 3, { difficulty }).racers.slice(1).map((racer) => racer.driver);
    for (let i = 0; i < 3; i++) {
      expect(drivers("easy")[i].skill).toBeLessThan(drivers("normal")[i].skill);
      expect(drivers("normal")[i].skill).toBeLessThan(drivers("hard")[i].skill);
      expect(drivers("easy")[i].mistakeRate).toBeGreaterThan(drivers("hard")[i].mistakeRate);
    }
    expect(drivers("easy").map((driver) => driver.skill).every((skill) => skill >= 0.82 && skill <= 0.89)).toBe(true);
    expect(drivers("normal").map((driver) => driver.skill).every((skill) => skill >= 0.9 && skill <= 0.96)).toBe(true);
    expect(drivers("hard").map((driver) => driver.skill).every((skill) => skill >= 0.97 && skill <= 1.04)).toBe(true);
  });

  it("makes the computer drivers different from each other", () => {
    const drivers = createRace(track, "otter", seeded(1)).racers.slice(1).map((racer) => racer.driver);
    expect(new Set(drivers.map((driver) => driver.lane)).size).toBe(3);
    expect(new Set(drivers.map((driver) => driver.aggression)).size).toBe(3);
  });

  for (const difficulty of ["easy", "normal", "hard"] as const) {
    it(`finishes a whole ${difficulty} race with everyone staying inside the barrier`, () => {
      const race = createRace(track, "otter", seeded(11), 3, { difficulty });
      const me = race.racers[0];
      me.driver.skill = 0.9;
      let worst = 0;
      for (let i = 0; i < 300 * 30 && race.phase !== "finished"; i++) {
        updateRace(race, driveAI(me.kart, race.track, me.here, me.driver, 1 / 30, 0), me.item !== null, 1 / 30);
        for (const racer of race.racers) worst = Math.max(worst, Math.abs(racer.here.offset));
      }
      expect(race.phase).toBe("finished");
      expect(race.racers.filter((racer) => racer.finishedAt !== null).length).toBeGreaterThanOrEqual(3);
      expect(worst).toBeLessThanOrEqual(track.width / 2 + track.grass + 1);
    });
  }

  it("makes hard computer racers finish sooner than easy ones, on average", () => {
    const meanFinish = (difficulty: Difficulty): number => {
      let total = 0;
      let count = 0;
      for (const seed of [1, 2, 3, 4, 5]) {
        const race = createRace(track, "otter", seeded(seed), 3, { difficulty });
        autopilot(race, 300);
        for (const racer of race.racers.slice(1)) {
          total += racer.finishedAt ?? race.clock + 30;
          count += 1;
        }
      }
      return total / count;
    };
    expect(meanFinish("hard")).toBeLessThan(meanFinish("easy") - 3);
  });

  it("runs the same way every time for the same random seed", () => {
    const final = () => {
      const race = createRace(track, "otter", seeded(21), 3, { difficulty: "hard" });
      autopilot(race, 30);
      return race.racers.map((racer) => [racer.kart.x, racer.kart.y, racer.progress, racer.item]);
    };
    expect(final()).toEqual(final());
  });

  it("has hard racers use their items sensibly: a rocket only with a target close, oil only with a chaser", () => {
    const race = startRacing(5, "hard");
    place(race, "cpu-0", 100);
    place(race, "player", 40);
    place(race, "cpu-1", 30);
    place(race, "cpu-2", 20);
    racerNamed(race, "cpu-0").item = "rocket";
    racerNamed(race, "cpu-0").itemDelay = 0;
    run(race, 0.2);
    // Everyone else is behind it, so there is nothing to shoot at.
    expect(racerNamed(race, "cpu-0").item).toBe("rocket");

    place(race, "cpu-1", 120);
    run(race, 0.1);
    expect(racerNamed(race, "cpu-0").item).toBeNull();
    expect(race.rockets.some((rocket) => rocket.owner === "cpu-0")).toBe(true);
  });

  it("has easy racers use whatever they hold once their timer runs out, whether or not it can hit anyone", () => {
    const race = startRacing(5, "easy");
    place(race, "cpu-0", 100);
    racerNamed(race, "cpu-0").item = "rocket";
    racerNamed(race, "cpu-0").itemDelay = 0;
    place(race, "player", 150);
    place(race, "cpu-1", 140);
    place(race, "cpu-2", 130);
    run(race, 0.05);
    expect(racerNamed(race, "cpu-0").item).toBeNull();
  });
});
