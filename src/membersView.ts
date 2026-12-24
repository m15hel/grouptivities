// The Group members pages: a card for each person, and each person's own week calendar.

import type { BusyBlock } from "./busyTimes";
import { clockLabel, renderCombinedCalendar } from "./combinedCalendar";
import { CHEVRON_LEFT } from "./icons";
import { renderAvatar, type Profile } from "./profiles";

export interface Member {
  id: string;
  name: string;
  color: string;
  profile: Profile | null;
}

/** How many of this person's events overlap the shown days. */
export function countEventsInDays(blocks: BusyBlock[], personId: string, days: Date[]): number {
  const first = days[0];
  const afterLast = new Date(days[days.length - 1]);
  afterLast.setDate(afterLast.getDate() + 1);
  return blocks.filter((block) => block.person === personId && block.start < afterLast && block.end > first).length;
}

/** The person's next event that hasn't ended yet, or null. */
export function nextEvent(blocks: BusyBlock[], personId: string, now: Date): BusyBlock | null {
  const upcoming = blocks
    .filter((block) => block.person === personId && block.end > now)
    .sort((a, b) => a.start.getTime() - b.start.getTime());
  return upcoming[0] ?? null;
}

/** e.g. "Next: Thu 6 PM · Study group" or "Now: …" */
export function nextEventLabel(event: BusyBlock | null, now: Date): string {
  if (!event) return "Nothing coming up this week";
  const happeningNow = event.start <= now;
  const day = event.start.toLocaleDateString(undefined, { weekday: "short" });
  const name = event.title ?? "Busy";
  return happeningNow ? `Now: ${name} (until ${clockLabel(event.end)})` : `Next: ${day} ${clockLabel(event.start)} · ${name}`;
}

function memberHeader(member: Member, size: number): HTMLElement {
  const header = document.createElement("div");
  header.className = "member-header";
  const text = document.createElement("div");
  const name = document.createElement("h3");
  name.textContent = member.name;
  const about = document.createElement("p");
  about.className = member.profile?.about ? "member-about" : "member-about muted";
  about.textContent = member.profile?.about || "No about me yet.";
  text.append(name, about);
  header.append(renderAvatar(member.profile, member.name, member.color, size), text);
  return header;
}

/** A grid of cards, one per group member. */
export function renderMembersOverview(
  members: Member[],
  blocks: BusyBlock[],
  days: Date[],
  onOpen: (memberId: string) => void,
): HTMLElement {
  const now = new Date();
  const section = document.createElement("section");
  section.className = "members-view";
  const heading = document.createElement("h2");
  heading.className = "view-title";
  heading.textContent = "Group members";
  const grid = document.createElement("ul");
  grid.className = "member-cards";
  grid.append(
    ...members.map((member) => {
      const card = document.createElement("li");
      card.className = "panel member-card";
      card.style.setProperty("--member-color", member.color);
      const count = countEventsInDays(blocks, member.id, days);
      const stats = document.createElement("p");
      stats.className = "member-stats";
      stats.textContent = count === 1 ? "1 event this week" : `${count} events this week`;
      const next = document.createElement("p");
      next.className = "member-next";
      next.textContent = nextEventLabel(nextEvent(blocks, member.id, now), now);
      const open = document.createElement("button");
      open.type = "button";
      open.className = "secondary small";
      open.textContent = "View calendar";
      open.addEventListener("click", () => onOpen(member.id));
      card.append(memberHeader(member, 64), stats, next, open);
      return card;
    }),
  );
  section.append(heading, grid);
  return section;
}

/** One person's profile and their own week of events. */
export function renderMemberCalendar(member: Member, blocks: BusyBlock[], days: Date[], onBack: () => void): HTMLElement {
  const section = document.createElement("section");
  section.className = "member-calendar";
  const back = document.createElement("button");
  back.type = "button";
  back.className = "back-link member-back";
  back.innerHTML = `${CHEVRON_LEFT}All members`;
  back.addEventListener("click", onBack);
  const header = memberHeader(member, 56);
  header.classList.add("member-calendar-header");
  const ownBlocks = blocks
    .filter((block) => block.person === member.id)
    .map((block) => (block.free ? { ...block, title: `${block.title} (free time)` } : block));
  section.append(back, header, renderCombinedCalendar([member], ownBlocks, days, { showHint: false }));
  return section;
}
