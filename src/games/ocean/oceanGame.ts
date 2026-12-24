// The "Gulp" tab: a start card, the first-person game with its HUD, the trading panel, pause and the ending.
// This file runs the screens and the frame loop; the rules, the 3D picture, walking and the sounds live beside it.

import { noteGameFinished } from "../../gameResults";
import "./ocean.css";
import { createMenuGroup, type MenuGroup } from "../menuGroup";
import { createOceanAudio } from "./oceanAudio";
import { createOceanControls } from "./oceanControls";
import { button, element, formatCoins, icon, treasureName, type IconName } from "./oceanDom";
import { drinkPace } from "./oceanPace";
import { oceanRules } from "./oceanRules";
import { createOceanScene } from "./oceanScene";
import { createShopPanel } from "./oceanShop";
import { MERCHANT_STALL, PLUG } from "./oceanTerrain";
import type { OceanAudio, OceanControls, OceanSave, OceanScene, OceanView, Point, Spot, Straw, Treasure } from "./oceanTypes";

type Phase = "menu" | "playing" | "paused" | "shop" | "ending";

/** A long frame (a hidden tab, a hiccup) never advances the game by more than this. */
const MAX_FRAME_SECONDS = 0.1;
const SAVE_EVERY_SECONDS = 5;
const EYE_HEIGHT = 1.6;
const MESSAGE_SECONDS = 2.5;
const MAX_MESSAGES = 4;
const SOUND_KEY = "busy.oceanSound";

/** The How to play rows, as on the other games: the keys to press (none for a tip), and what happens. */
const HOW_TO_PLAY: [string[], string][] = [
  [["W", "A", "S", "D"], "Walk (the arrow keys work too)"],
  [["Shift"], "Hold to sprint"],
  [["Space"], "Jump"],
  [["F"], "Hold to slurp (holding the mouse button works too)"],
  [["E"], "Trade at the stall, or pull the plug"],
  [["Esc"], "Pause"],
  [[], "Move the mouse to look around"],
  [[], "Walk over treasure to pick it up, then sell it for better straws"],
];

/** Everything that only exists while the 3D game is on screen. */
interface Stage {
  scene: OceanScene;
  controls: OceanControls;
  view: HTMLElement;
  progress: HTMLElement;
  progressFill: HTMLElement;
  percent: HTMLElement;
  seaDown: HTMLElement;
  coins: HTMLElement;
  bag: HTMLElement;
  straw: HTMLElement;
  crosshair: HTMLElement;
  hint: HTMLElement;
  messages: HTMLElement;
  stallPointer: Pointer;
  plugPointer: Pointer;
  tradeButton: HTMLButtonElement;
  plugButton: HTMLButtonElement;
  loading: HTMLElement;
  warning: HTMLElement;
  overlay: HTMLElement;
  resizeWatcher: ResizeObserver | null;
}

interface Pointer {
  element: HTMLElement;
  arrow: HTMLElement;
  text: HTMLElement;
}

/** Writes only when the words change, so the HUD isn't rebuilt (or re-announced) every frame. */
function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

/**
 * Four decimal places, because the whole lagoon is so big that fewer would sit still for seconds at a time at the start.
 * Rounded down, so it never says 100% while there's still water.
 */
function formatPercent(fraction: number): string {
  if (fraction >= 1) return "100%";
  return `${(Math.floor(fraction * 1_000_000 + 1e-6) / 10_000).toFixed(4)}%`;
}

