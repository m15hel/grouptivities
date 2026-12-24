// Group events, stored in Firestore:
//   groups/{groupId}/events/{eventId}   { title, location, notes, start, end, createdBy, createdByName, createdAt, attendees, editedAt? }
// `attendees` maps each attending person's uid to their name, so one listener gives both the count and the names.
// Each attendee also keeps a private link to the copy in their Google Calendar:
//   users/{uid}/eventLinks/{groupId}_{eventId}   { googleEventId }

import {
  Timestamp,
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
  type Unsubscribe,
} from "firebase/firestore";
import { clockLabel } from "./combinedCalendar";

export const MAX_EVENT_TITLE_LENGTH = 80;
export const MAX_LOCATION_LENGTH = 100;
export const MAX_NOTES_LENGTH = 300;
/** Longest an event can run, so a mistyped year doesn't put a block on the calendar for months. */
export const MAX_EVENT_DAYS = 30;

export interface GroupEvent {
  id: string;
  title: string;
  location: string;
  notes: string;
  start: Date;
  end: Date;
  createdBy: string;
  createdByName: string;
  attendees: Record<string, string>;
  /** When the creator last changed the details, if they ever did. */
  editedAt: Date | null;
}

export interface EventDraft {
  title: string;
  location: string;
  notes: string;
  /** "2026-10-09" from a date input. */
  date: string;
  /** The day it ends, in the same form. Left out (or empty) for an event that ends the day it starts. */
  endDate?: string;
  /** "18:00" from time inputs. */
  startTime: string;
  endTime: string;
}

/** Checks a new event's details and turns the date and times into real start and end moments. */
export function validateEventDraft(
  draft: EventDraft,
  now: Date,
): { title: string; location: string; notes: string; start: Date; end: Date } | { error: string } {
  const title = draft.title.trim();
  const location = draft.location.trim();
  const notes = draft.notes.trim();
  if (!title) return { error: "Give the event a name." };
  if (title.length > MAX_EVENT_TITLE_LENGTH) return { error: `Keep the name under ${MAX_EVENT_TITLE_LENGTH} characters.` };
  if (location.length > MAX_LOCATION_LENGTH) return { error: `Keep the location under ${MAX_LOCATION_LENGTH} characters.` };
  if (notes.length > MAX_NOTES_LENGTH) return { error: `Keep the notes under ${MAX_NOTES_LENGTH} characters.` };
  const endDate = draft.endDate || draft.date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) return { error: "Pick a date." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(endDate)) return { error: "Pick an end date." };
  if (!/^\d{2}:\d{2}$/.test(draft.startTime) || !/^\d{2}:\d{2}$/.test(draft.endTime)) return { error: "Pick a start and end time." };
  const at = (date: string, time: string) => {
    const [year, month, day] = date.split("-").map(Number);
    const [hours, minutes] = time.split(":").map(Number);
    return new Date(year, month - 1, day, hours, minutes);
  };
  const start = at(draft.date, draft.startTime);
  const end = at(endDate, draft.endTime);
  if (end <= start) return { error: "The event has to end after it starts." };
  if (end.getTime() - start.getTime() > MAX_EVENT_DAYS * 24 * 60 * 60 * 1000) return { error: `Keep the event under ${MAX_EVENT_DAYS} days.` };
  if (end <= now) return { error: "That time has already passed." };
  return { title, location, notes, start, end };
}

/** e.g. "Thu, Oct 9 · 6 PM – 8:30 PM", or "Fri, Nov 6, 6 PM – Sun, Nov 8, 2 PM" when it runs past the day it starts. */
export function eventTimeLabel(event: { start: Date; end: Date }): string {
  const dayLabel = (date: Date) => date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  if (event.start.toDateString() === event.end.toDateString()) {
    return `${dayLabel(event.start)} · ${clockLabel(event.start)} – ${clockLabel(event.end)}`;
  }
  return `${dayLabel(event.start)}, ${clockLabel(event.start)} – ${dayLabel(event.end)}, ${clockLabel(event.end)}`;
}

/** "Nobody's going yet", "1 going", "3 going" */
export function attendanceLabel(count: number): string {
  return count === 0 ? "Nobody's going yet" : `${count} going`;
}

