// The Karts start card: pick Grand Prix or a single race, the cup or track, the difficulty and your driver,
// set the sound, and press Play. It builds the page elements and reports each choice; it never starts a race itself.

import { toyDrawing } from "../../decor";
import { createMenuGroup, type MenuGroup } from "../menuGroup";
import { TOYS, TOY_IDS, type ToyId } from "../../toyInfo";
import { ITEM_LABELS, type ItemKind } from "./items";
import { drawItemIcon } from "./kartHud";
import type { KartAudio } from "./kartAudio";
import type { GameMode, MenuChoices } from "./kartMenuState";
import { createAnimatedTrackThumbnail } from "./kartThumbnail";
import { DIFFICULTIES, type Difficulty } from "./kartTypes";
import { LAPS, formatTime } from "./race";
import { CUPS, TRACKS, trackById } from "./tracks";

export interface KartMenuOptions {
  choices: MenuChoices;
  audio: KartAudio;
  /** A track's saved best lap in milliseconds, or 0 if there isn't one. */
  bestLapMs(trackId: string): number;
  onChange(choices: MenuChoices): void;
  onPlay(): void;
}

export interface KartMenu {
  element: HTMLElement;
  /** Changes the Play button's words and whether it can be pressed (it waits while the 3D view loads). */
  setPlay(label: string, enabled: boolean): void;
}

const PLAY_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>';

interface RadioItem<T extends string> {
  id: T;
  label: string;
  /** Extra content shown inside the choice, such as a picture. */
  content: Node[];
}

/**
 * A group of choices where exactly one is picked. Arrow keys move the pick, and only the picked one is in the tab order,
 * the way screen readers expect a radio group to work.
 */
function createRadioGroup<T extends string>(label: string, className: string, items: RadioItem<T>[], selected: T, onSelect: (id: T) => void): HTMLElement {
  const group = document.createElement("div");
  group.className = className;
  group.setAttribute("role", "radiogroup");
  group.setAttribute("aria-label", label);
  const buttons = items.map((item) => {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("role", "radio");
    button.setAttribute("aria-label", item.label);
    button.append(...item.content);
    button.addEventListener("click", () => choose(item.id));
    return button;
  });
  function show(id: T): void {
    buttons.forEach((button, index) => {
      const picked = items[index].id === id;
      button.setAttribute("aria-checked", String(picked));
      button.tabIndex = picked ? 0 : -1;
    });
  }
  function choose(id: T): void {
    show(id);
    onSelect(id);
  }
  group.addEventListener("keydown", (event) => {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const current = buttons.findIndex((button) => button.getAttribute("aria-checked") === "true");
    const next = (current + step + items.length) % items.length;
    choose(items[next].id);
    buttons[next].focus();
  });
  show(selected);
  group.append(...buttons);
  return group;
}

const text = (tag: "span" | "p" | "strong", content: string, className = ""): HTMLElement => {
  const element = document.createElement(tag);
  element.textContent = content;
  if (className) element.className = className;
  return element;
};

const label = (content: string): HTMLElement => text("p", content, "setup-label");

/** "Best lap 1:05.3", or a nudge to set one. */
export const bestLapText = (milliseconds: number): string => (milliseconds > 0 ? `Best lap ${formatTime(milliseconds / 1000)}` : "No best lap yet");

/** A small picture of an item for the how-to list. */
function createItemIcon(kind: ItemKind): HTMLElement {
  const canvas = document.createElement("canvas");
  canvas.className = "kart-item-icon";
  canvas.width = 56;
  canvas.height = 56;
  canvas.setAttribute("aria-hidden", "true");
  const context = canvas.getContext("2d");
  if (context) {
    context.scale(2, 2);
    drawItemIcon(context, kind, 14, 14, 22);
  }
  return canvas;
}

const ITEM_HELP: [ItemKind, string][] = [
  ["boost", "A burst of speed"],
  ["shield", "Blocks the next hit that comes your way"],
  ["oil", "Drop it behind you; whoever drives over it spins out"],
  ["rocket", "Flies ahead and chases the racer in front of you"],
  ["star", "Makes you unstoppable and fast for a short time"],
  ["mine", "Drop it on the road; it blows up whoever drives over it"],
];

