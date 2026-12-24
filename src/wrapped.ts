// "Free time Wrapped": a recap of the last 30 days of a group's calendars, worked out from the
// busy times everyone has shared and the events the group planned. Only hours we actually have
// calendar data for are counted, so a member who joined yesterday doesn't make the month look empty.

import { isBusyDuringHour, upcomingDays, type BusyBlock } from "./busyTimes";

export const WRAPPED_DAYS = 30;
/** Hours of the day that count (9 AM to 11 PM), the same window Best times uses. */
const FIRST_HOUR = 9;
const LAST_HOUR = 23;
/** The evening starts here (5 PM). */
const EVENING_HOUR = 17;
/** A weekday or a person needs at least this many hours of data before they're ranked, so one quiet day can't win. */
const MIN_PERSON_HOURS = 24;
const MIN_EVENING_SAMPLES = 8;

export interface WrappedPerson {
  id: string;
  name: string;
  /** The start of the calendar data we have for them; nothing before this is known. Null if we have none. */
  knownFrom: Date | null;
}

export interface WrappedEvent {
  title: string;
  start: Date;
  attendees: Record<string, string>;
}

export interface FavoriteEvening {
  /** 0 is Sunday, like `Date.getDay()`. */
  weekday: number;
  /** Of the people we have data for on those evenings, the share who were free, from 0 to 1. */
  freeShare: number;
  /** The hour of the evening (17–22) when the most people were free. */
  bestHour: number;
}

export interface PersonLoad {
  id: string;
  name: string;
  busyHours: number;
  knownHours: number;
  /** Share of their known hours that were busy, from 0 to 1. */
  busyShare: number;
}

export interface WrappedStats {
  people: number;
  /** Hours when everybody was free at once. */
  freeTogetherHours: number;
  /** Full days' worth of hours (9 AM–11 PM) we had everyone's calendar for: how much history this rests on. */
  daysCovered: number;
  favoriteEvening: FavoriteEvening | null;
  /** Busiest first. Only people with enough data. */
  load: PersonLoad[];
  hangouts: { planned: number; upcoming: number; rsvps: number; topTitle: string | null; topGoing: number };
}

const HOURS_PER_DAY = LAST_HOUR - FIRST_HOUR;

export function computeWrapped(people: WrappedPerson[], blocks: BusyBlock[], events: WrappedEvent[], now: Date): WrappedStats {
  const startDay = new Date(now);
  startDay.setHours(0, 0, 0, 0);
  startDay.setDate(startDay.getDate() - (WRAPPED_DAYS - 1));
  const days = upcomingDays(startDay, WRAPPED_DAYS);

  const blocksByPerson = new Map<string, BusyBlock[]>(people.map((person) => [person.id, []]));
  for (const block of blocks) blocksByPerson.get(block.person)?.push(block);

  const knownHours = new Map<string, number>(people.map((person) => [person.id, 0]));
  const busyHours = new Map<string, number>(people.map((person) => [person.id, 0]));
  // For each weekday and evening hour: how many people we know about, and how many of them were free.
  const evening = Array.from({ length: 7 }, () => new Map<number, { known: number; free: number }>());
  let freeTogetherHours = 0;
  let everyoneKnownHours = 0;

  for (const day of days) {
    for (let hour = FIRST_HOUR; hour < LAST_HOUR; hour++) {
      const hourStart = new Date(day);
      hourStart.setHours(hour, 0, 0, 0);
      const hourEnd = new Date(hourStart);
      hourEnd.setHours(hour + 1);
      if (hourEnd > now) continue;
      let known = 0;
      let free = 0;
      for (const person of people) {
        if (!person.knownFrom || hourStart < person.knownFrom) continue;
        known += 1;
        knownHours.set(person.id, knownHours.get(person.id)! + 1);
        if (isBusyDuringHour(blocksByPerson.get(person.id)!, day, hour)) {
          busyHours.set(person.id, busyHours.get(person.id)! + 1);
        } else {
          free += 1;
        }
      }
      if (people.length > 0 && known === people.length) {
        everyoneKnownHours += 1;
        if (free === people.length) freeTogetherHours += 1;
      }
      if (hour >= EVENING_HOUR && known > 0) {
        const slot = evening[day.getDay()].get(hour) ?? { known: 0, free: 0 };
        slot.known += known;
        slot.free += free;
        evening[day.getDay()].set(hour, slot);
      }
    }
  }

  let favoriteEvening: FavoriteEvening | null = null;
  evening.forEach((hours, weekday) => {
    let known = 0;
    let free = 0;
    let bestHour = -1;
    let bestShare = -1;
    for (const [hour, slot] of hours) {
      known += slot.known;
      free += slot.free;
      const share = slot.free / slot.known;
      if (share > bestShare || (share === bestShare && hour < bestHour)) {
        bestShare = share;
        bestHour = hour;
      }
    }
    if (known < MIN_EVENING_SAMPLES) return;
    const freeShare = free / known;
    if (!favoriteEvening || freeShare > favoriteEvening.freeShare) favoriteEvening = { weekday, freeShare, bestHour };
  });

  const load: PersonLoad[] = people
    .filter((person) => knownHours.get(person.id)! >= MIN_PERSON_HOURS)
    .map((person) => {
      const busy = busyHours.get(person.id)!;
      const known = knownHours.get(person.id)!;
      return { id: person.id, name: person.name, busyHours: busy, knownHours: known, busyShare: busy / known };
    })
    .sort((a, b) => b.busyShare - a.busyShare || a.name.localeCompare(b.name));

  const planned = events.filter((event) => event.start >= startDay && event.start <= now);
  const top = planned.reduce<WrappedEvent | null>((best, event) => (!best || Object.keys(event.attendees).length > Object.keys(best.attendees).length ? event : best), null);
  return {
    people: people.length,
    freeTogetherHours,
    daysCovered: Math.floor(everyoneKnownHours / HOURS_PER_DAY),
    favoriteEvening,
    load,
    hangouts: {
      planned: planned.length,
      upcoming: events.filter((event) => event.start > now).length,
      rsvps: planned.reduce((total, event) => total + Object.keys(event.attendees).length, 0),
      topTitle: top ? top.title : null,
      topGoing: top ? Object.keys(top.attendees).length : 0,
    },
  };
}
