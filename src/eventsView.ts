// The Events tab: create a group event, see upcoming ones, and RSVP.
// Going adds the event to your Google Calendar; changing your mind removes it.

import type { Auth, User } from "firebase/auth";
import type { Firestore, Unsubscribe } from "firebase/firestore";
import { confirmDialog } from "./dialog";
import { addComment, deleteComment, editComment, setReaction, watchComments } from "./eventComments";
import { createCommentsSection, type CommentsSection } from "./eventCommentsView";
import {
  MAX_EVENT_TITLE_LENGTH,
  MAX_LOCATION_LENGTH,
  MAX_NOTES_LENGTH,
  attendanceLabel,
  createEvent,
  deleteEvent,
  eventMatchesSearch,
  eventTimeLabel,
  fetchGoogleEventId,
  forgetGoogleEventId,
  saveGoogleEventId,
  setAttending,
  updateEvent,
  validateEventDraft,
  watchEvents,
  type GroupEvent,
} from "./events";
import { addToGoogleCalendar, getGoogleAccess, removeFromGoogleCalendar, updateInGoogleCalendar, type GoogleSignIn } from "./googleCalendar";
import { renderMap, renderMapMenu } from "./mapLinks";
import { createMoreMenu } from "./moreMenu";
import { attachPlaceSuggestions } from "./placeSearch";

