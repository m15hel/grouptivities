// The Wishlist section: things the group wants to do someday, with votes, and a way to turn one into a real event.

import type { User } from "firebase/auth";
import type { Firestore, Unsubscribe } from "firebase/firestore";
import { confirmDialog } from "./dialog";
import { renderMap, renderMapLinks } from "./mapLinks";
import { attachPlaceSuggestions } from "./placeSearch";
import {
  MAX_WISH_COST_LENGTH,
  MAX_WISH_NOTES_LENGTH,
  MAX_WISH_PLACE_LENGTH,
  MAX_WISH_TITLE_LENGTH,
  createWish,
  deleteWish,
  setWishVote,
  sortWishes,
  validateWishDraft,
  votesLabel,
  watchWishes,
  type Wish,
} from "./wishes";

export interface WishlistView {
  element: HTMLElement;
  update(user: User | null, isMember: boolean, displayName: string): void;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

export interface WishCardActions {
  /** Whether someone's vote is being saved, so its button can't be pressed twice. */
  busyWishId: string | null;
  /** Whether a wish's map is showing, and a way to show or hide it. */
  isMapOpen(wish: Wish): boolean;
  toggleMap(wish: Wish): void;
  vote(wish: Wish, inNow: boolean): void;
  schedule(wish: Wish): void;
  remove(wish: Wish): void;
}

/** One wish as a card: what it is, who suggested it, where and how much, who's in, and what you can do. */
export function renderWishCard(wish: Wish, meId: string | null, actions: WishCardActions): HTMLElement {
  const card = make("li", "wish-card");
  card.append(make("h3", "wish-title", wish.title), make("p", "wish-by", `Suggested by ${wish.createdByName}`));
  if (wish.location || wish.cost) {
    const chips = make("p", "wish-chips");
    if (wish.location) chips.append(make("span", "wish-chip", wish.location));
    if (wish.cost) chips.append(make("span", "wish-chip", wish.cost));
    card.append(chips);
  }
  if (wish.location) card.append(renderMapLinks(wish.location, actions.isMapOpen(wish), () => actions.toggleMap(wish)));
  if (wish.location && actions.isMapOpen(wish)) card.append(renderMap(wish.location));
  if (wish.notes) card.append(make("p", "wish-notes", wish.notes));

  const names = Object.values(wish.votes);
  const isIn = meId !== null && meId in wish.votes;
  const row = make("div", "wish-vote-row");
  const vote = make("button", "secondary small wish-vote", isIn ? "You're in" : "I'm in");
  vote.type = "button";
  vote.setAttribute("aria-pressed", String(isIn));
  vote.disabled = meId === null || actions.busyWishId === wish.id;
  vote.addEventListener("click", () => actions.vote(wish, !isIn));
  row.append(vote, make("span", "wish-count", votesLabel(names.length)));
  card.append(row);
  if (names.length > 0) card.append(make("p", "wish-names", names.join(", ")));

  const buttons = make("div", "wish-actions");
  const schedule = make("button", "game-group-button wish-schedule", "Schedule it");
  schedule.type = "button";
  schedule.disabled = meId === null;
  schedule.addEventListener("click", () => actions.schedule(wish));
  buttons.append(schedule);
  if (meId !== null && wish.createdBy === meId) {
    const remove = make("button", "link wish-remove", "Remove");
    remove.type = "button";
    remove.addEventListener("click", () => actions.remove(wish));
    buttons.append(remove);
  }
  card.append(buttons);
  return card;
}

/**
 * Builds the Wishlist section once per group page. `onSchedule` is called when someone wants a wish
 * turned into a real event; the group page then opens the new-event form with it filled in.
 */
export function createWishlistView(db: Firestore, groupId: string, onSchedule: (wish: Wish, removeWish: () => Promise<void>) => void): WishlistView {
  const element = make("section", "wishlist");
  element.innerHTML = `
    <div class="events-head">
      <h2>Wishlist</h2>
      <button type="button" class="new-wish-button">+ Add a wish</button>
    </div>
    <p class="panel-sub">Things the group wants to do someday, with no date yet. Say you're in, and schedule one when the time is right.</p>
    <form class="panel event-form wish-form" hidden>
      <label>What would you like to do? <input name="title" type="text" maxlength="${MAX_WISH_TITLE_LENGTH}" placeholder="e.g. Go ice skating" autocomplete="off" /></label>
      <label>Where (optional) <input name="location" type="text" maxlength="${MAX_WISH_PLACE_LENGTH}" placeholder="Start typing a place" autocomplete="off" /></label>
      <label>Rough cost (optional) <input name="cost" type="text" maxlength="${MAX_WISH_COST_LENGTH}" placeholder="e.g. $10 each, or free" autocomplete="off" /></label>
      <label>Notes (optional) <textarea name="notes" rows="2" maxlength="${MAX_WISH_NOTES_LENGTH}" placeholder="Anything else the group should know"></textarea></label>
      <div class="row">
        <button type="submit">Add to wishlist</button>
        <button type="button" class="link cancel-wish">Cancel</button>
      </div>
    </form>
    <p class="status wish-status" role="status"></p>
    <ul class="wish-list"></ul>
  `;
  const addButton = element.querySelector<HTMLButtonElement>(".new-wish-button")!;
  const form = element.querySelector<HTMLFormElement>(".wish-form")!;
  attachPlaceSuggestions(form.querySelector<HTMLInputElement>("input[name=location]")!);
  const status = element.querySelector<HTMLParagraphElement>(".wish-status")!;
  const list = element.querySelector<HTMLUListElement>(".wish-list")!;

  let currentUser: User | null = null;
  let myName = "";
  let wishes: Wish[] = [];
  let loaded = false;
  let busyWishId: string | null = null;
  let stopWatching: Unsubscribe | undefined;

  function showStatus(message: string, isError = false): void {
    status.textContent = message;
    status.classList.toggle("error", isError);
  }

  function openForm(open: boolean): void {
    form.hidden = !open;
    addButton.hidden = open;
    if (open) form.querySelector<HTMLInputElement>("input[name=title]")!.focus();
  }

  addButton.addEventListener("click", () => openForm(true));
  form.querySelector(".cancel-wish")!.addEventListener("click", () => {
    form.reset();
    openForm(false);
    showStatus("");
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!currentUser) return;
    const values = new FormData(form);
    const validated = validateWishDraft({
      title: String(values.get("title") ?? ""),
      location: String(values.get("location") ?? ""),
      cost: String(values.get("cost") ?? ""),
      notes: String(values.get("notes") ?? ""),
    });
    if ("error" in validated) {
      showStatus(validated.error, true);
      return;
    }
    const submit = form.querySelector<HTMLButtonElement>("button[type=submit]")!;
    submit.disabled = true;
    try {
      await createWish(db, groupId, { uid: currentUser.uid, name: myName }, validated);
      form.reset();
      openForm(false);
      showStatus(`"${validated.title}" is on the wishlist. Ask the group to say they're in!`);
    } catch (error) {
      showStatus(`Couldn't add that. ${errorText(error)}`, true);
    } finally {
      submit.disabled = false;
    }
  });