/** The "?" card: the keys, and what each item does. */
function createHowTo(): HTMLElement {
  const element = document.createElement("div");
  element.className = "game-howto";
  const touch = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  const rows: [string, string][] = touch
    ? [
        ["Gas", "Hold to speed up, and steer with Left and Right"],
        ["Drift", "Hold while turning, then let go for a speed boost"],
        ["Item", "Use the item you picked up"],
        ["Pause", "Stop the race for a moment"],
      ]
    : [
        ["W A S D", "Gas, brake, and steer (the arrow keys work too)"],
        ["Space", "Hold while turning to drift, then let go for a boost"],
        ["E", "Use the item you picked up"],
        ["Esc", "Pause (P works too)"],
      ];
  const controls = document.createElement("ul");
  for (const [keys, what] of [...rows, ["", `Drive through the ? boxes to pick up an item. Races are ${LAPS} laps; points go to the first four to finish.`]]) {
    const item = document.createElement("li");
    const keyBox = document.createElement("span");
    keyBox.className = "game-howto-keys";
    for (const key of keys.split(" ").filter(Boolean)) {
      const cap = document.createElement("kbd");
      cap.textContent = key;
      keyBox.append(cap);
    }
    item.append(keyBox, text("span", what));
    controls.append(item);
  }
  const items = document.createElement("ul");
  items.className = "kart-item-help";
  for (const [kind, what] of ITEM_HELP) {
    const item = document.createElement("li");
    const words = document.createElement("span");
    words.append(text("strong", ITEM_LABELS[kind]), ` ${what}`);
    item.append(createItemIcon(kind), words);
    items.append(item);
  }
  element.append(label("How to race"), controls, label("Items"), items);
  return element;
}

