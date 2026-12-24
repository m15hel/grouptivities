// The sound of the race: engines, tires, items, a countdown, and music. All of it is made in code (nothing is downloaded).
// This is the interface the game uses; it can't make a sound until `resume` is called from a click or key press.

import { generateLoop, starArpeggioNote, type MusicLoop } from "./kartMusicPatterns";
import { MusicScheduler } from "./kartMusicScheduler";
import {
  browserStorage,
  loadMuted,
  loadVolume,
  MUSIC_VOLUME_KEY,
  saveMuted,
  saveVolume,
  SFX_VOLUME_KEY,
  type SettingsStorage,
} from "./kartAudioSettings";
import { engineStateFor, starSeconds } from "./kartSynthMix";
import { EngineVoice } from "./kartSynthEngineVoice";
import { cuesForEvent, placeSound, type SoundCue } from "./kartSynthEvents";
import { playClick, playFanfare, playSound } from "./kartSynthSfx";
import { hashString, midiToFrequency, resolveMusicStyle } from "./kartSynthTheory";
import { makeNoiseBuffer, playMusicNote, stopAll, tone, type Synth } from "./kartSynthVoices";
import type { Race, Racer } from "./race";

export interface KartAudio {
  /** Starts the audio engine. Browsers only allow this after a click or key press, so call it from one. */
  resume(): void;
  /** Whether everything is muted. It's remembered between visits. */
  readonly muted: boolean;
  setMuted(muted: boolean): void;
  /** Starts the music for a track's theme, replacing any music playing. */
  startMusic(themeId: string): void;
  stopMusic(): void;
  /** Reacts to the race this frame: engine pitch from the speed, and a sound for each of `race.events`. The caller clears the events afterward. */
  update(race: Race, seconds: number): void;
  /** Short interface sounds. */
  click(): void;
  /** Plays the finish fanfare, a happy one if you won or placed well and a gentler one if not. */
  fanfare(good: boolean): void;
  /** Stops everything and frees the audio engine. */
  dispose(): void;
  /** Loudness of the music and of the sound effects (engines included), 0 to 1. Remembered between visits. */
  readonly musicVolume?: number;
  readonly effectsVolume?: number;
  setMusicVolume?(volume: number): void;
  setEffectsVolume?(volume: number): void;
  /** Silences everything while the race is paused, and brings it back on resume. */
  setPaused?(paused: boolean): void;
}

/** A sound system that makes no sound, for places without audio and for tests. */
export function createSilentAudio(): KartAudio {
  return { resume() {}, muted: true, setMuted() {}, startMusic() {}, stopMusic() {}, update() {}, click() {}, fanfare() {}, dispose() {} };
}

export interface KartAudioOptions {
  storage?: SettingsStorage | null;
  /** Makes the audio context; the default is the browser's. Tests pass a fake. */
  createContext?: () => AudioContext | null;
}

const MASTER_LEVEL = 0.8;
/** How far ahead of the clock music notes are queued, and how often the queue is topped up. */
const LOOKAHEAD_SECONDS = 0.35;
const SCHEDULER_INTERVAL_MS = 100;
const MUSIC_FADE_SECONDS = 0.4;
const FINAL_LAP_TEMPO = 1.08;
const COUNTDOWN_DUCK = 0.5;
const STAR_DUCK = 0.55;
const STAR_STEP_SECONDS = 0.09;
const NEARBY_RIVAL_VOICES = 3;

function browserContext(): AudioContext | null {
  const scope = globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const Constructor = scope.AudioContext ?? scope.webkitAudioContext;
  return Constructor ? new Constructor() : null;
}

interface MusicSession {
  scheduler: MusicScheduler;
  loop: MusicLoop;
  gain: GainNode;
}

