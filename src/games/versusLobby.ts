// The lobby for playing basketball with your group: start a match and wait for someone,
// or join a match a groupmate has started.

import type { Unsubscribe } from "firebase/firestore";
import type { ToyId } from "../toyInfo";
import type { VersusApi } from "./versus";
import { isOpenMatch, type MatchInfo } from "./versusSync";

export interface LobbyHandlers {
  /** The character this person picked to play as. */
  myToy(): ToyId;
  /** A match has two players and is ready to start. */
  onReady(match: MatchInfo, role: "host" | "guest"): void;
  /** They chose to go back to playing alone. */
  onBack(): void;
}

export interface Lobby {
  element: HTMLElement;
  /** Starts listening for open matches; call when the lobby is shown. */
  show(): void;
  /** Stops listening, and withdraws a match this person was waiting in. */
  hide(): void;
}

export function createLobby(api: VersusApi, handlers: LobbyHandlers): Lobby {
  const element = document.createElement("div");
  element.className = "versus-lobby";
  element.hidden = true;
  element.innerHTML = `
    <p class="setup-label">Play with your group</p>
    <p class="versus-status" role="status"></p>
    <button type="button" class="versus-start">Start a match</button>
    <ul class="versus-open" aria-label="Matches waiting for a player"></ul>
    <button type="button" class="game-group-button versus-back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.4 4.6 8 12l7.4 7.4 2.1-2.1L12.2 12l5.3-5.3z" /></svg>Back</button>
  `;
  const status = element.querySelector<HTMLParagraphElement>(".versus-status")!;
  const startButton = element.querySelector<HTMLButtonElement>(".versus-start")!;
  const list = element.querySelector<HTMLUListElement>(".versus-open")!;
  const backButton = element.querySelector<HTMLButtonElement>(".versus-back")!;

  let stopOpen: Unsubscribe | undefined;
  let stopOwn: Unsubscribe | undefined;
  let hostingId: string | null = null;
  let busy = false;
  let openMatches: MatchInfo[] = [];

  function showStatus(message: string, isError = false): void {
    status.textContent = message;
    status.classList.toggle("error", isError);
  }

  function renderList(): void {
    const me = api.user();
    const joinable = openMatches.filter((match) => isOpenMatch(match, new Date(), me?.uid));
    list.replaceChildren(
      ...joinable.map((match) => {
        const item = document.createElement("li");
        const label = document.createElement("span");
        label.textContent = `${match.hostName} is waiting`;
        const join = document.createElement("button");
        join.type = "button";
        join.className = "secondary small";
        join.textContent = "Join";
        join.disabled = busy || hostingId !== null;
        join.addEventListener("click", () => void joinMatch(match));
        item.append(label, join);
        return item;
      }),
    );
  }

  /** Back to the "Start a match" view, with an optional message about why. */
  function reset(message = ""): void {
    stopOwn?.();
    stopOwn = undefined;
    hostingId = null;
    busy = false;
    startButton.textContent = "Start a match";
    startButton.disabled = api.user() === null;
    showStatus(message || (api.user() ? "" : "Add your calendar to the group to play with them."));
    renderList();
  }

  async function startMatch(): Promise<void> {
    if (hostingId) {
      // Pressing again cancels the match you're waiting in.
      const id = hostingId;
      reset();
      await api.cancelMatch(id).catch(() => undefined);
      return;
    }
    busy = true;
    startButton.disabled = true;
    showStatus("Starting a match…");
    try {
      const id = await api.createMatch(handlers.myToy());
      hostingId = id;
      busy = false;
      startButton.disabled = false;
      startButton.textContent = "Cancel";
      showStatus("Waiting for someone in your group to join…");
      renderList();
      stopOwn = api.watchMatch(
        id,
        (match) => {
          if (!match) return;
          if (match.status === "playing" && match.guestUid) {
            stopOwn?.();
            stopOwn = undefined;
            hostingId = null;
            handlers.onReady(match, "host");
          }
        },
        (error) => reset(`Couldn't watch the match. ${error.message}`),
      );
    } catch (error) {
      reset(`Couldn't start a match. ${error instanceof Error ? error.message : ""}`);
    }
  }

  async function joinMatch(match: MatchInfo): Promise<void> {
    const me = api.user();
    if (!me || busy) return;
    busy = true;
    showStatus(`Joining ${match.hostName}…`);
    renderList();
    try {
      const toy = handlers.myToy();
      await api.joinMatch(match.id, toy);
      busy = false;
      handlers.onReady({ ...match, status: "playing", guestUid: me.uid, guestName: me.name, guestToy: toy }, "guest");
    } catch {
      reset("That match was already taken, or was cancelled. Try another or start your own.");
    }
  }

  startButton.addEventListener("click", () => void startMatch());
  backButton.addEventListener("click", () => handlers.onBack());

  return {
    element,
    show() {
      element.hidden = false;
      reset();
      stopOpen?.();
      stopOpen = api.watchOpenMatches(
        (matches) => {
          openMatches = matches;
          renderList();
        },
        (error) => showStatus(`Couldn't look for matches. ${error.message}`, true),
      );
    },
    hide() {
      element.hidden = true;
      stopOpen?.();
      stopOpen = undefined;
      const waitingIn = hostingId;
      reset();
      if (waitingIn) void api.cancelMatch(waitingIn).catch(() => undefined);
    },
  };
}
