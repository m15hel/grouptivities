// Understanding event requests typed in plain words, like "study session tomorrow 6-8pm at Grainger".
// chrono-node finds the date and time; the rest of the sentence becomes the event's name and place.

import * as chrono from "chrono-node";

export const MAX_TITLE_LENGTH = 80;
export const MAX_LOCATION_LENGTH = 100;
const DEFAULT_LENGTH_MS = 60 * 60 * 1000;

export interface EventDraft {
  title: string;
  location: string;
  start: Date;
  end: Date;
}

/** What the assistant understood: a full event, or a partly-understood one that still needs something. */
export type ParseResult =
  | { kind: "event"; event: EventDraft }
  | { kind: "needsTime"; title: string; location: string; day: Date }
  | { kind: "needsDate"; title: string; location: string }
  | { kind: "error"; message: string };

// Words people put before the event that aren't part of its name.
const LEADING_FILLER =
  /^(?:please\s+)?(?:can you\s+|could you\s+)?(?:add|schedule|put|create|make|book|plan|set up|remind me to|remind me about|i have|i've got|there's|new event:?)\s+(?:an?\s+|my\s+|the\s+)?(?:event\s+(?:called\s+)?)?/i;
// Little words left dangling once the date and place are taken out.
const DANGLING_WORDS = /(?:^|\s)(?:on|at|for|from|to|in|this|next|my|calendar)\s*$/i;

function tidy(text: string): string {
  return text.replace(/\s+/g, " ").replace(/^[\s,.;:-]+|[\s,.;:-]+$/g, "").trim();
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Splits off a place written as "at Grainger" or "@ the library", if there is one. */
function splitLocation(text: string): { rest: string; location: string } {
  const match = text.match(/\s(?:at|@)\s+(.+)$/i) ?? text.match(/^(?:at|@)\s+(.+)$/i);
  if (!match || match.index === undefined) return { rest: text, location: "" };
  return { rest: text.slice(0, match.index), location: tidy(match[1]) };
}

/** Pulls the event's name and place out of whatever's left once the date is removed. */
function nameAndPlace(textWithoutDate: string): { title: string; location: string } {
  const { rest, location } = splitLocation(tidy(textWithoutDate));
  let title = tidy(rest.replace(LEADING_FILLER, ""));
  while (DANGLING_WORDS.test(title)) title = tidy(title.replace(DANGLING_WORDS, ""));
  return { title: capitalize(title), location: capitalize(location) };
}

/** Reads an event request, e.g. "dentist friday at 3pm" or "study session tomorrow 6-8pm at Grainger". */
export function parseEventRequest(text: string, now: Date): ParseResult {
  const request = tidy(text);
  if (!request) return { kind: "error", message: "Tell me what to add, like \"dentist Friday at 3pm\"." };

  const [found] = chrono.parse(request, now, { forwardDate: true });
  const withoutDate = found ? request.slice(0, found.index) + " " + request.slice(found.index + found.text.length) : request;
  const { title, location } = nameAndPlace(withoutDate);

  if (!title) return { kind: "error", message: "What's the event called? Try something like \"lunch with Sam Friday at noon\"." };
  if (title.length > MAX_TITLE_LENGTH) return { kind: "error", message: `That name is a bit long. Keep it under ${MAX_TITLE_LENGTH} characters.` };
  if (location.length > MAX_LOCATION_LENGTH) return { kind: "error", message: `Keep the place under ${MAX_LOCATION_LENGTH} characters.` };
  if (!found) return { kind: "needsDate", title, location };
  if (!found.start.isCertain("hour")) return { kind: "needsTime", title, location, day: found.start.date() };

  const start = found.start.date();
  const end = found.end?.date() ?? new Date(start.getTime() + DEFAULT_LENGTH_MS);
  if (end <= start) return { kind: "error", message: "The end time needs to be after the start time." };
  if (end <= now) return { kind: "error", message: "That time has already passed. Try a time in the future." };
  return { kind: "event", event: { title, location, start, end } };
}

/** A place mentioned in a follow-up answer, like "at the ARC" in "saturday 9am at the ARC". */
function placeInAnswer(text: string, found: chrono.ParsedResult): string {
  const rest = text.slice(0, found.index) + " " + text.slice(found.index + found.text.length);
  return capitalize(splitLocation(tidy(rest)).location);
}

export interface TimeAnswer {
  start: Date;
  end: Date;
  /** A place mentioned in the answer, or "" if none. */
  location: string;
}

/** Reads a follow-up answer to "What time?", e.g. "3pm" or "6-8pm at Grainger", for an event on `day`. */
export function parseTimeAnswer(text: string, day: Date, now: Date): TimeAnswer | null {
  const answer = tidy(text);
  const [found] = chrono.parse(answer, day);
  if (!found || !found.start.isCertain("hour")) return null;
  const at = (moment: chrono.ParsedComponents) => {
    const date = new Date(day);
    date.setHours(moment.get("hour") ?? 0, moment.get("minute") ?? 0, 0, 0);
    return date;
  };
  const start = at(found.start);
  const end = found.end ? at(found.end) : new Date(start.getTime() + DEFAULT_LENGTH_MS);
  if (end <= start || end <= now) return null;
  return { start, end, location: placeInAnswer(answer, found) };
}

/** Reads a follow-up answer to "When is it?", e.g. "tomorrow at 4" or "Friday 6-8pm at the ARC". */
export function parseWhenAnswer(text: string, now: Date): TimeAnswer | { day: Date; location: string } | null {
  const answer = tidy(text);
  const [found] = chrono.parse(answer, now, { forwardDate: true });
  if (!found) return null;
  const location = placeInAnswer(answer, found);
  if (!found.start.isCertain("hour")) return { day: found.start.date(), location };
  const start = found.start.date();
  const end = found.end?.date() ?? new Date(start.getTime() + DEFAULT_LENGTH_MS);
  return end > start && end > now ? { start, end, location } : null;
}
