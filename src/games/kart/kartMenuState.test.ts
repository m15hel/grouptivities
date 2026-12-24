import { describe, expect, it } from "vitest";
import { nextRace, type CupEntrant, type CupRaceResult } from "./cup";
import { bestLapKey, defaultChoices, flowReducer, initialFlow, loadChoices, migrateBestLap, previewTrackId, saveChoices, STORAGE_KEYS, type ChoiceStorage, type FlowState, type MenuChoices } from "./kartMenuState";
import { CUPS, TRACKS } from "./tracks";

/** A stand-in for localStorage that keeps its values in a plain object. */
function fakeStorage(initial: Record<string, string> = {}): ChoiceStorage & { values: Record<string, string> } {
  const values = { ...initial };
  return {
    values,
    getItem: (key) => values[key] ?? null,
    setItem: (key, value) => {
      values[key] = value;
    },
    removeItem: (key) => {
      delete values[key];
    },
  };
}

const brokenStorage: ChoiceStorage = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
  removeItem: () => {
    throw new Error("blocked");
  },
};

const entrant = (id: string): CupEntrant => ({ id, name: id, toy: "otter", isPlayer: id === "player" });
const result = (trackId: string): CupRaceResult => ({ trackId, finishers: ["player", "cpu-0", "cpu-1", "cpu-2"].map(entrant) });

describe("remembered choices", () => {
  it("starts with defaults when nothing is saved", () => {
    expect(loadChoices(fakeStorage())).toEqual(defaultChoices());
  });

  it("gives back what was saved", () => {
    const storage = fakeStorage();
    const choices: MenuChoices = { mode: "single", cupId: CUPS[0].id, trackId: TRACKS[0].id, difficulty: "hard", driver: "seal" };
    saveChoices(storage, choices);
    expect(storage.values[STORAGE_KEYS.difficulty]).toBe("hard");
    expect(storage.values[STORAGE_KEYS.driver]).toBe("seal");
    expect(loadChoices(storage)).toEqual(choices);
  });

  it("uses the default for values that are no longer valid", () => {
    const storage = fakeStorage({ [STORAGE_KEYS.mode]: "battle", [STORAGE_KEYS.cup]: "gone-cup", [STORAGE_KEYS.track]: "gone", [STORAGE_KEYS.difficulty]: "insane", [STORAGE_KEYS.driver]: "dragon" });
    expect(loadChoices(storage)).toEqual(defaultChoices());
  });

  it("keeps working when storage is blocked", () => {
    expect(loadChoices(brokenStorage)).toEqual(defaultChoices());
    expect(() => saveChoices(brokenStorage, defaultChoices())).not.toThrow();
    expect(() => migrateBestLap(brokenStorage)).not.toThrow();
  });

  it("previews the chosen track in a single race and the cup's first track in a Grand Prix", () => {
    const single: MenuChoices = { ...defaultChoices(), mode: "single", trackId: TRACKS[TRACKS.length - 1].id };
    expect(previewTrackId(single)).toBe(TRACKS[TRACKS.length - 1].id);
    expect(previewTrackId({ ...single, mode: "grandprix", cupId: CUPS[0].id })).toBe(CUPS[0].trackIds[0]);
  });
});

describe("the old best lap", () => {
  it("moves to the first track once", () => {
    const storage = fakeStorage({ "busy.kart.bestLap": "61500" });
    migrateBestLap(storage);
    expect(storage.values[bestLapKey("meadow")]).toBe("61500");
    expect("busy.kart.bestLap" in storage.values).toBe(false);
    migrateBestLap(storage);
    expect(storage.values[bestLapKey("meadow")]).toBe("61500");
  });

  it("does not overwrite a best lap the first track already has", () => {
    const storage = fakeStorage({ "busy.kart.bestLap": "70000", [bestLapKey("meadow")]: "60000" });
    migrateBestLap(storage);
    expect(storage.values[bestLapKey("meadow")]).toBe("60000");
    expect("busy.kart.bestLap" in storage.values).toBe(false);
  });

  it("does nothing when there was no old value", () => {
    const storage = fakeStorage();
    migrateBestLap(storage);
    expect(storage.values).toEqual({});
  });
});

