import { afterEach, describe, expect, it, vi } from "vitest";
import { createKartAudio, createSilentAudio } from "./kartAudio";
import { loadMuted, loadVolume, MUSIC_VOLUME_KEY, MUTED_KEY, saveMuted, saveVolume, type SettingsStorage } from "./kartAudioSettings";
import { createRace, updateRace, type Race } from "./race";
import { createTrack } from "./track";

const fakeStorage = (initial: Record<string, string> = {}): SettingsStorage & { data: Record<string, string> } => {
  const data = { ...initial };
  return { data, getItem: (key) => data[key] ?? null, setItem: (key, value) => void (data[key] = value) };
};

/** An audio node that accepts any call and any property, and counts how many were made and disconnected. */
interface Tally {
  created: number;
  disconnected: number;
  closed: boolean;
}

function fakeContext(tally: Tally): AudioContext {
  const makeNode = (): unknown => {
    tally.created += 1;
    const store: Record<string, unknown> = {};
    return new Proxy(store, {
      get(target, key: string) {
        if (key === "disconnect") return () => void (tally.disconnected += 1);
        if (key === "start" || key === "stop" || key === "connect") return () => undefined;
        if (key in target) return target[key];
        // Audio parameters and the like: an object that swallows every call.
        const param = new Proxy({ value: 0 }, { get: (p, k: string) => (k in p ? (p as Record<string, number>)[k] : () => undefined), set: (p, k: string, v) => ((p as Record<string, unknown>)[k] = v, true) });
        target[key] = param;
        return param;
      },
      set(target, key: string, value) {
        target[key] = value;
        return true;
      },
    });
  };
  const context = {
    currentTime: 0,
    sampleRate: 8000,
    state: "running",
    destination: makeNode(),
    createBuffer: (_channels: number, length: number) => ({ getChannelData: () => new Float32Array(length) }),
    resume: () => Promise.resolve(),
    suspend: () => Promise.resolve(),
    close: () => {
      tally.closed = true;
      return Promise.resolve();
    },
  } as Record<string, unknown>;
  for (const name of ["createGain", "createOscillator", "createBiquadFilter", "createBufferSource", "createDynamicsCompressor", "createStereoPanner"]) context[name] = makeNode;
  return context as unknown as AudioContext;
}

function makeRace(): Race {
  const race = createRace(createTrack(), "otter");
  updateRace(race, { throttle: 0, steer: 0, drift: false }, false, 1 / 60);
  return race;
}

afterEach(() => vi.useRealTimers());

describe("pausing the sound", () => {
  it("suspends the audio while paused and brings it back on resume, and keeps it off if the tab returns while paused", async () => {
    const calls: string[] = [];
    const tally: Tally = { created: 0, disconnected: 0, closed: false };
    const context = fakeContext(tally) as unknown as Record<string, unknown>;
    context.suspend = () => (calls.push("suspend"), Promise.resolve());
    context.resume = () => (calls.push("resume"), Promise.resolve());
    // These tests run without a page, so give the audio a stand-in one to listen to.
    const onVisible: (() => void)[] = [];
    vi.stubGlobal("document", { hidden: false, addEventListener: (_type: string, handler: () => void) => onVisible.push(handler), removeEventListener: () => undefined });
    const audio = createKartAudio({ storage: fakeStorage(), createContext: () => context as unknown as AudioContext });
    audio.resume();
    calls.length = 0;
    audio.setPaused?.(true);
    expect(calls).toEqual(["suspend"]);
    // A tab coming back into view must not unpause a paused race.
    calls.length = 0;
    onVisible.forEach((handler) => handler());
    expect(calls).toEqual(["suspend"]);
    calls.length = 0;
    audio.setPaused?.(false);
    expect(calls).toEqual(["resume"]);
    audio.dispose();
    vi.unstubAllGlobals();
  });

  it("is harmless before the audio has started, and on the silent audio", () => {
    expect(() => createKartAudio({ storage: fakeStorage(), createContext: () => null }).setPaused?.(true)).not.toThrow();
    expect(() => createSilentAudio().setPaused?.(true)).not.toThrow();
  });
});

