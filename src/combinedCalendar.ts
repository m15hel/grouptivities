import { HOURS_IN_DAY, type BusyBlock } from "./busyTimes";

const HOUR_HEIGHT_PX = 56;
const FIRST_VISIBLE_HOUR = 8;
const MS_PER_HOUR = 3_600_000;

export interface CalendarPerson {
  id: string;
  name: string;
  color: string;
}

/** Where one busy block sits in a day column, measured in hours from midnight. */
export interface PlacedBlock {
  block: BusyBlock;
  startHour: number;
  endHour: number;
  /** Which side-by-side slot the block uses, and how many slots its overlapping group needs. */
  lane: number;
  laneCount: number;
}

/**
 * Clips blocks to the day starting at `dayStart` and places overlapping ones
 * side by side. Each cluster of overlapping blocks gets only as many lanes as
 * it needs, so a lone block still uses the full column width.
 */
export function layoutDayBlocks(blocks: BusyBlock[], dayStart: Date): PlacedBlock[] {
  const dayEnd = new Date(dayStart);
  dayEnd.setDate(dayEnd.getDate() + 1);
  const placed: PlacedBlock[] = blocks
    .filter((block) => block.start < dayEnd && block.end > dayStart)
    .map((block) => ({
      block,
      startHour: (Math.max(block.start.getTime(), dayStart.getTime()) - dayStart.getTime()) / MS_PER_HOUR,
      endHour: (Math.min(block.end.getTime(), dayEnd.getTime()) - dayStart.getTime()) / MS_PER_HOUR,
      lane: 0,
      laneCount: 1,
    }))
    .sort((a, b) => a.startHour - b.startHour || b.endHour - a.endHour);

  let cluster: PlacedBlock[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -1;
  const finishCluster = () => {
    for (const item of cluster) item.laneCount = laneEnds.length;
    cluster = [];
    laneEnds = [];
  };
  for (const item of placed) {
    if (item.startHour >= clusterEnd) finishCluster();
    let lane = laneEnds.findIndex((end) => end <= item.startHour);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = item.endHour;
    item.lane = lane;
    cluster.push(item);
    clusterEnd = Math.max(clusterEnd, item.endHour);
  }
  finishCluster();
  return placed;
}

/** e.g. "2 PM" or "2:30 PM" */
export function clockLabel(date: Date): string {
  const hour = date.getHours();
  const minutes = date.getMinutes();
  const suffix = hour < 12 ? "AM" : "PM";
  const displayHour = hour % 12 === 0 ? 12 : hour % 12;
  return minutes === 0 ? `${displayHour} ${suffix}` : `${displayHour}:${String(minutes).padStart(2, "0")} ${suffix}`;
}

function renderBlock(item: PlacedBlock, person: CalendarPerson): HTMLElement {
  const element = document.createElement("div");
  element.className = "cal-block";
  const width = 100 / item.laneCount;
  element.style.top = `${item.startHour * HOUR_HEIGHT_PX + 1}px`;
  element.style.height = `${Math.max((item.endHour - item.startHour) * HOUR_HEIGHT_PX - 2, 16)}px`;
  element.style.left = `calc(${item.lane * width}% + 2px)`;
  element.style.width = `calc(${width}% - 4px)`;
  element.style.background = person.color;
  const timeRange = `${clockLabel(item.block.start)} – ${clockLabel(item.block.end)}`;
  const eventName = item.block.title ?? "Busy";
  element.title = `${person.name}: ${eventName}, ${timeRange}`;
  const title = document.createElement("span");
  title.className = "cal-block-title";
  title.textContent = eventName;
  const detail = document.createElement("span");
  detail.className = "cal-block-detail";
  detail.textContent = `${person.name} · ${timeRange}`;
  element.append(title, detail);
  return element;
}

/** A week view with every member's events drawn as colored blocks in shared day columns. */
export function renderCombinedCalendar(
  people: CalendarPerson[],
  blocks: BusyBlock[],
  days: Date[],
  { showHint = true }: { showHint?: boolean } = {},
): HTMLElement {
  const peopleById = new Map(people.map((person) => [person.id, person]));
  const calendar = document.createElement("div");
  calendar.className = "cal";
  calendar.style.setProperty("--hour-height", `${HOUR_HEIGHT_PX}px`);
  calendar.style.setProperty("--day-count", String(days.length));

  const corner = document.createElement("div");
  corner.className = "cal-corner";
  calendar.append(corner);
  for (const day of days) {
    const header = document.createElement("div");
    header.className = "cal-day-head";
    header.innerHTML = `<span class="weekday">${day.toLocaleDateString(undefined, { weekday: "short" })}</span>${day.getMonth() + 1}/${day.getDate()}`;
    calendar.append(header);
  }

  const rail = document.createElement("div");
  rail.className = "cal-rail";
  for (let hour = 0; hour < HOURS_IN_DAY; hour++) {
    const label = document.createElement("div");
    label.className = "cal-rail-hour";
    label.textContent = hour === 0 ? "" : clockLabel(new Date(2000, 0, 1, hour));
    rail.append(label);
  }
  calendar.append(rail);

  for (const day of days) {
    const column = document.createElement("div");
    column.className = "cal-day";
    for (const item of layoutDayBlocks(blocks, day)) {
      const person = peopleById.get(item.block.person);
      if (person) column.append(renderBlock(item, person));
    }
    calendar.append(column);
  }

  const scroller = document.createElement("div");
  scroller.className = "cal-scroll";
  scroller.append(calendar);
  // Start the view at 8 AM, matching the heatmap.
  requestAnimationFrame(() => {
    scroller.scrollTop = FIRST_VISIBLE_HOUR * HOUR_HEIGHT_PX;
  });

  // Explains the colors when several people's events are shown together.

  const container = document.createElement("div");
  if (showHint) {
    const hint = document.createElement("p");
    hint.className = "legend";
    hint.textContent = "Each block is one person's event, in their color. Overlapping events sit side by side.";
    container.append(hint);
  }
  container.append(scroller);
  return container;
}
