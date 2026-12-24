// Choosing who plays, who defends, and the court's colors for the basketball game.
// Choices are remembered between visits.

import { toyDrawing } from "../decor";
import { TOYS, TOY_IDS, type ToyId } from "../toyInfo";
import { createMenuGroup } from "./menuGroup";

const PICKS_KEY = "busy.basketball.picks";
const COURT_KEY = "busy.basketball.court";

/** The court's colors. "Match app" reads them from the app's theme, so the court matches light, dark, and custom themes. */
export interface Palette {
  wall: string;
  floor: string;
  line: string;
  muted: string;
  text: string;
  accent: string;
}

/** Court colors to choose from. "Match app" follows the app's theme; the rest are fixed. */
const COURTS: { id: string; label: string; colors: Palette | null }[] = [
  { id: "theme", label: "Match app", colors: null },
  { id: "sky", label: "Sky", colors: { wall: "#e0f2fe", floor: "#bae6fd", line: "#7dd3fc", muted: "#5b7a90", text: "#0c4a6e", accent: "#0284c7" } },
  { id: "peach", label: "Peach", colors: { wall: "#ffedd5", floor: "#fed7aa", line: "#fdba74", muted: "#9a6b4f", text: "#7c2d12", accent: "#ea580c" } },
  { id: "mint", label: "Mint", colors: { wall: "#dcfce7", floor: "#bbf7d0", line: "#86efac", muted: "#5b7f68", text: "#14532d", accent: "#16a34a" } },
  { id: "lavender", label: "Lavender", colors: { wall: "#f3e8ff", floor: "#e9d5ff", line: "#d8b4fe", muted: "#7c6a96", text: "#4c1d95", accent: "#9333ea" } },
  { id: "pink", label: "Pink", colors: { wall: "#fce7f3", floor: "#fbcfe8", line: "#f9a8d4", muted: "#9d6b85", text: "#831843", accent: "#db2777" } },
  { id: "night", label: "Night", colors: { wall: "#1e1b4b", floor: "#312e81", line: "#4338ca", muted: "#a5b4fc", text: "#e0e7ff", accent: "#c4b5fd" } },
];

/** Who you play as, and who defends. */
export interface Picks {
  player: ToyId;
  defender: ToyId;
}

export interface Picker {
  element: HTMLElement;
  /** The current choices; updated in place when someone picks. */
  picks: Picks;
  /** The chosen court's colors, or the app theme's for "Match app". */
  palette(): Palette;
}

function loadPicks(): Picks {
  try {
    const saved = JSON.parse(localStorage.getItem(PICKS_KEY) ?? "null") as Partial<Picks> | null;
    if (saved && TOY_IDS.includes(saved.player!) && TOY_IDS.includes(saved.defender!) && saved.player !== saved.defender) {
      return { player: saved.player!, defender: saved.defender! };
    }
  } catch {
    // A missing or broken save just means the usual matchup.
  }
  return { player: "otter", defender: "seal" };
}

function loadCourt(): string {
  try {
    const saved = localStorage.getItem(COURT_KEY);
    return COURTS.some((court) => court.id === saved) ? saved! : "theme";
  } catch {
    return "theme";
  }
}

function save(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Remembering choices is just a convenience.
  }
}

function readPalette(element: HTMLElement): Palette {
  const style = getComputedStyle(element);
  const color = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return {
    wall: color("--surface", "#ffffff"),
    floor: color("--surface-2", "#eaf2f9"),
    line: color("--line", "#dde7f0"),
    muted: color("--muted", "#64748b"),
    text: color("--text", "#1a2433"),
    accent: color("--theme-strong", "#8b5cf6"),
  };
}

/** A labeled group of choices, with an optional note beside the label (like the chosen court's name). */
function pickRow(labelText: string, options: HTMLElement, note = ""): HTMLElement {
  const row = document.createElement("div");
  row.className = "setup-row";
  const label = document.createElement("p");
  label.className = "setup-label";
  label.textContent = labelText;
  if (note) {
    const noteText = document.createElement("span");
    noteText.className = "setup-note";
    noteText.textContent = note;
    label.append(noteText);
  }
  options.setAttribute("role", "radiogroup");
  options.setAttribute("aria-label", labelText);
  row.append(label, options);
  return row;
}

export function createPicker(): Picker {
  const picks = loadPicks();
  let courtId = loadCourt();
  const element = document.createElement("div");
  element.className = "setup-picks";

  /** A card for each toy, with its picture and name. */
  function characterRow(role: keyof Picks): HTMLElement {
    const options = document.createElement("div");
    options.className = "character-cards";
    for (const toy of TOY_IDS) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "character-card";
      button.setAttribute("role", "radio");
      button.setAttribute("aria-checked", String(picks[role] === toy));
      const name = document.createElement("span");
      name.textContent = TOYS[toy].label;
      button.append(toyDrawing(toy, "character-card-picture"), name);
      button.addEventListener("click", () => {
        // Picking the other side's character swaps the two.
        const other = role === "player" ? "defender" : "player";
        if (picks[other] === toy) picks[other] = picks[role];
        picks[role] = toy;
        save(PICKS_KEY, JSON.stringify(picks));
        show();
      });
      options.append(button);
    }
    return pickRow(role === "player" ? "You play as" : "Defending", options);
  }

  /** Round swatches showing each court's wall and floor colors. */
  function courtRow(): HTMLElement {
    const options = document.createElement("div");
    options.className = "court-swatches";
    for (const court of COURTS) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "court-swatch";
      button.setAttribute("role", "radio");
      button.setAttribute("aria-checked", String(court.id === courtId));
      button.setAttribute("aria-label", court.label);
      button.title = court.label;
      if (court.colors) button.style.background = `linear-gradient(${court.colors.wall} 55%, ${court.colors.floor} 55%)`;
      button.addEventListener("click", () => {
        courtId = court.id;
        save(COURT_KEY, courtId);
        show();
      });
      options.append(button);
    }
    return pickRow("Court", options);
  }

  /** Redraws the choices. The two headings keep their open or closed state, so a pick doesn't fold them away. */
  function show(): void {
    const wasOpen = new Set([...element.querySelectorAll<HTMLDetailsElement>("details.menu-group[open]")].map((node) => node.dataset.group));
    const players = createMenuGroup("Players", [characterRow("player"), characterRow("defender")], {
      note: `${TOYS[picks.player].label} vs ${TOYS[picks.defender].label}`,
    });
    const court = createMenuGroup("Court", [courtRow()], { note: COURTS.find((option) => option.id === courtId)?.label });
    players.element.dataset.group = "players";
    court.element.dataset.group = "court";
    players.setOpen(wasOpen.has("players"));
    court.setOpen(wasOpen.has("court"));
    element.replaceChildren(players.element, court.element);
  }
  show();

  return {
    element,
    picks,
    palette: () => COURTS.find((court) => court.id === courtId)?.colors ?? readPalette(element),
  };
}