export async function createEvent(
  db: Firestore,
  groupId: string,
  creator: { uid: string; name: string },
  details: { title: string; location: string; notes: string; start: Date; end: Date },
): Promise<string> {
  const created = await addDoc(collection(db, "groups", groupId, "events"), {
    ...details,
    start: Timestamp.fromDate(details.start),
    end: Timestamp.fromDate(details.end),
    createdBy: creator.uid,
    createdByName: creator.name,
    createdAt: serverTimestamp(),
    attendees: {},
  });
  return created.id;
}

/** Changes an event's details (only its creator can, which the database rules enforce) and marks it edited. */
export async function updateEvent(
  db: Firestore,
  groupId: string,
  eventId: string,
  details: { title: string; location: string; notes: string; start: Date; end: Date },
): Promise<void> {
  await updateDoc(doc(db, "groups", groupId, "events", eventId), {
    ...details,
    start: Timestamp.fromDate(details.start),
    end: Timestamp.fromDate(details.end),
    editedAt: serverTimestamp(),
  });
}

/** Calls `onChange` with the group's events, soonest first, whenever any change. */
export function watchEvents(
  db: Firestore,
  groupId: string,
  onChange: (events: GroupEvent[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    query(collection(db, "groups", groupId, "events"), orderBy("start")),
    (snapshot) => {
      onChange(
        snapshot.docs.map((eventDoc) => {
          const data = eventDoc.data();
          return {
            id: eventDoc.id,
            title: data.title,
            location: data.location ?? "",
            notes: data.notes ?? "",
            start: data.start.toDate(),
            end: data.end.toDate(),
            createdBy: data.createdBy,
            createdByName: data.createdByName,
            attendees: data.attendees ?? {},
            editedAt: data.editedAt?.toDate() ?? null,
          };
        }),
      );
    },
    onError,
  );
}

export async function setAttending(db: Firestore, groupId: string, eventId: string, uid: string, name: string | null): Promise<void> {
  // Each person only ever touches their own entry, which the database rules enforce.
  await updateDoc(doc(db, "groups", groupId, "events", eventId), { [`attendees.${uid}`]: name ?? deleteField() });
}

export async function deleteEvent(db: Firestore, groupId: string, eventId: string): Promise<void> {
  await deleteDoc(doc(db, "groups", groupId, "events", eventId));
}

function linkDoc(db: Firestore, uid: string, groupId: string, eventId: string) {
  return doc(db, "users", uid, "eventLinks", `${groupId}_${eventId}`);
}

/** The id of this person's Google Calendar copy of the event, if they have one. */
export async function fetchGoogleEventId(db: Firestore, uid: string, groupId: string, eventId: string): Promise<string | null> {
  const snapshot = await getDoc(linkDoc(db, uid, groupId, eventId));
  return snapshot.exists() ? (snapshot.data().googleEventId as string) : null;
}

export async function saveGoogleEventId(db: Firestore, uid: string, groupId: string, eventId: string, googleEventId: string): Promise<void> {
  await setDoc(linkDoc(db, uid, groupId, eventId), { googleEventId });
}

export async function forgetGoogleEventId(db: Firestore, uid: string, groupId: string, eventId: string): Promise<void> {
  await deleteDoc(linkDoc(db, uid, groupId, eventId));
}

/** Everything a search can match for an event: its words, the people, and its date written several ways. */
function searchableText(event: GroupEvent): string {
  const date = event.start;
  return [
    event.title,
    event.location,
    event.notes,
    event.createdByName,
    ...Object.values(event.attendees),
    date.toLocaleDateString("en-US", { weekday: "long" }),
    date.toLocaleDateString("en-US", { weekday: "short" }),
    date.toLocaleDateString("en-US", { month: "long", day: "numeric" }),
    date.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
    `${date.getMonth() + 1}/${date.getDate()}`,
  ]
    .join(" ")
    .toLowerCase();
}

/** True if every word of the search appears somewhere in the event. An empty search matches everything. */
export function eventMatchesSearch(event: GroupEvent, search: string): boolean {
  const text = searchableText(event);
  return search
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => text.includes(word));
}

/** Google Maps' official link for searching a place. */
export function mapsSearchUrl(location: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;
}

/** Google Maps' official link for directions to a place from wherever you are. */
export function mapsDirectionsUrl(location: string): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(location)}`;
}

/** A small embeddable Google map pinned at the place (Google's simple, no-key embed). */
export function mapsEmbedUrl(location: string): string {
  return `https://www.google.com/maps?q=${encodeURIComponent(location)}&output=embed`;
}