describe("moving between screens", () => {
  const grandPrix: MenuChoices = { ...defaultChoices(), mode: "grandprix", cupId: CUPS[0].id };
  const single: MenuChoices = { ...defaultChoices(), mode: "single", trackId: TRACKS[0].id };

  /** Plays through every race of the cup the player chose. */
  function playWholeCup(): FlowState {
    let state = flowReducer(initialFlow(grandPrix), { type: "play", choices: grandPrix });
    for (;;) {
      state = flowReducer(state, { type: "raceFinished", result: result(state.trackId) });
      if (state.screen !== "between") return state;
      state = flowReducer(state, { type: "nextRace" });
    }
  }

  it("starts at the menu", () => {
    expect(initialFlow(grandPrix).screen).toBe("menu");
  });

  it("starts a single race on the chosen track and ends on a results screen", () => {
    let state = flowReducer(initialFlow(single), { type: "play", choices: single });
    expect(state).toMatchObject({ screen: "racing", mode: "single", cup: null, trackId: TRACKS[0].id });
    state = flowReducer(state, { type: "raceFinished", result: result(TRACKS[0].id) });
    expect(state.screen).toBe("results");
    state = flowReducer(state, { type: "play", choices: single });
    expect(state.screen).toBe("racing");
    expect(flowReducer(state, { type: "quit" }).screen).toBe("menu");
  });

  it("starts a Grand Prix on the cup's first track", () => {
    const state = flowReducer(initialFlow(grandPrix), { type: "play", choices: grandPrix });
    expect(state.screen).toBe("racing");
    expect(state.trackId).toBe(CUPS[0].trackIds[0]);
    expect(state.cup?.results).toHaveLength(0);
  });

  it("goes through every race of the cup and then to the podium", () => {
    const end = playWholeCup();
    expect(end.screen).toBe("podium");
    expect(end.cup?.results.map((race) => race.trackId)).toEqual([...CUPS[0].trackIds]);
    expect(nextRace(end.cup!)).toBeNull();
  });

  it("shows the between-races screen after a race that is not the last", () => {
    if (CUPS[0].trackIds.length < 2) return;
    let state = flowReducer(initialFlow(grandPrix), { type: "play", choices: grandPrix });
    state = flowReducer(state, { type: "raceFinished", result: result(state.trackId) });
    expect(state.screen).toBe("between");
    state = flowReducer(state, { type: "nextRace" });
    expect(state).toMatchObject({ screen: "racing", trackId: CUPS[0].trackIds[1] });
  });

  it("starts a fresh cup from the podium, and goes back to the menu", () => {
    const end = playWholeCup();
    const again = flowReducer(end, { type: "newCup", choices: grandPrix });
    expect(again.screen).toBe("racing");
    expect(again.cup?.results).toHaveLength(0);
    expect(flowReducer(end, { type: "quit" })).toMatchObject({ screen: "menu", cup: null });
  });

  it("pauses and resumes, and restarting keeps the cup's earlier results", () => {
    let state = flowReducer(initialFlow(grandPrix), { type: "play", choices: grandPrix });
    state = flowReducer(state, { type: "pause" });
    expect(state.screen).toBe("paused");
    expect(flowReducer(state, { type: "resume" }).screen).toBe("racing");
    expect(flowReducer(state, { type: "restart" })).toMatchObject({ screen: "racing", trackId: state.trackId });
    expect(flowReducer(state, { type: "quit" }).screen).toBe("menu");
  });

  it("ignores actions that make no sense, so nothing runs twice", () => {
    const menu = initialFlow(grandPrix);
    expect(flowReducer(menu, { type: "pause" })).toBe(menu);
    expect(flowReducer(menu, { type: "raceFinished", result: result("x") })).toBe(menu);
    expect(flowReducer(menu, { type: "nextRace" })).toBe(menu);
    const racing = flowReducer(menu, { type: "play", choices: single });
    // Pressing Play again while racing does not restart it.
    expect(flowReducer(racing, { type: "play", choices: single })).toBe(racing);
    // A second "race finished" after the first changes nothing (the results are already showing).
    const done = flowReducer(racing, { type: "raceFinished", result: result(racing.trackId) });
    expect(flowReducer(done, { type: "raceFinished", result: result(racing.trackId) })).toBe(done);
    // Pausing while paused, or resuming while racing, does nothing.
    const paused = flowReducer(racing, { type: "pause" });
    expect(flowReducer(paused, { type: "pause" })).toBe(paused);
    expect(flowReducer(racing, { type: "resume" })).toBe(racing);
    // A race can't be finished while paused.
    expect(flowReducer(paused, { type: "raceFinished", result: result(racing.trackId) })).toBe(paused);
  });
});
