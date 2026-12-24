import { describe, expect, it } from "vitest";
import { ROOM_TEXT } from "./darkText";
import {
  costOf,
  createInitialState,
  idleLine,
  pressButton,
  ratePerSecond,
  tick,
  visibleButtons,
  visibleResources,
} from "./darkEngine";
import { BUILD_COSTS, BUTTON_COOLDOWN_MS, INCOME_SOURCES } from "./darkRules";
import type { ButtonId, RoomState } from "./darkTypes";

const T0 = 1_000_000;
const FAR_FUTURE = T0 + 1_000_000_000;

/** A game with the fire lit and out of the way of the fade, plus whatever the test changes. */
function litRoom(changes: Partial<RoomState> = {}): RoomState {
  return {
    ...createInitialState(T0),
    fire: 2,
    fireFadeAt: FAR_FUTURE,
    incomeNext: {},
    ...changes,
    flags: ["fireLit", ...Object.keys(changes.friends ?? {}).map((friend) => `queued:${friend}`)],
  };
}

function hasLine(state: RoomState, text: string): boolean {
  return state.log.some((line) => line.text === text);
}

describe("income", () => {
  it("pays each source on its own delay", () => {
    const state = litRoom({
      friends: { puppy: T0 },
      incomeNext: { puppyFetch: T0 + 4000, puppySniff: T0 + 12000 },
    });
    const after = tick(state, T0 + 24000);
    expect(after.resources.sticks).toBe(6);
    expect(after.resources.snacks).toBe(2);
    expect(after.sticksEarned).toBe(6);
  });

  it("skips a consumer that would go below zero, and pays it once it can", () => {
    const state = litRoom({ friends: { otter: T0 }, incomeNext: { otterTrade: T0 + 15000 } });
    const broke = tick(state, T0 + 15000);
    expect(broke.resources.snacks).toBe(0);
    expect(broke.resources.shinies).toBe(0);
    const stocked = tick({ ...state, resources: { ...state.resources, shinies: 3 } }, T0 + 15000);
    expect(stocked.resources.snacks).toBe(2);
    expect(stocked.resources.shinies).toBe(2);
  });

  it("holds sticks at the cap", () => {
    const state = litRoom({
      friends: { otter: T0 },
      incomeNext: { otterFloat: T0 + 6000 },
      resources: { sticks: 99, warmth: 0, snacks: 0, shinies: 0, hugs: 0, planks: 0 },
    });
    expect(tick(state, T0 + 60000).resources.sticks).toBe(100);
  });

  it("pays friends nothing while the fire is out of range", () => {
    const state = litRoom({ fire: 0, fireFadeAt: 0, friends: { puppy: T0 }, incomeNext: { puppyFetch: T0 + 4000 } });
    expect(tick(state, T0 + 20000).resources.sticks).toBe(0);
  });

  it("raises warmth while the fire is small or bigger, and lowers it once the fire is out", () => {
    const warm = litRoom({ incomeNext: { warmthRise: T0 + 3000, warmthFall: T0 + 6000 } });
    expect(tick(warm, T0 + 30000).resources.warmth).toBe(10);
    const cold = litRoom({
      fire: 0,
      fireFadeAt: 0,
      incomeNext: { warmthRise: T0 + 3000, warmthFall: T0 + 6000 },
      resources: { sticks: 0, warmth: 10, snacks: 0, shinies: 0, hugs: 0, planks: 0 },
    });
    expect(tick(cold, T0 + 30000).resources.warmth).toBe(5);
  });

  it("reports each friend's rate per second", () => {
    const state = litRoom({ friends: { puppy: T0, otter: T0 } });
    expect(ratePerSecond(state, "sticks")).toBeCloseTo(1 / 4 + 2 / 6);
    expect(ratePerSecond(state, "hugs")).toBe(0);
    expect(ratePerSecond(litRoom({ fire: 0 }), "sticks")).toBe(0);
  });
});

