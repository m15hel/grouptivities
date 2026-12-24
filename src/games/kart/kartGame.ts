// The Karts tab: a Grand Prix (a cup of races) or a single race against three computer racers, seen from behind your
// kart, with item boxes, drifting, sound, and a saved best lap for each track. An original kart racer: the drivers
// are the app's own plush animals. This file runs the screens and the race loop; the pieces live in the files beside it.

import { noteKartWin } from "../../gameResults";
import { createGameCanvas, loadBest, saveBest } from "../canvas";
import { cupStandings, cupWinner, pointsForPlace, raceNumber, trophyFor, type CupEntrant, type CupRaceResult } from "./cup";
import { createKartAudio, createSilentAudio, type KartAudio } from "./kartAudio";
import { VIEW_HEIGHT, VIEW_WIDTH, buildTrackPaths, createHudState, drawHud, updateHud, type HudState, type TrackPaths } from "./kartHud";
import { createKartMenu } from "./kartMenu";
import {
  bestLapKey,
  flowReducer,
  initialFlow,
  loadChoices,
  migrateBestLap,
  previewTrackId,
  saveChoices,
  type FlowAction,
  type FlowState,
  type MenuChoices,
} from "./kartMenuState";
import { createCupTable, createPauseScreen, createPodium, createResultsList, createScreen, type CardAction, type ResultRow } from "./kartPodium";
import type { KartInput } from "./kartPhysics";
import type { KartScene } from "./kartScene";
import { bestLapOf, createRace, formatTime, ordinal, standings, updateRace, type Race, type Racer } from "./race";
import { buildTrackFor, trackById } from "./tracks";
import type { Track } from "./track";
import type { TrackDef } from "./kartTypes";

/** After you cross the finish line, how long before the results show (they show sooner if everyone's finished). */
const RESULTS_DELAY_SECONDS = 2.4;

type Control = "left" | "right" | "up" | "down" | "drift" | "item";

const KEYS: Record<string, Control> = {
  a: "left",
  arrowleft: "left",
  d: "right",
  arrowright: "right",
  w: "up",
  arrowup: "up",
  s: "down",
  arrowdown: "down",
  shift: "drift",
  " ": "drift",
  e: "item",
  enter: "item",
};

const PAUSE_KEYS = ["escape", "p"];

/** The audio with an optional way to hush the engines while paused, if the sound system has one. */
type PausableAudio = KartAudio & { setPaused?(paused: boolean): void };

/**
 * Wraps the sound system so that nothing it does can break the game: each call is guarded, and a sound system
 * that can't even be built is replaced by a silent one.
 */
export function guardAudio(inner: PausableAudio): PausableAudio {
  const safely =
    <Args extends unknown[]>(call: (...args: Args) => void) =>
    (...args: Args): void => {
      try {
        call(...args);
      } catch {
        // Sound is never worth breaking the race for.
      }
    };
  return {
    resume: safely(() => inner.resume()),
    get muted() {
      try {
        return inner.muted;
      } catch {
        return true;
      }
    },
    setMuted: safely((muted: boolean) => inner.setMuted(muted)),
    startMusic: safely((themeId: string) => inner.startMusic(themeId)),
    stopMusic: safely(() => inner.stopMusic()),
    update: safely((race: Race, seconds: number) => inner.update(race, seconds)),
    click: safely(() => inner.click()),
    fanfare: safely((good: boolean) => inner.fanfare(good)),
    dispose: safely(() => inner.dispose()),
    get musicVolume() {
      return inner.musicVolume;
    },
    setMusicVolume: inner.setMusicVolume ? safely((volume: number) => inner.setMusicVolume?.(volume)) : undefined,
    setPaused: inner.setPaused ? safely((paused: boolean) => inner.setPaused?.(paused)) : undefined,
  };
}

function buildAudio(): PausableAudio {
  try {
    return guardAudio(createKartAudio());
  } catch {
    return guardAudio(createSilentAudio());
  }
}

const toEntrant = (racer: Racer): CupEntrant => ({ id: racer.id, name: racer.name, toy: racer.toy, isPlayer: racer.isPlayer });

