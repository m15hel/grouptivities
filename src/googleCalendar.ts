// Everything that talks to Google lives here. It signs the user in and turns
// their Google Calendar events into BusyBlocks.

import { GoogleAuthProvider, signInWithPopup, type Auth, type User } from "firebase/auth";
import type { BusyBlock } from "./busyTimes";

// Access to events: reading them for the calendar views, and adding group events
// people RSVP to. (This doesn't include changing calendar settings or sharing.)
const EVENTS_SCOPE = "https://www.googleapis.com/auth/calendar.events";
// Google's access tokens last an hour; reuse one for a bit less than that.
const TOKEN_REUSE_MS = 50 * 60 * 1000;
const EVENTS_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const PRIVATE_EVENT_TITLE = "Busy";

/** The parts of a Google Calendar event this app uses. */
export interface GoogleEvent {
  summary?: string;
  status?: string;
  transparency?: string;
  visibility?: string;
  eventType?: string;
  start: { dateTime?: string; date?: string };
  end: { dateTime?: string; date?: string };
  attendees?: { self?: boolean; responseStatus?: string }[];
}

interface EventsPage {
  items: GoogleEvent[];
  nextPageToken?: string;
}

export interface GoogleSignIn {
  user: User;
  accessToken: string;
}

let recentSignIn: (GoogleSignIn & { at: number }) | null = null;

/**
 * A Google access token for the signed-in user: reuses one from this session if
 * it's still fresh, otherwise opens the sign-in popup. Call it straight from a
 * click so the browser allows the popup.
 */
export async function getGoogleAccess(auth: Auth): Promise<GoogleSignIn> {
  const fresh = recentSignIn && Date.now() - recentSignIn.at < TOKEN_REUSE_MS && recentSignIn.user.uid === auth.currentUser?.uid;
  return fresh ? recentSignIn! : signInWithGoogle(auth);
}

/** The sign-in from earlier in this session if it's still fresh, or null. Never opens a popup, so it is safe to call on a timer. */
export function getFreshGoogleAccess(auth: Auth): GoogleSignIn | null {
  const fresh = recentSignIn && Date.now() - recentSignIn.at < TOKEN_REUSE_MS && recentSignIn.user.uid === auth.currentUser?.uid;
  return fresh ? recentSignIn : null;
}

/** Opens Google's sign-in popup, asking for permission to read and add calendar events. */
export async function signInWithGoogle(auth: Auth): Promise<GoogleSignIn> {
  const provider = new GoogleAuthProvider();
  provider.addScope(EVENTS_SCOPE);
  // If someone is already signed in (say, after a page reload), name their account so Google skips "Choose an account".
  const knownEmail = auth.currentUser?.email;
  if (knownEmail) provider.setCustomParameters({ login_hint: knownEmail });
  try {
    const result = await signInWithPopup(auth, provider);
    const accessToken = GoogleAuthProvider.credentialFromResult(result)?.accessToken;
    if (!accessToken) {
      throw new Error("Google didn't grant calendar access. Try signing in again and allow it.");
    }
    recentSignIn = { user: result.user, accessToken, at: Date.now() };
    return { user: result.user, accessToken };
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
      throw new Error("Sign-in was closed before it finished.");
    }
    if (code === "auth/popup-blocked") {
      throw new Error("Your browser blocked the sign-in popup. Allow popups for this site and try again.");
    }
    throw error;
  }
}

/** All-day events give a date like "2026-10-08"; read it as local midnight, not UTC. */
function parseEventTime(time: { dateTime?: string; date?: string }): Date | null {
  if (time.dateTime) return new Date(time.dateTime);
  if (time.date) {
    const [year, month, day] = time.date.split("-").map(Number);
    return new Date(year, month - 1, day);
  }
  return null;
}

/**
 * Keeps the events that make someone busy, the same ones Google's own
 * free/busy view counts: not cancelled, not marked "free", not declined,
 * and not a working-location marker.
 */