describe("time away", () => {
  const state = litRoom({ friends: { puppy: T0 }, incomeNext: { puppyFetch: T0 + 4000 } });

  it("counts at most five minutes and writes the away line once", () => {
    const after = tick(state, T0 + 3_600_000);
    expect(after.resources.sticks).toBe(75);
    expect(after.log.filter((line) => line.text === ROOM_TEXT.away)).toHaveLength(1);
    expect(after.lastSeen).toBe(T0 + 3_600_000);
  });

  it("writes no away line for a short gap", () => {
    expect(hasLine(tick(state, T0 + 60000), ROOM_TEXT.away)).toBe(false);
  });

  it("keeps the schedule going after a long absence", () => {
    const after = tick(tick(state, T0 + 3_600_000), T0 + 3_600_000 + 8000);
    expect(after.resources.sticks).toBe(77);
  });
});

describe("the fire", () => {
  it("drops a level every 90 seconds, and says so when it goes out", () => {
    const state = litRoom({ fire: 2, fireFadeAt: T0 + 90000 });
    const lower = tick(state, T0 + 90000);
    expect(lower.fire).toBe(1);
    expect(hasLine(lower, ROOM_TEXT.fireFell)).toBe(true);
    const out = tick(state, T0 + 180000);
    expect(out.fire).toBe(0);
    expect(out.fireFadeAt).toBe(0);
    expect(hasLine(out, ROOM_TEXT.fireOut)).toBe(true);
  });

  it("falls more slowly once Otter has joined", () => {
    const state = litRoom({ fire: 3, fireFadeAt: T0 + 90000, friends: { otter: T0 } });
    const first = tick(state, T0 + 90000);
    expect(first.fire).toBe(2);
    expect(first.fireFadeAt).toBe(T0 + 240000);
  });

  it("is relit by feeding, which restarts the fade", () => {
    const out = litRoom({
      fire: 0,
      fireFadeAt: 0,
      resources: { sticks: 5, warmth: 0, snacks: 0, shinies: 0, hugs: 0, planks: 0 },
      seenButtons: ["gather", "light", "feed"],
    });
    const { state, ok } = pressButton(out, "feed", T0, () => 0);
    expect(ok).toBe(true);
    expect(state.fire).toBe(1);
    expect(state.fireFadeAt).toBe(T0 + 90000);
    expect(hasLine(state, ROOM_TEXT.fireLit)).toBe(true);
  });
});

describe("buttons", () => {
  it("gathers 3 sticks the first time and 2 after that, with a cooldown", () => {
    const first = pressButton(createInitialState(T0), "gather", T0, () => 0);
    expect(first.ok).toBe(true);
    expect(first.state.resources.sticks).toBe(3);
    expect(first.state.cooldownEnds.gather).toBe(T0 + 3000);
    expect(pressButton(first.state, "gather", T0 + 1000).ok).toBe(false);
    const second = pressButton(first.state, "gather", T0 + 3000, () => 0);
    expect(second.state.resources.sticks).toBe(5);
    expect(second.state.sticksEarned).toBe(5);
  });

  it("logs a gentle line and starts no cooldown when it can't be paid for", () => {
    const state = { ...createInitialState(T0), seenButtons: ["gather" as const, "light" as const] };
    const { state: after, ok } = pressButton(state, "light", T0);
    expect(ok).toBe(false);
    expect(after.cooldownEnds.light).toBeUndefined();
    expect(after.resources.sticks).toBe(0);
    expect(after.fire).toBe(0);
    expect(after.log.at(-1)?.text).toBe(ROOM_TEXT.notEnough.light);
  });

  it("logs one of the button's lines when it works", () => {
    const { state } = pressButton(createInitialState(T0), "gather", T0, () => 0);
    expect(state.log.at(-1)?.text).toBe(ROOM_TEXT.pressed.gather[0]);
  });

  it("ignores a button that hasn't appeared", () => {
    const state = createInitialState(T0);
    const { state: after, ok } = pressButton(state, "hug", T0);
    expect(ok).toBe(false);
    expect(after).toBe(state);
  });

  it("lights the fire for 5 sticks", () => {
    const state = {
      ...createInitialState(T0),
      resources: { sticks: 6, warmth: 0, snacks: 0, shinies: 0, hugs: 0, planks: 0 },
      seenButtons: ["gather" as const, "light" as const],
    };
    const { state: after } = pressButton(state, "light", T0);
    expect(after.fire).toBe(2);
    expect(after.resources.sticks).toBe(1);
    expect(after.cooldownEnds.light).toBe(T0 + 5000);
  });

  it("reveals rows and buttons once and replaces light with feed", () => {
    let state = createInitialState(T0);
    expect(visibleButtons(state)).toEqual(["gather"]);
    expect(visibleResources(state)).toEqual([]);
    state = pressButton(state, "gather", T0).state;
    state = pressButton(state, "gather", T0 + 3000).state;
    expect(visibleResources(state)).toEqual(["sticks"]);
    expect(visibleButtons(state)).toEqual(["gather", "light"]);
    state = pressButton(state, "light", T0 + 8000).state;
    expect(visibleButtons(state)).toEqual(["gather", "feed"]);
    expect(visibleResources(state)).toEqual(["sticks", "warmth"]);
    const spent = { ...state, resources: { ...state.resources, sticks: 0 } };
    expect(visibleResources(spent)).toContain("sticks");
  });
});

