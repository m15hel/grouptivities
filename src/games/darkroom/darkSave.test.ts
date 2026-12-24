import { describe, expect, it } from "vitest";
import { createInitialState, pressButton, tick } from "./darkEngine";
import { SAVE_KEY, clearSave, loadState, saveState } from "./darkSave";
import type { SaveStore } from "./darkTypes";

function fakeStore(initial: Record<string, string> = {}): SaveStore & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
    removeItem: (key) => {
      delete data[key];
    },
  };
}

const NOW = 5_000_000;

function playedState() {
  let state = createInitialState(NOW);
  state = pressButton(state, "gather", NOW).state;
  return tick(state, NOW + 10_000);
}

describe("saving", () => {
  it("uses the squishRoom.v1 key", () => {
    expect(SAVE_KEY).toBe("squishRoom.v1");
  });

  it("round trips a game exactly", () => {
    const store = fakeStore();
    const state = playedState();
    saveState(store, state);
    expect(loadState(store)).toEqual(state);
  });

  it("round trips the cabin and lantern progress", () => {
    const store = fakeStore();
    const state = { ...playedState(), built: 3, lanterns: 2 };
    saveState(store, state);
    expect(loadState(store)).toEqual(state);
  });

  it("starts a new game with nothing built", () => {
    const state = createInitialState(NOW);
    expect(state.built).toBe(0);
    expect(state.lanterns).toBe(0);
  });

  it("loads an older save that has no cabin, lanterns or planks", () => {
    const old = JSON.parse(JSON.stringify(playedState())) as Record<string, unknown>;
    delete old.built;
    delete old.lanterns;
    const resources = { ...(old.resources as Record<string, number>) };
    delete resources.planks;
    old.resources = resources;
    const loaded = loadState(fakeStore({ [SAVE_KEY]: JSON.stringify(old) }));
    expect(loaded?.built).toBe(0);
    expect(loaded?.lanterns).toBe(0);
    expect(loaded?.resources.planks).toBe(0);
  });

  it("returns null when nothing is saved", () => {
    expect(loadState(fakeStore())).toBeNull();
  });

  it("returns null for text that isn't JSON", () => {
    expect(loadState(fakeStore({ [SAVE_KEY]: "{nope" }))).toBeNull();
  });

  it("returns null for the wrong shape or wrong values", () => {
    const good = JSON.parse(JSON.stringify(playedState())) as Record<string, unknown>;
    const bad = [
      null,
      [],
      "text",
      { ...good, version: 2 },
      { ...good, fire: 9 },
      { ...good, lastSeen: "soon" },
      { ...good, resources: { sticks: 1 } },
      { ...good, resources: { ...(good.resources as object), sticks: "many" } },
      { ...good, friends: { dragon: 1 } },
      { ...good, flags: [1] },
      { ...good, seenButtons: ["fly"] },
      { ...good, pending: [{ id: "x" }] },
      { ...good, log: [{ id: 1, at: 1 }] },
      { ...good, built: 6 },
      { ...good, built: -1 },
      { ...good, built: 2.5 },
      { ...good, lanterns: 6 },
      { ...good, lanterns: "two" },
    ];
    for (const value of bad) {
      expect(loadState(fakeStore({ [SAVE_KEY]: JSON.stringify(value) }))).toBeNull();
    }
  });

  it("clears the save", () => {
    const store = fakeStore();
    saveState(store, playedState());
    clearSave(store);
    expect(loadState(store)).toBeNull();
    expect(store.data[SAVE_KEY]).toBeUndefined();
  });

  it("doesn't crash when the store refuses to save", () => {
    const store: SaveStore = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("full");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    expect(() => saveState(store, playedState())).not.toThrow();
    expect(loadState(store)).toBeNull();
    expect(() => clearSave(store)).not.toThrow();
  });
});