export interface EventsView {
  element: HTMLElement;
  update(user: User | null, isMember: boolean, displayName: string): void;
  /** Opens the new-event form with a wish's details filled in. `afterCreate` runs once the event is made (not if they cancel). */
  startFromWish(wish: { title: string; location: string; notes: string }, afterCreate: () => Promise<void>): void;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

/** Today as "2026-10-09", for the date picker's starting value and minimum. */
const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-10-09", the way a date input wants it. */
const dateForInput = (date: Date): string => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** "18:00", the way a time input wants it. */
const timeForInput = (date: Date): string => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

const todayForInput = (): string => dateForInput(new Date());

/**
 * Builds the Events tab once per group page, so a half-filled form and the live
 * connection survive the page re-rendering when someone's calendar changes.
 */
export function createEventsView(db: Firestore, auth: Auth, groupId: string, groupName: () => string): EventsView {
  const element = document.createElement("section");
  element.className = "events";
  element.innerHTML = `
    <div class="events-head">
      <h2>Events</h2>
      <button type="button" class="new-event-button">+ New event</button>
    </div>
    <form class="panel event-form" hidden>
      <label>Event name <input name="title" type="text" maxlength="${MAX_EVENT_TITLE_LENGTH}" placeholder="e.g. Study session" autocomplete="off" /></label>
      <label>Location <input name="location" type="text" maxlength="${MAX_LOCATION_LENGTH}" placeholder="Start typing a place, e.g. Grainger Library" autocomplete="off" /></label>
      <div class="event-form-times">
        <label>Starts on <input name="date" type="date" /></label>
        <label>Start time <input name="startTime" type="time" value="18:00" /></label>
        <label>Ends on <input name="endDate" type="date" /></label>
        <label>End time <input name="endTime" type="time" value="20:00" /></label>
      </div>
      <label>Notes <textarea name="notes" rows="2" maxlength="${MAX_NOTES_LENGTH}" placeholder="Anything people should know (optional)"></textarea></label>
      <div class="row">
        <button type="submit">Create event</button>
        <button type="button" class="link cancel-event">Cancel</button>
      </div>
    </form>
    <div class="event-search">
      <span class="event-search-icon" aria-hidden="true">🔍</span>
      <input type="search" placeholder="Search events: name, place, person, or day (e.g. friday)" aria-label="Search events" />
    </div>
    <p class="status events-status" role="status"></p>
    <p class="event-results" aria-live="polite"></p>
    <ul class="event-list"></ul>
  `;
  const newButton = element.querySelector<HTMLButtonElement>(".new-event-button")!;
  const form = element.querySelector<HTMLFormElement>(".event-form")!;
  const dateInput = form.querySelector<HTMLInputElement>("input[name=date]")!;
  const endDateInput = form.querySelector<HTMLInputElement>("input[name=endDate]")!;
  attachPlaceSuggestions(form.querySelector<HTMLInputElement>("input[name=location]")!);
  const status = element.querySelector<HTMLParagraphElement>(".events-status")!;
  const list = element.querySelector<HTMLUListElement>(".event-list")!;
  const searchInput = element.querySelector<HTMLInputElement>(".event-search input")!;
  const results = element.querySelector<HTMLParagraphElement>(".event-results")!;
  searchInput.addEventListener("input", () => render());

  let currentUser: User | null = null;
  let myName = "";
  let events: GroupEvent[] = [];
  let loaded = false;
  let stopWatching: Unsubscribe | undefined;
  // Which event's RSVP is in progress, so its button can show "Adding…" and not be clicked twice.
  let busyEventId: string | null = null;
  // Events whose map is open, so maps stay open when the list re-renders.
  const openMaps = new Set<string>();

  // Each event's comments are built once and moved into the redrawn card, so typing isn't lost.
  const commentSections = new Map<string, CommentsSection>();

  function commentsFor(eventId: string): CommentsSection {
    let section = commentSections.get(eventId);
    if (!section) {
      section = createCommentsSection(
        {
          watch: (onChange, onError) => watchComments(db, groupId, eventId, onChange, onError),
          add: (text) => addComment(db, groupId, eventId, { uid: currentUser!.uid, name: myName }, text),
          edit: (commentId, text) => editComment(db, groupId, eventId, commentId, text),
          remove: (commentId) => deleteComment(db, groupId, eventId, commentId),
          react: (commentId, emoji, isOn) => setReaction(db, groupId, eventId, commentId, currentUser!.uid, emoji, isOn),
        },
        () => currentUser?.uid ?? "",
      );
      commentSections.set(eventId, section);
    }
    return section;
  }

  /** Stops following comments for events that are gone (or for all of them). */
  function dropComments(keep: Set<string> = new Set()): void {
    for (const [eventId, section] of commentSections) {
      if (keep.has(eventId)) continue;
      section.stop();
      commentSections.delete(eventId);
    }
  }

  function showStatus(message: string, isError = false): void {
    status.textContent = message;
    status.classList.toggle("error", isError);
  }

  // The event being edited, or null when the form is making a new one.
  let editingEvent: GroupEvent | null = null;
  const submitButton = form.querySelector<HTMLButtonElement>("button[type=submit]")!;

  // Set when the form was opened from a wishlist wish: what to do once the event exists.
  let afterCreate: (() => Promise<void>) | null = null;

  function openForm(open: boolean): void {
    if (!open) editingEvent = null;
    submitButton.textContent = editingEvent ? "Save changes" : "Create event";
    form.hidden = !open;
    newButton.hidden = open;
    if (open) {
      dateInput.min = todayForInput();
      if (!dateInput.value) dateInput.value = todayForInput();
      if (!endDateInput.value) endDateInput.value = dateInput.value;
      endDateInput.min = dateInput.value;
      form.querySelector<HTMLInputElement>("input[name=title]")!.focus();
    }
  }

  // The end date follows the start date until it would fall before it, so a one-day event needs no extra step.
  dateInput.addEventListener("change", () => {
    endDateInput.min = dateInput.value;
    if (!endDateInput.value || endDateInput.value < dateInput.value) endDateInput.value = dateInput.value;
  });

  newButton.addEventListener("click", () => openForm(true));

  /** Opens the form filled in with an event's details, so its creator can change them. */
  function startEditing(event: GroupEvent): void {
    editingEvent = event;
    afterCreate = null;
    form.reset();
    const field = (name: string) => form.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name=${name}]`)!;
    field("title").value = event.title;
    field("location").value = event.location;
    field("notes").value = event.notes;
    field("date").value = dateForInput(event.start);
    field("startTime").value = timeForInput(event.start);
    field("endDate").value = dateForInput(event.end);
    field("endTime").value = timeForInput(event.end);
    openForm(true);
    showStatus(`Editing "${event.title}".`);
    form.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  form.querySelector(".cancel-event")!.addEventListener("click", () => {
    afterCreate = null;
    form.reset();
    openForm(false);
    showStatus("");
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!currentUser) return;
    const values = new FormData(form);
    const validated = validateEventDraft(
      {
        title: String(values.get("title") ?? ""),
        location: String(values.get("location") ?? ""),
        notes: String(values.get("notes") ?? ""),
        date: String(values.get("date") ?? ""),
        endDate: String(values.get("endDate") ?? ""),
        startTime: String(values.get("startTime") ?? ""),
        endTime: String(values.get("endTime") ?? ""),
      },
      new Date(),
    );
    if ("error" in validated) {
      showStatus(validated.error, true);
      return;
    }
    submitButton.disabled = true;
    try {
      if (editingEvent) {
        await saveEdit(editingEvent, validated);
        return;
      }
      // Sign-in (if needed) has to start straight from the click, before anything is awaited, or the popup is blocked.
      const access = getGoogleAccess(auth);
      access.catch(() => undefined); // handled below, once the event exists
      const creator = { uid: currentUser.uid, name: myName };
      const id = await createEvent(db, groupId, creator, validated);
      form.reset();
      openForm(false);
      showStatus(`"${validated.title}" created. Adding it to your Google Calendar…`);
      // A scheduled wish comes off the wishlist. If that fails, the event is still made, so it's only a note.
      const cleanUp = afterCreate;
      afterCreate = null;
      let wishNote = "";
      if (cleanUp) await cleanUp().catch(() => (wishNote = " It couldn't be taken off the wishlist, so remove it there."));
      // The person who made the event is going, so it goes on their calendar right away.
      try {
        await addMeToCalendar({ ...validated, id, createdBy: creator.uid, createdByName: creator.name, attendees: {}, editedAt: null }, access);
        showStatus(`"${validated.title}" created, and it's on your Google Calendar.${wishNote}`);
      } catch (error) {
        showStatus(`"${validated.title}" was created, but it isn't on your Google Calendar yet. ${errorText(error)} Tap "I'm going" to try again.${wishNote}`, true);
      }
    } catch (error) {
      showStatus(`Couldn't ${editingEvent ? "save the changes" : "create the event"}. ${errorText(error)}`, true);
    } finally {
      submitButton.disabled = false;
    }
  });

  /** Saves an edit. If the person is going, their own Google Calendar copy is changed to match. */
  async function saveEdit(original: GroupEvent, details: { title: string; location: string; notes: string; start: Date; end: Date }): Promise<void> {
    const amGoing = currentUser !== null && Object.keys(original.attendees).includes(currentUser.uid);
    // Sign-in (if needed) has to start straight from the click, before anything is awaited, or the popup is blocked.
    const access = amGoing ? getGoogleAccess(auth) : null;
    await updateEvent(db, groupId, original.id, details);
    form.reset();
    openForm(false);
    if (!access || !currentUser) {
      showStatus(`Saved your changes to "${details.title}".`);
      return;
    }
    try {
      const googleEventId = await fetchGoogleEventId(db, currentUser.uid, groupId, original.id);
      if (googleEventId) await updateInGoogleCalendar((await access).accessToken, googleEventId, details, `From your "${groupName()}" group on Grouptivities`);
      showStatus(`Saved your changes to "${details.title}", and updated your Google Calendar.`);
    } catch (error) {
      showStatus(`Saved your changes, but your Google Calendar still has the old details. ${errorText(error)} Tap "✓ Going" twice to add it again.`, true);
    }
  }

  /** Puts an event on the signed-in person's own Google Calendar and marks them as going. */
  async function addMeToCalendar(event: GroupEvent, access: Promise<GoogleSignIn>): Promise<void> {
    if (!currentUser) return;
    const { accessToken } = await access;
    const { id: googleEventId } = await addToGoogleCalendar(accessToken, event, `From your "${groupName()}" group on Grouptivities`);
    await saveGoogleEventId(db, currentUser.uid, groupId, event.id, googleEventId);
    await setAttending(db, groupId, event.id, currentUser.uid, myName);
  }

  async function goTo(event: GroupEvent): Promise<void> {
    if (!currentUser) return;
    busyEventId = event.id;
    render();
    try {
      showStatus("Adding to your Google Calendar…");
      // Sign-in (if needed) has to start straight from the click, so it is started before anything is awaited.
      await addMeToCalendar(event, getGoogleAccess(auth));
      showStatus(`You're going to "${event.title}". It's on your Google Calendar.`);
    } catch (error) {
      showStatus(errorText(error), true);
    } finally {
      busyEventId = null;
      render();
    }
  }

  async function notGoing(event: GroupEvent): Promise<void> {
    if (!currentUser) return;
    busyEventId = event.id;
    render();
    try {
      const { accessToken } = await getGoogleAccess(auth);
      const googleEventId = await fetchGoogleEventId(db, currentUser.uid, groupId, event.id);
      if (googleEventId) {
        await removeFromGoogleCalendar(accessToken, googleEventId);
        await forgetGoogleEventId(db, currentUser.uid, groupId, event.id);
      }
      await setAttending(db, groupId, event.id, currentUser.uid, null);
      showStatus(`Removed "${event.title}" from your calendar.`);
    } catch (error) {
      showStatus(errorText(error), true);
    } finally {
      busyEventId = null;
      render();
    }
  }

  async function remove(event: GroupEvent): Promise<void> {
    const message = `Delete "${event.title}" for everyone? Anyone who's going will still have it on their own calendar until they remove it.`;
    if (!(await confirmDialog({ title: "Delete this event?", message, confirmLabel: "Delete event", danger: true }))) return;
    try {
      await deleteEvent(db, groupId, event.id);
      showStatus(`Deleted "${event.title}".`);
    } catch (error) {
      showStatus(`Couldn't delete the event. ${errorText(error)}`, true);
    }
  }

  function renderEvent(event: GroupEvent): HTMLElement {
    const item = document.createElement("li");
    item.className = "panel event-card";
    const attendeeIds = Object.keys(event.attendees);
    const going = currentUser !== null && attendeeIds.includes(currentUser.uid);

    const date = document.createElement("div");
    date.className = "event-date";
    date.innerHTML = `<span class="event-month"></span><span class="event-day"></span>`;
    date.querySelector(".event-month")!.textContent = event.start.toLocaleDateString(undefined, { month: "short" });
    date.querySelector(".event-day")!.textContent = String(event.start.getDate());

    const details = document.createElement("div");
    details.className = "event-details";
    const title = document.createElement("h3");
    title.textContent = event.title;
    const when = document.createElement("p");
    when.className = "event-when";
    when.textContent = eventTimeLabel(event);
    details.append(title, when);
    if (event.location) {
      const where = document.createElement("p");
      where.className = "event-where";
      where.textContent = `📍 ${event.location}`;
      details.append(
        where,
        renderMapMenu(event.location, openMaps.has(event.id), () => {
          if (openMaps.has(event.id)) openMaps.delete(event.id);
          else openMaps.add(event.id);
          render();
        }),
      );
    }
    if (event.notes) {
      const notes = document.createElement("p");
      notes.className = "event-notes";
      notes.textContent = event.notes;
      details.append(notes);
    }
    const attendance = document.createElement("p");
    attendance.className = "event-attendance";
    const count = document.createElement("strong");
    count.textContent = attendanceLabel(attendeeIds.length);
    attendance.append(count);
    if (attendeeIds.length > 0) attendance.append(`: ${Object.values(event.attendees).join(", ")}`);
    const creator = document.createElement("p");
    creator.className = "event-creator";
    creator.textContent = `Created by ${event.createdByName}`;
    details.append(attendance, creator);
    if (event.editedAt) {
      const edited = document.createElement("p");
      edited.className = "event-edited";
      edited.textContent = going && currentUser?.uid !== event.createdBy ? "Edited. If you're going, tap \"✓ Going\" twice to update your calendar." : "Edited";
      details.append(edited);
    }

    // The bottom row: one main button for going, with the comments beside it.
    const footer = document.createElement("div");
    footer.className = "event-footer";
    const rsvpBox = document.createElement("span");
    rsvpBox.className = "event-rsvp";
    const rsvp = document.createElement("button");
    rsvp.type = "button";
    rsvp.className = going ? "going" : "";
    rsvp.disabled = busyEventId === event.id;
    rsvp.textContent = busyEventId === event.id ? "Updating…" : going ? "✓ Going" : "I'm going";
    rsvp.title = going ? "Click to not go (removes it from your calendar)" : "Adds it to your Google Calendar";
    rsvp.addEventListener("click", () => void (going ? notGoing(event) : goTo(event)));
    rsvpBox.append(rsvp);
    if (going) {
      const hint = document.createElement("span");
      hint.className = "event-hint";
      hint.textContent = "Click to cancel";
      rsvpBox.append(hint);
    }
    footer.append(rsvpBox, commentsFor(event.id).element);

    item.append(date, details);
    // Only the person who made the event can change it, and those choices stay tucked in the corner.
    if (currentUser?.uid === event.createdBy) {
      const choice = (label: string, onClick: () => void) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "link";
        button.textContent = label;
        button.addEventListener("click", onClick);
        return button;
      };
      const items = [choice("Edit event", () => startEditing(event)), choice("Delete event", () => void remove(event))];
      item.append(createMoreMenu({ label: "⋯", name: "Event options", className: "event-options", items }));
    }
    if (event.location && openMaps.has(event.id)) item.append(renderMap(event.location));
    item.append(footer);
    return item;
  }

  function render(): void {
    if (!loaded) return;
    // Keep events that haven't finished yet; past ones drop off.
    const now = new Date();
    const upcoming = events.filter((event) => event.end > now);
    const search = searchInput.value.trim();
    const shown = upcoming.filter((event) => eventMatchesSearch(event, search));
    dropComments(new Set(upcoming.map((event) => event.id)));
    // Redrawing moves the comment boxes, which would take the cursor out of one being typed in.
    const focused = document.activeElement instanceof HTMLElement && list.contains(document.activeElement) ? document.activeElement : null;
    list.replaceChildren(...shown.map(renderEvent));
    if (focused?.isConnected) focused.focus();
    results.textContent = search && shown.length > 0 ? `${shown.length} of ${upcoming.length} events match "${search}"` : "";

    if (upcoming.length === 0) {
      const empty = document.createElement("li");
      empty.className = "panel events-empty";
      empty.textContent = "No upcoming events. Create one with + New event!";
      list.append(empty);
    } else if (shown.length === 0) {
      const empty = document.createElement("li");
      empty.className = "panel events-empty";
      const message = document.createElement("p");
      message.textContent = `No events match "${search}".`;
      const clear = document.createElement("button");
      clear.type = "button";
      clear.className = "secondary small";
      clear.textContent = "Clear search";
      clear.addEventListener("click", () => {
        searchInput.value = "";
        render();
        searchInput.focus();
      });
      empty.append(message, clear);
      list.append(empty);
    }
  }

  return {
    element,
    startFromWish(wish, done) {
      afterCreate = done;
      form.reset();
      form.querySelector<HTMLInputElement>("input[name=title]")!.value = wish.title;
      form.querySelector<HTMLInputElement>("input[name=location]")!.value = wish.location;
      form.querySelector<HTMLTextAreaElement>("textarea[name=notes]")!.value = wish.notes;
      openForm(true);
      form.querySelector<HTMLInputElement>("input[name=date]")!.focus();
      showStatus("Pick a date and time for it. It comes off the wishlist when you create the event.");
    },
    update(user, isMember, displayName) {
      currentUser = user;
      myName = displayName;
      newButton.hidden = !isMember || !form.hidden;
      if (!isMember) {
        stopWatching?.();
        stopWatching = undefined;
        loaded = false;
        dropComments();
        list.replaceChildren();
        showStatus("Add your calendar to see and create group events.");
        return;
      }
      if (!stopWatching) {
        showStatus("Loading events…");
        stopWatching = watchEvents(
          db,
          groupId,
          (updated) => {
            events = updated;
            if (!loaded) showStatus("");
            loaded = true;
            render();
          },
          (error) => showStatus(`Couldn't load events. ${error.message}`, true),
        );
      }
      render();
    },
  };
}