describe("unlocks", () => {
  it("brings Glowy 8 seconds after the fire first reaches level 2", () => {
    const state = {
      ...createInitialState(T0),
      resources: { sticks: 5, warmth: 0, snacks: 0, shinies: 0, hugs: 0, planks: 0 },
      seenButtons: ["gather" as const, "light" as const],
    };
    const lit = pressButton(state, "light", T0).state;
    expect(tick(lit, T0 + 7999).friends.glowy).toBeUndefined();
    const arrived = tick(lit, T0 + 8000);
    expect(arrived.friends.glowy).toBe(T0 + 8000);
    expect(hasLine(arrived, ROOM_TEXT.arrive.glowy)).toBe(true);
    expect(hasLine(arrived, ROOM_TEXT.followUp.glowy)).toBe(false);
    expect(hasLine(tick(lit, T0 + 11000), ROOM_TEXT.followUp.glowy)).toBe(true);
    expect(visibleButtons(arrived)).toContain("hug");
    expect(visibleResources(arrived)).toContain("hugs");
  });

  it("does not bring a friend twice", () => {
    const state = litRoom({ incomeNext: { warmthRise: T0 + 3000 } });
    const after = tick(state, T0 + 120000);
    expect(after.log.filter((line) => line.text === ROOM_TEXT.arrive.glowy)).toHaveLength(1);
  });

  it("brings Puppy 10 seconds after Glowy is here and warmth is 25", () => {
    const state = litRoom({
      friends: { glowy: T0 },
      resources: { sticks: 0, warmth: 24, snacks: 0, shinies: 0, hugs: 0, planks: 0 },
      incomeNext: { warmthRise: T0 + 3000 },
    });
    expect(tick(state, T0 + 12999).friends.puppy).toBeUndefined();
    const arrived = tick(state, T0 + 13000);
    expect(arrived.friends.puppy).toBe(T0 + 13000);
    expect(visibleButtons(arrived)).toContain("snack");
    expect(visibleResources(arrived)).toContain("snacks");
  });

  it("does not bring Puppy while warmth is below 25", () => {
    const state = litRoom({ friends: { glowy: T0 }, incomeNext: { warmthRise: T0 + 3000 } });
    expect(tick(state, T0 + 60000).friends.puppy).toBeUndefined();
  });

  it("brings Seal 12 seconds after Puppy is here and 60 sticks have been earned", () => {
    const state = litRoom({
      friends: { glowy: T0, puppy: T0 },
      sticksEarned: 60,
      incomeNext: { warmthRise: T0 + 3000 },
    });
    expect(tick(state, T0 + 14999).friends.seal).toBeUndefined();
    const arrived = tick(state, T0 + 15000);
    expect(arrived.friends.seal).toBe(T0 + 15000);
    expect(visibleButtons(arrived)).toContain("sparkle");
    expect(visibleResources(arrived)).toContain("shinies");
  });

  it("brings Otter 15 seconds after Seal is here with 15 hugs and warmth 50", () => {
    const state = litRoom({
      friends: { glowy: T0, puppy: T0, seal: T0 },
      resources: { sticks: 0, warmth: 50, snacks: 0, shinies: 0, hugs: 15, planks: 0 },
      incomeNext: { warmthRise: T0 + 3000 },
    });
    expect(tick(state, T0 + 17999).friends.otter).toBeUndefined();
    expect(tick(state, T0 + 18000).friends.otter).toBe(T0 + 18000);
  });

  it("holds Otter back while hugs are short", () => {
    const state = litRoom({
      friends: { glowy: T0, puppy: T0, seal: T0 },
      resources: { sticks: 0, warmth: 50, snacks: 0, shinies: 0, hugs: 14, planks: 0 },
      incomeNext: { warmthRise: T0 + 3000 },
    });
    expect(tick(state, T0 + 60000).friends.otter).toBeUndefined();
  });
});