export function createKartMenu(options: KartMenuOptions): KartMenu {
  const { audio } = options;
  const choices: MenuChoices = { ...options.choices };
  // The three closed headings. Each shows a quiet note of what is chosen, kept up to date by showNotes().
  let raceGroup: MenuGroup | undefined;
  let racersGroup: MenuGroup | undefined;
  let soundGroup: MenuGroup | undefined;
  function showNotes(): void {
    raceGroup?.setNote(choices.mode === "grandprix" ? `Grand Prix · ${CUPS.find((cup) => cup.id === choices.cupId)?.name ?? ""}` : `Single Race · ${trackById(choices.trackId).name}`);
    racersGroup?.setNote(`${TOYS[choices.driver].label} · ${DIFFICULTIES.find((entry) => entry.id === choices.difficulty)?.label ?? ""}`);
  }
  const change = (patch: Partial<MenuChoices>) => {
    Object.assign(choices, patch);
    showNotes();
    options.onChange({ ...choices });
  };

  const element = document.createElement("div");
  element.className = "kart-menu";
  const main = document.createElement("div");
  main.className = "kart-menu-main";

  const helpButton = document.createElement("button");
  helpButton.type = "button";
  helpButton.className = "game-help";
  helpButton.textContent = "?";
  helpButton.setAttribute("aria-label", "How to race");
  helpButton.setAttribute("aria-expanded", "false");
  // The "?" opens the Sound & help heading (where the how-to lives), and closes it when pressed again.
  helpButton.addEventListener("click", () => {
    if (soundGroup) soundGroup.setOpen(!soundGroup.element.open);
    audio.click();
  });

  const title = document.createElement("h3");
  title.textContent = "Karts";

  // Mode: a whole cup of races, or one race.
  const modes: RadioItem<GameMode>[] = [
    {
      id: "grandprix",
      label: "Grand Prix: a cup of races",
      content: [text("span", "Grand Prix", "kart-card-name"), text("span", "A cup of races, one after another", "kart-card-detail")],
    },
    {
      id: "single",
      label: "Single Race",
      content: [text("span", "Single Race", "kart-card-name"), text("span", "One race on a track you pick", "kart-card-detail")],
    },
  ];
  const modeGroup = createRadioGroup("Mode", "kart-cards", modes, choices.mode, (mode) => {
    audio.click();
    cupSection.hidden = mode !== "grandprix";
    trackSection.hidden = mode !== "single";
    change({ mode });
  });

  // Cups.
  const cupGroup = createRadioGroup(
    "Cup",
    "kart-cards",
    CUPS.map((cup) => {
      const list = document.createElement("span");
      list.className = "kart-card-detail";
      list.textContent = cup.trackIds.map((id) => trackById(id).name).join(", ");
      return {
        id: cup.id,
        label: `${cup.name}: ${cup.trackIds.length} races`,
        content: [text("span", cup.name, "kart-card-name"), text("span", `${cup.trackIds.length} races`, "kart-card-meta"), list],
      };
    }),
    choices.cupId,
    (cupId) => {
      audio.click();
      change({ cupId });
    },
  );
  const cupSection = document.createElement("div");
  cupSection.className = "kart-section";
  cupSection.hidden = choices.mode !== "grandprix";
  cupSection.append(label("Choose a cup"), cupGroup);

  // Tracks, each with a picture of its shape and your best lap.
  const trackGroup = createRadioGroup(
    "Track",
    "kart-cards",
    TRACKS.map((track) => ({
      id: track.id,
      label: `${track.name}. ${track.description}. ${bestLapText(options.bestLapMs(track.id))}`,
      content: [
        createAnimatedTrackThumbnail(track),
        text("span", track.name, "kart-card-name"),
        text("span", track.description, "kart-card-detail"),
        text("span", bestLapText(options.bestLapMs(track.id)), "kart-card-meta"),
      ],
    })),
    choices.trackId,
    (trackId) => {
      audio.click();
      change({ trackId });
    },
  );
  const trackSection = document.createElement("div");
  trackSection.className = "kart-section";
  trackSection.hidden = choices.mode !== "single";
  trackSection.append(label("Choose a track"), trackGroup);

  // Difficulty, with the chosen one explained underneath.
  const difficultyNote = text("span", DIFFICULTIES.find((entry) => entry.id === choices.difficulty)?.description ?? "", "kart-note");
  const difficultyGroup = createRadioGroup(
    "Difficulty",
    "kart-pills",
    DIFFICULTIES.map((entry) => ({ id: entry.id, label: entry.label, content: [text("span", entry.label)] })),
    choices.difficulty,
    (difficulty: Difficulty) => {
      audio.click();
      difficultyNote.textContent = DIFFICULTIES.find((entry) => entry.id === difficulty)?.description ?? "";
      change({ difficulty });
    },
  );
  const difficultySection = document.createElement("div");
  difficultySection.className = "setup-row";
  difficultySection.append(label("Computer racers"), difficultyGroup, difficultyNote);

  // Driver.
  const driverName = label(`You drive: ${TOYS[choices.driver].label}`);
  const driverGroup = createRadioGroup<ToyId>(
    "Driver",
    "setup-picks-row",
    TOY_IDS.map((toy) => ({
      id: toy,
      label: TOYS[toy].label,
      content: [toyDrawing(toy, "character-card-picture"), text("span", TOYS[toy].label)],
    })),
    choices.driver,
    (driver) => {
      audio.click();
      driverName.textContent = `You drive: ${TOYS[driver].label}`;
      change({ driver });
    },
  );
  for (const button of driverGroup.querySelectorAll("button")) button.classList.add("character-card");
  const driverSection = document.createElement("div");
  driverSection.className = "setup-row";
  driverSection.append(driverName, driverGroup);

  // Sound.
  const sound = document.createElement("div");
  sound.className = "kart-sound";
  const soundButton = document.createElement("button");
  soundButton.type = "button";
  soundButton.className = "kart-pill-button";
  soundButton.setAttribute("role", "switch");
  const showSound = () => {
    soundButton.setAttribute("aria-checked", String(!audio.muted));
    soundButton.textContent = audio.muted ? "Sound off" : "Sound on";
    soundGroup?.setNote(audio.muted ? "Sound off" : "Sound on");
  };
  soundButton.addEventListener("click", () => {
    audio.setMuted(!audio.muted);
    showSound();
    // Unmuting is a click, so the browser lets the sound start; this plays the confirming blip.
    if (!audio.muted) {
      audio.resume();
      audio.click();
    }
  });
  showSound();
  sound.append(soundButton);
  if (audio.setMusicVolume) {
    const volume = document.createElement("label");
    volume.className = "kart-volume";
    volume.append(text("span", "Music"));
    const slider = document.createElement("input");
    slider.type = "range";
    slider.min = "0";
    slider.max = "1";
    slider.step = "0.05";
    slider.value = String(audio.musicVolume ?? 0.7);
    slider.setAttribute("aria-label", "Music volume");
    slider.addEventListener("input", () => audio.setMusicVolume?.(Number(slider.value)));
    volume.append(slider);
    sound.append(volume);
  }

  const play = document.createElement("button");
  play.type = "button";
  play.className = "game-start";
  const setPlay = (words: string, enabled: boolean) => {
    play.innerHTML = `${PLAY_ICON}<span></span>`;
    play.querySelector("span")!.textContent = words;
    play.disabled = !enabled;
  };
  setPlay("Play", true);
  play.addEventListener("click", () => options.onPlay());

  // The menu is longer than the card, so Play sits in a strip that stays at the bottom while the choices scroll.
  const footer = document.createElement("div");
  footer.className = "kart-menu-footer";
  footer.append(play);
  raceGroup = createMenuGroup("Race", [modeGroup, cupSection, trackSection]);
  racersGroup = createMenuGroup("Racers", [driverSection, difficultySection]);
  soundGroup = createMenuGroup("Sound & help", [sound, createHowTo()]);
  soundGroup.element.addEventListener("toggle", () => helpButton.setAttribute("aria-expanded", String(soundGroup!.element.open)));
  showNotes();
  showSound();
  main.append(title, raceGroup.element, racersGroup.element, soundGroup.element, footer);
  element.append(helpButton, main);
  return { element, setPlay };
}