/** The real sound system. Nothing here throws: without Web Audio it quietly does nothing. */
export function createKartAudio(options: KartAudioOptions = {}): KartAudio {
  const storage = options.storage === undefined ? browserStorage() : options.storage;
  const makeContext = options.createContext ?? browserContext;

  let muted = loadMuted(storage);
  let musicVolume = loadVolume(storage, MUSIC_VOLUME_KEY, 0.7);
  let effectsVolume = loadVolume(storage, SFX_VOLUME_KEY, 0.8);
  let disposed = false;

  let synth: Synth | null = null;
  let master: GainNode | null = null;
  let musicBus: GainNode | null = null;
  let effectsBus: GainNode | null = null;
  let session: MusicSession | null = null;
  let pendingTheme: string | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  const cleanupTimers = new Set<ReturnType<typeof setTimeout>>();

  let musicDuck = 1;
  let swell = 1;
  let playerEngine: EngineVoice | null = null;
  const rivalEngines: EngineVoice[] = [];
  const lastSpeeds = new Map<string, number>();
  const handledEvents = new WeakSet<object>();
  let starNextTime = 0;
  let starStep = 0;
  let starPlaying = false;

  const safely = (action: () => void) => {
    try {
      action();
    } catch {
      // Sound is never worth breaking the game for.
    }
  };

  const ramp = (param: AudioParam, value: number, seconds = 0.05) => {
    if (synth) param.setTargetAtTime(value, synth.ctx.currentTime, seconds);
  };

  const applyLevels = () => {
    if (!master || !musicBus || !effectsBus) return;
    ramp(master.gain, muted ? 0 : MASTER_LEVEL);
    ramp(musicBus.gain, musicVolume * musicDuck * swell, 0.15);
    ramp(effectsBus.gain, effectsVolume);
  };

  const build = (): boolean => {
    if (synth) return true;
    const ctx = makeContext();
    if (!ctx) return false;
    // A limiter at the end keeps loud moments (an explosion over a boost over the music) from clipping.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 8;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.2;
    master = ctx.createGain();
    master.gain.value = 0;
    musicBus = ctx.createGain();
    effectsBus = ctx.createGain();
    musicBus.connect(master);
    effectsBus.connect(master);
    master.connect(limiter);
    limiter.connect(ctx.destination);
    synth = { ctx, noise: makeNoiseBuffer(ctx), live: new Set() };
    applyLevels();
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisibilityChange);
    return true;
  };

  /** Whether the race is paused, which keeps the sound off even when the tab comes back into view. */
  let paused = false;

  /** Pauses the sound while the tab is hidden, so music doesn't keep playing in the background. */
  const onVisibilityChange = () => {
    if (!synth) return;
    const ctx = synth.ctx;
    safely(() => void (document.hidden || paused ? ctx.suspend() : ctx.resume())?.catch(() => undefined));
  };

  const schedule = () => {
    if (!synth || !effectsBus || disposed || synth.ctx.state !== "running") return;
    const now = synth.ctx.currentTime;
    if (session) {
      for (const due of session.scheduler.collect(now, LOOKAHEAD_SECONDS)) {
        playMusicNote(synth, session.gain, session.loop.style, due.note, due.time, due.stepSeconds);
      }
    }
    if (starPlaying) {
      starNextTime = Math.max(starNextTime, now);
      while (starNextTime < now + LOOKAHEAD_SECONDS) {
        tone(synth, effectsBus, { type: "square", freq: midiToFrequency(starArpeggioNote(starStep)), start: starNextTime, dur: 0.1, gain: 0.05, lowpass: 3000 });
        starStep += 1;
        starNextTime += STAR_STEP_SECONDS;
      }
    }
  };

  const startTimer = () => {
    if (timer === null) timer = setInterval(() => safely(schedule), SCHEDULER_INTERVAL_MS);
  };

  const fadeOutSession = (old: MusicSession) => {
    if (!synth) return;
    const now = synth.ctx.currentTime;
    old.gain.gain.cancelScheduledValues(now);
    old.gain.gain.setValueAtTime(old.gain.gain.value, now);
    old.gain.gain.linearRampToValueAtTime(0, now + MUSIC_FADE_SECONDS);
    const cleanup = setTimeout(() => {
      cleanupTimers.delete(cleanup);
      safely(() => old.gain.disconnect());
    }, (MUSIC_FADE_SECONDS + 0.8) * 1000);
    cleanupTimers.add(cleanup);
  };

  const stopMusicNow = () => {
    pendingTheme = null;
    if (session) fadeOutSession(session);
    session = null;
    musicDuck = 1;
    swell = 1;
  };

  const beginMusic = (themeId: string) => {
    if (!synth || !musicBus) return;
    if (session) fadeOutSession(session);
    const loop = generateLoop(resolveMusicStyle(themeId), hashString(themeId));
    const gain = synth.ctx.createGain();
    gain.connect(musicBus);
    session = { loop, gain, scheduler: new MusicScheduler(loop, synth.ctx.currentTime + 0.1) };
    musicDuck = 1;
    swell = 1;
    applyLevels();
    startTimer();
  };

  /** Plays one cue, positioned if it comes from another racer. */
  const playCue = (cue: SoundCue, race: Race, player: Racer | undefined) => {
    if (!synth || !effectsBus) return;
    const t = synth.ctx.currentTime + 0.01;
    let volume = cue.volume;
    let pan = 0;
    if (cue.positional && player) {
      const source = race.racers.find((racer) => racer.id === cue.racerId);
      if (!source) return;
      const placement = placeSound(player.kart.x, player.kart.y, player.kart.heading, source.kart.x, source.kart.y);
      volume *= placement.gain;
      pan = placement.pan;
    }
    if (volume < 0.02) return;
    const gain = synth.ctx.createGain();
    gain.gain.value = volume;
    if (typeof synth.ctx.createStereoPanner === "function") {
      const panner = synth.ctx.createStereoPanner();
      panner.pan.value = pan;
      gain.connect(panner);
      panner.connect(effectsBus);
    } else {
      gain.connect(effectsBus);
    }
    playSound(synth, gain, cue.sound, t);
    if (cue.sound === "countdown-beep") {
      musicDuck = COUNTDOWN_DUCK;
      applyLevels();
    } else if (cue.sound === "go-beep") {
      musicDuck = 1;
      applyLevels();
    } else if (cue.sound === "final-lap") {
      swell = 1.2;
      session?.scheduler.setTempoScale(FINAL_LAP_TEMPO);
      applyLevels();
    }
  };

  const handleEvents = (race: Race, player: Racer | undefined) => {
    const context = { playerId: player?.id ?? null, playerOnFinalLap: !!player && player.lapsDone === race.laps - 1, racerCount: race.racers.length };
    for (const event of race.events) {
      if (handledEvents.has(event)) continue;
      handledEvents.add(event);
      if (muted) continue;
      for (const cue of cuesForEvent(event, context)) playCue(cue, race, player);
    }
  };

  const updateEngines = (race: Race, player: Racer | undefined, seconds: number) => {
    if (!synth || !effectsBus || !player) return;
    const stateFor = (racer: Racer, volume: number, pan: number) => {
      const speed = Math.hypot(racer.kart.vx, racer.kart.vy);
      const previous = lastSpeeds.get(racer.id) ?? speed;
      lastSpeeds.set(racer.id, speed);
      const acceleration = seconds > 0 ? (speed - previous) / seconds : 0;
      return engineStateFor({ kart: racer.kart, offset: racer.here.offset, acceleration, volume, pan });
    };

    playerEngine ??= new EngineVoice(synth, effectsBus);
    // The engine idles quietly through the countdown, and fades back once the player has finished.
    const playerVolume = player.finishedAt !== null ? 0.45 : race.phase === "countdown" ? 0.6 : 1;
    playerEngine.set(stateFor(player, playerVolume, 0));

    const nearby = race.racers
      .filter((racer) => racer !== player)
      .map((racer) => ({ racer, placement: placeSound(player.kart.x, player.kart.y, player.kart.heading, racer.kart.x, racer.kart.y) }))
      .sort((a, b) => b.placement.gain - a.placement.gain)
      .slice(0, NEARBY_RIVAL_VOICES);
    for (let i = 0; i < NEARBY_RIVAL_VOICES; i++) {
      const entry = nearby[i];
      if (!entry) {
        rivalEngines[i]?.set({ ...stateFor(player, 0, 0), volume: 0 });
        continue;
      }
      rivalEngines[i] ??= new EngineVoice(synth, effectsBus);
      rivalEngines[i].set(stateFor(entry.racer, 0.55 * entry.placement.gain, entry.placement.pan));
    }

    const starActive = starSeconds(player.kart) > 0 && !muted;
    if (starActive !== starPlaying) {
      starPlaying = starActive;
      musicDuck = starActive ? STAR_DUCK : 1;
      applyLevels();
    }
  };

  const audio: KartAudio = {
    setPaused(next) {
      paused = next;
      if (!synth || disposed) return;
      const ctx = synth.ctx;
      safely(() => void (paused ? ctx.suspend() : ctx.resume())?.catch(() => undefined));
    },
    resume() {
      if (disposed) return;
      // Starting a race (or pressing Play) while paused would otherwise bring the sound back too early.
      if (paused) return;
      safely(() => {
        if (!build() || !synth) return;
        void synth.ctx.resume()?.catch(() => undefined);
        if (pendingTheme !== null) {
          const theme = pendingTheme;
          pendingTheme = null;
          beginMusic(theme);
        }
      });
    },
    get muted() {
      return muted;
    },
    setMuted(value) {
      muted = value;
      saveMuted(storage, value);
      if (!disposed) safely(applyLevels);
    },
    startMusic(themeId) {
      if (disposed) return;
      safely(() => {
        if (synth) beginMusic(themeId);
        else pendingTheme = themeId;
      });
    },
    stopMusic() {
      if (!disposed) safely(stopMusicNow);
    },
    update(race, seconds) {
      if (disposed || !synth) return;
      safely(() => {
        const player = race.racers.find((racer) => racer.isPlayer);
        // A suspended context (a hidden tab) would pile sounds up to play all at once, so just note the events as seen.
        if (synth && synth.ctx.state !== "running") {
          for (const event of race.events) handledEvents.add(event);
          return;
        }
        handleEvents(race, player);
        updateEngines(race, player, seconds);
      });
    },
    click() {
      if (disposed || muted || !synth || !effectsBus) return;
      const [current, bus] = [synth, effectsBus];
      safely(() => playClick(current, bus, current.ctx.currentTime + 0.005));
    },
    fanfare(good) {
      if (disposed || muted || !synth || !effectsBus) return;
      const [current, bus] = [synth, effectsBus];
      safely(() => playFanfare(current, bus, good, current.ctx.currentTime + 0.05));
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (timer !== null) clearInterval(timer);
      timer = null;
      for (const pending of cleanupTimers) clearTimeout(pending);
      cleanupTimers.clear();
      safely(() => {
        playerEngine?.dispose();
        for (const voice of rivalEngines) voice.dispose();
        if (synth) stopAll(synth);
        session?.gain.disconnect();
        musicBus?.disconnect();
        effectsBus?.disconnect();
        master?.disconnect();
        if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisibilityChange);
        void synth?.ctx.close()?.catch(() => undefined);
      });
      session = null;
      synth = null;
    },
    get musicVolume() {
      return musicVolume;
    },
    get effectsVolume() {
      return effectsVolume;
    },
    setMusicVolume(volume) {
      musicVolume = Math.max(0, Math.min(1, volume));
      saveVolume(storage, MUSIC_VOLUME_KEY, musicVolume);
      if (!disposed) safely(applyLevels);
    },
    setEffectsVolume(volume) {
      effectsVolume = Math.max(0, Math.min(1, volume));
      saveVolume(storage, SFX_VOLUME_KEY, effectsVolume);
      if (!disposed) safely(applyLevels);
    },
  };
  return audio;
}