describe("the ending", () => {
  const everyone = { glowy: T0, puppy: T0, seal: T0, otter: T0 };

  it("arrives on the fifth group hug with all four friends", () => {
    let state = litRoom({
      friends: everyone,
      groupHugs: 4,
      built: 5,
      lanterns: 5,
      resources: { sticks: 0, warmth: 50, snacks: 0, shinies: 0, hugs: 5, planks: 0 },
      seenButtons: ["gather", "hug"],
    });
    state = pressButton(state, "hug", T0, () => 0).state;
    expect(state.groupHugs).toBe(5);
    expect(state.resources.hugs).toBe(0);
    expect(state.ended).toBe(true);
    expect(hasLine(state, ROOM_TEXT.ending)).toBe(true);
  });

  it("waits for the last friend and writes the ending once", () => {
    let state = litRoom({
      friends: { glowy: T0, puppy: T0, seal: T0 },
      groupHugs: 4,
      built: 5,
      lanterns: 5,
      resources: { sticks: 0, warmth: 50, snacks: 0, shinies: 0, hugs: 5, planks: 0 },
      seenButtons: ["gather", "hug"],
    });
    state = pressButton(state, "hug", T0).state;
    expect(state.ended).toBe(false);
    state = tick({ ...state, pending: [{ id: "arrive:otter", firesAt: T0 + 1000 }] }, T0 + 2000);
    expect(state.ended).toBe(true);
    state = tick(state, T0 + 60000);
    expect(state.log.filter((line) => line.text === ROOM_TEXT.ending)).toHaveLength(1);
  });

  it("needs the cabin and the lanterns as well as the hugs", () => {
    const base = {
      friends: everyone,
      groupHugs: 4,
      resources: { sticks: 0, warmth: 50, snacks: 0, shinies: 0, hugs: 5, planks: 0 },
      seenButtons: ["gather", "hug"] as ButtonId[],
    };
    const noCabin = pressButton(litRoom({ ...base, built: 4, lanterns: 5 }), "hug", T0).state;
    expect(noCabin.ended).toBe(false);
    const noLanterns = pressButton(litRoom({ ...base, built: 5, lanterns: 4 }), "hug", T0).state;
    expect(noLanterns.ended).toBe(false);
    expect(noLanterns.groupHugs).toBe(5);
    const lastLantern = pressButton(
      { ...noLanterns, lanterns: 4, resources: { ...noLanterns.resources, sticks: 5, planks: 2 }, seenButtons: ["lantern"] },
      "lantern",
      T0,
    ).state;
    expect(lastLantern.ended).toBe(true);
    expect(hasLine(lastLantern, ROOM_TEXT.ending)).toBe(true);
  });

  it("does not arrive from hugs spent without enough of them", () => {
    const state = litRoom({
      friends: everyone,
      groupHugs: 4,
      built: 5,
      lanterns: 5,
      resources: { sticks: 0, warmth: 50, snacks: 0, shinies: 0, hugs: 4, planks: 0 },
      seenButtons: ["gather", "hug"],
    });
    const { state: after, ok } = pressButton(state, "hug", T0);
    expect(ok).toBe(false);
    expect(after.ended).toBe(false);
  });
});

