// The calendar-independent core of the app. Every calendar source (Google
// today, others later) turns its data into BusyBlocks, and the views only
// ever read BusyBlocks.

export interface BusyBlock {
  person: string;
  start: Date;
  end: Date;
  /** The event's name, when the calendar source shares it. */
  title?: string;
  /** True for an event the AI judged to be free time. It still shows on the person's own calendar page, but never makes them busy. */
  free?: boolean;
}

export const HOURS_IN_DAY = 24;

/** Midnight at the start of each of the `count` days beginning with `firstDay`. */
export function upcomingDays(firstDay: Date, count: number): Date[] {
  const start = new Date(firstDay);
  start.setHours(0, 0, 0, 0);
  return Array.from({ length: count }, (_, offset) => {
    const day = new Date(start);
    day.setDate(start.getDate() + offset);
    return day;
  });
}

/** True if any busy block overlaps the hour starting at `hour` on `day`. */
export function isBusyDuringHour(blocks: BusyBlock[], day: Date, hour: number): boolean {
  const hourStart = new Date(day);
  hourStart.setHours(hour, 0, 0, 0);
  const hourEnd = new Date(hourStart);
  hourEnd.setHours(hour + 1);
  return blocks.some((block) => block.start < hourEnd && block.end > hourStart);
}

/** The people from `people` who have no busy block during that hour. */
export function freePeopleDuringHour(blocks: BusyBlock[], people: string[], day: Date, hour: number): string[] {
  return people.filter((person) =>
    !isBusyDuringHour(blocks.filter((block) => block.person === person), day, hour),
  );
}

export interface FreeStretch {
  start: Date;
  end: Date;
}

export interface StretchOptions {
  /** First hour of the day a stretch may start (9 = 9 AM). */
  earliestHour: number;
  /** Hour of the day every stretch must end by (23 = 11 PM). */
  latestHour: number;
  minimumHours: number;
  /** Hours that start before this are skipped, since they've already begun. */
  now: Date;
}

/** Whole-hour stretches, soonest first, when every person is free for at least `minimumHours`. */
export function findEveryoneFreeStretches(
  blocks: BusyBlock[],
  people: string[],
  days: Date[],
  { earliestHour, latestHour, minimumHours, now }: StretchOptions,
): FreeStretch[] {
  const stretches: FreeStretch[] = [];
  for (const day of days) {
    let runStartHour: number | null = null;
    for (let hour = earliestHour; hour <= latestHour; hour++) {
      const hourStart = new Date(day);
      hourStart.setHours(hour, 0, 0, 0);
      const everyoneFree =
        hour < latestHour &&
        hourStart >= now &&
        freePeopleDuringHour(blocks, people, day, hour).length === people.length;
      if (everyoneFree) {
        runStartHour ??= hour;
      } else if (runStartHour !== null) {
        if (hour - runStartHour >= minimumHours) {
          const start = new Date(day);
          start.setHours(runStartHour, 0, 0, 0);
          stretches.push({ start, end: hourStart });
        }
        runStartHour = null;
      }
    }
  }
  return stretches;
}
