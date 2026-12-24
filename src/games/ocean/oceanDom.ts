// Small building blocks shared by the game's screens: elements, buttons, wording and the drawn icons.

import type { Treasure } from "./oceanTypes";

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function button(label: string, className: string, onClick: () => void): HTMLButtonElement {
  const node = element("button", className, label);
  node.type = "button";
  node.addEventListener("click", onClick);
  return node;
}

export function formatCoins(count: number): string {
  return `${count} ${count === 1 ? "coin" : "coins"}`;
}

export function treasureName(treasure: Treasure): string {
  return treasure.kind.charAt(0).toUpperCase() + treasure.kind.slice(1);
}

/** The small drawings on the on-screen display and the stall card. Fixed shapes, no outside data. */
const ICONS = {
  coin: '<circle cx="12" cy="12" r="9.5" fill="#ffd23f"/><circle cx="12" cy="12" r="5.5" fill="none" stroke="#a86b00" stroke-width="2"/>',
  bag: '<path d="M8.5 3h7l-2 4h-3z" fill="currentColor"/><path d="M10.5 8h3c4 2.500 6.500 6 6.500 9 0 3-2.500 4.500-8 4.500S4 20 4 17c0-3 2.500-6.500 6.500-9z" fill="currentColor"/>',
  straw: '<path d="M7 21 14 7l6-3" fill="none" stroke="currentColor" stroke-width="3.500" stroke-linecap="round" stroke-linejoin="round"/>',
  depth: '<path d="M3 6q4.500-4 9 0t9 0M12 10v10m-5-5 5 5 5-5" fill="none" stroke="currentColor" stroke-width="2.500" stroke-linecap="round" stroke-linejoin="round"/>',
  arrow: '<path d="M12 2.500 19.500 21 12 16.500 4.500 21z" fill="currentColor"/>',
  pause: '<path d="M6.500 5h4v14h-4zm7 0h4v14h-4z" fill="currentColor"/>',
} as const;

export type IconName = keyof typeof ICONS;

export function icon(name: IconName, className = "ocean-icon"): HTMLElement {
  const node = element("span", className);
  node.setAttribute("aria-hidden", "true");
  node.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[name]}</svg>`;
  return node;
}