describe("log and idle lines", () => {
  it("keeps only the newest 40 lines", () => {
    let state = createInitialState(T0);
    for (let i = 0; i < 60; i += 1) {
      state = pressButton(state, "gather", T0 + i * 3000).state;
    }
    expect(state.log).toHaveLength(40);
    expect(state.log.at(-1)?.id).toBe(61);
  });

  it("picks an idle line from a friend who has joined, or none", () => {
    expect(idleLine(createInitialState(T0), () => 0)).toBeNull();
    const state = litRoom({ friends: { seal: T0 } });
    expect(ROOM_TEXT.idle.seal).toContain(idleLine(state, () => 0.5));
  });
});

describe("purity", () => {
  it("never changes the state it was given", () => {
    const state = litRoom({
      friends: { glowy: T0, puppy: T0 },
      incomeNext: { puppyFetch: T0 + 4000, warmthRise: T0 + 3000 },
      resources: { sticks: 7, warmth: 0, snacks: 0, shinies: 0, hugs: 0, planks: 0 },
      seenButtons: ["gather", "light", "feed"],
    });
    const before = JSON.stringify(state);
    tick(state, T0 + 3_600_000);
    pressButton(state, "feed", T0);
    pressButton(state, "light", T0);
    expect(JSON.stringify(state)).toBe(before);
  });

  it("gives the same result for the same inputs", () => {
    const state = litRoom({ friends: { puppy: T0 }, incomeNext: { puppyFetch: T0 + 4000 } });
    expect(tick(state, T0 + 50000)).toEqual(tick(state, T0 + 50000));
  });
});

const EVERYONE = { glowy: T0, puppy: T0, seal: T0, otter: T0 };

function stock(changes: Partial<RoomState["resources"]>): RoomState["resources"] {
  return { sticks: 0, warmth: 0, snacks: 0, shinies: 0, hugs: 0, planks: 0, ...changes };
}

