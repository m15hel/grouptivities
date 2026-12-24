import { describe, expect, it } from "vitest";
import { MAX_SPEED } from "./kartPhysics";
import { engineTone, GEAR_LIMITS } from "./kartSynthEngine";
import { cuesForEvent, HEARING_RANGE, placeSound, RIVAL_VOLUME, type EventContext } from "./kartSynthEvents";
import { chordNotes, hashString, midiToFrequency, resolveMusicStyle, scaleNote, seededRandom } from "./kartSynthTheory";
import { engineStateFor } from "./kartSynthMix";
import { newKart } from "./kartPhysics";

describe("music theory", () => {
  it("turns MIDI notes into frequencies", () => {
    expect(midiToFrequency(69)).toBeCloseTo(440);
    expect(midiToFrequency(81)).toBeCloseTo(880);
    expect(midiToFrequency(60)).toBeCloseTo(261.63, 1);
  });

  it("finds scale notes, including past an octave and below the root", () => {
    expect(scaleNote(60, "major", 0)).toBe(60);
    expect(scaleNote(60, "major", 2)).toBe(64);
    expect(scaleNote(60, "major", 7)).toBe(72);
    expect(scaleNote(60, "major", -1)).toBe(59);
  });

  it("builds triads and sevenths from stacked thirds", () => {
    expect(chordNotes(60, "major", 0)).toEqual([60, 64, 67]);
    expect(chordNotes(60, "minor", 0, 4)).toEqual([60, 63, 67, 70]);
  });

  it("gives the same random numbers for the same seed", () => {
    const a = seededRandom(7);
    const b = seededRandom(7);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(seededRandom(8)()).not.toBe(seededRandom(7)());
  });

  it("picks a style from a word in the track id, or else from a hash", () => {
    expect(resolveMusicStyle("sunset-dunes")).toBe("desert");
    expect(resolveMusicStyle("frost-peak")).toBe("snow");
    expect(resolveMusicStyle("neon-harbor")).toBe("night");
    expect(resolveMusicStyle("meadow-circuit")).toBe("meadow");
    for (const scenery of ["meadow", "desert", "snow", "night"]) expect(resolveMusicStyle(scenery)).toBe(scenery);
    expect(resolveMusicStyle("zzz")).toBe(resolveMusicStyle("zzz"));
    expect(hashString("a")).not.toBe(hashString("b"));
  });
});

describe("engine pitch", () => {
  it("is sensible at a standstill and at boost speed", () => {
    const idle = engineTone(0);
    expect(idle.gear).toBe(0);
    expect(idle.frequency).toBeGreaterThan(20);
    expect(idle.frequency).toBeLessThan(80);
    const boosted = engineTone(MAX_SPEED * 1.5);
    expect(boosted.gear).toBe(GEAR_LIMITS.length - 1);
    expect(boosted.frequency).toBeGreaterThan(idle.frequency);
    expect(boosted.frequency).toBeLessThan(200);
    expect(engineTone(-50).frequency).toBe(idle.frequency);
  });

  it("rises within a gear and drops when shifting up", () => {
    for (let gear = 0; gear < GEAR_LIMITS.length; gear++) {
      const start = gear === 0 ? 0 : GEAR_LIMITS[gear - 1];
      let last = -Infinity;
      for (let i = 0; i < 10; i++) {
        const speed = (start + ((GEAR_LIMITS[gear] - start) * (i + 0.5)) / 10) * MAX_SPEED;
        const tone = engineTone(speed);
        expect(tone.gear).toBe(gear);
        expect(tone.frequency).toBeGreaterThan(last);
        last = tone.frequency;
      }
    }
    for (const limit of GEAR_LIMITS.slice(0, -1)) {
      const before = engineTone(limit * MAX_SPEED - 0.5).frequency;
      const after = engineTone(limit * MAX_SPEED + 0.5).frequency;
      expect(after).toBeLessThan(before);
    }
  });

  it("gets brighter as the kart speeds up", () => {
    expect(engineTone(MAX_SPEED).cutoff).toBeGreaterThan(engineTone(20).cutoff);
  });
});

