// The AI chat's answers about the group's schedule: who's free, who's busy, and what's next.
// It works out what's being asked from key words, and reads days and times with chrono-node.

import * as chrono from "chrono-node";
import { findEveryoneFreeStretches, upcomingDays, type BusyBlock, type FreeStretch } from "./busyTimes";
import { clockLabel } from "./combinedCalendar";

export interface SchedulePerson {
  id: string;
  name: string;
}

/** Everything the chatbot knows about the group right now. */
export interface ScheduleContext {
  meId: string;
  people: SchedulePerson[];
  blocks: BusyBlock[];
  now: Date;
}

/** When a question is about: a moment ("Friday at 6"), a stretch of time ("tonight", "Friday"), or the whole week. */
export type TimeFrame =
  | { kind: "moment"; at: Date; label: string }
  | { kind: "span"; start: Date; end: Date; label: string }
  | { kind: "week"; label: string };

const EARLIEST_HOUR = 9;
const LATEST_HOUR = 23;
const DAYS_AHEAD = 7;

function startOfDay(date: Date): Date {
  const day = new Date(date);
  day.setHours(0, 0, 0, 0);
  return day;
}

function atHour(day: Date, hour: number): Date {
  const date = new Date(day);
  date.setHours(hour, 0, 0, 0);
  return date;
}

function dayLabel(date: Date, now: Date): string {
  const days = Math.round((startOfDay(date).getTime() - startOfDay(now).getTime()) / 86_400_000);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  return date.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
}

/** Lists names naturally: "Sam", "Sam and Priya", "Sam, Priya, and Alex". */
export function listNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

function timeRange(start: Date, end: Date): string {
  return `${clockLabel(start)} – ${clockLabel(end)}`;
}

/** Works out what time a question is about. */
export function timeFrameIn(text: string, now: Date): TimeFrame {
  if (/\btonight\b/i.test(text)) {
    return { kind: "span", start: atHour(now, 17), end: atHour(now, 23), label: "tonight" };
  }
  const [found] = chrono.parse(text, now, { forwardDate: true });
  if (!found) return { kind: "week", label: "this week" };
  const date = found.start.date();
  if (found.start.isCertain("hour")) {
    return { kind: "moment", at: date, label: `${dayLabel(date, now)} at ${clockLabel(date)}` };
  }
  const day = startOfDay(date);
  return { kind: "span", start: day, end: atHour(day, 24), label: dayLabel(date, now) };
}

function blocksOf(blocks: BusyBlock[], personId: string, start: Date, end: Date): BusyBlock[] {
  return blocks
    .filter((block) => block.person === personId && block.start < end && block.end > start)
    .sort((a, b) => a.start.getTime() - b.start.getTime());
}

function describeBlock(block: BusyBlock): string {
  return `${block.title ?? "Busy"} (${timeRange(block.start, block.end)})`;
}

/** "When is everyone free?" for a day, tonight, or the whole week. */
export function everyoneFreeAnswer(frame: TimeFrame, context: ScheduleContext): string {
  const ids = context.people.map((person) => person.id);
  const prefix = context.people.length === 1 ? "It's just you in this group so far, so here's when you're free. " : "";
  if (frame.kind === "week") {
    const stretches = findEveryoneFreeStretches(context.blocks, ids, upcomingDays(context.now, DAYS_AHEAD), {
      earliestHour: EARLIEST_HOUR,
      latestHour: LATEST_HOUR,
      minimumHours: 2,
      now: context.now,
    });
    if (stretches.length === 0) return `${prefix}There's no 2-hour stretch this week when everyone's free between 9 AM and 11 PM.`;
    const best = stretches.slice(0, 3).map((stretch) => `${dayLabel(stretch.start, context.now)} ${timeRange(stretch.start, stretch.end)}`);
    return `${prefix}The best times this week are ${listNames(best)}.`;
  }
  const day = frame.kind === "moment" ? startOfDay(frame.at) : startOfDay(frame.start);
  if (frame.kind === "moment") {
    const busy = context.people.filter((person) => blocksOf(context.blocks, person.id, frame.at, new Date(frame.at.getTime() + 1)).length);
    return busy.length === 0
      ? `Yes! Everyone's free ${frame.label}.`
      : `Not everyone: ${listNames(busy.map((person) => person.name))} ${busy.length === 1 ? "is" : "are"} busy ${frame.label}.`;
  }
  const inFrame = (stretch: FreeStretch) => stretch.end > frame.start && stretch.start < frame.end;
  const stretches = findEveryoneFreeStretches(context.blocks, ids, [day], {
    earliestHour: frame.label === "tonight" ? 17 : EARLIEST_HOUR,
    latestHour: LATEST_HOUR,
    minimumHours: 1,
    now: context.now,
  }).filter(inFrame);
  if (stretches.length === 0) return `${prefix}There's no hour ${frame.label} when everyone's free.`;
  return `${prefix}Everyone's free ${frame.label} ${listNames(stretches.map((stretch) => timeRange(stretch.start, stretch.end)))}.`;
}

