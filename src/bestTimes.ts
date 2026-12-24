import { hourLabel } from "./availabilityGrid";
import { findEveryoneFreeStretches, type BusyBlock, type FreeStretch } from "./busyTimes";

const EARLIEST_HOUR = 9;
const LATEST_HOUR = 23;
const MINIMUM_HOURS = 2;
const SHOWN_BEFORE_EXPANDING = 5;

/** e.g. "Thu 10/8" */
function dayLabel(date: Date): string {
  return `${date.toLocaleDateString(undefined, { weekday: "short" })} ${date.getMonth() + 1}/${date.getDate()}`;
}

/** e.g. "1 PM – 5 PM" */
export function stretchTimeLabel(stretch: FreeStretch): string {
  return `${hourLabel(stretch.start.getHours())} – ${hourLabel(stretch.end.getHours())}`;
}

export function stretchLengthLabel(stretch: FreeStretch): string {
  const hours = Math.round((stretch.end.getTime() - stretch.start.getTime()) / 3_600_000);
  return `${hours} hrs`;
}

function renderStretchRow(stretch: FreeStretch): HTMLElement {
  const row = document.createElement("li");
  row.className = "best-row";
  const when = document.createElement("span");
  when.className = "best-when";
  when.textContent = dayLabel(stretch.start);
  const time = document.createElement("span");
  time.className = "best-time";
  time.textContent = stretchTimeLabel(stretch);
  const length = document.createElement("span");
  length.className = "pill";
  length.textContent = stretchLengthLabel(stretch);
  row.append(when, time, length);
  return row;
}

/** A card listing every 9 AM–11 PM stretch of 2+ hours when the whole group is free. */
export function renderBestTimes(people: string[], blocks: BusyBlock[], days: Date[]): HTMLElement {
  const stretches = findEveryoneFreeStretches(blocks, people, days, {
    earliestHour: EARLIEST_HOUR,
    latestHour: LATEST_HOUR,
    minimumHours: MINIMUM_HOURS,
    now: new Date(),
  });

  const panel = document.createElement("section");
  panel.className = "panel best-times";
  const heading = document.createElement("h2");
  heading.textContent = "Best times this week";
  const explanation = document.createElement("p");
  explanation.className = "panel-sub";
  explanation.textContent =
    people.length === 1
      ? `When you're free for ${MINIMUM_HOURS}+ hours, ${hourLabel(EARLIEST_HOUR)}–${hourLabel(LATEST_HOUR)}. Share the link so others can add theirs.`
      : `When ${people.length === 2 ? "both" : `all ${people.length}`} of you are free for ${MINIMUM_HOURS}+ hours, ${hourLabel(EARLIEST_HOUR)}–${hourLabel(LATEST_HOUR)}.`;
  panel.append(heading, explanation);

  if (stretches.length === 0) {
    const empty = document.createElement("p");
    empty.className = "best-empty";
    empty.textContent = `No ${MINIMUM_HOURS}-hour stretch this week when everyone's free. Check the Heatmap tab for the lightest hours.`;
    panel.append(empty);
    return panel;
  }

  const list = document.createElement("ul");
  list.className = "best-list";
  list.append(...stretches.slice(0, SHOWN_BEFORE_EXPANDING).map(renderStretchRow));
  panel.append(list);

  const hiddenCount = stretches.length - SHOWN_BEFORE_EXPANDING;
  if (hiddenCount > 0) {
    const showAll = document.createElement("button");
    showAll.type = "button";
    showAll.className = "link";
    showAll.textContent = `Show ${hiddenCount} more`;
    showAll.addEventListener("click", () => {
      list.append(...stretches.slice(SHOWN_BEFORE_EXPANDING).map(renderStretchRow));
      showAll.remove();
    });
    panel.append(showAll);
  }
  return panel;
}
