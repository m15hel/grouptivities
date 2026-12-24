// The screens that come after and between races: the results table, the Grand Prix table, the final podium,
// and the pause card. They only build page elements from data they're handed; the game decides when to show them.

import { toyDrawing } from "../../decor";
import type { ToyId } from "../../toyInfo";
import type { CupStandingRow } from "./cup";
import { ordinal } from "./race";

/** One line of a race's results. */
export interface ResultRow {
  place: number;
  name: string;
  toy: ToyId;
  isPlayer: boolean;
  /** Their finishing time, or "didn't finish". */
  time: string;
  /** Points earned in this race, shown as "+12" in a Grand Prix. */
  points?: number;
}

export interface CardAction {
  label: string;
  onClick(): void;
  /** The main button, drawn filled like Play. */
  primary?: boolean;
}

/** The face and name of someone on the podium. */
export interface PodiumPlace {
  name: string;
  toy: ToyId;
  isPlayer: boolean;
}

const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, content = ""): HTMLElementTagNameMap[K] => {
  const created = document.createElement(tag);
  created.className = className;
  if (content) created.textContent = content;
  return created;
};

/** A table of a race's results: place and name on the left, time (and points) on the right. */
export function createResultsList(rows: ResultRow[]): HTMLElement {
  const list = element("ol", "kart-results");
  list.setAttribute("aria-label", "Race results");
  for (const row of rows) {
    const item = element("li", row.isPlayer ? "is-you" : "");
    const name = element("span", "kart-results-name");
    name.append(toyDrawing(row.toy, "kart-results-face"), `${ordinal(row.place)}  ${row.name}`);
    const detail = element("span", "kart-results-detail", row.points === undefined ? row.time : `${row.time}  +${row.points}`);
    item.append(name, detail);
    list.append(item);
  }
  return list;
}

/** The Grand Prix table: everyone's total points, with what the latest race added. */
export function createCupTable(rows: CupStandingRow[], showLatest = true): HTMLElement {
  const list = element("ol", "kart-results kart-cup-table");
  list.setAttribute("aria-label", "Cup standings");
  for (const row of rows) {
    const item = element("li", row.entrant.isPlayer ? "is-you" : "");
    const name = element("span", "kart-results-name");
    name.append(toyDrawing(row.entrant.toy, "kart-results-face"), `${ordinal(row.place)}  ${row.entrant.name}`);
    const earned = showLatest ? `  +${row.lastRacePoints}` : "";
    item.append(name, element("span", "kart-results-detail", `${row.points} points${earned}`));
    list.append(item);
  }
  return list;
}

/** Three podium blocks (second, first, third, the way a podium stands) with each animal's face on top. Fewer than three works too. */
export function createPodium(places: PodiumPlace[]): HTMLElement {
  const podium = element("ol", "kart-podium");
  podium.setAttribute("aria-label", "Podium");
  // The winner stands in the middle.
  const order = [1, 0, 2].filter((index) => index < places.length);
  for (const index of order) {
    const place = places[index];
    const block = element("li", `kart-podium-place kart-podium-${index + 1}${place.isPlayer ? " is-you" : ""}`);
    block.append(toyDrawing(place.toy, "kart-podium-face"), element("span", "kart-podium-name", place.name));
    const step = element("span", "kart-podium-step", ordinal(index + 1));
    block.append(step);
    podium.append(block);
  }
  return podium;
}

/** A row of buttons; the primary one first and filled. */
export function createActions(actions: CardAction[]): HTMLElement {
  const row = element("div", "kart-actions");
  for (const action of actions) {
    const button = element("button", action.primary ? "game-start" : "game-group-button", action.label);
    button.type = "button";
    button.addEventListener("click", () => action.onClick());
    row.append(button);
  }
  return row;
}

/** A card's contents in the order the screens share: a heading, a one-line note, some parts, and the buttons. */
export function createScreen(title: string, note: string | null, parts: HTMLElement[], actions: CardAction[]): HTMLElement[] {
  const heading = element("h3", "", title);
  const nodes: HTMLElement[] = [heading];
  if (note) nodes.push(element("p", "game-setup-note", note));
  nodes.push(...parts, createActions(actions));
  return nodes;
}

export const createPauseScreen = (actions: CardAction[]): HTMLElement[] => createScreen("Paused", null, [], actions);
