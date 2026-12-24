// The Wrapped section: colorful recap cards for the group's last 30 days.

import { hourLabel } from "./availabilityGrid";
import { watchEvents, type GroupEvent } from "./events";
import type { GroupMember } from "./groups";
import type { Firestore } from "firebase/firestore";
import { WRAPPED_DAYS, computeWrapped, type WrappedStats } from "./wrapped";

const WEEKDAYS = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];

export interface WrappedView {
  element: HTMLElement;
  /** Takes the group's latest members. `names` gives each member's display name by uid. */
  update(members: GroupMember[], names: Map<string, string>, isMember: boolean): void;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const percent = (share: number) => `${Math.round(share * 100)}%`;
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** One recap card: a small label, a big number or word, and a line of detail. */
function card(tint: number, label: string, big: string, detail: string, extra?: HTMLElement): HTMLElement {
  const element = make("article", `wrapped-card wrapped-tint-${tint}`);
  element.append(make("p", "wrapped-label", label), make("p", "wrapped-big", big), make("p", "wrapped-detail", detail));
  if (extra) element.append(extra);
  return element;
}

function loadBars(stats: WrappedStats): HTMLElement | undefined {
  if (stats.load.length === 0) return undefined;
  const rows = make("ul", "wrapped-bars");
  const shown = stats.load.length === 1 ? stats.load : [stats.load[0], stats.load[stats.load.length - 1]];
  shown.forEach((entry, index) => {
    const row = make("li", "wrapped-bar");
    const title = stats.load.length === 1 ? "You" : index === 0 ? "Busiest" : "Freest";
    row.append(make("span", "wrapped-bar-name", `${title}: ${entry.name}`));
    const track = make("span", "wrapped-bar-track");
    const fill = make("span", "wrapped-bar-fill");
    fill.style.width = `${Math.max(4, Math.round(entry.busyShare * 100))}%`;
    track.append(fill);
    row.append(track, make("span", "wrapped-bar-value", `${percent(entry.busyShare)} booked`));
    rows.append(row);
  });
  return rows;
}

/** The recap cards for the stats, or a short explanation if there's nothing to show yet. */
export function renderWrapped(stats: WrappedStats, eventsFailed: boolean): HTMLElement {
  const panel = make("section", "panel wrapped");
  panel.append(make("h2", "", "Free time Wrapped"), make("p", "panel-sub", `Your group's last ${WRAPPED_DAYS} days, from the calendars everyone shared.`));
  if (stats.people === 0) {
    panel.append(make("p", "wrapped-note", "Add your calendar to the group to see your recap."));
    return panel;
  }

  const together = stats.people === 1 ? "hours you were free (9 AM to 11 PM)" : `hours when all ${stats.people} of you were free at once (9 AM to 11 PM)`;
  const evening = stats.favoriteEvening;
  const hangouts = stats.hangouts;
  const hangoutDetail = eventsFailed
    ? "Couldn't load the group's events."
    : hangouts.planned === 0
      ? hangouts.upcoming > 0
        ? `None yet in this stretch, and ${plural(hangouts.upcoming, "event")} coming up.`
        : "None yet. Plan one in Events!"
      : `${plural(hangouts.rsvps, "RSVP")}. Most popular: ${hangouts.topTitle} (${hangouts.topGoing} going)${hangouts.upcoming > 0 ? `. Plus ${hangouts.upcoming} coming up.` : "."}`;

  const grid = make("div", "wrapped-grid");
  grid.append(
    card(1, "Free together", String(stats.freeTogetherHours), stats.freeTogetherHours === 0 && stats.daysCovered === 0 ? "Not enough shared history yet." : together),
    card(
      2,
      "Favorite free evening",
      evening ? WEEKDAYS[evening.weekday] : "Not enough yet",
      evening ? `${percent(evening.freeShare)} of the group is free on average, best around ${hourLabel(evening.bestHour)}.` : "Come back after a few more days of calendars.",
    ),
    card(3, "Busiest and freest", stats.load.length === 0 ? "Not enough yet" : stats.load.length === 1 ? percent(stats.load[0].busyShare) : stats.load[0].name, stats.load.length === 0 ? "Needs at least a day of calendar history." : "Share of each person's daytime and evening that was booked.", loadBars(stats)),
    card(4, "Hangouts planned", eventsFailed ? "–" : String(hangouts.planned), hangoutDetail),
  );
  panel.append(grid);
  if (stats.daysCovered < WRAPPED_DAYS) {
    panel.append(
      make(
        "p",
        "wrapped-note",
        `This rests on ${plural(stats.daysCovered, "day")} of everyone's calendars so far. Press "Update my calendar" (and ask the others to) to fill in the whole month.`,
      ),
    );
  }
  return panel;
}

/** Builds the Wrapped section for a group. It watches the group's events for the hangouts card. */
export function createWrappedView(db: Firestore, groupId: string): WrappedView {
  const element = make("div", "wrapped-view");
  let events: GroupEvent[] = [];
  let eventsFailed = false;
  let stopWatching: (() => void) | undefined;
  let latest: { members: GroupMember[]; names: Map<string, string> } = { members: [], names: new Map() };

  function render(): void {
    const people = latest.members.map((member) => ({ id: member.uid, name: latest.names.get(member.uid) ?? member.name, knownFrom: member.knownFrom }));
    const blocks = latest.members.flatMap((member) => member.busy);
    element.replaceChildren(renderWrapped(computeWrapped(people, blocks, events, new Date()), eventsFailed));
  }

  return {
    element,
    update(members, names, isMember) {
      latest = { members, names };
      if (isMember && !stopWatching) {
        stopWatching = watchEvents(
          db,
          groupId,
          (updated) => {
            events = updated;
            eventsFailed = false;
            render();
          },
          () => {
            eventsFailed = true;
            render();
          },
        );
      }
      render();
    },
  };
}