export function eventsToBusyBlocks(events: GoogleEvent[], person: string): BusyBlock[] {
  const blocks: BusyBlock[] = [];
  for (const event of events) {
    if (event.status === "cancelled" || event.transparency === "transparent") continue;
    if (event.eventType === "workingLocation") continue;
    if (event.attendees?.some((attendee) => attendee.self && attendee.responseStatus === "declined")) continue;
    const start = parseEventTime(event.start);
    const end = parseEventTime(event.end);
    if (!start || !end || end <= start) continue;
    const isPrivate = event.visibility === "private" || event.visibility === "confidential";
    const title = isPrivate ? PRIVATE_EVENT_TITLE : event.summary?.trim() || "(No title)";
    blocks.push({ person, start, end, title });
  }
  return blocks;
}

/** Fetches busy times, with event names, from the user's primary Google Calendar between `from` and `to`. */
export async function fetchGoogleBusyBlocks(accessToken: string, person: string, from: Date, to: Date): Promise<BusyBlock[]> {
  const events: GoogleEvent[] = [];
  let pageToken: string | undefined;
  do {
    const url = new URL(EVENTS_URL);
    url.searchParams.set("timeMin", from.toISOString());
    url.searchParams.set("timeMax", to.toISOString());
    url.searchParams.set("singleEvents", "true");
    url.searchParams.set("maxResults", "250");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const response = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (response.status === 403) {
      throw new Error("Google didn't allow reading your calendar events. Sign in again and allow calendar access.");
    }
    if (!response.ok) {
      throw new Error(`Google Calendar returned an error (${response.status}). Try signing in again.`);
    }
    const page = (await response.json()) as EventsPage;
    events.push(...page.items);
    pageToken = page.nextPageToken;
  } while (pageToken);
  return eventsToBusyBlocks(events, person);
}

/**
 * Adds an event to the user's Google Calendar and returns its id and a link to open it.
 * `addedBy` goes at the end of the event's description, e.g. which group it came from.
 */
export async function addToGoogleCalendar(
  accessToken: string,
  event: { title: string; location: string; notes: string; start: Date; end: Date },
  addedBy: string,
): Promise<{ id: string; link: string }> {
  const response = await fetch(EVENTS_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      summary: event.title,
      location: event.location || undefined,
      description: [event.notes, addedBy].filter(Boolean).join("\n\n"),
      start: { dateTime: event.start.toISOString() },
      end: { dateTime: event.end.toISOString() },
    }),
  });
  if (response.status === 403) {
    throw new Error("Google didn't allow adding to your calendar. Sign in again and allow calendar access.");
  }
  if (!response.ok) throw new Error(`Couldn't add it to Google Calendar (${response.status}).`);
  const created = (await response.json()) as { id: string; htmlLink: string };
  return { id: created.id, link: created.htmlLink };
}

/** Changes the copy of an event this app added to the user's Google Calendar to match the group's event. */
export async function updateInGoogleCalendar(
  accessToken: string,
  googleEventId: string,
  event: { title: string; location: string; notes: string; start: Date; end: Date },
  addedBy: string,
): Promise<void> {
  const response = await fetch(`${EVENTS_URL}/${encodeURIComponent(googleEventId)}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      summary: event.title,
      location: event.location,
      description: [event.notes, addedBy].filter(Boolean).join("\n\n"),
      start: { dateTime: event.start.toISOString() },
      end: { dateTime: event.end.toISOString() },
    }),
  });
  if (!response.ok) throw new Error(`Couldn't update it on Google Calendar (${response.status}).`);
}

/** Removes an event this app added to the user's Google Calendar. Already-deleted events are fine. */
export async function removeFromGoogleCalendar(accessToken: string, googleEventId: string): Promise<void> {
  const response = await fetch(`${EVENTS_URL}/${encodeURIComponent(googleEventId)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  // 404/410 mean it's already gone from their calendar, which is what we wanted.
  if (!response.ok && response.status !== 404 && response.status !== 410) {
    throw new Error(`Couldn't remove it from Google Calendar (${response.status}).`);
  }
}