function formatTime(seconds: number): string {
  const whole = Math.floor(seconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  return hours > 0 ? `${hours} h ${minutes} min` : `${minutes} min ${whole % 60} s`;
}

function hasProgress(save: OceanSave): boolean {
  return save.finished || save.drunk > 0 || save.coins > 0 || save.straw > 0 || save.collected.length > 0;
}

function feetOf(view: OceanView): Point {
  return { x: view.position.x, y: view.position.y - EYE_HEIGHT, z: view.position.z };
}

function loadSoundSetting(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

function storeSoundSetting(on: boolean): void {
  try {
    localStorage.setItem(SOUND_KEY, on ? "on" : "off");
  } catch {
    // Remembering the sound choice is just a convenience.
  }
}

function buildPointer(className: string): Pointer {
  const node = element("div", `ocean-pointer ${className}`);
  const arrow = icon("arrow", "ocean-pointer-arrow");
  const text = element("span");
  node.append(arrow, text);
  return { element: node, arrow, text };
}

/** Turns the arrow toward a place: straight up means it's ahead of you. */
function aimPointer(pointer: Pointer, name: string, view: OceanView, to: Spot): void {
  const dx = to.x - view.position.x;
  const dz = to.z - view.position.z;
  const turn = Math.atan2(dx, -dz) - view.yaw;
  const wrapped = Math.atan2(Math.sin(turn), Math.cos(turn));
  pointer.arrow.style.transform = `rotate(${Math.round((wrapped * 180) / Math.PI)}deg)`;
  setText(pointer.text, `${name} ${Math.round(Math.hypot(dx, dz))} m`);
}

/** Writes a hint, drawing the keys it mentions (E and F) as keyboard keys. */
function setHint(node: HTMLElement, text: string): void {
  if (node.textContent === text) return;
  const parts = text.split(/\b([EF])\b/);
  // Splitting on the key letters leaves them at the odd positions.
  node.replaceChildren(...parts.map((part, index) => (index % 2 ? element("kbd", undefined, part) : document.createTextNode(part))));
}

/** A treasure hoard and a sleepy little octopus. Fixed drawing, no outside data. */
const ENDING_ART = `
<svg viewBox="0 0 320 170" role="img" aria-label="A glowing treasure chest and a sleepy little octopus">
  <circle class="ocean-art-glow" cx="105" cy="105" r="70" />
  <path fill="#9a5b2a" d="M60 105h90v48H60z" />
  <path fill="#b8732f" d="M60 105q0-34 45-34t45 34z" />
  <path fill="#ffd23f" d="M60 101h90v10H60zM98 96h14v26H98z" />
  <g fill="#ffe477"><circle cx="74" cy="96" r="7" /><circle cx="90" cy="92" r="8" /><circle cx="125" cy="94" r="8" /><circle cx="138" cy="98" r="6" /></g>
  <g class="ocean-art-creature">
    <g fill="none" stroke="#f28fb1" stroke-width="11" stroke-linecap="round">
      <path d="M205 130q-22 8-20 24" /><path d="M222 136q-10 14-2 22" /><path d="M244 136q10 14 2 22" /><path d="M261 130q22 8 20 24" />
    </g>
    <ellipse cx="233" cy="108" rx="40" ry="36" fill="#f7a8c4" />
    <g fill="none" stroke="#4a2340" stroke-width="3" stroke-linecap="round"><path d="M214 108q6 6 12 0" /><path d="M240 108q6 6 12 0" /></g>
    <ellipse cx="233" cy="123" rx="5" ry="6" fill="#4a2340" />
  </g>
  <g class="ocean-art-snooze" fill="currentColor" font-weight="800"><text x="272" y="74" font-size="16">z</text><text x="286" y="56" font-size="20">z</text><text x="299" y="34" font-size="26">z</text></g>
</svg>`;

export function createOceanGame(onResult?: () => void): HTMLElement {
  const root = element("section", "game ocean");

  let phase: Phase = "menu";
  let save: OceanSave = oceanRules.loadSave();
  let soundOn = loadSoundSetting();
  let stage: Stage | null = null;
  let audio: OceanAudio | null = null;
  let watcher: MutationObserver | null = null;
  let frameId: number | null = null;
  let lastFrameAt = 0;
  let unsaved = false;
  let sinceStored = 0;
  let saveFailed = false;
  let feet: Point = { x: 0, y: 0, z: 0 };
  const messages: { node: HTMLElement; age: number }[] = [];

  const currentStraw = (): Straw => oceanRules.STRAWS[save.straw];

  // ---------- saving ----------

  function change(next: OceanSave): void {
    if (next === save) return;
    save = next;
    unsaved = true;
  }

  /** Only writes when something changed, so a long-paused game never overwrites newer progress. */
  function persist(): void {
    sinceStored = 0;
    if (!unsaved) return;
    oceanRules.storeSave(save);
    // storeSave stays quiet when storage is blocked or full, so read it back: nobody should lose a long game unawares.
    const stored = oceanRules.loadSave();
    saveFailed = stored.playSeconds !== save.playSeconds || stored.drunk !== save.drunk || stored.coins !== save.coins;
    unsaved = saveFailed;
    if (stage) stage.warning.hidden = !saveFailed;
  }

  // ---------- start card ----------

  function soundButton(): HTMLButtonElement {
    const node = button("", "secondary ocean-sound", () => {
      soundOn = !soundOn;
      storeSoundSetting(soundOn);
      audio?.setEnabled(soundOn);
      show();
    });
    function show(): void {
      node.textContent = soundOn ? "Sound: on" : "Sound: off";
      node.setAttribute("aria-pressed", String(soundOn));
    }
    show();
    return node;
  }

  function howToPlay(): MenuGroup {
    const card = element("div", "game-howto");
    const list = element("ul");
    for (const [keys, what] of HOW_TO_PLAY) {
      const keyBox = element("span", "game-howto-keys");
      keyBox.append(...keys.map((key) => element("kbd", undefined, key)));
      const row = element("li");
      row.append(keyBox, element("span", undefined, what));
      list.append(row);
    }
    card.append(list);
    return createMenuGroup("How to play", [card]);
  }

  /** The round "?" in the corner of the start card: it opens How to play, and closes it when pressed again. */
  function helpButton(group: MenuGroup): HTMLButtonElement {
    const node = button("?", "game-help", () => group.setOpen(!group.element.open));
    node.setAttribute("aria-label", "How to play");
    node.setAttribute("aria-expanded", "false");
    group.element.addEventListener("toggle", () => node.setAttribute("aria-expanded", String(group.element.open)));
    return node;
  }

  function showMenu(): void {
    phase = "menu";
    save = oceanRules.loadSave();
    unsaved = false;
    const backdrop = element("div", "ocean-backdrop");
    const card = element("div", "ocean-card");
    const resuming = hasProgress(save);
    const play = button(resuming ? "Continue" : "Play", "ocean-primary", () => {
      if (save.finished) {
        watch();
        showEnding();
      } else startPlaying();
    });
    const howTo = howToPlay();
    card.append(
      helpButton(howTo),
      element("h2", "ocean-title", "Gulp"),
      element("p", "ocean-lead", "Drink the whole sea through a straw, sell the treasure you uncover, and pull the plug at the bottom."),
    );
    if (resuming) {
      const drunk = formatPercent(oceanRules.fractionDrunk(save));
      card.append(element("p", "ocean-saved", `Saved: ${drunk} drunk · ${formatCoins(save.coins)}`));
    }
    const choices = element("div", "ocean-actions");
    choices.append(play);
    if (resuming) {
      const startOver = button("Start over", "secondary", () => confirmStartOver(choices, startOver));
      choices.append(startOver);
    }
    card.append(
      choices,
      element("p", "ocean-note", "Progress saves automatically on this device."),
      howTo.element,
      soundButton(),
    );
    backdrop.append(card);
    root.replaceChildren(backdrop);
  }

  function confirmStartOver(choices: HTMLElement, startOver: HTMLButtonElement): void {
    const confirm = element("div", "ocean-confirm");
    confirm.setAttribute("role", "alertdialog");
    confirm.setAttribute("aria-label", "Start over");
    const keep = button("Keep my progress", "ocean-primary", () => {
      confirm.replaceWith(choices);
      startOver.focus();
    });
    const erase = button("Yes, start over", "secondary", () => {
      oceanRules.clearSave();
      showMenu();
    });
    const actions = element("div", "ocean-actions");
    actions.append(keep, erase);
    confirm.append(element("p", undefined, "Erase your progress and start again with a full lagoon?"), actions);
    choices.replaceWith(confirm);
    keep.focus();
  }

  function showUnavailable(): void {
    const backdrop = element("div", "ocean-backdrop");
    const card = element("div", "ocean-card");
    card.setAttribute("role", "alert");
    card.append(
      element("h2", "ocean-title", "3D isn't available"),
      element("p", "ocean-lead", "This game needs 3D graphics, and this browser couldn't start them. Try an up-to-date Chrome, Edge, Firefox or Safari on a computer, or reload the page. Your progress is safe."),
      button("Back to menu", "ocean-primary", leaveGame),
    );
    backdrop.append(card);
    root.replaceChildren(backdrop);
  }

  // ---------- the game screen ----------

  function buildStage(scene: OceanScene): Stage {
    const box = element("div", "ocean-stage");
    // Walking and pointer lock belong to this layer only, so clicks on the buttons above it never reach the controls.
    const view = element("div", "ocean-view");
    view.tabIndex = -1;
    view.setAttribute("aria-label", "The lagoon");
    view.append(scene.canvas);
    // If the browser refused to capture the mouse (say, right after Esc), clicking the view asks again.
    view.addEventListener("click", () => {
      if (phase === "playing") stage?.controls.enable();
    });

    const hud = element("div", "ocean-hud");
    const top = element("div", "ocean-top");
    const meter = element("div", "ocean-meter");
    const label = element("div", "ocean-meter-label");
    const percent = element("strong", "ocean-percent");
    label.append(element("span", undefined, "Ocean drunk"), percent);
    const progress = element("div", "ocean-progress");
    progress.setAttribute("role", "progressbar");
    progress.setAttribute("aria-label", "Ocean drunk");
    progress.setAttribute("aria-valuemin", "0");
    progress.setAttribute("aria-valuemax", "100");
    const progressFill = element("div", "ocean-progress-fill");
    progress.append(progressFill);
    meter.append(label, progress);

    const stats = element("div", "ocean-stats");
    const stat = (name: string, drawing: IconName): HTMLElement => {
      const item = element("span", `ocean-stat ocean-stat-${drawing}`);
      const value = element("strong");
      item.append(icon(drawing), element("span", "ocean-stat-name", `${name} `), value);
      stats.append(item);
      return value;
    };
    const seaDown = stat("Sea down", "depth");
    const coins = stat("Coins", "coin");
    const bag = stat("Bag", "bag");
    const straw = stat("Straw", "straw");

    const pointers = element("div", "ocean-pointers");
    const stallPointer = buildPointer("ocean-pointer-stall");
    const plugPointer = buildPointer("ocean-pointer-plug");
    plugPointer.element.hidden = true;
    pointers.append(stallPointer.element, plugPointer.element);

    const messageList = element("div", "ocean-messages");
    messageList.setAttribute("role", "status");

    const bottom = element("div", "ocean-bottom");
    const warning = element("p", "ocean-warning", "Couldn't save your progress. Check that this browser allows storage.");
    warning.setAttribute("role", "alert");
    warning.hidden = !saveFailed;
    const tradeButton = button("Trade (E)", "ocean-primary", openShop);
    const plugButton = button("Pull the plug (E)", "ocean-primary", openPlug);
    tradeButton.hidden = true;
    plugButton.hidden = true;
    const hint = element("p", "ocean-hint");
    hint.setAttribute("aria-live", "polite");
    bottom.append(warning, tradeButton, plugButton, hint);
    // Progress and belongings sit in one corner; pause and the direction markers in the other.
    const status = element("div", "ocean-status");
    status.append(meter, stats);
    const side = element("div", "ocean-side");
    const pauseButton = button("Pause", "ocean-hud-button", pause);
    pauseButton.prepend(icon("pause"));
    side.append(pauseButton, pointers, messageList);
    top.append(status, side);
    hud.append(top, bottom);

    const crosshair = element("div", "ocean-crosshair");
    crosshair.setAttribute("aria-hidden", "true");
    const loading = element("p", "ocean-loading", "Filling the lagoon…");
    const overlay = element("div", "ocean-overlay");
    overlay.hidden = true;

    box.append(view, crosshair, hud, loading, overlay);
    root.replaceChildren(box);

    const controls = createOceanControls({ element: view, onRelease: pause, obstacles: scene.obstacles });
    const resizeWatcher = typeof ResizeObserver === "function" ? new ResizeObserver(fitCanvas) : null;
    resizeWatcher?.observe(view);
    return {
      scene, controls, view, progress, progressFill, percent, seaDown, coins, bag, straw, crosshair, hint,
      messages: messageList, stallPointer, plugPointer, tradeButton, plugButton, loading, warning, overlay, resizeWatcher,
    };
  }

  function fitCanvas(): void {
    if (!stage) return;
    const { clientWidth, clientHeight } = stage.view;
    if (clientWidth > 0 && clientHeight > 0) stage.scene.resize(clientWidth, clientHeight);
  }

  function startPlaying(): void {
    endSession();
    save = oceanRules.loadSave();
    unsaved = false;
    sinceStored = 0;
    let scene: OceanScene | null = null;
    try {
      scene = createOceanScene();
    } catch {
      // Shown to the player as the same "3D isn't available" screen.
    }
    if (!scene?.available) {
      scene?.dispose();
      showUnavailable();
      return;
    }
    stage = buildStage(scene);
    audio = createOceanAudio();
    audio.setEnabled(soundOn);
    watch();
    fitCanvas();
    stage.controls.reset();
    feet = feetOf(stage.controls.view);
    phase = "playing";
    updateHud(stage.controls.view, false, false);
    // Pointer lock needs a user gesture, so the controls are enabled right here, from the click.
    takeControl();
    runLoop();
  }

  /** Hands the keyboard and mouse to the game. Focus leaves the buttons so Space jumps and doesn't press one. */
  function takeControl(): void {
    if (!stage) return;
    stage.view.focus();
    stage.controls.enable();
  }

  /** Stops walking, the frame loop and the slurping noise, for any screen that sits over the game. */
  function holdGame(): void {
    stopLoop();
    stage?.controls.disable();
    audio?.slurp(false, currentStraw().swirl);
    persist();
  }

  function hintFor(drinking: boolean, canReach: boolean, plugReady: boolean): string {
    if (plugReady) return "Press E to pull the plug";
    if (oceanRules.fractionDrunk(save) >= 1) return "The lagoon is empty! Follow the arrow to the plug";
    if (oceanRules.nearStall(feet)) return "Press E to trade";
    if (drinking) return canReach ? "Slurping…" : "Too far: walk closer to the water, and look at it";
    const next = oceanRules.nextStraw(save);
    const bagValue = oceanRules.bagValue(save);
    if (next && bagValue > 0 && save.coins + bagValue >= next.price) {
      return `Find the stall to sell your treasure: you can afford the ${next.name}`;
    }
    if (canReach) return "Hold click or F to slurp";
    if (oceanRules.uncoveredTreasure(save).length > 0) return "Treasure is showing! Walk over it to pick it up";
    return "Walk to the water's edge and look at it to slurp";
  }

  function updateHud(view: OceanView, drinking: boolean, canReach: boolean): void {
    if (!stage) return;
    const fraction = oceanRules.fractionDrunk(save);
    const drained = fraction >= 1;
    const shown = formatPercent(fraction);
    setText(stage.percent, shown);
    stage.progress.setAttribute("aria-valuenow", String(parseFloat(shown)));
    stage.progressFill.style.width = shown;
    setText(stage.seaDown, `${Math.abs(oceanRules.waterLevel(save)).toFixed(2)} m`);
    setText(stage.coins, String(save.coins));
    setText(stage.bag, formatCoins(oceanRules.bagValue(save)));
    setText(stage.straw, currentStraw().name);
    stage.crosshair.dataset.reach = String(canReach);
    const plugReady = oceanRules.canOpenPlug(save, feet);
    setHint(stage.hint, hintFor(drinking, canReach, plugReady));
    stage.tradeButton.hidden = !oceanRules.nearStall(feet);
    stage.plugButton.hidden = !plugReady;
    aimPointer(stage.stallPointer, "Stall", view, MERCHANT_STALL);
    stage.plugPointer.element.hidden = !drained;
    if (drained) aimPointer(stage.plugPointer, "Plug", view, PLUG);
  }

  function announce(treasure: Treasure): void {
    if (!stage) return;
    const node = element("p", "ocean-message");
    node.append(icon("coin"), element("span", undefined, `${treasureName(treasure)} +${treasure.value}`));
    stage.messages.append(node);
    messages.push({ node, age: 0 });
    while (messages.length > MAX_MESSAGES) messages.shift()?.node.remove();
  }

  function ageMessages(dt: number): void {
    for (const message of messages) message.age += dt;
    while (messages.length > 0 && messages[0].age >= MESSAGE_SECONDS) messages.shift()?.node.remove();
  }

  // ---------- the frame loop ----------

  function runLoop(): void {
    if (frameId !== null) return;
    lastFrameAt = performance.now();
    frameId = requestAnimationFrame(frame);
  }

  function stopLoop(): void {
    if (frameId !== null) cancelAnimationFrame(frameId);
    frameId = null;
  }

  function frame(): void {
    frameId = null;
    if (!root.isConnected) {
      leaveGame();
      return;
    }
    if (root.closest("[hidden]")) {
      pause();
      return;
    }
    const now = performance.now();
    const dt = Math.min(MAX_FRAME_SECONDS, Math.max(0, (now - lastFrameAt) / 1000));
    lastFrameAt = now;
    step(dt);
    // step() can pause the game (the controls may report a released pointer while updating).
    if (phase === "playing") frameId = requestAnimationFrame(frame);
  }

  function step(dt: number): void {
    if (!stage || phase !== "playing") return;
    const { controls, scene } = stage;
    controls.update(dt, oceanRules.waterLevel(save));
    if (phase !== "playing") return;
    const view = controls.view;
    const straw = currentStraw();
    const drained = oceanRules.fractionDrunk(save) >= 1;
    const aim = drained ? null : oceanRules.aimAtWater(view, oceanRules.waterLevel(save), straw.reach);
    const target = controls.drinking ? aim : null;
    // drink() counts its own time, so only the other frames are added here.
    change(target ? oceanRules.drink(save, dt) : { ...save, playSeconds: save.playSeconds + dt });

    feet = feetOf(view);
    const picked = oceanRules.pickUp(save, feet);
    ageMessages(dt);
    if (picked.found.length > 0) {
      change(picked.save);
      for (const treasure of picked.found) {
        announce(treasure);
        scene.sparkle(treasure.position);
      }
      audio?.treasure();
    }

    updateHud(view, controls.drinking, aim !== null);
    const level = oceanRules.waterLevel(save);
    scene.render(
      {
        view,
        waterLevel: level,
        treasures: oceanRules.uncoveredTreasure(save),
        slurpAt: target,
        straw,
        strawIndex: save.straw,
        drained: oceanRules.fractionDrunk(save) >= 1,
      },
      dt,
    );
    stage.loading.hidden = true;
    audio?.slurp(target !== null, straw.swirl, drinkPace(save.straw), straw.id);

    sinceStored += dt;
    // Treasure is saved at once; everything else every few seconds.
    if (picked.found.length > 0 || sinceStored >= SAVE_EVERY_SECONDS) persist();
  }

  // ---------- overlays: pause and trade ----------

  function showOverlay(content: HTMLElement | null): void {
    if (!stage) return;
    stage.overlay.replaceChildren(...(content ? [content] : []));
    stage.overlay.hidden = content === null;
  }

  function dialog(title: string): HTMLElement {
    const panel = element("div", "ocean-panel");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", title);
    panel.append(element("h2", "ocean-panel-title", title));
    return panel;
  }

  function pause(): void {
    if (phase !== "playing") return;
    phase = "paused";
    holdGame();
    const panel = dialog("Paused");
    const resume = button("Resume", "ocean-primary", resumePlaying);
    const actions = element("div", "ocean-actions");
    actions.append(resume, button("Back to menu", "secondary", leaveGame));
    const note = saveFailed ? "Your latest progress couldn't be saved." : "Your progress is saved.";
    panel.append(element("p", undefined, note), actions, howToPlay().element, soundButton());
    showOverlay(panel);
    resume.focus();
  }

  function resumePlaying(): void {
    if (phase !== "paused" && phase !== "shop") return;
    phase = "playing";
    showOverlay(null);
    takeControl();
    runLoop();
  }

  function openShop(): void {
    if (phase !== "playing" || !oceanRules.nearStall(feet)) return;
    phase = "shop";
    holdGame();
    showShop("");
  }

  function showShop(notice: string): void {
    const value = oceanRules.bagValue(save);
    const { panel, close } = createShopPanel({
      coins: save.coins,
      straw: currentStraw(),
      next: oceanRules.nextStraw(save),
      bag: oceanRules.TREASURES.filter((treasure) => save.bag.includes(treasure.id)),
      bagValue: value,
      notice,
      warning: saveFailed ? "Couldn't save your progress." : "",
      onSell: () => {
        change(oceanRules.sellBag(save));
        persist();
        audio?.sell();
        showShop(`Sold your treasure for ${formatCoins(value)}.`);
      },
      onBuy: () => {
        const bought = oceanRules.nextStraw(save);
        change(oceanRules.buyStraw(save));
        persist();
        audio?.upgrade();
        showShop(`You bought the ${bought?.name}!`);
      },
      onClose: resumePlaying,
    });
    showOverlay(panel);
    // Focusing without scrolling keeps the top of the card in view in a short window.
    close.focus({ preventScroll: true });
  }

  // ---------- ending ----------

  function openPlug(): void {
    if (phase !== "playing" || !oceanRules.canOpenPlug(save, feet)) return;
    change({ ...save, finished: true });
    noteGameFinished("gulp");
    onResult?.();
    holdGame();
    disposeStage();
    audio?.victory();
    showEnding();
  }

  function showEnding(): void {
    phase = "ending";
    const backdrop = element("div", "ocean-backdrop ocean-backdrop-ending");
    const card = element("div", "ocean-card");
    const art = element("div", "ocean-art");
    art.innerHTML = ENDING_ART;
    const collected = new Set(save.collected);
    const found = oceanRules.TREASURES.filter((treasure) => collected.has(treasure.id));
    const worth = found.reduce((total, treasure) => total + treasure.value, 0);
    const stats = element("dl", "ocean-compare ocean-summary");
    stats.append(
      element("dt", undefined, "Time played"),
      element("dd", undefined, formatTime(save.playSeconds)),
      element("dt", undefined, "Treasure found"),
      element("dd", undefined, `${found.length} of ${oceanRules.TREASURES.length}, worth ${formatCoins(worth)}`),
    );
    const actions = element("div", "ocean-actions");
    actions.append(
      button("Play again", "ocean-primary", () => {
        oceanRules.clearSave();
        unsaved = false;
        startPlaying();
      }),
      button("Back to menu", "secondary", leaveGame),
    );
    card.append(
      element("h2", "ocean-title", "You drank the whole lagoon!"),
      element("p", "ocean-lead", "You pull the plug. Under it, something is glowing: a hidden hoard, and someone very small beside it."),
      art,
      element("p", "ocean-thanks", "“Thank you,” yawns Pip, a very sleepy little octopus. “All that sloshing kept me up for a hundred years. Share my treasure. I'm going to have a nap.”"),
      stats,
      actions,
      element("p", "ocean-note", "Play again erases this finished game."),
    );
    if (saveFailed) card.append(element("p", "ocean-warning", "Couldn't save that you finished."));
    backdrop.append(card);
    root.replaceChildren(backdrop);
  }

  // ---------- keys, hiding and leaving ----------

  function onKeyDown(event: KeyboardEvent): void {
    if (!root.isConnected || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if ((event.target as Element).closest?.("input, textarea, select, [contenteditable]")) return;
    const key = event.key.toLowerCase();
    if (phase === "playing") {
      if (key === "e") {
        event.preventDefault();
        if (oceanRules.canOpenPlug(save, feet)) openPlug();
        else openShop();
      } else if (key === "escape") pause();
    } else if (phase === "shop" && (key === "e" || key === "escape")) {
      event.preventDefault();
      resumePlaying();
    }
    // Esc never resumes from pause: the same press that frees the mouse can arrive here a moment after pausing.
  }

  function onVisibilityChange(): void {
    if (!document.hidden) return;
    pause();
    persist();
  }

  /** Listens for the page being hidden or closed, and for this game being taken off the page, until it's back at the menu. */
  function watch(): void {
    if (watcher) return;
    watcher = new MutationObserver(() => {
      if (!root.isConnected) leaveGame();
    });
    watcher.observe(document.documentElement, { childList: true, subtree: true });
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", persist);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", fitCanvas);
  }

  function disposeStage(): void {
    if (!stage) return;
    stage.resizeWatcher?.disconnect();
    stage.controls.disable();
    stage.scene.dispose();
    stage = null;
    messages.length = 0;
  }

  function endSession(): void {
    stopLoop();
    persist();
    watcher?.disconnect();
    watcher = null;
    document.removeEventListener("visibilitychange", onVisibilityChange);
    window.removeEventListener("pagehide", persist);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("resize", fitCanvas);
    disposeStage();
    audio?.dispose();
    audio = null;
  }

  /** Saves, frees everything and goes back to the start card. Also what happens when another tab takes the game off the page. */
  function leaveGame(): void {
    endSession();
    showMenu();
  }

  showMenu();
  return root;
}
