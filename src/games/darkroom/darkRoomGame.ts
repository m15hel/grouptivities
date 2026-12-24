// Squish Room's screen: a dim, cozy panel with the buttons, resource rows, fire meter, friends and message log.
// It owns the game loop (a 1-second tick) and saving; the rules live in darkEngine.ts and the words in darkText.ts.

import "./darkRoom.css";
import { confirmDialog } from "../../dialog";
import { noteGameFinished } from "../../gameResults";
import { TOY_IDS } from "../../toyInfo";
import { engine } from "./darkEngine";
import { iconUrl, type IconId } from "./darkIcons";
import { createScene } from "./darkScene";
import { clearSave, loadState, saveState } from "./darkSave";
import { playRoomSound, roomSoundOn, setRoomSoundOn } from "./darkRoomSounds";
import { ROOM_TEXT } from "./darkText";
import type { ButtonId, LogLine, ResourceId, RoomState } from "./darkTypes";

const TICK_MS = 1000;
const AUTOSAVE_MS = 10_000;
const IDLE_LINE_MS = 45_000;
const MAX_LOG_KEPT = 40;
const MAX_LOG_SHOWN = 3;

// A small pixel picture for each button and resource, drawn by the stylesheet (so the words stay clean for screen readers).
/** The buttons are sorted into three labeled groups; a group only shows once it has a button. */
const BUTTON_GROUPS: { id: string; title: string; buttons: ButtonId[] }[] = [
  { id: "camp", title: "Camp", buttons: ["gather", "light", "feed"] },
  { id: "friends", title: "Friends", buttons: ["snack", "sparkle", "hug"] },
  { id: "build", title: "Build", buttons: ["saw", "build", "lantern"] },
];

const BUTTON_ICONS: Record<ButtonId, IconId> = {
  gather: "log",
  light: "flame",
  feed: "flame",
  snack: "cookie",
  sparkle: "sparkle",
  hug: "heart",
  saw: "saw",
  build: "hammer",
  lantern: "lantern",
};
const RESOURCE_ICONS: Record<ResourceId, IconId> = { sticks: "log", warmth: "flame", snacks: "cookie", shinies: "gem", hugs: "heart", planks: "plank" };
/** Gives an element its small pixel picture, which the stylesheet draws in front of it. */
function setIcon(element: HTMLElement, id: IconId): void {
  element.style.setProperty("--room-icon", iconUrl(id));
}
/** The buttons that show what they cost under their name. */
const COST_BUTTONS: ButtonId[] = ["build", "saw", "lantern", "light", "feed"];
const MAX_FIRE = 4;
const MAX_WARMTH = 100;
/** Makes an element with a class name and optional text. */
function make<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

/** Adds the fade-in class so a newly shown piece eases in (the stylesheet skips it under reduced motion). */
function fadeIn(element: HTMLElement): void {
  element.classList.add("room-fade-in");
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Puts `element` at position `index` among its parent's children, moving it only if it isn't there already. */
function placeAt(parent: HTMLElement, element: HTMLElement, index: number): void {
  if (parent.children[index] !== element) parent.insertBefore(element, parent.children[index] ?? null);
}

/** "7 min 5 s" style time for the ending card. */
function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes > 0 ? `${minutes} min ${seconds} s` : `${seconds} s`;
}

interface ButtonView {
  button: HTMLButtonElement;
  label: HTMLElement;
  cost: HTMLElement;
  bar: HTMLElement;
  /** The cooldown end the bar is currently animating toward, so it only restarts for a new cooldown. */
  animatedEnd: number;
}

interface ResourceView {
  row: HTMLElement;
  value: HTMLElement;
}