describe("chapter 5, the cabin", () => {
  const ready = () => litRoom({ friends: EVERYONE, seenButtons: ["gather", "hug"] });

  it("opens 6 seconds after all four friends are here with the fire lit", () => {
    const settled = tick(ready(), T0 + 1000);
    expect(settled.pending.map((event) => event.id)).toContain("open:buildingOpen");
    expect(settled.flags).not.toContain("buildingOpen");
    const early = tick(settled, T0 + 6999);
    expect(early.flags).not.toContain("buildingOpen");
    expect(visibleButtons(early)).not.toContain("saw");
    const open = tick(settled, T0 + 7000);
    expect(open.flags).toContain("buildingOpen");
    expect(hasLine(open, ROOM_TEXT.buildingOpens)).toBe(true);
    expect(visibleButtons(open)).toEqual(expect.arrayContaining(["saw", "build"]));
    expect(visibleResources(open)).toContain("planks");
  });

  it("does not open while a friend is missing or the fire is out", () => {
    const missing = litRoom({ friends: { glowy: T0, puppy: T0, seal: T0 } });
    expect(tick(missing, T0 + 60000).flags).not.toContain("buildingOpen");
    const cold = litRoom({ friends: EVERYONE, fire: 1, fireFadeAt: FAR_FUTURE });
    expect(tick(cold, T0 + 60000).flags).not.toContain("buildingOpen");
  });

  it("saws 2 planks for 4 sticks, with a cooldown", () => {
    const state = litRoom({ resources: stock({ sticks: 9 }), seenButtons: ["gather", "saw"] });
    const { state: after, ok } = pressButton(state, "saw", T0, () => 0);
    expect(ok).toBe(true);
    expect(after.resources.sticks).toBe(5);
    expect(after.resources.planks).toBe(2);
    expect(after.cooldownEnds.saw).toBe(T0 + BUTTON_COOLDOWN_MS.saw);
    expect(after.log.at(-1)?.text).toBe(ROOM_TEXT.pressed.saw[0]);
  });

  it("logs a gentle line and starts no cooldown when sawing is too dear", () => {
    const state = litRoom({ resources: stock({ sticks: 3 }), seenButtons: ["gather", "saw"] });
    const { state: after, ok } = pressButton(state, "saw", T0);
    expect(ok).toBe(false);
    expect(after.cooldownEnds.saw).toBeUndefined();
    expect(after.log.at(-1)?.text).toBe(ROOM_TEXT.notEnough.saw);
  });

  it("holds planks at 100", () => {
    const state = litRoom({ resources: stock({ sticks: 4, planks: 99 }), seenButtons: ["gather", "saw"] });
    expect(pressButton(state, "saw", T0).state.resources.planks).toBe(100);
  });

  it("builds each step for its own cost and writes its own line", () => {
    const wanted = [
      { sticks: 15, planks: 2 },
      { sticks: 20, planks: 4, shinies: 1 },
      { sticks: 25, planks: 6 },
      { sticks: 35, planks: 10, shinies: 1 },
      { sticks: 45, planks: 14, shinies: 2 },
    ];
    expect(BUILD_COSTS).toEqual(wanted);
    wanted.forEach((cost, step) => {
      const state = litRoom({
        built: step,
        resources: stock({ sticks: 50, planks: 20, shinies: 5 }),
        seenButtons: ["gather", "build"],
      });
      expect(costOf(state, "build")).toEqual(cost);
      const { state: after, ok } = pressButton(state, "build", T0, () => 0);
      expect(ok).toBe(true);
      expect(after.built).toBe(step + 1);
      expect(after.resources.sticks).toBe(50 - cost.sticks);
      expect(after.resources.planks).toBe(20 - cost.planks);
      expect(after.resources.shinies).toBe(5 - (cost.shinies ?? 0));
      expect(after.cooldownEnds.build).toBe(T0 + BUTTON_COOLDOWN_MS.build);
      expect(after.log.at(-1)?.text).toBe(ROOM_TEXT.buildDone[step]);
    });
  });

  it("leaves no cooldown and takes nothing when a build can't be paid for", () => {
    const state = litRoom({
      built: 1,
      resources: stock({ sticks: 50, planks: 20, shinies: 0 }),
      seenButtons: ["gather", "build"],
    });
    const { state: after, ok } = pressButton(state, "build", T0);
    expect(ok).toBe(false);
    expect(after.built).toBe(1);
    expect(after.resources.sticks).toBe(50);
    expect(after.cooldownEnds.build).toBeUndefined();
    expect(after.log.at(-1)?.text).toBe(ROOM_TEXT.notEnough.build);
  });

  it("removes the build button, and refuses it, once the cabin is done", () => {
    const state = litRoom({
      built: 4,
      resources: stock({ sticks: 90, planks: 40, shinies: 5 }),
      seenButtons: ["gather", "build"],
    });
    expect(visibleButtons(state)).toContain("build");
    const done = pressButton(state, "build", T0).state;
    expect(done.built).toBe(5);
    expect(visibleButtons(done)).not.toContain("build");
    expect(costOf(done, "build")).toEqual({});
    expect(pressButton(done, "build", T0 + 60000).ok).toBe(false);
  });

  it("reports costs for the other buttons", () => {
    const state = createInitialState(T0);
    expect(costOf(state, "gather")).toEqual({});
    expect(costOf(state, "saw")).toEqual({ sticks: 4 });
    expect(costOf(state, "lantern")).toEqual({ sticks: 5, planks: 2 });
  });

  it("has Seal bring shinies from the shore, and Otter planks only once the cabin is open", () => {
    const seal = litRoom({ friends: { seal: T0 }, incomeNext: { sealShore: T0 + 12000 } });
    expect(tick(seal, T0 + 24000).resources.shinies).toBe(2);
    const delay = INCOME_SOURCES.find((source) => source.id === "otterPlanks")?.delayMs ?? 0;
    const otter = litRoom({ friends: { otter: T0 }, incomeNext: { otterPlanks: T0 + delay } });
    expect(tick(otter, T0 + 2 * delay).resources.planks).toBe(0);
    expect(ratePerSecond(otter, "planks")).toBe(0);
    const open = { ...otter, flags: [...otter.flags, "buildingOpen"] };
    expect(tick(open, T0 + 2 * delay).resources.planks).toBe(2);
    expect(ratePerSecond(open, "planks")).toBeCloseTo(1000 / delay);
  });
});