  // Wishes whose map is open, so maps stay open when the list redraws.
  const openMaps = new Set<string>();

  const actions: WishCardActions = {
    get busyWishId() {
      return busyWishId;
    },
    isMapOpen: (wish) => openMaps.has(wish.id),
    toggleMap(wish) {
      if (openMaps.has(wish.id)) openMaps.delete(wish.id);
      else openMaps.add(wish.id);
      render();
    },
    async vote(wish, inNow) {
      if (!currentUser) return;
      busyWishId = wish.id;
      render();
      try {
        await setWishVote(db, groupId, wish.id, currentUser.uid, inNow ? myName : null);
      } catch (error) {
        showStatus(`Couldn't save that. ${errorText(error)}`, true);
      } finally {
        busyWishId = null;
        render();
      }
    },
    schedule(wish) {
      onSchedule(wish, () => deleteWish(db, groupId, wish.id));
    },
    async remove(wish) {
      if (!(await confirmDialog({ title: "Remove this wish?", message: `"${wish.title}" will come off the wishlist for everyone.`, confirmLabel: "Remove", danger: true }))) return;
      try {
        await deleteWish(db, groupId, wish.id);
        showStatus("");
      } catch (error) {
        showStatus(`Couldn't remove it. ${errorText(error)}`, true);
      }
    },
  };

  function render(): void {
    list.replaceChildren();
    if (!loaded) return;
    if (wishes.length === 0) {
      list.append(make("li", "wish-empty", "Nothing on the wishlist yet. Add something the group wants to do someday!"));
      return;
    }
    for (const wish of sortWishes(wishes)) list.append(renderWishCard(wish, currentUser?.uid ?? null, actions));
  }

  return {
    element,
    update(user, isMember, displayName) {
      currentUser = user;
      myName = displayName;
      addButton.hidden = !isMember || !form.hidden;
      if (!isMember) {
        stopWatching?.();
        stopWatching = undefined;
        loaded = false;
        list.replaceChildren();
        showStatus("Add your calendar to see and add to the group's wishlist.");
        return;
      }
      if (!stopWatching) {
        showStatus("Loading the wishlist…");
        stopWatching = watchWishes(
          db,
          groupId,
          (updated) => {
            wishes = updated;
            if (!loaded) showStatus("");
            loaded = true;
            render();
          },
          (error) => showStatus(`Couldn't load the wishlist. ${error.message}`, true),
        );
      }
      render();
    },
  };
}