/** Builds the Squish Room screen and starts its game loop. */
export function createDarkRoomGame(onResult?: () => void): HTMLElement {
  const root = make("section", "room");
  root.setAttribute("aria-label", "Squish Room");

  const startLine = make("p", "room-start", ROOM_TEXT.start);
  const fireMeter = make("div", "room-fire");
  fireMeter.hidden = true;
  fireMeter.setAttribute("role", "img");
  const warmthTrack = make("span", "room-warmth-track");
  warmthTrack.setAttribute("aria-hidden", "true");
  const warmthFill = make("span", "room-warmth-fill");
  warmthTrack.append(warmthFill);
  fireMeter.append(warmthTrack);

  // The room itself: a pixel-art clearing with the fire in the middle and the friends walking about.
  const scene = createScene();
  const stage = make("div", "room-stage");
  stage.append(scene.canvas);

  const resourceList = make("div", "room-resources");
  const groupsWrap = make("div", "room-groups");
  const groupViews = BUTTON_GROUPS.map((group) => {
    const element = make("section", "room-group");
    element.hidden = true;
    const list = make("div", "room-buttons");
    element.append(make("h3", "room-group-title", group.title), list);
    groupsWrap.append(element);
    return { ...group, element, list };
  });
  const endingSlot = make("div", "room-ending-slot");
  const logList = make("ul", "room-log");
  logList.setAttribute("aria-live", "polite");
  // Two small icon buttons above the room picture: sound, and a menu that holds "start over".
  const soundToggle = make("button", "room-tool");
  soundToggle.type = "button";
  const menuButton = make("button", "room-tool", "⋯");
  menuButton.type = "button";
  menuButton.setAttribute("aria-label", "More");
  menuButton.setAttribute("aria-haspopup", "true");
  menuButton.setAttribute("aria-expanded", "false");
  const startOver = make("button", "room-menu-item", "start over");
  startOver.type = "button";
  const menu = make("div", "room-menu");
  menu.hidden = true;
  menu.append(startOver);
  const tools = make("div", "room-tools");
  tools.append(soundToggle, menuButton, menu);
  const header = make("div", "room-header");
  header.append(startLine, tools);
  // Wide screens put the picture on the left and everything to play with on the right, so it all fits on one page.
  const left = make("div", "room-left");
  left.append(header, stage, fireMeter, endingSlot, logList);
  const right = make("div", "room-right");
  right.append(resourceList, groupsWrap);
  const layout = make("div", "room-layout");
  layout.append(left, right);
  root.append(layout);

  const buttonViews = new Map<ButtonId, ButtonView>();
  const resourceViews = new Map<ResourceId, ResourceView>();
  const logViews = new Map<number, HTMLElement>();

  let state: RoomState = loadState(localStorage) ?? engine.createInitialState(Date.now());
  let lastActivity = Date.now();
  let endingDismissed = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  let lastSave = 0;
  let waiting: MutationObserver | null = null;

  /** Saves the game; storage can be full or blocked, and the game should carry on anyway. */
  function save(): void {
    try {
      saveState(localStorage, state);
    } catch {
      // Saving is a bonus. The game keeps running without it.
    }
    lastSave = Date.now();
  }

  /** Marks the progress that deserves an immediate save: a new button, row, friend or the ending. */
  function progressOf(s: RoomState): string {
    return [s.flags.length, Object.keys(s.friends).length, s.seenButtons.length, s.seenResources.length, s.ended].join(",");
  }

  function setState(next: RoomState): void {
    const before = progressOf(state);
    // A friend arriving, or the ending, gets its own sound (one at a time, even after a long time away).
    const newFriend = TOY_IDS.find((id) => next.friends[id] !== undefined && state.friends[id] === undefined);
    if (newFriend) playRoomSound("arrive", newFriend);
    else if (next.ended && !state.ended) {
      playRoomSound("ending");
      scene.effect("confetti");
    }
    const justEnded = next.ended && !state.ended;
    state = next;
    if (progressOf(state) !== before) save();
    if (justEnded) {
      noteGameFinished("room");
      onResult?.();
    }
  }

  function renderButtons(now: number): void {
    const visible = engine.visibleButtons(state);
    for (const [id, view] of buttonViews) {
      if (!visible.includes(id)) {
        view.button.remove();
        buttonViews.delete(id);
      }
    }
    visible.forEach((id) => {
      let view = buttonViews.get(id);
      if (!view) {
        const button = make("button", "room-button");
        button.type = "button";
        setIcon(button, BUTTON_ICONS[id]);
        const bar = make("span", "room-button-bar");
        bar.setAttribute("aria-hidden", "true");
        const label = make("span", "room-button-label");
        const cost = make("span", "room-button-cost");
        const text = make("span", "room-button-text");
        text.append(label, cost);
        button.append(bar, text);
        button.addEventListener("click", () => press(id));
        fadeIn(button);
        view = { button, label, cost, bar, animatedEnd: 0 };
        buttonViews.set(id, view);
      }
      const group = groupViews.find((candidate) => candidate.buttons.includes(id))!;
      placeAt(group.list, view.button, visible.filter((other) => group.buttons.includes(other)).indexOf(id));
      renderButtonText(id, view);
      renderCooldown(id, view, now);
    });
    for (const group of groupViews) group.element.hidden = group.list.children.length === 0;
  }

  /** The build button's name follows the cabin step; the others that cost something show their price in small pictures. */
  function renderButtonText(id: ButtonId, view: ButtonView): void {
    const name = id === "build" ? (ROOM_TEXT.buildLabels[Math.min(state.built, ROOM_TEXT.buildLabels.length - 1)] ?? ROOM_TEXT.buttonLabels.build) : ROOM_TEXT.buttonLabels[id];
    if (view.label.textContent !== name) view.label.textContent = name;
    const needs = COST_BUTTONS.includes(id)
      ? Object.entries(engine.costOf(state, id)).filter(([, amount]) => amount > 0)
      : [];
    const summary = needs.map(([resource, amount]) => `${amount} ${resource}`).join(",");
    view.cost.hidden = summary === "";
    if (view.cost.dataset.summary === summary) return;
    view.cost.dataset.summary = summary;
    view.cost.replaceChildren(
      ...needs.map(([resource, amount]) => {
        const chip = make("span", "room-cost-chip", String(amount));
        chip.title = `${amount} ${ROOM_TEXT.resourceLabels[resource as ResourceId].toLowerCase()}`;
        chip.setAttribute("aria-label", chip.title);
        setIcon(chip, RESOURCE_ICONS[resource as ResourceId]);
        return chip;
      }),
    );
  }

  /** Shows the left-to-right fill: it eases to full over the time left, or just steps along under reduced motion. */
  function renderCooldown(id: ButtonId, view: ButtonView, now: number): void {
    const left = engine.cooldownLeftMs(state, id, now);
    const total = engine.cooldownTotalMs(id);
    const cooling = left > 0;
    view.button.disabled = cooling;
    const filled = cooling && total > 0 ? Math.min(1, Math.max(0, 1 - left / total)) : 0;
    const end = cooling ? now + left : 0;
    if (!cooling || prefersReducedMotion()) {
      view.bar.style.transition = "none";
      view.bar.style.transform = `scaleX(${filled})`;
      view.animatedEnd = 0;
      return;
    }
    if (Math.abs(end - view.animatedEnd) < 1500 && view.animatedEnd !== 0) return;
    view.bar.style.transition = "none";
    view.bar.style.transform = `scaleX(${filled})`;
    void view.bar.offsetWidth;
    view.bar.style.transition = `transform ${left}ms linear`;
    view.bar.style.transform = "scaleX(1)";
    view.animatedEnd = end;
  }

  function renderResources(): void {
    const visible = engine.visibleResources(state);
    for (const [id, view] of resourceViews) {
      if (!visible.includes(id)) {
        view.row.remove();
        resourceViews.delete(id);
      }
    }
    visible.forEach((id, index) => {
      let view = resourceViews.get(id);
      if (!view) {
        const row = make("div", "room-resource");
        setIcon(row, RESOURCE_ICONS[id]);
        const label = make("span", "room-resource-label", ROOM_TEXT.resourceLabels[id]);
        const value = make("span", "room-resource-value");
        row.append(label, value);
        fadeIn(row);
        view = { row, value };
        resourceViews.set(id, view);
      }
      placeAt(resourceList, view.row, index);
      view.value.textContent = String(Math.floor(state.resources[id]));
    });
  }

  /** Tells the picture how the fire, the warmth and the friends are doing. */
  function renderStage(): void {
    scene.update({ fire: state.fire, warmth: state.resources.warmth, friends: state.friends,
      built: state.built,
      lanterns: state.lanterns,
      ended: state.ended,
      reduceMotion: prefersReducedMotion(),
    });
  }

  function renderFire(): void {
    const lit = state.fire > 0 || state.seenButtons.includes("feed");
    if (fireMeter.hidden && lit) {
      fireMeter.hidden = false;
      fadeIn(fireMeter);
    }
    if (!lit) return;
    const warmth = Math.min(MAX_WARMTH, Math.max(0, state.resources.warmth));
    warmthFill.style.transform = `scaleX(${warmth / MAX_WARMTH})`;
    fireMeter.setAttribute("aria-label", `Fire level ${state.fire} of ${MAX_FIRE}, warmth ${Math.floor(warmth)} of ${MAX_WARMTH}`);
  }

  function renderLog(): void {
    const shown: LogLine[] = state.log.slice(-MAX_LOG_SHOWN).reverse();
    const ids = new Set(shown.map((line) => line.id));
    for (const [id, item] of logViews) {
      if (!ids.has(id)) {
        item.remove();
        logViews.delete(id);
      }
    }
    shown.forEach((line, index) => {
      let item = logViews.get(line.id);
      if (!item) {
        item = make("li", "room-log-line", line.text);
        item.classList.add("room-log-new");
        logViews.set(line.id, item);
      }
      placeAt(logList, item, index);
    });
  }

  function renderEnding(): void {
    const showing = state.ended && !endingDismissed;
    if (!showing) {
      endingSlot.replaceChildren();
      return;
    }
    if (endingSlot.firstChild) return;
    const card = make("div", "room-ending");
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", ROOM_TEXT.endingTitle);
    const keepPlaying = make("button", "room-keep-playing", "keep playing");
    keepPlaying.type = "button";
    keepPlaying.addEventListener("click", () => {
      endingDismissed = true;
      renderEnding();
    });
    card.append(
      make("h3", "room-ending-title", ROOM_TEXT.endingTitle),
      make("p", "room-ending-note", ROOM_TEXT.endingNote),
      make("p", "room-ending-stats", `Time played: ${formatDuration(Date.now() - state.startedAt)}. Hugs: ${Math.floor(state.resources.hugs)}.`),
      keepPlaying,
    );
    fadeIn(card);
    endingSlot.append(card);
  }

  function render(): void {
    const now = Date.now();
    renderButtons(now);
    renderResources();
    renderStage();
    renderFire();
    renderLog();
    renderEnding();
  }

  function press(id: ButtonId): void {
    lastActivity = Date.now();
    // Catch up first, so a press never works from a state that is up to a second old.
    const result = engine.pressButton(engine.tick(state, lastActivity), id, lastActivity);
    if (result.ok) {
      playRoomSound(id);
      if (id === "hug") scene.effect("hearts");
      if (id === "sparkle") scene.effect("sparkles");
    }
    setState(result.state);
    render();
  }

  /** Adds a line to the log through the state, keeping the newest 40. */
  function addLogLine(text: string, at: number): void {
    const line: LogLine = { id: state.nextLogId, at, text };
    state = { ...state, log: [...state.log, line].slice(-MAX_LOG_KEPT), nextLogId: state.nextLogId + 1 };
  }

  function tick(): void {
    if (!root.isConnected) {
      pause();
      return;
    }
    const now = Date.now();
    setState(engine.tick(state, now));
    if (now - lastActivity >= IDLE_LINE_MS) {
      const line = engine.idleLine(state, Math.random);
      if (line) addLogLine(line, now);
      lastActivity = now;
    }
    if (now - lastSave >= AUTOSAVE_MS) save();
    render();
  }

  /** Stops the timer when the screen leaves the page, and watches for it coming back. */
  function pause(): void {
    if (timer !== null) clearInterval(timer);
    timer = null;
    save();
    if (waiting) return;
    waiting = new MutationObserver(() => {
      if (root.isConnected) resume();
    });
    waiting.observe(document.documentElement, { childList: true, subtree: true });
  }

  function resume(): void {
    waiting?.disconnect();
    waiting = null;
    if (timer !== null) return;
    lastActivity = Date.now();
    tick();
    timer = setInterval(tick, TICK_MS);
  }

  function renderSoundToggle(): void {
    const on = roomSoundOn();
    soundToggle.textContent = on ? "🔊" : "🔇";
    soundToggle.setAttribute("aria-label", on ? "Sound is on. Turn it off." : "Sound is off. Turn it on.");
    soundToggle.setAttribute("aria-pressed", String(on));
  }
  renderSoundToggle();
  soundToggle.addEventListener("click", () => {
    setRoomSoundOn(!roomSoundOn());
    renderSoundToggle();
  });

  function setMenuOpen(open: boolean): void {
    menu.hidden = !open;
    menuButton.setAttribute("aria-expanded", String(open));
  }
  menuButton.addEventListener("click", (event) => {
    event.stopPropagation();
    setMenuOpen(menu.hasAttribute("hidden"));
  });
  document.addEventListener("click", () => setMenuOpen(false));
  root.addEventListener("keydown", (event) => {
    if (event.key === "Escape") setMenuOpen(false);
  });

  startOver.addEventListener("click", async () => {
    setMenuOpen(false);
    const confirmed = await confirmDialog({
      title: "Start over?",
      message: "The room goes back to the very beginning. Your friends and everything you gathered will be gone.",
      confirmLabel: "Start over",
      danger: true,
    });
    if (!confirmed) return;
    try {
      clearSave(localStorage);
    } catch {
      // A blocked store has nothing to clear.
    }
    state = engine.createInitialState(Date.now());
    endingDismissed = false;
    lastActivity = Date.now();
    for (const view of buttonViews.values()) view.button.remove();
    for (const view of resourceViews.values()) view.row.remove();
    for (const item of logViews.values()) item.remove();
    buttonViews.clear();
    resourceViews.clear();
    logViews.clear();
    fireMeter.hidden = true;
    save();
    render();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") save();
  });

  setState(engine.tick(state, Date.now()));
  render();
  timer = setInterval(tick, TICK_MS);
  return root;
}