describe("saved settings", () => {
  it("remembers muted and volumes", () => {
    const storage = fakeStorage();
    expect(loadMuted(storage)).toBe(false);
    saveMuted(storage, true);
    expect(storage.data[MUTED_KEY]).toBe("1");
    expect(loadMuted(storage)).toBe(true);
    saveMuted(storage, false);
    expect(storage.data[MUTED_KEY]).toBe("0");
    saveVolume(storage, MUSIC_VOLUME_KEY, 0.3);
    expect(loadVolume(storage, MUSIC_VOLUME_KEY, 0.7)).toBe(0.3);
  });

  it("falls back for missing, junk or out-of-range volumes and for storage that throws", () => {
    expect(loadVolume(fakeStorage(), MUSIC_VOLUME_KEY, 0.7)).toBe(0.7);
    expect(loadVolume(fakeStorage({ [MUSIC_VOLUME_KEY]: "loud" }), MUSIC_VOLUME_KEY, 0.7)).toBe(0.7);
    expect(loadVolume(fakeStorage({ [MUSIC_VOLUME_KEY]: "5" }), MUSIC_VOLUME_KEY, 0.7)).toBe(1);
    const broken: SettingsStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(loadMuted(broken)).toBe(false);
    expect(() => saveMuted(broken, true)).not.toThrow();
    expect(loadVolume(broken, MUSIC_VOLUME_KEY, 0.5)).toBe(0.5);
  });
});

describe("the silent audio", () => {
  it("does nothing and says it is muted", () => {
    const audio = createSilentAudio();
    expect(audio.muted).toBe(true);
    expect(() => {
      audio.resume();
      audio.startMusic("meadow");
      audio.update(makeRace(), 0.016);
      audio.dispose();
    }).not.toThrow();
  });
});

describe("the real audio without Web Audio", () => {
  it("is safe to call everything on", () => {
    const audio = createKartAudio({ storage: fakeStorage(), createContext: () => null });
    const race = makeRace();
    expect(() => {
      audio.resume();
      audio.startMusic("frost");
      audio.update(race, 0.016);
      audio.click();
      audio.fanfare(true);
      audio.setMusicVolume?.(0.2);
      audio.stopMusic();
      audio.dispose();
      audio.dispose();
    }).not.toThrow();
  });

  it("works with the default context in an environment that has none", () => {
    const audio = createKartAudio();
    expect(() => {
      audio.resume();
      audio.update(makeRace(), 0.016);
      audio.dispose();
    }).not.toThrow();
  });

  it("remembers the mute choice across instances", () => {
    const storage = fakeStorage();
    const first = createKartAudio({ storage, createContext: () => null });
    expect(first.muted).toBe(false);
    first.setMuted(true);
    expect(first.muted).toBe(true);
    expect(storage.data[MUTED_KEY]).toBe("1");
    expect(createKartAudio({ storage, createContext: () => null }).muted).toBe(true);
  });

  it("does not throw if making the context throws", () => {
    const audio = createKartAudio({
      storage: null,
      createContext: () => {
        throw new Error("no audio here");
      },
    });
    expect(() => audio.resume()).not.toThrow();
  });
});

describe("the real audio with a fake Web Audio", () => {
  it("builds nodes, reacts to a race and events once, then frees everything", () => {
    vi.useFakeTimers();
    const tally: Tally = { created: 0, disconnected: 0, closed: false };
    const audio = createKartAudio({ storage: fakeStorage(), createContext: () => fakeContext(tally) });
    audio.startMusic("dunes");
    audio.resume();
    expect(tally.created).toBeGreaterThan(0);

    const race = makeRace();
    race.events.push({ kind: "countdown", count: 3 }, { kind: "go" }, { kind: "item-use", racerId: race.racers[1].id, item: "mine" });
    audio.update(race, 0.016);
    const afterFirst = tally.created;
    expect(afterFirst).toBeGreaterThan(10);
    // The same events again in one frame must not play twice: only the engines are touched.
    audio.update(race, 0.016);
    expect(tally.created).toBe(afterFirst);

    vi.advanceTimersByTime(500);
    audio.click();
    audio.fanfare(false);
    audio.stopMusic();

    audio.dispose();
    expect(tally.closed).toBe(true);
    expect(tally.disconnected).toBeGreaterThan(0);
    const disconnectedAtDispose = tally.disconnected;
    audio.dispose();
    audio.update(race, 0.016);
    audio.click();
    audio.startMusic("meadow");
    audio.setMuted(true);
    expect(tally.disconnected).toBe(disconnectedAtDispose);
  });

  it("plays no event sounds while muted", () => {
    const tally: Tally = { created: 0, disconnected: 0, closed: false };
    const audio = createKartAudio({ storage: fakeStorage({ [MUTED_KEY]: "1" }), createContext: () => fakeContext(tally) });
    audio.resume();
    const race = makeRace();
    audio.update(race, 0.016);
    const withEngines = tally.created;
    race.events.push({ kind: "go" });
    audio.update(race, 0.016);
    expect(tally.created).toBe(withEngines);
    audio.click();
    expect(tally.created).toBe(withEngines);
    audio.dispose();
  });
});
