import { describe, expect, it } from "vitest";
import { bestLapToast, createHudState, displaySpeed, driftFill, driftTier, leaderboardRows, newWrongWayState, nextWrongWay, PURPLE_DRIFT, updateHud } from "./kartHud";
import { LONG_DRIFT, MAX_SPEED, SHORT_DRIFT } from "./kartPhysics";
import { createRace } from "./race";
import { createTrack } from "./track";

const track = createTrack();

describe("the speedometer", () => {
  it("reads 0 standing still, about 100 at top speed, and more when boosting", () => {
    expect(displaySpeed(0)).toBe(0);
    expect(displaySpeed(MAX_SPEED)).toBe(100);
    expect(displaySpeed(MAX_SPEED * 1.4)).toBe(140);
  });

  it("shows whole numbers, and never goes below zero", () => {
    expect(Number.isInteger(displaySpeed(123.456))).toBe(true);
    expect(displaySpeed(-50)).toBe(0);
  });
});

describe("the drift bar", () => {
  it("has no tier until the short boost is charged, then blue, orange, and purple", () => {
    expect(driftTier(0)).toBe(0);
    expect(driftTier(SHORT_DRIFT - 0.01)).toBe(0);
    expect(driftTier(SHORT_DRIFT)).toBe(1);
    expect(driftTier(LONG_DRIFT - 0.01)).toBe(1);
    expect(driftTier(LONG_DRIFT)).toBe(2);
    expect(driftTier(PURPLE_DRIFT)).toBe(3);
    expect(driftTier(99)).toBe(3);
  });

  it("fills from empty to full and stays between", () => {
    expect(driftFill(-1)).toBe(0);
    expect(driftFill(PURPLE_DRIFT / 2)).toBeCloseTo(0.5);
    expect(driftFill(PURPLE_DRIFT)).toBe(1);
    expect(driftFill(PURPLE_DRIFT * 3)).toBe(1);
  });
});

/** Runs the detector over a list of progress values, one every `seconds`, and gives back whether the warning was on after each. */
function run(progress: number[], seconds = 1 / 60): boolean[] {
  let state = newWrongWayState();
  return progress.map((value) => {
    state = nextWrongWay(state, value, seconds);
    return state.active;
  });
}

/** Progress for driving at a steady speed (units per second) for some frames. */
const drive = (start: number, speed: number, frames: number, seconds = 1 / 60) => Array.from({ length: frames }, (_, i) => start + speed * seconds * (i + 1));

describe("wrong way detection", () => {
  it("stays off while driving forward or standing still", () => {
    expect(run(drive(0, 250, 120)).some(Boolean)).toBe(false);
    expect(run(drive(0, 0, 120)).some(Boolean)).toBe(false);
  });

  it("turns on after driving backward for a moment", () => {
    const states = run(drive(1000, -150, 90));
    expect(states[2]).toBe(false);
    expect(states[states.length - 1]).toBe(true);
  });

  it("ignores a short bump backward", () => {
    const states = run([...drive(0, 250, 30), ...drive(125, -200, 4), ...drive(120, 250, 30)]);
    expect(states.some(Boolean)).toBe(false);
  });

  it("stays on while crawling slowly until you are clearly going forward again (hysteresis)", () => {
    const back = drive(1000, -150, 90);
    const last = back[back.length - 1];
    // Creeping forward at 5 units per second is below the turn-off speed: still wrong way.
    const creeping = run([...back, ...drive(last, 5, 120)]);
    expect(creeping[creeping.length - 1]).toBe(true);
    // Driving forward properly turns it off.
    const forward = run([...back, ...drive(last, 200, 120)]);
    expect(forward[forward.length - 1]).toBe(false);
  });

  it("does nothing on the first frame or a zero-length frame", () => {
    const first = nextWrongWay(newWrongWayState(), 500, 1 / 60);
    expect(first.active).toBe(false);
    expect(first.lastProgress).toBe(500);
    const zero = nextWrongWay(first, 0, 0);
    expect(zero.active).toBe(false);
    expect(zero.rate).toBe(first.rate);
  });
});

describe("the live standings", () => {
  it("lists everyone in race order with you called You", () => {
    const race = createRace(track, "otter");
    race.racers[1].progress = 500;
    const rows = leaderboardRows(race);
    expect(rows).toHaveLength(race.racers.length);
    expect(rows.map((row) => row.place)).toEqual([1, 2, 3, 4]);
    expect(rows[0].label).toBe(race.racers[1].name);
    expect(rows.filter((row) => row.isPlayer)).toHaveLength(1);
    expect(rows.find((row) => row.isPlayer)!.label).toBe("You");
    expect(rows.every((row) => /^#[0-9a-f]{6}$/i.test(row.color))).toBe(true);
  });
});

describe("banners and toasts", () => {
  const me = (race: ReturnType<typeof createRace>) => race.racers.find((racer) => racer.isPlayer)!;

  it("shows FINAL LAP once, when you start the last lap, and it fades", () => {
    const race = createRace(track, "otter");
    race.phase = "racing";
    const hud = createHudState(0);
    updateHud(hud, race, 0.1);
    expect(hud.finalLapLeft).toBe(0);
    me(race).lapsDone = race.laps - 1;
    updateHud(hud, race, 0.1);
    expect(hud.finalLapLeft).toBeGreaterThan(2);
    updateHud(hud, race, 5);
    expect(hud.finalLapLeft).toBe(0);
    updateHud(hud, race, 0.1);
    expect(hud.finalLapLeft).toBe(0);
  });

  it("toasts a new best lap, then only a faster one, and never when slower", () => {
    const race = createRace(track, "otter");
    race.phase = "racing";
    const hud = createHudState(70000);
    me(race).lapTimes = [65.4];
    updateHud(hud, race, 0.1);
    expect(hud.toast?.text).toBe(bestLapToast(65.4));
    expect(hud.bestLapMs).toBe(65400);

    updateHud(hud, race, 4);
    expect(hud.toast).toBeNull();
    me(race).lapTimes = [65.4, 66];
    updateHud(hud, race, 0.1);
    expect(hud.toast).toBeNull();
    expect(hud.bestLapMs).toBe(65400);

    me(race).lapTimes = [65.4, 66, 60.2];
    updateHud(hud, race, 0.1);
    expect(hud.toast?.text).toContain("1:00.2");
    expect(hud.bestLapMs).toBe(60200);
  });

  it("raises the wrong-way warning from the player's progress and clears it once the race stops", () => {
    const race = createRace(track, "otter");
    race.phase = "racing";
    const hud = createHudState(0);
    for (let frame = 0; frame < 90; frame++) {
      me(race).progress -= 150 / 60;
      updateHud(hud, race, 1 / 60);
    }
    expect(hud.wrongWay.active).toBe(true);
    race.phase = "finished";
    updateHud(hud, race, 1 / 60);
    expect(hud.wrongWay.active).toBe(false);
  });
});
