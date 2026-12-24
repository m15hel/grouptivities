import { HOURS_IN_DAY, freePeopleDuringHour, type BusyBlock } from "./busyTimes";
import { heatStops, type RGB } from "./settings";

const FIRST_VISIBLE_HOUR = 8;

export interface Person {
  id: string;
  name: string;
}

/**
 * The heatmap color for an hour where `busyShare` (0 to 1) of the group is busy,
 * blending through the theme's three colors: everyone free, half busy, everyone busy.
 */
export function heatColor(busyShare: number, stops: RGB[] = heatStops()): string {
  const position = Math.min(Math.max(busyShare, 0), 1) * (stops.length - 1);
  const lower = Math.min(Math.floor(position), stops.length - 2);
  const blend = position - lower;
  const [r, g, b] = stops[lower].map((channel, i) => Math.round(channel + (stops[lower + 1][i] - channel) * blend));
  return `rgb(${r}, ${g}, ${b})`;
}

export function hourLabel(hour: number): string {
  const suffix = hour < 12 ? "AM" : "PM";
  return `${hour % 12 === 0 ? 12 : hour % 12} ${suffix}`;
}

function cell(tag: "th" | "td", text = "", className = ""): HTMLElement {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

function busyNames(people: Person[], freeIds: string[]): string[] {
  return people.filter((person) => !freeIds.includes(person.id)).map((person) => person.name);
}

/** Screen-reader text for one hour, e.g. "Thursday 6 PM: 2 of 3 free. Busy: Sam". */
export function describeHour(dayName: string, hour: number, people: Person[], freeIds: string[]): string {
  const summary = `${dayName} ${hourLabel(hour)}: ${freeIds.length} of ${people.length} free`;
  const busy = busyNames(people, freeIds);
  return busy.length ? `${summary}. Busy: ${busy.join(", ")}` : `${summary}. Everyone's free!`;
}

interface HourDetails {
  dayName: string;
  hour: number;
  freeIds: string[];
}

/** Fills the tooltip with who's busy during one hour. */
function fillTooltip(tooltip: HTMLElement, people: Person[], { dayName, hour, freeIds }: HourDetails): void {
  const heading = document.createElement("strong");
  heading.textContent = `${dayName} ${hourLabel(hour)}`;
  const count = document.createElement("span");
  count.className = "tooltip-count";
  count.textContent = `${freeIds.length} of ${people.length} free`;
  const busy = busyNames(people, freeIds);
  const detail = document.createElement("span");
  detail.className = "tooltip-detail";
  detail.textContent = busy.length ? `Busy: ${busy.join(", ")}` : "Everyone's free!";
  tooltip.replaceChildren(heading, count, detail);
}

/** Places the tooltip just above `cell`, or below it if there's no room, kept inside the window. */
function positionTooltip(tooltip: HTMLElement, cell: HTMLElement): void {
  const margin = 8;
  const cellRect = cell.getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = tooltip;
  const left = Math.min(Math.max(cellRect.left + cellRect.width / 2 - width / 2, margin), window.innerWidth - width - margin);
  const above = cellRect.top - height - margin;
  tooltip.style.left = `${left}px`;
  tooltip.style.top = `${above >= margin ? above : cellRect.bottom + margin}px`;
}

/** A days × hours heatmap: the more people busy in an hour, the darker its cell. */
export function renderAvailabilityGrid(people: Person[], blocks: BusyBlock[], days: Date[]): HTMLElement {
  const table = document.createElement("table");
  table.className = "grid";
  const personIds = people.map((person) => person.id);

  const headerRow = document.createElement("tr");
  headerRow.append(cell("th"));
  for (const day of days) {
    const header = cell("th");
    header.innerHTML = `<span class="weekday">${day.toLocaleDateString(undefined, { weekday: "short" })}</span>${day.getMonth() + 1}/${day.getDate()}`;
    headerRow.append(header);
  }
  table.createTHead().append(headerRow);

  const detailsByCell = new WeakMap<Element, HourDetails>();
  const body = table.createTBody();
  for (let hour = 0; hour < HOURS_IN_DAY; hour++) {
    const row = body.insertRow();
    row.append(cell("th", hourLabel(hour), "hour"));
    for (const day of days) {
      const freeIds = freePeopleDuringHour(blocks, personIds, day, hour);
      const slot = cell("td");
      const busyCount = people.length - freeIds.length;
      slot.style.background = heatColor(busyCount / people.length);
      const dayName = day.toLocaleDateString(undefined, { weekday: "long" });
      slot.setAttribute("aria-label", describeHour(dayName, hour, people, freeIds));
      detailsByCell.set(slot, { dayName, hour, freeIds });
      row.append(slot);
    }
  }

  const scroller = document.createElement("div");
  scroller.className = "grid-scroll";
  scroller.append(table);
  // Start the view at 8 AM so the empty early-morning hours don't hide the day.
  requestAnimationFrame(() => {
    const firstVisibleRow = body.rows[FIRST_VISIBLE_HOUR];
    scroller.scrollTop = firstVisibleRow.offsetTop - table.tHead!.offsetHeight;
  });

  // One tooltip for the whole grid: hovering (or tapping, on a phone) a cell shows who's busy.
  const tooltip = document.createElement("div");
  tooltip.className = "grid-tooltip";
  tooltip.setAttribute("role", "tooltip");
  tooltip.hidden = true;
  let shownCell: Element | null = null;
  const showFor = (target: EventTarget | null) => {
    const slot = target instanceof Element ? target.closest("td") : null;
    const details = slot && detailsByCell.get(slot);
    if (!slot || !details) return;
    shownCell = slot;
    fillTooltip(tooltip, people, details);
    tooltip.hidden = false;
    positionTooltip(tooltip, slot as HTMLElement);
  };
  const hide = () => {
    tooltip.hidden = true;
    shownCell = null;
  };
  table.addEventListener("pointerover", (event) => {
    if (event.pointerType === "mouse") showFor(event.target);
  });
  table.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "mouse") hide();
  });
  table.addEventListener("click", (event) => {
    const slot = event.target instanceof Element ? event.target.closest("td") : null;
    if (slot && slot === shownCell && !tooltip.hidden) hide();
    else showFor(event.target);
  });
  scroller.addEventListener("scroll", hide);

  const container = document.createElement("div");
  // Legend goes above the grid so it's visible without scrolling the page.
  container.append(renderLegend(), scroller, tooltip);
  return container;
}

function renderLegend(): HTMLElement {
  const legend = document.createElement("div");
  legend.className = "legend";
  legend.innerHTML = `
    <span>Nobody busy</span>
    <span class="gradient" aria-hidden="true"></span>
    <span>Everyone busy</span>
    <span class="legend-hint">Hover or tap a cell to see who's busy</span>
  `;
  return legend;
}