describe("chapter 6, lantern night", () => {
  it("opens 6 seconds after the fifth piece is built", () => {
    const state = litRoom({ friends: EVERYONE, built: 5, flags: [] });
    const settled = tick(state, T0 + 1000);
    expect(tick(settled, T0 + 6999).flags).not.toContain("lanternsOpen");
    const open = tick(settled, T0 + 7000);
    expect(open.flags).toContain("lanternsOpen");
    expect(hasLine(open, ROOM_TEXT.lanternsOpen)).toBe(true);
    expect(visibleButtons(open)).toContain("lantern");
  });

  it("stays closed while the cabin is unfinished", () => {
    expect(tick(litRoom({ friends: EVERYONE, built: 4 }), T0 + 60000).flags).not.toContain("lanternsOpen");
  });

  it("hangs a lantern for 5 sticks and 2 planks, until there are five", () => {
    let state = litRoom({
      resources: stock({ sticks: 50, planks: 20 }),
      seenButtons: ["gather", "lantern"],
    });
    const LANTERN_GAP = BUTTON_COOLDOWN_MS.lantern;
    for (let i = 0; i < 5; i += 1) {
      const { state: after, ok } = pressButton(state, "lantern", T0 + i * LANTERN_GAP, () => 0);
      expect(ok).toBe(true);
      expect(after.lanterns).toBe(i + 1);
      expect(after.cooldownEnds.lantern).toBe(T0 + i * LANTERN_GAP + BUTTON_COOLDOWN_MS.lantern);
      expect(after.log.at(-1)?.text).toBe(ROOM_TEXT.lanternDone[i]);
      state = after;
    }
    expect(state.resources.sticks).toBe(25);
    expect(state.resources.planks).toBe(10);
    expect(visibleButtons(state)).not.toContain("lantern");
    expect(pressButton(state, "lantern", T0 + 60000).ok).toBe(false);
  });

  it("logs a gentle line and starts no cooldown when lanterns are too dear", () => {
    const state = litRoom({ resources: stock({ sticks: 5, planks: 1 }), seenButtons: ["gather", "lantern"] });
    const { state: after, ok } = pressButton(state, "lantern", T0);
    expect(ok).toBe(false);
    expect(after.cooldownEnds.lantern).toBeUndefined();
    expect(after.log.at(-1)?.text).toBe(ROOM_TEXT.notEnough.lantern);
  });
});

describe("pacing", () => {
  /** A bot that presses every useful button as soon as it can, one simulated second at a time. */
  function simulateMinutes(): number {
    let state = createInitialState(T0);
    const seconds = 60 * 60;
    for (let second = 0; second < seconds && !state.ended; second += 1) {
      const now = T0 + second * 1000;
      state = tick(state, now);
      // A person reads the log between presses, so the bot only acts every third second.
      if (second % 3 !== 0) continue;
      const press = (id: ButtonId, wanted = true) => {
        if (wanted && visibleButtons(state).includes(id)) state = pressButton(state, id, now, () => 0).state;
      };
      const open = state.flags.includes("buildingOpen");
      press("light");
      press("feed", state.fire < 3 && state.resources.sticks >= 12);
      press("snack", state.resources.snacks >= 3);
      press("hug", state.resources.hugs >= 5 && state.groupHugs < 5 && state.friends.otter !== undefined);
      press("sparkle", state.resources.hugs < 5 && state.resources.shinies >= 3);
      press("build", open && state.built < 5);
      press("lantern", state.built >= 5);
      press("saw", open && state.resources.planks < 14 && state.resources.sticks >= 4);
      press("gather");
    }
    expect(state.ended).toBe(true);
    return (state.lastSeen - T0) / 60000;
  }

  it("reaches the ending in roughly twenty minutes of steady play", () => {
    const minutes = simulateMinutes();
    expect(minutes).toBeGreaterThan(14);
    expect(minutes).toBeLessThan(30);
  });
});
