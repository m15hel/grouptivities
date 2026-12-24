// A small tuck-away menu: one button that drops down a short list of choices, so less-used actions don't crowd a card.
// It closes after a choice, on Escape, on a click elsewhere, and when another one opens.

export interface MoreMenuOptions {
  /** What the button shows. */
  label: string;
  /** What the button is for, read out by screen readers and shown on hover. */
  name: string;
  items: HTMLElement[];
  className?: string;
}

function closeMenus(except?: Node): void {
  for (const menu of document.querySelectorAll<HTMLDetailsElement>("details.more-menu[open]")) {
    if (!except || !menu.contains(except)) menu.open = false;
  }
}

let isWatchingClicks = false;

export function createMoreMenu({ label, name, items, className = "" }: MoreMenuOptions): HTMLDetailsElement {
  if (!isWatchingClicks) {
    isWatchingClicks = true;
    // One listener for every menu, in the capture phase so a button that redraws the page can't hide the click.
    document.addEventListener("click", (event) => closeMenus(event.target as Node), true);
  }
  const menu = document.createElement("details");
  menu.className = `more-menu ${className}`.trim();
  const summary = document.createElement("summary");
  summary.textContent = label;
  summary.setAttribute("aria-label", name);
  summary.title = name;
  const list = document.createElement("div");
  list.className = "more-menu-list";
  list.append(...items);
  list.addEventListener("click", (event) => {
    if ((event.target as Element).closest("button, a")) menu.open = false;
  });
  menu.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !menu.open) return;
    menu.open = false;
    summary.focus();
  });
  menu.append(summary, list);
  return menu;
}
