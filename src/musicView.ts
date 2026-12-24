// The Music section: the group's shared playlist. Members paste Spotify, Apple Music, or YouTube
// links, and each one becomes a card with its cover picture in a grid that fills the page and
// scrolls up and down. Click a card to play it, or queue it. The music itself plays in the
// music bar (musicDock.ts), which stays at the bottom of every section. Stored in Firestore:
//   groups/{groupId}/music/{trackId}   { uid, name, url, addedAt }

import type { User } from "firebase/auth";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  type Firestore,
  type Unsubscribe,
} from "firebase/firestore";
import { getMusicDetails, platformLabel } from "./musicDetails";
import type { MusicDock } from "./musicDock";
import { parseMusicLink, type MusicLink } from "./musicLinks";
import { isSearchable, looksLikeLink, searchSongs, type SearchResult } from "./musicSearch";
import { trackStatus, type QueuedTrack } from "./musicQueue";
import { confirmDialog } from "./dialog";

const TRACKS_SHOWN = 100;
const EMPTY_MESSAGE = "No music yet. Search for a song or paste a link above to start the group playlist!";
/** How long to wait after typing stops before searching, so it isn't searching on every letter. */
const SEARCH_DELAY_MS = 350;

interface SharedMusic {
  id: string;
  uid: string;
  name: string;
  link: MusicLink;
  addedAt: Date;
}

export interface MusicPerson {
  id: string;
  name: string;
  color: string;
}

export interface MusicView {
  element: HTMLElement;
  /** Starts or stops the playlist as the viewer signs in, joins, or leaves. */
  update(user: User | null, isMember: boolean, people: MusicPerson[]): void;
}

/** Calls `onChange` with the group's music, newest first, whenever someone adds or removes something. */
function watchMusic(db: Firestore, groupId: string, onChange: (music: SharedMusic[]) => void, onError: (error: Error) => void): Unsubscribe {
  const newest = query(collection(db, "groups", groupId, "music"), orderBy("addedAt", "desc"), limit(TRACKS_SHOWN));
  return onSnapshot(
    newest,
    (snapshot) => {
      const music: SharedMusic[] = [];
      for (const trackDoc of snapshot.docs) {
        // Just-added music has no server time yet; estimate it so it shows right away.
        const data = trackDoc.data({ serverTimestamps: "estimate" });
        const link = parseMusicLink(String(data.url));
        // Skip anything saved that can't be played (it shouldn't happen, but don't show a broken card).
        if ("error" in link) continue;
        music.push({ id: trackDoc.id, uid: data.uid, name: data.name, link, addedAt: data.addedAt.toDate() });
      }
      onChange(music);
    },
    onError,
  );
}

/** A card's pieces that can change after it's first drawn. */
interface Card {
  item: HTMLLIElement;
  main: HTMLButtonElement;
  who: HTMLElement;
}

/**
 * Builds the Music section once per group page. `dock` is the music bar that plays
 * what's chosen here and keeps playing in the other sections.
 */
