// The Memories tab: the group's scrapbook of photos and captions, newest first.

import type { User } from "firebase/auth";
import type { Firestore, Unsubscribe } from "firebase/firestore";
import { confirmDialog } from "./dialog";
import { watchEvents, type GroupEvent } from "./events";
import {
  MAX_CAPTION_LENGTH,
  createMemory,
  deleteMemory,
  eventTagLabel,
  heartsLabel,
  setMemoryHeart,
  sortMemories,
  validateMemoryDraft,
  watchMemories,
  type Memory,
} from "./memories";
import { shrinkImage } from "./memoryPhoto";
import { loadPhoto } from "./photoCrop";

export interface MemoriesView {
  element: HTMLElement;
  update(user: User | null, isMember: boolean, displayName: string): void;
}

const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 2.7 4.5 6.4 4.5c2.1 0 3.8 1.1 5.6 3.2 1.8-2.1 3.5-3.2 5.6-3.2 3.7 0 5.5 3.9 4 7.3C19.5 16.4 12 21 12 21z" /></svg>';

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

export interface MemoryCardActions {
  /** Whose heart is being saved, so that button can't be pressed twice. */
  busyMemoryId: string | null;
  heart(memory: Memory, on: boolean): void;
  remove(memory: Memory): void;
}

const dayLabel = (date: Date) => date.toLocaleDateString(undefined, { month: "short", day: "numeric" });

/** One memory as a polaroid-style card: the photo, the caption, the event it's about, who added it, and the heart button. */
export function renderMemoryCard(memory: Memory, meId: string | null, actions: MemoryCardActions): HTMLElement {
  const card = make("li", "memory-card");
  if (memory.photo) {
    const frame = make("div", "memory-photo");
    const image = document.createElement("img");
    image.src = memory.photo;
    image.alt = memory.caption || `A memory added by ${memory.createdByName}`;
    image.loading = "lazy";
    frame.append(image);
    card.append(frame);
  }
  if (memory.caption) card.append(make("p", "memory-caption", memory.caption));
  if (memory.eventTitle) card.append(make("p", "memory-event", eventTagLabel(memory.eventTitle, memory.eventStart)));
  card.append(make("p", "memory-by", `Added by ${memory.createdByName} · ${dayLabel(memory.createdAt)}`));

  const hearts = Object.values(memory.hearts);
  const loved = meId !== null && meId in memory.hearts;
  const row = make("div", "memory-heart-row");
  const heart = make("button", "memory-heart");
  heart.type = "button";
  heart.innerHTML = HEART;
  heart.setAttribute("aria-pressed", String(loved));
  heart.setAttribute("aria-label", loved ? "Take back your heart" : "Heart this memory");
  heart.disabled = meId === null || actions.busyMemoryId === memory.id;
  heart.addEventListener("click", () => actions.heart(memory, !loved));
  row.append(heart, make("span", "memory-hearts", heartsLabel(hearts.length)));
  if (meId !== null && memory.createdBy === meId) {
    const remove = make("button", "link memory-remove", "Delete");
    remove.type = "button";
    remove.addEventListener("click", () => actions.remove(memory));
    row.append(remove);
  }
  card.append(row);
  if (hearts.length > 0) card.append(make("p", "memory-names", hearts.join(", ")));
  return card;
}