describe("what the kart's state does to its sound", () => {
  const input = (patch: Partial<ReturnType<typeof newKart>>, offset = 0) => {
    const kart = { ...newKart(0, 0, 0), ...patch };
    return engineStateFor({ kart, offset, acceleration: 0, volume: 1, pan: 0 });
  };

  it("rumbles only on the grass", () => {
    expect(input({ vx: 200 }, 10).rumble).toBe(0);
    expect(input({ vx: 200 }, 90).rumble).toBeGreaterThan(0);
  });

  it("whines while boosting or under a star, and not otherwise", () => {
    expect(input({ vx: 200 }).whine).toBe(0);
    expect(input({ vx: 200, boost: 1 }).whine).toBeGreaterThan(0);
    expect(input({ vx: 200, star: 3 } as object).whine).toBeGreaterThan(0);
  });

  it("screeches higher the more the drift has charged", () => {
    expect(input({ vx: 200 }).screech).toBe(0);
    const early = input({ driftSide: 1, driftCharge: 0.1 });
    const late = input({ driftSide: 1, driftCharge: 1.4 });
    expect(early.screech).toBeGreaterThan(0);
    expect(late.screechFreq).toBeGreaterThan(early.screechFreq);
  });
});

describe("sounds for race events", () => {
  const context: EventContext = { playerId: "me", playerOnFinalLap: false, racerCount: 4 };

  it("plays countdown beeps and the go sound at full volume", () => {
    expect(cuesForEvent({ kind: "countdown", count: 3 }, context)).toEqual([{ sound: "countdown-beep", volume: 1, positional: false }]);
    expect(cuesForEvent({ kind: "go" }, context)[0].sound).toBe("go-beep");
  });

  it("makes the player's item sounds loud and a rival's quiet and positioned", () => {
    const mine = cuesForEvent({ kind: "item-use", racerId: "me", item: "rocket" }, context)[0];
    const theirs = cuesForEvent({ kind: "item-use", racerId: "ai1", item: "rocket" }, context)[0];
    expect(mine).toMatchObject({ sound: "item-rocket", volume: 1, positional: false });
    expect(theirs).toMatchObject({ sound: "item-rocket", volume: RIVAL_VOLUME, positional: true, racerId: "ai1" });
  });

  it("has a sound for every item and ignores unknown ones", () => {
    for (const item of ["boost", "oil", "shield", "rocket", "mine", "star"]) {
      expect(cuesForEvent({ kind: "item-use", racerId: "me", item }, context)).toHaveLength(1);
    }
    expect(cuesForEvent({ kind: "item-use", racerId: "me", item: "banana" }, context)).toEqual([]);
  });

  it("makes a stronger boost sound for a strong boost", () => {
    expect(cuesForEvent({ kind: "boost", racerId: "me", strong: true }, context)[0].sound).toBe("boost-strong");
    expect(cuesForEvent({ kind: "boost", racerId: "me", strong: false }, context)[0].sound).toBe("boost");
  });

  it("plays the lap ding only for the player, with a fanfare on the final lap", () => {
    expect(cuesForEvent({ kind: "lap", racerId: "ai1", lap: 2 }, context)).toEqual([]);
    expect(cuesForEvent({ kind: "lap", racerId: "me", lap: 2 }, context)[0].sound).toBe("lap");
    expect(cuesForEvent({ kind: "lap", racerId: "me", lap: 3 }, { ...context, playerOnFinalLap: true })[0].sound).toBe("final-lap");
  });

  it("plays a happy jingle for a top-half finish and a gentle one otherwise, only for the player", () => {
    expect(cuesForEvent({ kind: "finish", racerId: "me", place: 2 }, context)[0].sound).toBe("finish-good");
    expect(cuesForEvent({ kind: "finish", racerId: "me", place: 4 }, context)[0].sound).toBe("finish-ok");
    expect(cuesForEvent({ kind: "finish", racerId: "ai1", place: 1 }, context)).toEqual([]);
  });

  it("makes a bump loud only when the player is in it", () => {
    expect(cuesForEvent({ kind: "bump", racerId: "ai1", otherId: "me" }, context)[0].volume).toBe(1);
    expect(cuesForEvent({ kind: "bump", racerId: "ai1", otherId: "ai2" }, context)[0].volume).toBe(RIVAL_VOLUME);
  });
});

describe("placing a sound around the listener", () => {
  it("pans left or right and fades with distance", () => {
    // Facing +x, "right" is toward +y.
    expect(placeSound(0, 0, 0, 200, 200).pan).toBeGreaterThan(0);
    expect(placeSound(0, 0, 0, 200, -200).pan).toBeLessThan(0);
    expect(placeSound(0, 0, 0, 300, 0).pan).toBeCloseTo(0);
    expect(placeSound(0, 0, 0, 100, 0).gain).toBeGreaterThan(placeSound(0, 0, 0, 600, 0).gain);
    expect(placeSound(0, 0, 0, HEARING_RANGE + 1, 0).gain).toBe(0);
    expect(placeSound(0, 0, 0, 0, 0).pan).toBe(0);
  });
});