export function createMusicView(db: Firestore, groupId: string, dock: MusicDock): MusicView {
  const element = document.createElement("section");
  element.className = "panel music";
  element.innerHTML = `
    <form class="row music-form">
      <input type="text" placeholder="Search for a song, or paste a Spotify, Apple Music, or YouTube link" aria-label="Search for a song, or paste a link" autocomplete="off" />
      <button type="submit">Add</button>
    </form>
    <div class="music-results" hidden>
      <p class="music-results-note" role="status"></p>
      <ul class="music-results-list" aria-label="Search results"></ul>
    </div>
    <p class="status music-status" role="status"></p>
    <div class="music-shelf">
      <ul class="music-cards" aria-label="Shared music"></ul>
    </div>
  `;
  const form = element.querySelector<HTMLFormElement>(".music-form")!;
  const input = form.querySelector("input")!;
  const addButton = form.querySelector("button")!;
  const status = element.querySelector<HTMLParagraphElement>(".music-status")!;
  const results = element.querySelector<HTMLElement>(".music-results")!;
  const resultsNote = element.querySelector<HTMLElement>(".music-results-note")!;
  const resultsList = element.querySelector<HTMLUListElement>(".music-results-list")!;
  const shelf = element.querySelector<HTMLElement>(".music-shelf")!;
  const cards = element.querySelector<HTMLUListElement>(".music-cards")!;

  let currentUser: User | null = null;
  let peopleById = new Map<string, MusicPerson>();
  let music: SharedMusic[] = [];
  let stopWatching: Unsubscribe | undefined;
  // Cards already on the page, kept between re-renders so cover pictures don't flicker.
  const shown = new Map<string, Card>();

  function showStatus(message: string, isError = false): void {
    status.textContent = message;
    status.classList.toggle("error", isError);
  }

  /** A card's track, as the music bar and its queue know it. */
  function queued(track: SharedMusic): QueuedTrack {
    return { id: track.id, link: track.link, addedBy: peopleById.get(track.uid)?.name ?? track.name };
  }

  /** Marks the card that's playing, and the ones waiting in the queue. */
  function markPlaying(): void {
    const state = dock.state();
    for (const [id, card] of shown) {
      const status = trackStatus(state, id);
      card.main.setAttribute("aria-pressed", String(status === "playing"));
      card.item.classList.toggle("is-queued", status === "queued");
    }
  }

  /** Says what happened to a track, using its title once the service has told us. */
  function confirm(track: SharedMusic, what: string): void {
    void getMusicDetails(track.link).then((details) => showStatus(`"${details.title}" ${what}`));
  }

  async function remove(track: SharedMusic, button: HTMLButtonElement): Promise<void> {
    if (!(await confirmDialog({ title: "Remove this song?", message: "It will come off the group playlist for everyone.", confirmLabel: "Remove", danger: true }))) return;
    button.disabled = true;
    try {
      await deleteDoc(doc(db, "groups", groupId, "music", track.id));
    } catch (error) {
      button.disabled = false;
      showStatus(`Couldn't remove that. ${error instanceof Error ? error.message : ""}`, true);
    }
  }

  // One menu is shared by all the cards, and shown next to the dots that were clicked.
  const menu = document.createElement("ul");
  menu.className = "music-menu";
  menu.setAttribute("role", "menu");
  menu.hidden = true;
  element.append(menu);
  let openMenuButton: HTMLButtonElement | null = null;

  function closeMenu(): void {
    menu.hidden = true;
    openMenuButton?.setAttribute("aria-expanded", "false");
    openMenuButton = null;
  }

  function menuItem(label: string, onChoose: () => void, danger = false): HTMLLIElement {
    const li = document.createElement("li");
    li.setAttribute("role", "none");
    const button = document.createElement("button");
    button.type = "button";
    button.className = danger ? "music-menu-item danger" : "music-menu-item";
    button.setAttribute("role", "menuitem");
    button.textContent = label;
    button.addEventListener("click", () => {
      closeMenu();
      onChoose();
    });
    li.append(button);
    return li;
  }

  function openMenu(track: SharedMusic, button: HTMLButtonElement): void {
    closeMenu();
    const items = [
      menuItem("Play next", () => {
        dock.playNext(queued(track));
        confirm(track, "will play next.");
      }),
      menuItem("Add to queue", () => {
        dock.addToQueue(queued(track));
        confirm(track, "was added to the queue.");
      }),
    ];
    // Only the person who added a song can remove it.
    if (track.uid === currentUser?.uid) items.push(menuItem("Remove from playlist", () => void remove(track, button), true));
    menu.replaceChildren(...items);
    menu.hidden = false;
    // Right under the dots, lined up with the card's right edge, or above them near the bottom of the screen.
    const dots = button.getBoundingClientRect();
    const width = menu.offsetWidth || 190;
    const height = menu.offsetHeight || 120;
    const below = dots.bottom + 6 + height <= window.innerHeight;
    menu.style.left = `${Math.max(8, Math.min(window.innerWidth - width - 8, dots.right - width))}px`;
    menu.style.top = `${below ? dots.bottom + 6 : Math.max(8, dots.top - height - 6)}px`;
    button.setAttribute("aria-expanded", "true");
    openMenuButton = button;
    menu.querySelector<HTMLButtonElement>("button")?.focus();
  }

  // Clicking anywhere else, pressing Escape, or scrolling the cards puts the menu away.
  document.addEventListener("click", (event) => {
    if (openMenuButton && !(event.target as Element).closest(".music-menu")) closeMenu();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && openMenuButton) {
      const button = openMenuButton;
      closeMenu();
      button.focus();
    }
  });
  cards.addEventListener("scroll", closeMenu);

  /** A card: the cover picture, title, who added it, and a menu of what you can do with it. */
  function createCard(track: SharedMusic): Card {
    const item = document.createElement("li");
    item.className = "music-card";
    const main = document.createElement("button");
    main.type = "button";
    main.className = "music-card-main";
    main.setAttribute("aria-pressed", "false");
    main.addEventListener("click", () => dock.playNow(queued(track)));

    const cover = document.createElement("span");
    cover.className = `music-cover ${track.link.platform}`;
    const note = document.createElement("span");
    note.className = "music-cover-note";
    note.textContent = "♪";
    const badge = document.createElement("span");
    badge.className = "music-badge";
    badge.textContent = platformLabel(track.link.platform);
    cover.append(note, badge);

    const title = document.createElement("span");
    title.className = "music-title";
    title.textContent = "Loading…";
    const subtitle = document.createElement("span");
    subtitle.className = "music-subtitle";
    const who = document.createElement("span");
    who.className = "music-who";
    main.append(cover, title, subtitle, who);
    item.append(main);

    // The three dots at the card's top-right open its menu: play next, add to queue, and remove.
    const menuButton = document.createElement("button");
    menuButton.type = "button";
    menuButton.className = "music-card-menu-button";
    menuButton.setAttribute("aria-label", "More actions for this song");
    menuButton.setAttribute("aria-haspopup", "menu");
    menuButton.setAttribute("aria-expanded", "false");
    menuButton.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2.2" /><circle cx="12" cy="12" r="2.2" /><circle cx="19" cy="12" r="2.2" /></svg>';
    menuButton.addEventListener("click", (event) => {
      event.stopPropagation();
      if (openMenuButton === menuButton) closeMenu();
      else openMenu(track, menuButton);
    });
    item.append(menuButton);

    // The title and cover picture come from the music service, so they show up a moment after the card.
    void getMusicDetails(track.link).then((details) => {
      title.textContent = details.title;
      main.title = details.title;
      subtitle.textContent = details.subtitle;
      if (details.artwork) {
        const picture = document.createElement("img");
        picture.src = details.artwork;
        picture.alt = "";
        picture.loading = "lazy";
        picture.addEventListener("load", () => note.remove());
        cover.prepend(picture);
      }
    });

    return { item, main, who };
  }

  function renderCards(): void {
    for (const track of music) {
      let card = shown.get(track.id);
      if (!card) {
        card = createCard(track);
        shown.set(track.id, card);
      }
      const person = peopleById.get(track.uid);
      // Show the person's current display name, even if they've changed it since.
      card.who.textContent = `Added by ${person?.name ?? track.name}`;
      card.who.style.setProperty("--person-color", person?.color ?? "#cbd5e1");
    }
    for (const id of [...shown.keys()]) if (!music.some((track) => track.id === id)) shown.delete(id);
    cards.replaceChildren(...music.map((track) => shown.get(track.id)!.item));
    markPlaying();
    shelf.classList.toggle("empty", music.length === 0);
    if (music.length === 0 && stopWatching) showStatus(EMPTY_MESSAGE);
    else if (status.textContent === EMPTY_MESSAGE) showStatus("");
  }

  /** Adds a song, album, video, or playlist to the group playlist. Returns whether it worked. */
  async function addLink(link: MusicLink): Promise<boolean> {
    if (!currentUser) return false;
    if (music.some((track) => track.link.url === link.url)) {
      showStatus("That's already in the playlist.", true);
      return false;
    }
    addButton.disabled = true;
    try {
      await addDoc(collection(db, "groups", groupId, "music"), {
        uid: currentUser.uid,
        name: currentUser.displayName || "Someone",
        url: link.url,
        addedAt: serverTimestamp(),
      });
      showStatus(`Added the ${link.kind} to the playlist.`);
      // New cards go first, so scroll back up to show it.
      cards.scrollTo({ top: 0, behavior: "smooth" });
      return true;
    } catch (error) {
      showStatus(`Couldn't add that. ${error instanceof Error ? error.message : ""}`, true);
      return false;
    } finally {
      addButton.disabled = false;
      input.focus();
    }
  }

  // --- Searching by name ---

  let searchTimer: number | undefined;
  /** Which search is the latest, so a slow answer to an older one is ignored. */
  let searchCount = 0;

  function hideResults(): void {
    window.clearTimeout(searchTimer);
    searchCount += 1;
    results.hidden = true;
    resultsList.replaceChildren();
  }

  /** What the button says: Search for words, Add for a link. */
  function showButtonLabel(): void {
    addButton.textContent = isSearchable(input.value) ? "Search" : "Add";
  }

  function renderResults(found: SearchResult[]): void {
    resultsNote.textContent = found.length === 0 ? "No songs found. Try other words, or paste a link." : "Songs from Apple Music. Paste a link to add from Spotify or YouTube.";
    resultsList.replaceChildren(
      ...found.map((song) => {
        const item = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "music-result";
        const alreadyAdded = music.some((track) => track.link.url === song.link.url);
        button.disabled = alreadyAdded;
        const cover = document.createElement("span");
        cover.className = "music-result-cover";
        if (song.artwork) {
          const picture = document.createElement("img");
          picture.src = song.artwork;
          picture.alt = "";
          picture.loading = "lazy";
          cover.append(picture);
        }
        const text = document.createElement("span");
        text.className = "music-result-text";
        const title = document.createElement("strong");
        title.textContent = song.title;
        const artist = document.createElement("span");
        artist.textContent = song.artist;
        text.append(title, artist);
        const action = document.createElement("span");
        action.className = "music-result-action";
        action.textContent = alreadyAdded ? "In the playlist" : "+ Add";
        button.append(cover, text, action);
        button.addEventListener("click", async () => {
          if (await addLink(song.link)) {
            input.value = "";
            showButtonLabel();
            hideResults();
          }
        });
        item.append(button);
        return item;
      }),
    );
  }

  async function runSearch(term: string): Promise<void> {
    const mine = ++searchCount;
    results.hidden = false;
    resultsNote.textContent = "Searching…";
    resultsList.replaceChildren();
    try {
      const found = await searchSongs(term);
      if (mine === searchCount) renderResults(found);
    } catch {
      if (mine !== searchCount) return;
      resultsNote.textContent = "Couldn't search right now. You can still paste a link.";
    }
  }

  input.addEventListener("input", () => {
    showButtonLabel();
    window.clearTimeout(searchTimer);
    if (!isSearchable(input.value)) {
      hideResults();
      return;
    }
    const term = input.value;
    searchTimer = window.setTimeout(() => void runSearch(term), SEARCH_DELAY_MS);
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hideResults();
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!currentUser) return;
    // Words are searched for right away; a link is added.
    if (isSearchable(input.value)) {
      window.clearTimeout(searchTimer);
      void runSearch(input.value);
      return;
    }
    const link = parseMusicLink(input.value);
    if ("error" in link) {
      showStatus(looksLikeLink(input.value) ? link.error : "Type a song name to search, or paste a Spotify, Apple Music, or YouTube link.", true);
      return;
    }
    if (await addLink(link)) {
      input.value = "";
      showButtonLabel();
      hideResults();
    }
  });

  // The card that's playing (or queued) follows the music bar, including when it moves on by itself.
  dock.onChange(markPlaying);

  function stop(): void {
    stopWatching?.();
    stopWatching = undefined;
    music = [];
    shown.clear();
    dock.close();
  }

  return {
    element,
    update(user, isMember, people) {
      // A different person is viewing: their cards need their own Remove buttons.
      if (user?.uid !== currentUser?.uid) shown.clear();
      currentUser = user;
      peopleById = new Map(people.map((person) => [person.id, person]));
      form.hidden = !isMember;
      shelf.hidden = !isMember;
      if (!isMember) {
        stop();
        cards.replaceChildren();
        showStatus("Add your calendar to share music with the group.");
        return;
      }
      if (!stopWatching) {
        showStatus("Loading the playlist…");
        stopWatching = watchMusic(
          db,
          groupId,
          (updated) => {
            music = updated;
            if (status.textContent === "Loading the playlist…") showStatus("");
            renderCards();
          },
          (error) => showStatus(`Couldn't load the playlist. ${error.message}`, true),
        );
      } else renderCards();
    },
  };
}
