// The Leaderboard section: everyone in the group ranked by points from games.

import type { Firestore } from "firebase/firestore";
import { MAX_KART_WINS, POINTS_PER_FINISH, POINTS_PER_KART_WIN, POINTS_PER_WIN, rankLeaderboard, watchLeaderboard, type LeaderboardData, type LeaderboardRow, type ScorePerson } from "./leaderboard";

export interface LeaderboardView {
  element: HTMLElement;
  /** Takes the group's latest people. `avatarFor` draws one person's picture. */
  update(people: ScorePerson[], isMember: boolean, avatarFor: (uid: string, name: string) => HTMLElement): void;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** A gold, silver, or bronze circle for the top three, and a plain number for everyone else. */
function placeBadge(place: number): HTMLElement {
  const badge = make("span", place <= 3 ? `leaderboard-place leaderboard-medal-${place}` : "leaderboard-place", String(place));
  badge.setAttribute("aria-label", `Place ${place}`);
  return badge;
}

function statCell(value: number | boolean): HTMLElement {
  const done = typeof value === "boolean" ? "Finished" : String(value);
  const cell = make("td", "leaderboard-stat", value ? done : "–");
  cell.classList.toggle("is-empty", !value);
  return cell;
}

/** The leaderboard table for these rows. Nobody has played yet when everyone has zero points. */
export function renderLeaderboard(rows: LeaderboardRow[], avatarFor: (uid: string, name: string) => HTMLElement): HTMLElement {
  const panel = make("section", "panel leaderboard");
  panel.append(
    make("h2", "", "Leaderboard"),
    make("p", "panel-sub", `${POINTS_PER_WIN} points for every win in a live Basketball match, plus your best solo Basketball score. ` +
        `${POINTS_PER_KART_WIN} for each Kart race you win (up to ${MAX_KART_WINS} races), ${POINTS_PER_FINISH} for finishing Gulp, and ${POINTS_PER_FINISH} for finishing Squish Room.`),
  );
  const wrap = make("div", "leaderboard-scroll");
  const table = make("table", "leaderboard-table");
  const head = make("tr", "");
  for (const label of ["", "Player", "Basketball best", "Live Basketball wins", "Kart races won", "Gulp", "Squish Room", "Points"]) {
    const cell = make("th", "", label);
    cell.scope = "col";
    head.append(cell);
  }
  const header = make("thead", "");
  header.append(head);
  table.append(header);
  const body = make("tbody", "");
  for (const row of rows) {
    const line = make("tr", row.place <= 3 && row.points > 0 ? `leaderboard-row is-top-${row.place}` : "leaderboard-row");
    const place = make("td", "leaderboard-rank");
    place.append(placeBadge(row.place));
    const player = make("td", "leaderboard-player");
    const who = make("div", "leaderboard-who");
    who.append(avatarFor(row.id, row.name), make("span", "leaderboard-name", row.name));
    player.append(who);
    const points = make("td", "leaderboard-points", String(row.points));
    const stats = [row.basketball, row.matchWins, row.kartWins, row.gulp, row.room].map(statCell);
    line.append(place, player, ...stats, points);
    body.append(line);
  }
  table.append(body);
  wrap.append(table);
  panel.append(wrap);
  if (rows.every((row) => row.points === 0)) {
    panel.append(make("p", "leaderboard-note", "No scores yet. Play something in Games and your name will move up here."));
  }
  return panel;
}

/** Builds the Leaderboard section for a group. It starts listening for results once someone who's in the group opens it. */
export function createLeaderboardView(db: Firestore, groupId: string): LeaderboardView {
  const element = make("div", "leaderboard-view");
  let data: LeaderboardData | null = null;
  let failed = false;
  let stopWatching: (() => void) | undefined;
  let latest: { people: ScorePerson[]; isMember: boolean; avatarFor: (uid: string, name: string) => HTMLElement } | null = null;

  function render(): void {
    if (!latest) return;
    if (!latest.isMember) {
      const panel = make("section", "panel leaderboard");
      panel.append(make("h2", "", "Leaderboard"), make("p", "leaderboard-note", "Add your calendar to the group to see the leaderboard."));
      element.replaceChildren(panel);
    } else if (failed) {
      const panel = make("section", "panel leaderboard");
      panel.append(make("h2", "", "Leaderboard"), make("p", "leaderboard-note is-error", "Couldn't load the leaderboard. Check your connection and try again."));
      element.replaceChildren(panel);
    } else if (!data) {
      const panel = make("section", "panel leaderboard");
      panel.append(make("h2", "", "Leaderboard"), make("p", "leaderboard-note", "Loading the scores…"));
      element.replaceChildren(panel);
    } else {
      element.replaceChildren(renderLeaderboard(rankLeaderboard(latest.people, data.scores, data.matchWins), latest.avatarFor));
    }
  }

  return {
    element,
    update(people, isMember, avatarFor) {
      latest = { people, isMember, avatarFor };
      if (isMember && !stopWatching) {
        stopWatching = watchLeaderboard(
          db,
          groupId,
          (next) => {
            data = { scores: new Map(next.scores), matchWins: new Map(next.matchWins) };
            failed = false;
            render();
          },
          () => {
            failed = true;
            render();
          },
        );
      }
      render();
    },
  };
}
