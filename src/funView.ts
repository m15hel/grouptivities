// The Fun section (Squish, the group's shared music, the leaderboard, Wrapped, and the group's memories) and the Games
// section (basketball, karts, Squish Room, and Gulp), each switched with tabs along the top.

import { loadGameResults } from "./gameResults";
import { createBasketballGame } from "./games/basketball";
import type { VersusApi } from "./games/versus";
import type { ScoresApi } from "./leaderboard";
import { createDarkRoomGame } from "./games/darkroom/darkRoomGame";
import { createKartGame } from "./games/kart/kartGame";
import { createOceanGame } from "./games/ocean/oceanGame";

export type FunTab = "squish" | "music" | "leaderboard" | "wrapped" | "memories";
export type GamesTab = "basketball" | "karts" | "room" | "lagoon";

const FUN_TABS: { id: FunTab; label: string }[] = [
  { id: "squish", label: "Squish" },
  { id: "music", label: "Music" },
  { id: "leaderboard", label: "Leaderboard" },
  { id: "wrapped", label: "Wrapped" },
  { id: "memories", label: "Memories" },
];
const GAMES_TABS: { id: GamesTab; label: string }[] = [
  { id: "basketball", label: "Basketball" },
  { id: "karts", label: "Karts" },
  { id: "room", label: "Squish Room" },
  { id: "lagoon", label: "Gulp" },
];
const FUN_TAB_KEY = "busy.funTab";
const GAMES_TAB_KEY = "busy.gamesTab";

export interface FunView {
  element: HTMLElement;
}

function loadTab<T extends string>(key: string, tabs: { id: T }[]): T {
  try {
    const saved = localStorage.getItem(key);
    return tabs.find((tab) => tab.id === saved)?.id ?? tabs[0].id;
  } catch {
    return tabs[0].id;
  }
}

/** A section with a row of tabs. Tabs with a maker are only built the first time they're opened. */
function createTabbedView<T extends string>(
  tabs: { id: T; label: string }[],
  storageKey: string,
  built: Partial<Record<T, HTMLElement>>,
  makers: Partial<Record<T, () => HTMLElement>>,
  onTabShown?: (tab: T) => void,
): FunView {
  const element = document.createElement("section");
  element.className = "fun";
  const tabBar = document.createElement("div");
  tabBar.className = "segmented fun-tabs";
  tabBar.setAttribute("role", "tablist");
  const content = document.createElement("div");
  content.className = "fun-content";
  element.append(tabBar, content);

  const made: Partial<Record<T, HTMLElement>> = { ...built };
  let active = loadTab(storageKey, tabs);
  function show(tab: T): void {
    active = tab;
    try {
      localStorage.setItem(storageKey, tab);
    } catch {
      // Remembering the tab is just a convenience.
    }
    made[tab] ??= makers[tab]!();
    onTabShown?.(tab);
    content.replaceChildren(made[tab]!);
    tabBar.replaceChildren(
      ...tabs.map(({ id, label }) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "secondary small segment";
        button.setAttribute("role", "tab");
        button.setAttribute("aria-selected", String(id === active));
        button.setAttribute("aria-checked", String(id === active));
        button.textContent = label;
        button.addEventListener("click", () => show(id));
        return button;
      }),
    );
  }
  show(active);
  return { element };
}

/** Builds the Fun section once per group page. The tabs are built ahead of time by the group page. */
export function createFunView(
  elements: Record<FunTab, HTMLElement>,
  /** Called each time a tab is shown, so the rest of the page knows whether Music is the one in view. */
  onTabShown?: (tab: FunTab) => void,
): FunView {
  return createTabbedView(FUN_TABS, FUN_TAB_KEY, elements, {}, onTabShown);
}

export interface GamesView extends FunView {
  /** Sends results from games played on this device to the group's leaderboard, if there's anything new. */
  syncResults(): Promise<void>;
}

/** Builds the Games section once per group page. A game is only made the first time it's opened. */
export function createGamesView(versusApi?: VersusApi, scoresApi?: ScoresApi): GamesView {
  // The results last sent, so redrawing the page doesn't ask the database again.
  let sent = "";
  async function syncResults(): Promise<void> {
    if (!scoresApi) return;
    const results = loadGameResults();
    const key = JSON.stringify(results);
    if (key === sent) return;
    sent = key;
    const saved = await scoresApi.recordGames(results).catch(() => false);
    // Not saved: forget it was sent, so the next call tries again.
    if (!saved && sent === key) sent = "";
  }
  const onResult = () => void syncResults();
  const view = createTabbedView<GamesTab>(GAMES_TABS, GAMES_TAB_KEY, {}, {
    basketball: () => createBasketballGame(versusApi, scoresApi),
    karts: () => createKartGame(onResult),
    room: () => createDarkRoomGame(onResult),
    lagoon: () => createOceanGame(onResult),
  });
  return { ...view, syncResults };
}