/** Builds the Memories tab once per group page. It listens for memories and events once someone in the group opens it. */
export function createMemoriesView(db: Firestore, groupId: string): MemoriesView {
  const element = make("section", "memories");
  element.innerHTML = `
    <div class="events-head">
      <h2>Memories</h2>
      <button type="button" class="new-memory-button">+ Add a memory</button>
    </div>
    <p class="panel-sub">The group's scrapbook. Add a photo, a caption, or both, and tie it to an event if you like.</p>
    <form class="panel event-form memory-form" hidden>
      <div class="memory-picker">
        <label class="memory-file-button game-group-button">Choose a photo<input name="photo" type="file" accept="image/*" hidden /></label>
        <img class="memory-preview" alt="Preview of your photo" hidden />
      </div>
      <label>Caption (optional) <input name="caption" type="text" maxlength="${MAX_CAPTION_LENGTH}" placeholder="e.g. Best pizza ever" autocomplete="off" /></label>
      <label>Which event? (optional)
        <select name="event"><option value="">Not about a specific event</option></select>
      </label>
      <div class="row">
        <button type="submit">Save memory</button>
        <button type="button" class="link cancel-memory">Cancel</button>
      </div>
    </form>
    <p class="status memory-status" role="status"></p>
    <ul class="memory-list"></ul>
  `;
  const addButton = element.querySelector<HTMLButtonElement>(".new-memory-button")!;
  const form = element.querySelector<HTMLFormElement>(".memory-form")!;
  const fileInput = form.querySelector<HTMLInputElement>("input[name=photo]")!;
  const preview = form.querySelector<HTMLImageElement>(".memory-preview")!;
  const eventSelect = form.querySelector<HTMLSelectElement>("select[name=event]")!;
  const status = element.querySelector<HTMLParagraphElement>(".memory-status")!;
  const list = element.querySelector<HTMLUListElement>(".memory-list")!;

  let currentUser: User | null = null;
  let myName = "";
  let memories: Memory[] = [];
  let events: GroupEvent[] = [];
  let loaded = false;
  let busyMemoryId: string | null = null;
  let pendingPhoto = "";
  let stopMemories: Unsubscribe | undefined;
  let stopEvents: Unsubscribe | undefined;

  function showStatus(message: string, isError = false): void {
    status.textContent = message;
    status.classList.toggle("error", isError);
  }

  /** Puts the group's events in the "Which event?" list, newest first, keeping the choice that was made. */
  function fillEventChoices(): void {
    const chosen = eventSelect.value;
    const options = [...events]
      .sort((a, b) => b.start.getTime() - a.start.getTime())
      .map((event) => {
        const option = document.createElement("option");
        option.value = event.id;
        option.textContent = eventTagLabel(event.title, event.start);
        return option;
      });
    eventSelect.replaceChildren(new Option("Not about a specific event", ""), ...options);
    eventSelect.value = events.some((event) => event.id === chosen) ? chosen : "";
  }

  function resetForm(): void {
    form.reset();
    pendingPhoto = "";
    preview.hidden = true;
    preview.removeAttribute("src");
  }

  function openForm(open: boolean): void {
    form.hidden = !open;
    addButton.hidden = open;
  }

  addButton.addEventListener("click", () => openForm(true));
  form.querySelector(".cancel-memory")!.addEventListener("click", () => {
    resetForm();
    openForm(false);
    showStatus("");
  });

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    showStatus("Getting your photo ready…");
    try {
      const shrunk = shrinkImage(await loadPhoto(file));
      if (!shrunk) throw new Error("That photo is too big to keep. Try a different one.");
      pendingPhoto = shrunk;
      preview.src = shrunk;
      preview.hidden = false;
      showStatus("");
    } catch (error) {
      pendingPhoto = "";
      preview.hidden = true;
      fileInput.value = "";
      showStatus(errorText(error), true);
    }
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!currentUser) return;
    const chosen = events.find((candidate) => candidate.id === eventSelect.value);
    const validated = validateMemoryDraft({
      photo: pendingPhoto,
      caption: String(new FormData(form).get("caption") ?? ""),
      event: chosen ? { id: chosen.id, title: chosen.title, start: chosen.start } : null,
    });
    if ("error" in validated) {
      showStatus(validated.error, true);
      return;
    }
    const submit = form.querySelector<HTMLButtonElement>("button[type=submit]")!;
    submit.disabled = true;
    showStatus("Saving your memory…");
    try {
      await createMemory(db, groupId, { uid: currentUser.uid, name: myName }, validated);
      resetForm();
      openForm(false);
      showStatus("Memory saved! It's at the top of the scrapbook.");
    } catch (error) {
      showStatus(`Couldn't save that. ${errorText(error)}`, true);
    } finally {
      submit.disabled = false;
    }
  });

  const actions: MemoryCardActions = {
    get busyMemoryId() {
      return busyMemoryId;
    },
    async heart(memory, on) {
      if (!currentUser) return;
      busyMemoryId = memory.id;
      render();
      try {
        await setMemoryHeart(db, groupId, memory.id, currentUser.uid, on ? myName : null);
      } catch (error) {
        showStatus(`Couldn't save that. ${errorText(error)}`, true);
      } finally {
        busyMemoryId = null;
        render();
      }
    },
    async remove(memory) {
      if (!(await confirmDialog({ title: "Delete this memory?", message: "It will disappear for everyone in the group.", confirmLabel: "Delete", danger: true }))) return;
      try {
        await deleteMemory(db, groupId, memory.id);
        showStatus("");
      } catch (error) {
        showStatus(`Couldn't delete it. ${errorText(error)}`, true);
      }
    },
  };

  function render(): void {
    list.replaceChildren();
    if (!loaded) return;
    if (memories.length === 0) {
      list.append(make("li", "memory-empty", "No memories yet. Add the first photo from your last hangout!"));
      return;
    }
    for (const memory of sortMemories(memories)) list.append(renderMemoryCard(memory, currentUser?.uid ?? null, actions));
  }

  return {
    element,
    update(user, isMember, displayName) {
      currentUser = user;
      myName = displayName;
      addButton.hidden = !isMember || !form.hidden;
      if (!isMember) {
        stopMemories?.();
        stopEvents?.();
        stopMemories = stopEvents = undefined;
        loaded = false;
        list.replaceChildren();
        showStatus("Add your calendar to see and add to the group's memories.");
        return;
      }
      if (!stopMemories) {
        showStatus("Loading the memories…");
        stopMemories = watchMemories(
          db,
          groupId,
          (updated) => {
            memories = updated;
            if (!loaded) showStatus("");
            loaded = true;
            render();
          },
          (error) => showStatus(`Couldn't load the memories. ${error.message}`, true),
        );
        stopEvents = watchEvents(
          db,
          groupId,
          (updated) => {
            events = updated;
            fillEventChoices();
          },
          () => undefined,
        );
      }
      render();
    },
  };
}