/** How a racer's finish is shown: their time, or that they didn't make it. */
const finishText = (racer: Racer): string => (racer.finishedAt === null ? "didn't finish" : formatTime(racer.finishedAt));

export function createKartGame(onResult?: () => void): HTMLElement {
  const container = document.createElement("section");
  container.className = "panel game";
  container.innerHTML = `
    <div class="game-header">
      <h2>Karts</h2>
      <p class="game-stats" aria-live="polite"></p>
      <button type="button" class="kart-pause-button" hidden>Pause</button>
    </div>
  `;
  const stats = container.querySelector<HTMLParagraphElement>(".game-stats")!;
  const pauseButton = container.querySelector<HTMLButtonElement>(".kart-pause-button")!;

  migrateBestLap(localStorage);
  let choices: MenuChoices = loadChoices(localStorage);
  let flow: FlowState = initialFlow(choices);
  const audio = buildAudio();

  const game = createGameCanvas(VIEW_WIDTH, VIEW_HEIGHT);
  const stage = document.createElement("div");
  stage.className = "game-stage";
  const status = document.createElement("p");
  status.className = "game-status";
  status.textContent = "Setting up the track…";
  const card = document.createElement("div");
  card.className = "game-setup kart-card-screen";
  stage.append(game.canvas, card, status);
  container.append(stage);

  // The 3D view loads on its own, since it needs a lot of code; a race can't start until it's ready.
  let scene: KartScene | null = null;
  let sceneTrackId: string | null = null;
  let sceneModule: Promise<typeof import("./kartScene")> | null = null;
  let latestRequest = 0;
  let starting = false;

  let def: TrackDef = trackById(flow.trackId);
  let track: Track = buildTrackFor(def);
  let paths: TrackPaths = buildTrackPaths(track);
  let race: Race = makeRace();
  let hud: HudState = createHudState(bestOf(def.id));
  let clock = 0;
  let notice: { text: string; age: number } | null = null;
  let resultsIn: number | null = null;
  const pressed: Record<Control, boolean> = { left: false, right: false, up: false, down: false, drift: false, item: false };
  let itemRequested = false;

  function makeRace(): Race {
    return createRace(track, choices.driver, Math.random, def.laps, { difficulty: choices.difficulty });
  }

  function bestOf(trackId: string): number {
    return loadBest(bestLapKey(trackId), 0);
  }

  function releaseControls(): void {
    for (const control of Object.keys(pressed) as Control[]) pressed[control] = false;
    itemRequested = false;
  }

  // ---- The card over the track: the menu, results, and pause. ----

  function showCard(nodes: HTMLElement[], focusMain = true): void {
    card.replaceChildren(...nodes);
    card.hidden = false;
    card.scrollTop = 0;
    if (focusMain) card.querySelector<HTMLButtonElement>(".game-start")?.focus({ preventScroll: true });
  }

  function hideCard(): void {
    card.hidden = true;
    card.replaceChildren();
  }

  function showMenu(): void {
    const menu = createKartMenu({
      choices,
      audio,
      bestLapMs: bestOf,
      onChange: (next) => {
        choices = next;
        saveChoices(localStorage, choices);
        // The karts waiting behind the card follow the choice: the track, the driver, and the rivals.
        void showTrack(previewTrackId(choices));
      },
      onPlay: () => {
        audio.resume();
        audio.click();
        menu.setPlay("Loading…", false);
        const action: FlowAction = { type: "play", choices };
        void launchRace(flow.screen === "menu" ? previewTrackId(choices) : flow.trackId, action, () => menu.setPlay("Play", true));
      },
    });
    showCard([menu.element], false);
  }

  /** The labelled buttons that every end-of-race screen can offer. */
  const quitAction = (label = "Back to menu"): CardAction => ({ label, onClick: () => backToMenu() });

  function showRaceEnd(): void {
    const order = standings(race);
    const me = race.racers.find((racer) => racer.isPlayer)!;
    const place = order.indexOf(me) + 1;
    const lap = bestLapOf(me);
    const lapNote = lap === null ? "No full laps this time." : `Your best lap: ${formatTime(lap)}`;
    const rows: ResultRow[] = order.map((racer, index) => ({
      place: index + 1,
      name: racer.isPlayer ? "You" : racer.name,
      toy: racer.toy,
      isPlayer: racer.isPlayer,
      time: finishText(racer),
    }));
    const raceTitle = me.finishedAt === null ? "Race over" : place === 1 ? "You won!" : `You finished ${ordinal(place)}!`;
    const cup = flow.cup;

    if (flow.screen === "results" || cup === null) {
      showCard(
        createScreen(raceTitle, `${def.name}. ${lapNote}`, [createPodium(rows.slice(0, 3)), createResultsList(rows)], [
          { label: "Race again", primary: true, onClick: () => void launchRace(def.id, { type: "play", choices }) },
          quitAction(),
        ]),
      );
      return;
    }

    const standingsNow = cupStandings(cup);
    if (flow.screen === "podium") {
      const winner = cupWinner(cup);
      const myRow = standingsNow.find((row) => row.entrant.isPlayer)!;
      const trophy = trophyFor(myRow.place);
      const trophyNote = trophy ? `You take home the ${trophy} trophy with ${myRow.points} points.` : `You finished ${ordinal(myRow.place)} with ${myRow.points} points.`;
      const title = winner?.isPlayer ? "You won the cup!" : `${winner?.name ?? "Someone"} won the cup`;
      showCard(
        createScreen(title, trophyNote, [createPodium(standingsNow.slice(0, 3).map((row) => ({ name: row.entrant.name, toy: row.entrant.toy, isPlayer: row.entrant.isPlayer }))), createCupTable(standingsNow, false)], [
          { label: "New cup", primary: true, onClick: () => void launchRace(previewTrackId({ ...choices, mode: "grandprix" }), { type: "newCup", choices }) },
          quitAction(),
        ]),
      );
      return;
    }

    const earned = pointsForPlace(place, cup.pointsTable);
    const upNext = trackById(cup.trackIds[cup.results.length]);
    const pointsRows = rows.map((row) => ({ ...row, points: pointsForPlace(row.place, cup.pointsTable) }));
    showCard(
      createScreen(raceTitle, `Race ${cup.results.length} of ${cup.trackIds.length} done. You earned ${earned} points. ${lapNote}`, [createResultsList(pointsRows), createCupTable(standingsNow)], [
        { label: `Next race: ${upNext.name}`, primary: true, onClick: () => void launchRace(upNext.id, { type: "nextRace" }) },
        quitAction("Quit cup"),
      ]),
    );
  }

  // ---- Showing a track, with the 3D scene loading on its own. ----

  type TrackStatus = "ready" | "superseded" | "failed";

  /** Puts the karts on the grid of a track, loading its 3D scene. Asking again before it finishes replaces the earlier ask. */
  async function showTrack(trackId: string): Promise<TrackStatus> {
    const request = ++latestRequest;
    if (def.id !== trackId) {
      def = trackById(trackId);
      track = buildTrackFor(def);
      paths = buildTrackPaths(track);
    }
    race = makeRace();
    hud = createHudState(bestOf(def.id));
    if (scene && sceneTrackId === def.id) {
      scene.setRace(race);
      return "ready";
    }
    try {
      sceneModule ??= import("./kartScene");
      const { createKartScene } = await sceneModule;
      if (request !== latestRequest) return "superseded";
      const old = scene;
      scene = null;
      sceneTrackId = null;
      old?.canvas.remove();
      old?.dispose();
      const created = createKartScene(track, def.theme);
      created.setRace(race);
      stage.prepend(created.canvas);
      scene = created;
      sceneTrackId = def.id;
      status.remove();
      return "ready";
    } catch {
      if (request !== latestRequest) return "superseded";
      status.textContent = "The 3D race can't run on this device or browser.";
      stage.append(status);
      hideCard();
      return "failed";
    }
  }

  /**
   * Loads the track, then starts the race on it. `action` is the screen change to make once the track is ready; it is
   * only made then, so a slow load can't leave the game on the wrong screen. A second ask while one is loading is ignored.
   */
  async function launchRace(trackId: string, action: FlowAction, onNotStarted?: () => void): Promise<void> {
    if (starting) return;
    starting = true;
    try {
      const result = await showTrack(trackId);
      if (result !== "ready") return;
      const next = flowReducer(flow, action);
      if (next === flow) {
        onNotStarted?.();
        return;
      }
      flow = next;
      beginRace();
    } finally {
      starting = false;
    }
  }

  /** Called as the race screen appears: fresh memory for the HUD, the music, and no keys held. */
  function beginRace(): void {
    def = trackById(flow.trackId);
    hud = createHudState(bestOf(def.id));
    notice = null;
    resultsIn = null;
    releaseControls();
    hideCard();
    audio.resume();
    audio.setPaused?.(false);
    audio.startMusic(def.id);
    pauseButton.hidden = false;
    showStats();
  }

  // ---- Pausing, finishing, and leaving. ----

  function pause(): void {
    const next = flowReducer(flow, { type: "pause" });
    if (next === flow) return;
    flow = next;
    releaseControls();
    audio.setPaused?.(true);
    pauseButton.hidden = true;
    showCard(
      createPauseScreen([
        { label: "Resume", primary: true, onClick: () => resume() },
        { label: "Restart", onClick: () => void launchRace(def.id, { type: "restart" }) },
        quitAction("Quit to menu"),
      ]),
    );
    showStats();
  }

  function resume(): void {
    const next = flowReducer(flow, { type: "resume" });
    if (next === flow) return;
    flow = next;
    releaseControls();
    audio.setPaused?.(false);
    hideCard();
    pauseButton.hidden = false;
    showStats();
  }

  function backToMenu(): void {
    flow = flowReducer(flow, { type: "quit" });
    releaseControls();
    audio.setPaused?.(false);
    audio.stopMusic();
    pauseButton.hidden = true;
    resultsIn = null;
    notice = null;
    void showTrack(previewTrackId(choices));
    showMenu();
    showStats();
  }

  function finishRace(): void {
    const order = standings(race);
    const result: CupRaceResult = { trackId: def.id, finishers: order.map(toEntrant) };
    const next = flowReducer(flow, { type: "raceFinished", result });
    // Already finished (or paused, or at the menu): nothing to do, so the results can never show twice.
    if (next === flow) return;
    flow = next;
    resultsIn = null;
    releaseControls();
    pauseButton.hidden = true;
    if (hud.bestLapMs > 0 && (bestOf(def.id) === 0 || hud.bestLapMs < bestOf(def.id))) saveBest(bestLapKey(def.id), hud.bestLapMs);
    const me = race.racers.find((racer) => racer.isPlayer)!;
    if (order[0] === me && me.finishedAt !== null) {
      noteKartWin();
      onResult?.();
    }
    let good = order.indexOf(me) < 2 && me.finishedAt !== null;
    if (flow.screen === "podium" && flow.cup) {
      const mine = cupStandings(flow.cup).find((row) => row.entrant.isPlayer);
      good = mine !== undefined && mine.place <= 2;
    }
    audio.stopMusic();
    audio.fanfare(good);
    showRaceEnd();
    showStats();
  }

  // ---- On-screen buttons for phones and tablets. ----

  const touchControls = document.createElement("div");
  touchControls.className = "touch-controls kart-touch";
  touchControls.innerHTML = `
    <div class="kart-touch-group">
      <button type="button" data-control="left">Left</button>
      <button type="button" data-control="right">Right</button>
      <button type="button" data-action="pause">Pause</button>
    </div>
    <div class="kart-touch-group">
      <button type="button" data-control="down">Brake</button>
      <button type="button" data-control="drift">Drift</button>
      <button type="button" data-control="item">Item</button>
      <button type="button" data-control="up" class="kart-gas">Gas</button>
    </div>
  `;
  container.append(touchControls);

  function press(control: Control, down: boolean): void {
    pressed[control] = down;
    if (control === "item" && down) itemRequested = true;
  }

  for (const button of touchControls.querySelectorAll<HTMLButtonElement>("button[data-control]")) {
    const control = button.dataset.control as Control;
    const set = (down: boolean) => (event: Event) => {
      event.preventDefault();
      if (flow.screen === "racing" || !down) press(control, down);
    };
    button.addEventListener("pointerdown", set(true));
    for (const end of ["pointerup", "pointerleave", "pointercancel"]) button.addEventListener(end, set(false));
    button.addEventListener("contextmenu", (event) => event.preventDefault());
  }
  touchControls.querySelector<HTMLButtonElement>("[data-action='pause']")!.addEventListener("click", pause);
  pauseButton.addEventListener("click", pause);

  // Keyboard, only while the race is on screen and you're not typing somewhere.
  window.addEventListener("keydown", (event) => {
    if (!container.isConnected || (flow.screen !== "racing" && flow.screen !== "paused")) return;
    if ((event.target as HTMLElement).closest?.("input, textarea, select, [contenteditable]")) return;
    const key = event.key.toLowerCase();
    if (PAUSE_KEYS.includes(key)) {
      event.preventDefault();
      if (event.repeat) return;
      if (flow.screen === "racing") pause();
      else resume();
      return;
    }
    const control = KEYS[key];
    if (!control || flow.screen !== "racing") return;
    event.preventDefault();
    if (!event.repeat) press(control, true);
  });
  window.addEventListener("keyup", (event) => {
    const control = KEYS[event.key.toLowerCase()];
    if (control) pressed[control] = false;
  });
  // Looking away from the race pauses it, and lets go of every key so none is stuck down when you come back.
  window.addEventListener("blur", () => {
    releaseControls();
    if (container.isConnected) pause();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      releaseControls();
      pause();
    }
  });
  // Switching to another tab of the app takes this game off the page without any event, so notice that here.
  window.setInterval(() => {
    if (!container.isConnected) pause();
  }, 500);

  const playerInput = (): KartInput => ({
    throttle: (pressed.up ? 1 : 0) - (pressed.down ? 1 : 0),
    steer: (pressed.right ? 1 : 0) - (pressed.left ? 1 : 0),
    drift: pressed.drift,
  });

  function showStats(): void {
    const best = bestOf(def.id);
    const bestText = best > 0 ? ` · Best lap ${formatTime(best / 1000)}` : "";
    if (flow.screen === "racing" || flow.screen === "paused") {
      const me = race.racers.find((racer) => racer.isPlayer)!;
      const cup = flow.cup ? `Race ${raceNumber(flow.cup)}/${flow.cup.trackIds.length} · ` : "";
      stats.textContent =
        flow.screen === "paused"
          ? `${cup}${def.name} · Paused`
          : race.phase === "countdown"
            ? `${cup}${def.name} · Get ready…`
            : `${cup}${def.name} · Lap ${Math.min(race.laps, me.lapsDone + 1)}/${race.laps} · ${formatTime(race.clock)}${bestText}`;
    } else {
      stats.textContent = flow.screen === "menu" ? "Race against three computer racers" : `${def.name}${bestText}`;
    }
  }

  game.loop((seconds) => {
    clock += seconds;
    if (flow.screen === "racing") {
      updateRace(race, playerInput(), itemRequested, seconds);
      itemRequested = false;
      updateHud(hud, race, seconds);
      for (const note of race.notes) if (note !== "Final lap!") notice = { text: note, age: 0 };
      race.notes.length = 0;
      audio.update(race, seconds);
      race.events.length = 0;
      const me = race.racers.find((racer) => racer.isPlayer)!;
      if (me.finishedAt !== null && resultsIn === null) resultsIn = RESULTS_DELAY_SECONDS;
      if (resultsIn !== null) resultsIn -= seconds;
      if (race.phase === "finished" || (resultsIn !== null && resultsIn <= 0)) finishRace();
    }
    if (notice && flow.screen !== "paused") {
      notice.age += seconds;
      if (notice.age > 1.6) notice = null;
    }
    scene?.render(race, seconds, clock);
    if (flow.screen === "menu") game.context.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    else drawHud(game.context, race, paths, notice, hud);
    showStats();
  });

  // The karts wait on the grid behind the menu while the first track's 3D scene loads.
  void showTrack(flow.trackId);
  showMenu();
  showStats();

  return container;
}