/** "Who's busy tonight?" / "Who's free Friday at 6?" */
export function whoIsBusyAnswer(frame: TimeFrame, context: ScheduleContext): string {
  if (frame.kind === "moment") {
    const end = new Date(frame.at.getTime() + 1);
    const busy = context.people
      .map((person) => ({ person, block: blocksOf(context.blocks, person.id, frame.at, end)[0] }))
      .filter((entry) => entry.block);
    const free = context.people.filter((person) => !busy.some((entry) => entry.person === person));
    if (busy.length === 0) return `Nobody's busy ${frame.label}. Everyone's free!`;
    const busyText = busy.map(({ person, block }) => `${person.name} (${block!.title ?? "busy"})`);
    const freeText = free.length ? ` ${listNames(free.map((person) => person.name))} ${free.length === 1 ? "is" : "are"} free.` : "";
    return `${frame.label.charAt(0).toUpperCase() + frame.label.slice(1)}: ${listNames(busyText)} ${busy.length === 1 ? "is" : "are"} busy.${freeText}`;
  }
  const start = frame.kind === "week" ? context.now : frame.start;
  const end = frame.kind === "week" ? atHour(startOfDay(context.now), 24 * DAYS_AHEAD) : frame.end;
  const lines = context.people
    .map((person) => ({ person, events: blocksOf(context.blocks, person.id, start, end) }))
    .filter((entry) => entry.events.length);
  if (lines.length === 0) return `Nobody has anything ${frame.label}. Everyone's free!`;
  const shown = lines.map(({ person, events }) => `${person.name}: ${events.slice(0, 3).map(describeBlock).join(", ")}${events.length > 3 ? ", …" : ""}`);
  const freeNames = context.people.filter((person) => !lines.some((line) => line.person === person)).map((person) => person.name);
  return `Busy ${frame.label}: ${shown.join("; ")}.${freeNames.length ? ` ${listNames(freeNames)} ${freeNames.length === 1 ? "has" : "have"} nothing.` : ""}`;
}

/** "What's my next event?", "What do I have Friday?", "Am I free at 3?" */
export function myScheduleAnswer(text: string, frame: TimeFrame, context: ScheduleContext): string {
  if (frame.kind === "moment" || /\bam i (free|busy)\b/i.test(text)) {
    const at = frame.kind === "moment" ? frame.at : context.now;
    const label = frame.kind === "moment" ? frame.label : "right now";
    const [block] = blocksOf(context.blocks, context.meId, at, new Date(at.getTime() + 1));
    return block ? `You're busy ${label}: ${describeBlock(block)}.` : `You're free ${label}!`;
  }
  if (frame.kind === "week" && /\bnext\b/i.test(text)) {
    const [next] = context.blocks
      .filter((block) => block.person === context.meId && block.end > context.now)
      .sort((a, b) => a.start.getTime() - b.start.getTime());
    if (!next) return "You don't have anything coming up this week.";
    const when = next.start <= context.now ? "right now" : `${dayLabel(next.start, context.now)} ${timeRange(next.start, next.end)}`;
    return `Your next event is ${next.title ?? "something"}, ${when}.`;
  }
  const start = frame.kind === "week" ? context.now : frame.start;
  const end = frame.kind === "week" ? atHour(startOfDay(context.now), 24 * DAYS_AHEAD) : frame.end;
  const events = blocksOf(context.blocks, context.meId, start, end);
  if (events.length === 0) return `You don't have anything ${frame.label}.`;
  return `You have ${events.length === 1 ? "1 thing" : `${events.length} things`} ${frame.label}: ${events.slice(0, 5).map(describeBlock).join(", ")}${events.length > 5 ? ", …" : ""}.`;
}

export const HELP_TEXT =
  "I can answer questions about your group's schedule, like \"When is everyone free Friday?\", \"Who's busy tonight?\", " +
  "\"What's my next event?\" or \"Am I free tomorrow at 3?\". I can also add events to your calendar: just say something like " +
  "\"add study session tomorrow 6-8pm at Grainger\".";

/** Starts of messages that ask to add an event rather than ask a question. */
export const ADD_REQUEST = /^(?:please\s+)?(?:can you\s+|could you\s+)?(?:add|schedule|put|create|make|book|plan|set up|remind me)\b/i;

/**
 * Answers a message about the schedule or small talk. Returns null when the message
 * isn't a question it recognizes, so the caller can try reading it as an event instead.
 */
export function answer(text: string, context: ScheduleContext): string | null {
  const message = text.trim();
  if (/^(?:hi|hello|hey|hiya|yo|sup|good (?:morning|afternoon|evening))\b/i.test(message)) {
    return `Hi! ${HELP_TEXT}`;
  }
  if (/\b(?:thanks|thank you|thx|ty)\b/i.test(message)) return "You're welcome! 😊";
  if (/\bhow are you\b|\bhow's it going\b/i.test(message)) return "I'm great, thanks for asking! Want to know when everyone's free?";
  if (/\b(?:help|what can you do|what do you do)\b/i.test(message)) return HELP_TEXT;
  if (ADD_REQUEST.test(message)) return null;

  const frame = timeFrameIn(message, context.now);
  const aboutMe = /\b(?:i|i'm|me|my|am i)\b/i.test(message);
  if (/\b(?:everyone|everybody|we all|all of us|the group|all free)\b|\bwhen can we\b|\bbest time/i.test(message)) {
    return everyoneFreeAnswer(frame, context);
  }
  if (/\bwho(?:'s| is| are)?\b/i.test(message) && /\b(?:busy|free|available|doing)\b/i.test(message)) {
    return whoIsBusyAnswer(frame, context);
  }
  if (aboutMe && /\b(?:free|busy|next|have|got|schedule|plans|doing)\b/i.test(message)) {
    return myScheduleAnswer(message, frame, context);
  }
  return null;
}
